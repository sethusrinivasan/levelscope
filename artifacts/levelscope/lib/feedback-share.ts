import { Platform } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { FlightRecorderBundle, FlightScreenshot } from '@/lib/flight-recorder';

export const MAX_SCREENSHOT_BYTES = 2 * 1024 * 1024;
export const CENTRAL_FEEDBACK_URL =
  (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_FEEDBACK_URL) || '';

export function canCaptureWebScreen(): boolean {
  return (
    Platform.OS === 'web' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function' &&
    typeof document !== 'undefined'
  );
}

/**
 * Capture a single screenshot frame on Web via browser-prompted display capture.
 * Stops all media tracks immediately after drawing the frame.
 */
export async function captureWebScreenshot(): Promise<FlightScreenshot> {
  if (!canCaptureWebScreen()) {
    throw new Error('Live screen capture is not supported in this browser. Use Attach Screenshot instead.');
  }
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { frameRate: { ideal: 1, max: 5 } },
    audio: false,
  });
  try {
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play();
    await new Promise<void>((resolve) => {
      if (video.readyState >= 2) resolve();
      else video.addEventListener('loadeddata', () => resolve(), { once: true });
    });

    const srcW = video.videoWidth || 1280;
    const srcH = video.videoHeight || 720;
    const maxW = 1440;
    const scale = srcW > maxW ? maxW / srcW : 1;
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(srcW * scale);
    canvas.height = Math.round(srcH * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize canvas to save screenshot.');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
    const byteLength = Math.round((dataUrl.length * 3) / 4);
    if (byteLength > MAX_SCREENSHOT_BYTES) {
      throw new Error('Captured screenshot exceeded 2 MB. Try capturing a smaller window or tab.');
    }
    return {
      name: `levelscope-screenshot-${Date.now()}.jpg`,
      mimeType: 'image/jpeg',
      byteLength,
      dataUrl,
      capturedAt: new Date().toISOString(),
      source: 'display_capture',
    };
  } finally {
    stream.getTracks().forEach((track) => track.stop());
  }
}

const BASE64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof btoa === 'function') {
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]!);
    return btoa(bin);
  }
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!;
    const b = i + 1 < bytes.length ? bytes[i + 1]! : 0;
    const c = i + 2 < bytes.length ? bytes[i + 2]! : 0;
    const triple = (a << 16) | (b << 8) | c;
    out += BASE64_ALPHABET[(triple >> 18) & 63];
    out += BASE64_ALPHABET[(triple >> 12) & 63];
    out += i + 1 < bytes.length ? BASE64_ALPHABET[(triple >> 6) & 63] : '=';
    out += i + 2 < bytes.length ? BASE64_ALPHABET[triple & 63] : '=';
  }
  return out;
}

/** Attach an existing screenshot image on web or native Android without invasive permissions. */
export async function pickScreenshotFile(): Promise<FlightScreenshot | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['image/png', 'image/jpeg', 'image/webp'],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.length) return null;
  const asset = res.assets[0]!;
  const name = asset.name ?? `screenshot-${Date.now()}.png`;
  const mimeType = asset.mimeType || (name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg');
  if (typeof asset.size === 'number' && asset.size > MAX_SCREENSHOT_BYTES) {
    throw new Error(`${name} is larger than 2 MB. Please choose a smaller screenshot.`);
  }

  let dataUrl: string;
  let byteLength: number;

  if (Platform.OS === 'web') {
    const file = asset.file;
    if (!file) throw new Error('The browser did not provide the selected image file.');
    const buf = new Uint8Array(await file.arrayBuffer());
    byteLength = buf.byteLength;
    if (byteLength > MAX_SCREENSHOT_BYTES) {
      throw new Error(`${name} is larger than 2 MB. Please choose a smaller screenshot.`);
    }
    dataUrl = `data:${mimeType};base64,${bytesToBase64(buf)}`;
  } else {
    const file = new File(asset.uri);
    const buf = await file.bytes();
    byteLength = buf.byteLength;
    if (byteLength > MAX_SCREENSHOT_BYTES) {
      throw new Error(`${name} is larger than 2 MB. Please choose a smaller screenshot.`);
    }
    dataUrl = `data:${mimeType};base64,${bytesToBase64(buf)}`;
  }

  return {
    name,
    mimeType,
    byteLength,
    dataUrl,
    capturedAt: new Date().toISOString(),
    source: 'file_attachment',
  };
}

