import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Platform } from 'react-native';
import { useApp } from '@/context/AppContext';
import { useRefresh } from '@/context/RefreshContext';

const GOOGLE_CLIENT_ID =
  (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_GOOGLE_CLIENT_ID) || '';

function resolveProfileApiUrl(): string {
  const explicit =
    (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_API_URL) || '';
  if (explicit) return `${explicit.replace(/\/+$/, '')}/api/profile`;
  const isGitHubPages =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    window.location?.hostname?.endsWith('.github.io');
  if (Platform.OS !== 'web' || isGitHubPages) {
    return 'https://levelscope.pages.dev/api/profile';
  }
  return '/api/profile';
}

interface GoogleIdentityToken {
  credential?: string;
}

interface GoogleAccountsApi {
  accounts?: {
    id?: {
      initialize: (opts: {
        client_id: string;
        callback: (response: GoogleIdentityToken) => void;
        auto_select?: boolean;
      }) => void;
      prompt: (cb?: (notification: { isNotDisplayed?: () => boolean; isSkippedMoment?: () => boolean }) => void) => void;
      disableAutoSelect?: () => void;
    };
  };
}

function decodeJwtPayloadHint(jwt: string): { label: string; exp: number } | null {
  try {
    const seg = jwt.split('.')[1];
    if (!seg) return null;
    const padded = seg.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(seg.length / 4) * 4, '=');
    const parsed = JSON.parse(atob(padded)) as { email?: string; name?: string; exp?: number };
    return {
      label: parsed.email || parsed.name || 'Google account',
      exp: typeof parsed.exp === 'number' ? parsed.exp : 0,
    };
  } catch {
    return null;
  }
}

function loadGoogleGsiScript(): Promise<void> {
  if (typeof document === 'undefined') {
    return Promise.reject(new Error('Google Sign-In script is only available on web.'));
  }
  const win = window as unknown as { google?: GoogleAccountsApi };
  if (win.google?.accounts?.id) return Promise.resolve();
  const existing = document.querySelector<HTMLScriptElement>('script[data-levelscope-gsi="1"]');
  if (existing) {
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Could not load Google Sign-In.')), { once: true });
    });
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.dataset.levelscopeGsi = '1';
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Could not load Google Sign-In. Check your connection or blockers.'));
    document.head.appendChild(script);
  });
}

type GoogleAuthCtx = {
  configured: boolean;
  signedIn: boolean;
  accountLabel: string | null;
  busy: boolean;
  status: { ok: boolean; text: string } | null;
  signIn: () => Promise<void>;
  signOut: () => void;
  saveToCloud: () => Promise<void>;
  restoreFromCloud: () => Promise<void>;
  deleteCloudCopy: () => Promise<void>;
  clearStatus: () => void;
};

const GoogleAuthContext = createContext<GoogleAuthCtx | null>(null);

