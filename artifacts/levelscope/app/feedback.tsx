import React, { useMemo, useState } from 'react';
import {
  Image,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useFlightRecorder } from '@/context/FlightRecorderContext';
import { BUILD_INFO } from '@/lib/build-info';
import { Card, Disclaimer, Eyebrow, F, Segmented, tap } from '@/components/ui';
import type { FlightScreenshot } from '@/lib/flight-recorder';
import {
  CENTRAL_FEEDBACK_URL,
  buildGitHubIssueUrl,
  buildMailtoUrl,
  canCaptureWebScreen,
  captureWebScreenshot,
  exportDiagnosticsBundle,
  pickScreenshotFile,
  submitFeedbackToCentralEndpoint,
} from '@/lib/feedback-share';

const CATEGORIES = ['bug', 'idea', 'data', 'other'] as const;
type Category = (typeof CATEGORIES)[number];
const CATEGORY_LABELS: Record<Category, string> = {
  bug: 'Bug',
  idea: 'Idea',
  data: 'Data',
  other: 'Other',
};

const MONO_FONT = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export default function FeedbackScreen() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { enabled, setEnabled, events, droppedCount, sessionStartedAt, clearLogs, buildBundle } =
    useFlightRecorder();

  const [categoryLabel, setCategoryLabel] = useState<'Bug' | 'Idea' | 'Data' | 'Other'>('Bug');
  const [message, setMessage] = useState('');
  const [includeLogs, setIncludeLogs] = useState(true);
  const [includeScreenshot, setIncludeScreenshot] = useState(true);
  const [consent, setConsent] = useState(false);
  const [screenshot, setScreenshot] = useState<FlightScreenshot | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const category: Category =
    CATEGORIES.find((k) => CATEGORY_LABELS[k] === categoryLabel) ?? 'bug';

  const bundle = useMemo(
    () =>
      buildBundle({
        explicitUserConsent: consent,
        includeLogs,
        includeScreenshot,
        screenshot,
        userFeedback: { category, message: message.trim() },
      }),
    [buildBundle, events, consent, includeLogs, includeScreenshot, screenshot, category, message],
  );

  const previewJson = useMemo(() => {
    const redactedPreview = bundle.screenshot
      ? { ...bundle, screenshot: { ...bundle.screenshot, dataUrl: '[base64 image data omitted from preview]' } }
      : bundle;
    return JSON.stringify(redactedPreview, null, 2);
  }, [bundle]);

  const handleCaptureScreen = async () => {
    if (busy) return;
    tap();
    setBusy(true);
    setStatus(null);
    try {
      const shot = await captureWebScreenshot();
      setScreenshot(shot);
      setIncludeScreenshot(true);
      setStatus({ ok: true, text: `Captured screenshot (${Math.round(shot.byteLength / 1024)} KB). Preview before sharing.` });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Could not capture screenshot.' });
    } finally {
      setBusy(false);
    }
  };

  const handleAttachScreenshot = async () => {
    if (busy) return;
    tap();
    setBusy(true);
    setStatus(null);
    try {
      const shot = await pickScreenshotFile();
      if (shot) {
        setScreenshot(shot);
        setIncludeScreenshot(true);
        setStatus({ ok: true, text: `Attached ${shot.name} (${Math.round(shot.byteLength / 1024)} KB).` });
      }
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Could not attach screenshot.' });
    } finally {
      setBusy(false);
    }
  };

  const requireConsent = (): boolean => {
    if (!consent) {
      setStatus({
        ok: false,
        text: 'Check the consent box below before exporting or sharing diagnostics.',
      });
      return false;
    }
    return true;
  };

  const handleExport = async () => {
    if (busy || !requireConsent()) return;
    tap();
    setBusy(true);
    setStatus(null);
    try {
      const result = await exportDiagnosticsBundle(bundle);
      setStatus({
        ok: true,
        text:
          result === 'download'
            ? 'Diagnostics bundle downloaded. Nothing was uploaded automatically.'
            : 'Diagnostics bundle ready to save or share via your device share sheet.',
      });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Could not export diagnostics.' });
    } finally {
      setBusy(false);
    }
  };

  const handleOpenUrl = async (url: string, label: string) => {
    if (!requireConsent()) return;
    tap();
    setStatus(null);
    try {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(url, '_blank', 'noopener,noreferrer');
      } else {
        await Linking.openURL(url);
      }
      setStatus({ ok: true, text: `Opened ${label}. Attach your exported JSON/screenshot if desired.` });
    } catch {
      setStatus({ ok: false, text: `Could not open ${label}. Export the JSON bundle instead.` });
    }
  };

  const handleCentralUpload = async () => {
    if (busy || !requireConsent()) return;
    tap();
    setBusy(true);
    setStatus(null);
    try {
      const target =
        CENTRAL_FEEDBACK_URL ||
        (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.hostname?.endsWith('.github.io')
          ? 'https://levelscope.pages.dev/api/feedback'
          : Platform.OS !== 'web'
            ? 'https://levelscope.pages.dev/api/feedback'
            : '/api/feedback');
      const res = await submitFeedbackToCentralEndpoint(bundle, target);
      if (res.mode === 'created' && res.issueUrl) {
        setStatus({
          ok: true,
          text: `New issue #${res.issueNumber} cataloged (${res.classification?.severity ?? ''} ${res.classification?.category ?? ''}, fp ${res.id}). Screenshots stay local.`,
        });
      } else if (res.mode === 'deduplicated' && res.issueUrl) {
        setStatus({
          ok: true,
          text: `Matched existing issue #${res.issueNumber} and added +1 (${res.classification?.category ?? ''}, fp ${res.id}).`,
        });
      } else {
        setStatus({
          ok: true,
          text: `Server classified as ${res.classification?.category ?? 'feedback'} (${res.classification?.severity ?? 'P3'}, fp ${res.id ?? 'n/a'}). ${res.message ?? ''}`,
        });
      }
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Upload failed.' });
    } finally {
      setBusy(false);
    }
  };

  const errorCount = events.filter(
    (e) => e.kind === 'error' || e.kind === 'console_error' || e.kind === 'unhandled_rejection',
  ).length;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{
        paddingTop: 16,
        paddingBottom: Platform.OS === 'web' ? 60 : insets.bottom + 40,
        paddingLeft: 18 + insets.left,
        paddingRight: 18 + insets.right,
        gap: 16,
      }}
    >
      <View style={{ gap: 4 }}>
        <Eyebrow>Privacy-first diagnostics</Eyebrow>
        <Text style={{ fontFamily: F.b, fontSize: 26, letterSpacing: -0.7, color: c.foreground }}>
          Feedback & Flight Recorder
        </Text>
        <Text style={{ fontFamily: F.r, fontSize: 13.5, lineHeight: 20, color: c.mutedForeground }}>
          All interaction logs stay strictly on this device. Nothing is ever uploaded unless you explicitly consent and choose a sharing option below. Portfolio holdings, quantities, cost bases, and typed inputs are never recorded.
        </Text>
      </View>

      {/* Feedback details */}
      <Card style={{ gap: 12 }}>
        <Eyebrow>1. Describe what happened</Eyebrow>
        <Segmented
          testID="feedback-category"
          options={['Bug', 'Idea', 'Data', 'Other'] as const}
          value={categoryLabel}
          onChange={setCategoryLabel}
        />
        <TextInput
          testID="feedback-message"
          accessibilityLabel="Feedback message"
          value={message}
          onChangeText={setMessage}
          multiline
          numberOfLines={4}
          placeholder="What were you trying to do? What happened instead?"
          placeholderTextColor={c.mutedForeground}
          style={{
            minHeight: 96,
            borderWidth: 1,
            borderColor: c.input,
            backgroundColor: c.secondary,
            borderRadius: 10,
            padding: 12,
            fontFamily: F.r,
            fontSize: 14,
            color: c.foreground,
            textAlignVertical: 'top',
          }}
        />
        <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
          App: v{BUILD_INFO.version} · Build #{BUILD_INFO.buildNumber} · Deployed {BUILD_INFO.formattedTimestamp}
        </Text>
      </Card>

      {/* Screenshot capture & attachment */}
      <Card style={{ gap: 10 }}>
        <Eyebrow>2. Screenshot (optional)</Eyebrow>
        <Text style={{ fontFamily: F.r, fontSize: 13, lineHeight: 19, color: c.secondaryForeground }}>
          {Platform.OS === 'web'
            ? 'Capture the current tab/window using your browser permission prompt, or attach an existing PNG/JPEG/WebP screenshot (max 2 MB).'
            : 'Attach a screenshot from your device (max 2 MB). No camera or background storage permission is requested.'}
        </Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {canCaptureWebScreen() && (
            <Pressable
              testID="feedback-capture-screen"
              accessibilityRole="button"
              disabled={busy}
              onPress={() => { void handleCaptureScreen(); }}
              style={({ pressed }) => [styles.btn, { backgroundColor: c.primary, opacity: pressed || busy ? 0.7 : 1 }]}
            >
              <Feather name="camera" size={14} color={c.primaryForeground} />
              <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>Capture screen</Text>
            </Pressable>
          )}
          <Pressable
            testID="feedback-attach-screen"
            accessibilityRole="button"
            disabled={busy}
            onPress={() => { void handleAttachScreenshot(); }}
            style={({ pressed }) => [styles.btn, { backgroundColor: c.secondary, borderWidth: 1, borderColor: c.border, opacity: pressed || busy ? 0.7 : 1 }]}
          >
            <Feather name="image" size={14} color={c.foreground} />
            <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>Attach image</Text>
          </Pressable>
          {screenshot && (
            <Pressable
              testID="feedback-remove-screen"
              accessibilityRole="button"
              onPress={() => { tap(); setScreenshot(null); }}
              style={({ pressed }) => [styles.btn, { backgroundColor: c.secondary, opacity: pressed ? 0.7 : 1 }]}
            >
              <Feather name="trash-2" size={14} color={c.resistance} />
              <Text style={{ fontFamily: F.s, fontSize: 13, color: c.resistance }}>Remove</Text>
            </Pressable>
          )}
        </View>
        {screenshot && (
          <View style={{ gap: 6, marginTop: 4 }}>
            <Image
              source={{ uri: screenshot.dataUrl }}
              resizeMode="contain"
              style={{ width: '100%', height: 180, borderRadius: 8, backgroundColor: c.secondary }}
            />
            <Text style={{ fontFamily: F.m, fontSize: 11, color: c.mutedForeground }}>
              {screenshot.name} · {Math.round(screenshot.byteLength / 1024)} KB · {screenshot.source}
            </Text>
          </View>
        )}
      </Card>

      {/* Local flight recorder */}
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Eyebrow>3. Local flight recorder</Eyebrow>
            <Text style={{ fontFamily: F.r, fontSize: 12.5, color: c.mutedForeground }}>
              {events.length} event(s) · {errorCount} error(s) · {droppedCount} rotated · Since {sessionStartedAt.replace('T', ' ').slice(0, 19)} UTC
            </Text>
          </View>
          <Switch
            testID="feedback-recorder-toggle"
            value={enabled}
            onValueChange={(v) => { tap(); setEnabled(v); }}
            trackColor={{ false: c.muted, true: c.primary }}
            thumbColor={c.card}
          />
        </View>

        <View style={styles.row}>
          <Text style={{ flex: 1, fontFamily: F.s, fontSize: 13.5, color: c.foreground }}>
            Include redacted interaction logs
          </Text>
          <Switch
            testID="feedback-include-logs"
            value={includeLogs}
            onValueChange={(v) => { tap(); setIncludeLogs(v); }}
            trackColor={{ false: c.muted, true: c.primary }}
            thumbColor={c.card}
          />
        </View>

        {screenshot && (
          <View style={styles.row}>
            <Text style={{ flex: 1, fontFamily: F.s, fontSize: 13.5, color: c.foreground }}>
              Include screenshot in bundle
            </Text>
            <Switch
              testID="feedback-include-screenshot"
              value={includeScreenshot}
              onValueChange={(v) => { tap(); setIncludeScreenshot(v); }}
              trackColor={{ false: c.muted, true: c.primary }}
              thumbColor={c.card}
            />
          </View>
        )}

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Pressable
            testID="feedback-preview-toggle"
            accessibilityRole="button"
            onPress={() => { tap(); setShowPreview((v) => !v); }}
            style={({ pressed }) => [styles.btn, { backgroundColor: c.secondary, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}
          >
            <Feather name={showPreview ? 'eye-off' : 'eye'} size={14} color={c.foreground} />
            <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>
              {showPreview ? 'Hide payload' : 'Preview exact payload'}
            </Text>
          </Pressable>
          <Pressable
            testID="feedback-clear-logs"
            accessibilityRole="button"
            onPress={() => {
              tap();
              void clearLogs().then(() => setStatus({ ok: true, text: 'Local flight recorder logs cleared.' }));
            }}
            style={({ pressed }) => [styles.btn, { backgroundColor: c.secondary, opacity: pressed ? 0.7 : 1 }]}
          >
            <Feather name="trash" size={14} color={c.resistance} />
            <Text style={{ fontFamily: F.s, fontSize: 13, color: c.resistance }}>Clear logs</Text>
          </Pressable>
        </View>

        {showPreview && (
          <View style={{ backgroundColor: c.ink, borderRadius: 10, padding: 10, maxHeight: 260 }}>
            <ScrollView nestedScrollEnabled>
              <Text style={{ fontFamily: MONO_FONT, fontSize: 11, lineHeight: 16, color: c.primaryForeground }}>
                {previewJson}
              </Text>
            </ScrollView>
          </View>
        )}
      </Card>

      {/* Consent & Sharing */}
      <Card style={{ gap: 12 }}>
        <Eyebrow>4. Consent & share</Eyebrow>
        <View style={styles.row}>
          <Text style={{ flex: 1, fontFamily: F.r, fontSize: 13, lineHeight: 19, color: c.foreground }}>
            I consent to share the selected feedback message, redacted interaction logs, and/or screenshot. I understand nothing is sent automatically.
          </Text>
          <Switch
            testID="feedback-consent-toggle"
            accessibilityLabel="Consent to share feedback and diagnostics"
            value={consent}
            onValueChange={(v) => { tap(); setConsent(v); }}
            trackColor={{ false: c.muted, true: c.primary }}
            thumbColor={c.card}
          />
        </View>

        {status && (
          <Text
            testID="feedback-status"
            accessibilityRole="alert"
            style={{ fontFamily: F.m, fontSize: 12, lineHeight: 17, color: status.ok ? c.support : c.resistance }}
          >
            {status.text}
          </Text>
        )}

        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Pressable
            testID="feedback-export-json"
            accessibilityRole="button"
            disabled={busy}
            onPress={() => { void handleExport(); }}
            style={({ pressed }) => [styles.btn, { backgroundColor: c.ink, opacity: pressed || busy ? 0.7 : 1 }]}
          >
            <Feather name="download" size={14} color={c.primaryForeground} />
            <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>
              {Platform.OS === 'web' ? 'Download JSON bundle' : 'Share JSON bundle'}
            </Text>
          </Pressable>

          <Pressable
            testID="feedback-open-github"
            accessibilityRole="button"
            onPress={() => { void handleOpenUrl(buildGitHubIssueUrl(bundle), 'GitHub Issue'); }}
            style={({ pressed }) => [styles.btn, { backgroundColor: c.secondary, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}
          >
            <Feather name="github" size={14} color={c.foreground} />
            <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>Open GitHub Issue</Text>
          </Pressable>

          <Pressable
            testID="feedback-open-email"
            accessibilityRole="button"
            onPress={() => { void handleOpenUrl(buildMailtoUrl(bundle), 'Email client'); }}
            style={({ pressed }) => [styles.btn, { backgroundColor: c.secondary, borderWidth: 1, borderColor: c.border, opacity: pressed ? 0.7 : 1 }]}
          >
            <Feather name="mail" size={14} color={c.foreground} />
            <Text style={{ fontFamily: F.s, fontSize: 13, color: c.foreground }}>Email diagnostics</Text>
          </Pressable>

          <Pressable
            testID="feedback-upload-central"
            accessibilityRole="button"
            disabled={busy}
            onPress={() => { void handleCentralUpload(); }}
            style={({ pressed }) => [styles.btn, { backgroundColor: c.primary, opacity: pressed || busy ? 0.7 : 1 }]}
          >
            <Feather name="send" size={14} color={c.primaryForeground} />
            <Text style={{ fontFamily: F.s, fontSize: 13, color: c.primaryForeground }}>
              Auto-triage & submit
            </Text>
          </Pressable>
        </View>

        <Text style={{ fontFamily: F.r, fontSize: 11.5, lineHeight: 17, color: c.mutedForeground }}>
          Auto-triage sends only redacted text breadcrumbs (never screenshots) to `/api/feedback` for classification and deduplicated +1 GitHub issue tracking when enabled on the server.
        </Text>
      </Card>

      <Disclaimer />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
});