/** Download (web) or share (Android/iOS) the redacted diagnostics JSON bundle. */
export async function exportDiagnosticsBundle(bundle: FlightRecorderBundle): Promise<'download' | 'share'> {
  const json = JSON.stringify(bundle, null, 2);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const filename = `levelscope-feedback-b${bundle.app.buildNumber}-${stamp}.json`;

  if (Platform.OS === 'web') {
    const url = URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
    const anchor = document.createElement('a');
    try {
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
    } finally {
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    }
    return 'download';
  }

  if (!(await Sharing.isAvailableAsync())) {
    throw new Error('Sharing diagnostic files is not available on this device.');
  }
  const directory = new Directory(Paths.document, 'feedback-exports');
  directory.create({ idempotent: true, intermediates: true });
  const file = new File(directory, filename);
  file.create({ overwrite: true });
  file.write(json);
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    UTI: 'public.json',
    dialogTitle: 'Save or share LevelScope feedback bundle',
  });
  return 'share';
}

export function buildGitHubIssueUrl(bundle: FlightRecorderBundle): string {
  const category = bundle.userFeedback?.category ?? 'bug';
  const msg = (bundle.userFeedback?.message || '').trim() || '(describe issue here)';
  const recentErrors = bundle.events
    .filter((e) => e.kind === 'error' || e.kind === 'console_error' || e.kind === 'unhandled_rejection')
    .slice(-5)
    .map((e) => `- [${e.ts}] ${e.name}: ${e.detail?.message ?? ''}`)
    .join('\n');

  const body = [
    `### Summary`,
    msg,
    '',
    `### Build & Environment`,
    `- Version: v${bundle.app.version} (Build #${bundle.app.buildNumber})`,
    `- Deployed: ${bundle.app.deployedAt}`,
    `- Platform: ${bundle.environment.platform} (${bundle.environment.viewport ?? 'unknown'})`,
    `- Route: ${bundle.environment.currentPath ?? '/'}`,
    `- Flight logs attached separately: ${bundle.userFeedback?.includeLogs ? `${bundle.stats.eventCount} events` : 'no'}`,
    `- Screenshot attached separately: ${bundle.userFeedback?.includeScreenshot ? 'yes' : 'no'}`,
    recentErrors ? `\n### Recent Errors\n${recentErrors}` : '',
    '',
    `> Download the JSON bundle from the Feedback screen and attach it (plus any screenshot) to this issue if desired.`,
  ].filter(Boolean).join('\n');

  const title = `[${category.toUpperCase()}] ${msg.split('\n')[0]!.slice(0, 72)}`;
  const label = category === 'bug' ? 'bug' : category === 'idea' ? 'enhancement' : 'feedback';
  return `https://github.com/sethusrinivasan/levelscope/issues/new?title=${encodeURIComponent(title)}&labels=${encodeURIComponent(label)}&body=${encodeURIComponent(body)}`;
}

export function buildMailtoUrl(bundle: FlightRecorderBundle): string {
  const category = bundle.userFeedback?.category ?? 'bug';
  const msg = (bundle.userFeedback?.message || '').trim();
  const subject = `[LevelScope Feedback · ${category}] v${bundle.app.version} #${bundle.app.buildNumber}`;
  const body = [
    msg || '(describe feedback here)',
    '',
    `---`,
    `Version: v${bundle.app.version} (Build #${bundle.app.buildNumber})`,
    `Deployed: ${bundle.app.deployedAt}`,
    `Platform: ${bundle.environment.platform} (${bundle.environment.viewport ?? 'unknown'})`,
    `Route: ${bundle.environment.currentPath ?? '/'}`,
    `Redacted events included in exported JSON: ${bundle.stats.eventCount}`,
    `Attach the exported JSON bundle and screenshot if you want to share full diagnostics.`,
  ].join('\n');
  return `mailto:sethusrinivasan@gmail.com?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export interface CentralFeedbackResult {
  mode?: 'created' | 'deduplicated' | 'analyzed_only';
  id?: string;
  issueNumber?: number;
  issueUrl?: string;
  message?: string;
  classification?: {
    category: string;
    severity: string;
    fingerprint: string;
    title: string;
    summary: string;
  };
}

/**
 * Consented upload to the server-side auto-analysis & deduplication endpoint (/api/feedback).
 * Never invoked automatically; refuses to send without explicitUserConsent === true.
 * Screenshot bytes are intentionally stripped before calling /api/feedback so private images never hit GitHub.
 */
export async function submitFeedbackToCentralEndpoint(
  bundle: FlightRecorderBundle,
  endpointUrl: string = CENTRAL_FEEDBACK_URL || '/api/feedback',
): Promise<CentralFeedbackResult> {
  if (!endpointUrl) {
    throw new Error('Central feedback collector is not configured for this build.');
  }
  if (!bundle.consent.explicitUserConsent) {
    throw new Error('Explicit user consent is required before sending feedback.');
  }
  const { screenshot: _omitted, ...safeBundle } = bundle;
  const response = await fetch(endpointUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(safeBundle),
  });
  if (!response.ok) {
    throw new Error(`Feedback upload failed (HTTP ${response.status}). Export the JSON bundle instead.`);
  }
  return (await response.json().catch(() => ({}))) as CentralFeedbackResult;
}
