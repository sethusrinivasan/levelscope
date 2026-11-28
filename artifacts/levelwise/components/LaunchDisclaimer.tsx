import React, { useEffect, useState } from 'react';
import { BackHandler, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { Card, F } from '@/components/ui';

type Access = 'review' | 'accepted' | 'declined';

const SECTIONS = [
  {
    title: 'Yahoo Finance data access',
    body: 'By accessing and using LevelScope, you are accessing stock market data supplied by Yahoo Finance through this app’s data service. Data may be delayed, inaccurate, incomplete or unavailable. LevelScope is independent and is not affiliated with, endorsed by or sponsored by Yahoo Finance. Third-party data is subject to its providers’ applicable terms.',
  },
  {
    title: 'Not financial advice',
    body: 'This app, its calculations and technical analysis are for educational and informational purposes only. They are not investment, trading, financial, tax or legal advice, or a recommendation to buy, sell or hold any security. Independently verify information and seek qualified professional advice before making financial decisions.',
  },
  {
    title: 'Use entirely at your own risk',
    body: 'You alone are responsible for your use of the app, your investment decisions and any resulting gains or losses. Investing can result in substantial losses, including your entire investment. Historical results, technical indicators, support/resistance levels and weights do not guarantee future performance.',
  },
  {
    title: 'No warranties',
    body: 'To the fullest extent permitted by applicable law, the app, market data and calculations are provided “as is” and “as available,” without express or implied warranties, including accuracy, completeness, reliability, availability, merchantability or fitness for a particular purpose.',
  },
  {
    title: 'Limitation of creator liability',
    body: 'To the fullest extent permitted by applicable law, the app’s creator, developers and operators disclaim liability for losses or damages arising from your access to, use of, inability to use, or reliance on the app. This includes investment or trading losses, lost profits, data loss, calculation errors, inaccurate or missing data, and service interruptions. Nothing in this notice excludes or limits liability or statutory rights that cannot lawfully be excluded or limited.',
  },
];

/** Deliberately session-only: ask on every cold launch, before mounting any
 * portfolio/cache providers or stock-data screens. Never deletes saved data. */
export function LaunchDisclaimer({ children }: { children: React.ReactNode }) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const [access, setAccess] = useState<Access>('review');
  const android = Platform.OS === 'android';
  const closeInstructions = android
    ? 'Disagreeing closes the app. If it remains visible, close it from your recent apps.'
    : Platform.OS === 'ios'
      ? 'iPhone does not allow apps to close themselves. Disagreeing blocks access; close LevelScope from the app switcher.'
      : 'Browsers may not allow an app to close its tab. Disagreeing blocks access; close this tab or app preview.';

  const decline = () => {
    setAccess('declined');
    if (android) BackHandler.exitApp();
  };

  useEffect(() => {
    if (!android || access === 'accepted') return;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      setAccess('declined');
      BackHandler.exitApp();
      return true;
    });
    return () => subscription.remove();
  }, [android, access]);

  if (access === 'accepted') return <>{children}</>;

  const declined = access === 'declined';
  return (
    <View testID="launch-disclaimer" style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: Platform.OS === 'web' ? 67 : insets.top + 20,
          paddingLeft: 18 + insets.left, paddingRight: 18 + insets.right, paddingBottom: 24,
        }}
      >
        <View style={{ width: '100%', maxWidth: 660, alignSelf: 'center', gap: 16 }}>
          <Text style={{ fontFamily: F.b, fontSize: 22, color: c.primary }}>LevelScope</Text>
          <Text accessibilityRole="header" testID="disclaimer-heading"
            style={{ fontFamily: F.b, fontSize: 27, lineHeight: 34, color: c.foreground }}>
            {declined ? 'App access is blocked' : 'Before you continue'}
          </Text>
          {declined ? (
            <Card style={{ gap: 12 }}>
              <Text accessibilityRole="alert" style={{ fontFamily: F.s, fontSize: 16, lineHeight: 23, color: c.resistance }}>
                You declined the disclaimer. Stock data and portfolio screens are not available.
              </Text>
              <Text style={{ fontFamily: F.r, fontSize: 14, lineHeight: 21, color: c.foreground }}>{closeInstructions}</Text>
              <Text style={{ fontFamily: F.r, fontSize: 13, lineHeight: 20, color: c.mutedForeground }}>
                Your saved portfolio, watchlist and cached analysis have not been deleted. You can review the disclaimer again if you change your mind.
              </Text>
            </Card>
          ) : (
            <>
              <Text style={{ fontFamily: F.r, fontSize: 15, lineHeight: 23, color: c.foreground }}>
                Please read this risk notice. You must agree before accessing Yahoo Finance stock data or using the app.
              </Text>
              <View style={{ padding: 12, borderRadius: 10, backgroundColor: c.highlightSoft }}>
                <Text style={{ fontFamily: F.m, fontSize: 12, lineHeight: 18, color: c.foreground }}>
                  General information only. This notice is not legal advice and does not override rights protected by applicable law.
                </Text>
              </View>
              {SECTIONS.map(section => (
                <Card key={section.title} style={{ gap: 7 }}>
                  <Text accessibilityRole="header" style={{ fontFamily: F.s, fontSize: 15, color: c.foreground }}>{section.title}</Text>
                  <Text style={{ fontFamily: F.r, fontSize: 14, lineHeight: 21, color: c.foreground }}>{section.body}</Text>
                </Card>
              ))}
              <Text style={{ fontFamily: F.m, fontSize: 13, lineHeight: 20, color: c.foreground }}>
                By selecting “Agree & continue,” you acknowledge that you have read and understood this disclaimer, agree to it, and choose to use the app at your own risk. If you disagree, do not use the app.
              </Text>
            </>
          )}
        </View>
      </ScrollView>
      <View style={{
        borderTopWidth: StyleSheet.hairlineWidth, borderColor: c.border, backgroundColor: c.card,
        paddingTop: 12, paddingBottom: Platform.OS === 'web' ? 34 : insets.bottom + 12,
        paddingLeft: 18 + insets.left, paddingRight: 18 + insets.right,
      }}>
        <View style={{ width: '100%', maxWidth: 660, alignSelf: 'center', gap: 9 }}>
          {declined ? (
            <Pressable testID="disclaimer-review" accessibilityRole="button" onPress={() => setAccess('review')}
              style={({ pressed }) => ({ padding: 14, alignItems: 'center', borderRadius: 11, backgroundColor: c.primary, opacity: pressed ? 0.7 : 1 })}>
              <Text style={{ fontFamily: F.s, fontSize: 14, color: c.primaryForeground }}>Review disclaimer again</Text>
            </Pressable>
          ) : (
            <>
              <Pressable testID="disclaimer-agree" accessibilityRole="button" onPress={() => setAccess('accepted')}
                style={({ pressed }) => ({ padding: 14, alignItems: 'center', borderRadius: 11, backgroundColor: c.primary, opacity: pressed ? 0.7 : 1 })}>
                <Text style={{ fontFamily: F.s, fontSize: 14, color: c.primaryForeground }}>Agree & continue</Text>
              </Pressable>
              <Pressable testID="disclaimer-disagree" accessibilityRole="button" onPress={decline}
                style={({ pressed }) => ({ padding: 14, alignItems: 'center', borderRadius: 11, borderWidth: 1, borderColor: c.resistance, opacity: pressed ? 0.7 : 1 })}>
                <Text style={{ fontFamily: F.s, fontSize: 14, color: c.resistance }}>Disagree & quit</Text>
              </Pressable>
            </>
          )}
          <Text style={{ fontFamily: F.r, fontSize: 11, lineHeight: 16, color: c.mutedForeground }}>{closeInstructions}</Text>
        </View>
      </View>
    </View>
  );
}
