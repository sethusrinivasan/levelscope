import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import { useGoogleAuth } from '@/context/GoogleAuthContext';
import { F, tap } from '@/components/ui';

export function GoogleSignInButton() {
  const c = useColors();
  const {
    configured,
    signedIn,
    accountLabel,
    busy,
    status,
    signIn,
    mountWebButton,
    signOut,
    saveToCloud,
    restoreFromCloud,
    deleteCloudCopy,
    clearStatus,
  } = useGoogleAuth();
  const webBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web' && configured && !signedIn && webBtnRef.current) {
      void mountWebButton(webBtnRef.current);
    }
  }, [configured, signedIn, mountWebButton]);

  return (
    <View style={{ gap: 6 }}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: c.card,
            borderColor: signedIn ? c.primary : c.border,
          },
        ]}
      >
        {!signedIn ? (
          <>
            <View style={{ flex: 1, minWidth: 150, gap: 1 }}>
              <Text style={{ fontFamily: F.s, fontSize: 12.5, color: c.foreground }}>
                Optional Cloud Profile Sync
              </Text>
              <Text style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                Sync saved tickers & preferences via Cloudflare
              </Text>
            </View>
            {Platform.OS === 'web' && configured ? (
              <div ref={webBtnRef} data-testid="google-sign-in-btn" />
            ) : (
              <Pressable
                testID="google-sign-in-btn"
                accessibilityRole="button"
                accessibilityLabel="Sign in with Google to optionally sync watchlist and preferences"
                disabled={busy}
                onPress={() => {
                  tap();
                  void signIn();
                }}
                style={({ pressed }) => [
                  styles.googleBtn,
                  {
                    borderColor: c.border,
                    backgroundColor: c.secondary,
                    opacity: pressed || busy ? 0.72 : 1,
                  },
                ]}
              >
                {busy ? (
                  <ActivityIndicator size="small" color={c.primary} />
                ) : (
                  <View style={[styles.gBadge, { backgroundColor: c.card, borderColor: c.border }]}>
                    <Text style={{ fontFamily: F.b, fontSize: 11, color: c.primary }}>G</Text>
                  </View>
                )}
                <Text style={{ fontFamily: F.s, fontSize: 12, color: c.foreground }}>
                  Sign in with Google
                </Text>
              </Pressable>
            )}
          </>
        ) : (
          <View style={{ flex: 1, gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                <Feather name="cloud" size={14} color={c.primary} />
                <Text numberOfLines={1} style={{ fontFamily: F.s, fontSize: 12.5, color: c.foreground }}>
                  {accountLabel || 'Google account'}
                </Text>
              </View>
              <Pressable
                testID="google-sign-out-btn"
                accessibilityRole="button"
                onPress={() => {
                  tap();
                  signOut();
                }}
                style={({ pressed }) => [styles.actionPill, { backgroundColor: c.secondary, opacity: pressed ? 0.7 : 1 }]}
              >
                <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.mutedForeground }}>Sign out</Text>
              </Pressable>
            </View>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              <Pressable
                testID="google-sync-save-btn"
                accessibilityRole="button"
                disabled={busy}
                onPress={() => { tap(); void saveToCloud(); }}
                style={({ pressed }) => [styles.actionPill, { backgroundColor: c.primary, opacity: pressed || busy ? 0.7 : 1 }]}
              >
                <Feather name="upload-cloud" size={12} color={c.primaryForeground} />
                <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.primaryForeground }}>Save to Cloud</Text>
              </Pressable>
              <Pressable
                testID="google-sync-restore-btn"
                accessibilityRole="button"
                disabled={busy}
                onPress={() => { tap(); void restoreFromCloud(); }}
                style={({ pressed }) => [styles.actionPill, { backgroundColor: c.secondary, borderWidth: 1, borderColor: c.border, opacity: pressed || busy ? 0.7 : 1 }]}
              >
                <Feather name="download-cloud" size={12} color={c.foreground} />
                <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.foreground }}>Restore</Text>
              </Pressable>
              <Pressable
                testID="google-sync-delete-btn"
                accessibilityRole="button"
                disabled={busy}
                onPress={() => { tap(); void deleteCloudCopy(); }}
                style={({ pressed }) => [styles.actionPill, { backgroundColor: c.secondary, opacity: pressed || busy ? 0.7 : 1 }]}
              >
                <Feather name="trash-2" size={12} color={c.resistance} />
                <Text style={{ fontFamily: F.s, fontSize: 11.5, color: c.resistance }}>Delete Cloud</Text>
              </Pressable>
            </View>
          </View>
        )}
      </View>

      {status && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 4 }}>
          <Text
            testID="google-auth-status"
            accessibilityRole="alert"
            style={{ flex: 1, fontFamily: F.r, fontSize: 11.5, lineHeight: 16, color: status.ok ? c.mutedForeground : c.resistance }}
          >
            {status.text}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Dismiss message" onPress={clearStatus} hitSlop={8}>
            <Feather name="x" size={13} color={c.mutedForeground} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  gBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
});
