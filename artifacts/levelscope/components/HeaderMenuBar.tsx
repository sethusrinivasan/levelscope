import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { useRefresh } from '@/context/RefreshContext';
import { F, tap } from '@/components/ui';

export function HeaderMenuBar({
  rightExtra,
  onAfterRefresh,
}: {
  rightExtra?: React.ReactNode;
  onAfterRefresh?: () => void;
}) {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const {
    showPosition,
    setShowPosition,
    debugMode,
    setDebugMode,
    refreshingAll,
    refreshProgress,
    refreshAllTickers,
  } = useRefresh();
  const [menuOpen, setMenuOpen] = useState(false);

  const handleRefresh = async () => {
    if (refreshingAll) return;
    tap();
    await refreshAllTickers({ source: 'Menu bar refresh' });
    onAfterRefresh?.();
  };

  const progressText =
    refreshingAll && refreshProgress
      ? `${refreshProgress.done}/${refreshProgress.total}`
      : 'Refresh';

  return (
    <>
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
          <Text
            style={{
              fontFamily: F.b,
              fontSize: 22,
              letterSpacing: -0.6,
              color: c.foreground,
            }}
          >
            LevelScope
          </Text>
          <View
            style={{
              width: 6,
              height: 6,
              borderRadius: 3,
              backgroundColor: c.highlight,
            }}
          />
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
          }}
        >
          <Pressable
            testID="menu-bar-refresh"
            accessibilityRole="button"
            accessibilityLabel="Refresh price and recalculate all"
            disabled={refreshingAll}
            onPress={() => {
              void handleRefresh();
            }}
            style={({ pressed }) => [
              styles.pill,
              {
                borderColor: c.primary,
                backgroundColor: c.primary,
                opacity: pressed || refreshingAll ? 0.72 : 1,
              },
            ]}
          >
            {refreshingAll ? (
              <ActivityIndicator size="small" color={c.primaryForeground} />
            ) : (
              <Feather name="refresh-cw" size={13} color={c.primaryForeground} />
            )}
            <Text
              style={{
                fontFamily: F.s,
                fontSize: 12.5,
                color: c.primaryForeground,
              }}
            >
              {progressText}
            </Text>
          </Pressable>

          <Pressable
            testID="debug-toggle"
            accessibilityRole="switch"
            accessibilityLabel="Toggle Debug refresh details"
            accessibilityState={{ checked: debugMode }}
            onPress={() => {
              tap();
              setDebugMode(!debugMode);
            }}
            style={({ pressed }) => [
              styles.pill,
              {
                borderColor: debugMode ? c.highlight : c.border,
                backgroundColor: debugMode ? c.highlightSoft : c.card,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Feather
              name="terminal"
              size={13}
              color={debugMode ? c.highlight : c.mutedForeground}
            />
            <Text
              style={{
                fontFamily: F.s,
                fontSize: 12.5,
                color: debugMode ? c.foreground : c.mutedForeground,
              }}
            >
              Debug
            </Text>
          </Pressable>

          {rightExtra}

          <Pressable
            testID="header-menu-btn"
            accessibilityRole="button"
            accessibilityLabel="Open menu"
            onPress={() => {
              tap();
              setMenuOpen(true);
            }}
            style={({ pressed }) => [
              styles.pill,
              {
                borderColor: c.border,
                backgroundColor: c.card,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Feather name="menu" size={14} color={c.foreground} />
            <Text style={{ fontFamily: F.s, fontSize: 12.5, color: c.foreground }}>
              Menu
            </Text>
          </Pressable>
        </View>
      </View>

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
      >
        <Pressable
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.38)',
            justifyContent: Platform.OS === 'web' ? 'flex-start' : 'flex-end',
            alignItems: Platform.OS === 'web' ? 'flex-end' : 'stretch',
            paddingTop: Platform.OS === 'web' ? 56 : 0,
            paddingRight: Platform.OS === 'web' ? 18 : 0,
          }}
          onPress={() => setMenuOpen(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={{
              backgroundColor: c.card,
              borderColor: c.border,
              borderWidth: StyleSheet.hairlineWidth,
              borderRadius: Platform.OS === 'web' ? 14 : 0,
              borderTopLeftRadius: 18,
              borderTopRightRadius: 18,
              width: Platform.OS === 'web' ? 320 : '100%',
              padding: 18,
              paddingBottom: Platform.OS === 'web' ? 18 : Math.max(22, insets.bottom + 14),
              gap: 12,
            }}
          >
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingBottom: 6,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderColor: c.border,
              }}
            >
              <Text style={{ fontFamily: F.b, fontSize: 16, color: c.foreground }}>
                Options & Data
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Close menu"
                onPress={() => setMenuOpen(false)}
                hitSlop={10}
              >
                <Feather name="x" size={18} color={c.mutedForeground} />
              </Pressable>
            </View>

            <View style={styles.menuRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontFamily: F.s, fontSize: 14, color: c.foreground }}>
                  Your Position
                </Text>
                <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
                  Show portfolio summary card on Analyze
                </Text>
              </View>
              <Switch
                testID="menu-toggle-position"
                value={showPosition}
                onValueChange={(value) => {
                  tap();
                  setShowPosition(value);
                }}
                trackColor={{ false: c.muted, true: c.primary }}
                thumbColor={c.card}
              />
            </View>

            <View style={styles.menuRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ fontFamily: F.s, fontSize: 14, color: c.foreground }}>
                  Debug
                </Text>
                <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
                  Show refreshed tickers & timestamp ranges
                </Text>
              </View>
              <Switch
                testID="menu-toggle-debug"
                value={debugMode}
                onValueChange={(value) => {
                  tap();
                  setDebugMode(value);
                }}
                trackColor={{ false: c.muted, true: c.highlight }}
                thumbColor={c.card}
              />
            </View>

            <Pressable
              testID="menu-refresh-all"
              accessibilityRole="button"
              disabled={refreshingAll}
              onPress={() => {
                setMenuOpen(false);
                void handleRefresh();
              }}
              style={({ pressed }) => [
                styles.menuAction,
                {
                  backgroundColor: c.secondary,
                  opacity: pressed || refreshingAll ? 0.7 : 1,
                },
              ]}
            >
              <Feather name="refresh-cw" size={16} color={c.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.s, fontSize: 14, color: c.foreground }}>
                  Refresh Price & Recalculate
                </Text>
                <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
                  Update all tickers from last retrieved data point
                </Text>
              </View>
            </Pressable>

            <Pressable
              testID="menu-about-data"
              accessibilityRole="button"
              onPress={() => {
                tap();
                setMenuOpen(false);
                router.push('/about-data');
              }}
              style={({ pressed }) => [
                styles.menuAction,
                {
                  backgroundColor: c.secondary,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Feather name="info" size={16} color={c.highlight} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.s, fontSize: 14, color: c.foreground }}>
                  About this data
                </Text>
                <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
                  Source details, bar history, timestamps & methodology
                </Text>
              </View>
              <Feather name="chevron-right" size={16} color={c.mutedForeground} />
            </Pressable>

            <Pressable
              testID="menu-feedback"
              accessibilityRole="button"
              onPress={() => {
                tap();
                setMenuOpen(false);
                router.push('/feedback');
              }}
              style={({ pressed }) => [
                styles.menuAction,
                {
                  backgroundColor: c.secondary,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <Feather name="message-square" size={16} color={c.primary} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontFamily: F.s, fontSize: 14, color: c.foreground }}>
                  Feedback & Diagnostics
                </Text>
                <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
                  Screenshot, local flight logs & consented sharing
                </Text>
              </View>
              <Feather name="chevron-right" size={16} color={c.mutedForeground} />
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 18,
    borderWidth: 1,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 4,
  },
  menuAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
  },
});