export function GoogleAuthProvider({ children }: { children: React.ReactNode }) {
  const { watchlist, add } = useApp();
  const { showPosition, debugMode, setShowPosition, setDebugMode } = useRefresh();

  // Keep ID token strictly in memory — never persisted to localStorage / AsyncStorage.
  const tokenRef = useRef<string | null>(null);
  const expRef = useRef<number>(0);

  const [signedIn, setSignedIn] = useState(false);
  const [accountLabel, setAccountLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);

  const configured = Boolean(GOOGLE_CLIENT_ID);

  const getActiveToken = useCallback((): string | null => {
    if (!tokenRef.current) return null;
    if (expRef.current && Math.floor(Date.now() / 1000) >= expRef.current) {
      tokenRef.current = null;
      expRef.current = 0;
      setSignedIn(false);
      setAccountLabel(null);
      setStatus({ ok: false, text: 'Google session expired. Sign in again to sync.' });
      return null;
    }
    return tokenRef.current;
  }, []);

  const signIn = useCallback(async () => {
    setStatus(null);
    if (!configured) {
      setStatus({
        ok: true,
        text: 'Optional Google cloud sync is not configured on this deployment yet. All tickers and preferences stay safely saved on this device.',
      });
      return;
    }
    if (Platform.OS !== 'web') {
      setStatus({
        ok: true,
        text: 'Google Sign-In is currently enabled on web. Android native builds continue using local device storage.',
      });
      return;
    }

    setBusy(true);
    try {
      await loadGoogleGsiScript();
      const win = window as unknown as { google?: GoogleAccountsApi };
      const gsi = win.google?.accounts?.id;
      if (!gsi) throw new Error('Google Sign-In did not initialize.');

      gsi.initialize({
        client_id: GOOGLE_CLIENT_ID,
        auto_select: false,
        callback: (response) => {
          const token = response.credential;
          if (!token) {
            setStatus({ ok: false, text: 'Google did not return an ID token.' });
            setBusy(false);
            return;
          }
          const hint = decodeJwtPayloadHint(token);
          tokenRef.current = token;
          expRef.current = hint?.exp ?? 0;
          setAccountLabel(hint?.label ?? 'Google account');
          setSignedIn(true);
          setStatus({ ok: true, text: 'Signed in. Tap Save or Restore to sync tickers & preferences.' });
          setBusy(false);
        },
      });

      gsi.prompt((notification) => {
        if (notification.isNotDisplayed?.() || notification.isSkippedMoment?.()) {
          setStatus({
            ok: false,
            text: 'Google Sign-In prompt was blocked or dismissed. Allow popups/cookies for accounts.google.com and retry.',
          });
          setBusy(false);
        }
      });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Google Sign-In failed.' });
      setBusy(false);
    }
  }, [configured]);

  const signOut = useCallback(() => {
    tokenRef.current = null;
    expRef.current = 0;
    setSignedIn(false);
    setAccountLabel(null);
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const win = window as unknown as { google?: GoogleAccountsApi };
      win.google?.accounts?.id?.disableAutoSelect?.();
    }
    setStatus({ ok: true, text: 'Signed out. Local tickers and preferences remain on this device.' });
  }, []);

  const saveToCloud = useCallback(async () => {
    const token = getActiveToken();
    if (!token) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch(resolveProfileApiUrl(), {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          watchlist,
          preferences: { showPosition, debugMode },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || `Save failed (HTTP ${res.status}).`);
      setStatus({ ok: true, text: `Saved ${watchlist.length} ticker(s) & preferences to Cloudflare.` });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Could not save profile.' });
    } finally {
      setBusy(false);
    }
  }, [getActiveToken, watchlist, showPosition, debugMode]);

  const restoreFromCloud = useCallback(async () => {
    const token = getActiveToken();
    if (!token) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch(resolveProfileApiUrl(), {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => ({}))) as {
        error?: string;
        exists?: boolean;
        profile?: { watchlist?: string[]; preferences?: { showPosition?: boolean; debugMode?: boolean } };
      };
      if (!res.ok) throw new Error(json.error || `Restore failed (HTTP ${res.status}).`);
      if (!json.exists || !json.profile) {
        setStatus({ ok: true, text: 'No cloud profile saved yet. Tap Save to store your current tickers.' });
        return;
      }
      const tickers = Array.isArray(json.profile.watchlist) ? json.profile.watchlist : [];
      let added = 0;
      for (const t of tickers) {
        if (!watchlist.includes(t)) {
          if (await add(t)) added += 1;
        }
      }
      if (typeof json.profile.preferences?.showPosition === 'boolean') {
        setShowPosition(json.profile.preferences.showPosition);
      }
      if (typeof json.profile.preferences?.debugMode === 'boolean') {
        setDebugMode(json.profile.preferences.debugMode);
      }
      setStatus({ ok: true, text: `Restored preferences & merged ${added} new ticker(s) from Cloudflare.` });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Could not restore profile.' });
    } finally {
      setBusy(false);
    }
  }, [getActiveToken, watchlist, add, setShowPosition, setDebugMode]);

  const deleteCloudCopy = useCallback(async () => {
    const token = getActiveToken();
    if (!token) return;
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch(resolveProfileApiUrl(), {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error || `Delete failed (HTTP ${res.status}).`);
      setStatus({ ok: true, text: 'Cloud profile deleted permanently. Local data is unchanged.' });
    } catch (err) {
      setStatus({ ok: false, text: err instanceof Error ? err.message : 'Could not delete cloud profile.' });
    } finally {
      setBusy(false);
    }
  }, [getActiveToken]);

  const clearStatus = useCallback(() => setStatus(null), []);

  const value = useMemo<GoogleAuthCtx>(
    () => ({
      configured,
      signedIn,
      accountLabel,
      busy,
      status,
      signIn,
      signOut,
      saveToCloud,
      restoreFromCloud,
      deleteCloudCopy,
      clearStatus,
    }),
    [configured, signedIn, accountLabel, busy, status, signIn, signOut, saveToCloud, restoreFromCloud, deleteCloudCopy, clearStatus],
  );

  return <GoogleAuthContext.Provider value={value}>{children}</GoogleAuthContext.Provider>;
}

export function useGoogleAuth() {
  const ctx = useContext(GoogleAuthContext);
  if (!ctx) throw new Error('useGoogleAuth must be inside GoogleAuthProvider');
  return ctx;
}
