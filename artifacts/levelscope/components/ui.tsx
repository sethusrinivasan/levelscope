import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, TextStyle, View, ViewStyle } from 'react-native';
import { Link } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useColors } from '@/hooks/useColors';

export const F = {
  r: 'Inter_400Regular',
  m: 'Inter_500Medium',
  s: 'Inter_600SemiBold',
  b: 'Inter_700Bold',
};

export function tap() {
  if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
}

export function fmt(n: number | undefined | null, d = 2) {
  if (n === undefined || n === null || !Number.isFinite(n)) return '—';
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function Eyebrow({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  const c = useColors();
  return <Text style={[{ fontFamily: F.s, fontSize: 11, letterSpacing: 1.4, textTransform: 'uppercase', color: c.mutedForeground }, style]}>{children}</Text>;
}

export function Card({ children, style }: { children: React.ReactNode; style?: ViewStyle | ViewStyle[] }) {
  const c = useColors();
  return (
    <View style={[{ backgroundColor: c.card, borderRadius: c.radius, borderWidth: StyleSheet.hairlineWidth, borderColor: c.border, padding: 16 }, style as ViewStyle]}>
      {children}
    </View>
  );
}

export function Segmented<T extends string>({ options, value, onChange, testID }: { options: readonly T[]; value: T; onChange: (v: T) => void; testID?: string }) {
  const c = useColors();
  return (
    <View testID={testID} style={{ flexDirection: 'row', backgroundColor: c.secondary, borderRadius: 10, padding: 3 }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable key={o} onPress={() => { tap(); onChange(o); }} style={{ flex: 1, paddingVertical: 7, borderRadius: 8, alignItems: 'center', backgroundColor: on ? c.card : 'transparent' }}>
            <Text style={{ fontFamily: on ? F.b : F.m, fontSize: 12.5, color: on ? c.foreground : c.mutedForeground }}>{o}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Pulse({ style }: { style: ViewStyle }) {
  const c = useColors();
  const v = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 750, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(v, { toValue: 0.45, duration: 750, useNativeDriver: Platform.OS !== 'web' }),
    ]));
    a.start();
    return () => a.stop();
  }, [v]);
  return <Animated.View style={[{ backgroundColor: c.muted, borderRadius: 8, opacity: v }, style]} />;
}

export function FadeIn({ children, delay = 0, style }: { children: React.ReactNode; delay?: number; style?: ViewStyle }) {
  const o = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const animation = Animated.timing(o, { toValue: 1, duration: 380, delay, useNativeDriver: Platform.OS !== 'web' });
    animation.start();
    return () => animation.stop();
  }, [o, delay]);
  const ty = o.interpolate({ inputRange: [0, 1], outputRange: [8, 0] });
  return <Animated.View style={[{ opacity: o, transform: [{ translateY: ty }] }, style]}>{children}</Animated.View>;
}

export function ErrorPanel({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  const c = useColors();
  return (
    <Card style={{ alignItems: 'flex-start', gap: 10, borderColor: c.resistance }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Feather name="wifi-off" size={16} color={c.resistance} />
        <Text style={{ fontFamily: F.b, fontSize: 16, color: c.foreground }}>{title}</Text>
      </View>
      <Text style={{ fontFamily: F.r, fontSize: 14, lineHeight: 20, color: c.mutedForeground }}>{message}</Text>
      <Pressable testID="retry-button" onPress={() => { tap(); onRetry(); }} style={({ pressed }) => ({ flexDirection: 'row', gap: 6, alignItems: 'center', backgroundColor: c.primary, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, opacity: pressed ? 0.8 : 1 })}>
        <Feather name="refresh-cw" size={14} color={c.primaryForeground} />
        <Text style={{ fontFamily: F.s, color: c.primaryForeground, fontSize: 14 }}>Try again</Text>
      </Pressable>
    </Card>
  );
}

const FOOTER_BUILD_VERSION =
  (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_APP_VERSION) || '1.0.0';
const FOOTER_BUILD_NUMBER =
  (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_BUILD_NUMBER) || '1';
const FOOTER_BUILD_TIMESTAMP = (() => {
  const iso =
    (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_BUILD_TIMESTAMP) || '';
  if (!iso) return 'dev';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return new Date(parsed).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
})();

export function resolveRuntimeLabel(): string {
  // 1. Explicit runtime meta tag injected by aws/emulator.ts
  if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
    const meta = document.querySelector('meta[name="levelscope-runtime"]');
    const content = meta?.getAttribute?.('content')?.trim();
    if (content) return content;
  }

  // 2. Explicit build-time deployment target & region (set by deploy-aws.sh / CI)
  const target = (
    (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_DEPLOY_TARGET) ||
    ''
  )
    .trim()
    .toLowerCase();
  const awsRegion = (
    (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_AWS_REGION) ||
    ''
  ).trim();

  if (target === 'aws-emulator') return 'Local AWS Emulator';
  if (target === 'aws') return awsRegion ? `AWS (${awsRegion})` : 'AWS';
  if (target === 'cloudflare') return 'Cloudflare Pages';
  if (target === 'local') return 'Local';

  // 3. Browser hostname auto-detection
  if (typeof window !== 'undefined' && typeof window.location?.hostname === 'string') {
    const host = window.location.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]') {
      return 'Local';
    }
    if (host.endsWith('.pages.dev')) return 'Cloudflare Pages';
    if (host.endsWith('.cloudfront.net') || host.endsWith('.amazonaws.com')) {
      return awsRegion ? `AWS (${awsRegion})` : 'AWS';
    }
    if (host.endsWith('.amplifyapp.com')) {
      return awsRegion ? `AWS Amplify (${awsRegion})` : 'AWS Amplify';
    }
    if (host.endsWith('.github.io')) return 'GitHub Pages (API: Cloudflare)';
  }

  return 'Cloudflare Pages';
}

export function Disclaimer() {
  const c = useColors();
  const runtimeLabel = resolveRuntimeLabel();
  return (
    <View style={{ borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, paddingTop: 14, gap: 6 }}>
      <Text style={{ fontFamily: F.r, fontSize: 12, lineHeight: 18, color: c.mutedForeground }}>
        Market data provided by Yahoo Finance. Charts use daily candles; portfolio values use the latest available market quote or a clearly labeled daily-close fallback. Data may be delayed and is not a live streaming feed. LevelScope calculates technical indicators using its own transparent methodology. Educational information only, not financial advice.
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <Text testID="footer-build-info" style={{ fontFamily: F.m, fontSize: 10.5, color: c.mutedForeground }}>
          LevelScope v{FOOTER_BUILD_VERSION} · Build #{FOOTER_BUILD_NUMBER} · Deployed {FOOTER_BUILD_TIMESTAMP} · {runtimeLabel}
        </Text>
        <Link
          testID="footer-feedback-link"
          href="/feedback"
          accessibilityRole="link"
          accessibilityLabel="Open feedback and local flight recorder diagnostics"
          style={{ fontFamily: F.s, fontSize: 11, color: c.primary, textDecorationLine: 'underline' }}
        >
          Feedback & logs
        </Link>
      </View>
    </View>
  );
}
