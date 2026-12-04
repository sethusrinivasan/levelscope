import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { customFetch } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { Card, Eyebrow, F, tap } from '@/components/ui';

interface SignificantEvent {
  type: 'earnings' | 'dividend' | 'event';
  title: string;
  date: string;
  detail: string;
}

interface NewsItem {
  title: string;
  publisher: string;
  link: string;
  date: string;
}

interface EventsData {
  symbol: string;
  events: SignificantEvent[];
  news: NewsItem[];
}

export function FutureEventsCard({ symbol }: { symbol: string }) {
  const c = useColors();
  const [data, setData] = useState<EventsData | null>(null);
  const [loading, setLoading] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setData(null);
    customFetch<EventsData>(`/api/stocks/${encodeURIComponent(symbol)}/events`)
      .then((json) => {
        if (!active) return;
        setData(json);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setData(null);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [symbol]);

  const openLink = (url: string) => {
    tap();
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    } else if (Linking && Linking.openURL) {
      Linking.openURL(url);
    }
  };

  const earningsEvent = data?.events?.find((e) => e.type === 'earnings');
  const dividendEvent = data?.events?.find((e) => e.type === 'dividend');
  const catalystEvent = data?.events?.find((e) => e.type === 'event');

  return (
    <Card style={{ gap: 10 }}>
      {/* Header */}
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Feather name="calendar" size={15} color={c.highlight} />
          <Text style={{ fontFamily: F.b, fontSize: 15, color: c.foreground }}>
            Calendar & Significant Events
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={collapsed ? 'Expand events' : 'Collapse events'}
          onPress={() => {
            tap();
            setCollapsed(!collapsed);
          }}
          style={({ pressed }) => ({
            padding: 4,
            opacity: pressed ? 0.7 : 1,
          })}
        >
          <Feather name={collapsed ? 'chevron-down' : 'chevron-up'} size={16} color={c.mutedForeground} />
        </Pressable>
      </View>

      {!collapsed && (
        <View style={{ gap: 8 }}>
          {loading && !data ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 8 }}>
              <ActivityIndicator size="small" color={c.highlight} />
              <Text style={{ fontFamily: F.r, fontSize: 12, color: c.mutedForeground }}>
                Loading published corporate calendar & news for {symbol}...
              </Text>
            </View>
          ) : (
            <>
              {/* Succinct 2-column or responsive Grid: Earnings & Dividend */}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {/* Earnings Box */}
                <View
                  style={{
                    flex: 1,
                    minWidth: 150,
                    backgroundColor: c.secondary,
                    borderRadius: 8,
                    padding: 9,
                    gap: 3,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={{ fontSize: 12 }}>📅</Text>
                    <Text style={{ fontFamily: F.s, fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase', color: c.mutedForeground }}>
                      Next Earnings
                    </Text>
                  </View>
                  <Text style={{ fontFamily: F.b, fontSize: 12.5, color: c.foreground }}>
                    {earningsEvent?.date ?? 'Expected next quarter'}
                  </Text>
                  <Text numberOfLines={1} style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                    {earningsEvent?.title ?? 'Quarterly Financials'}
                  </Text>
                </View>

                {/* Dividend Box */}
                <View
                  style={{
                    flex: 1,
                    minWidth: 150,
                    backgroundColor: c.secondary,
                    borderRadius: 8,
                    padding: 9,
                    gap: 3,
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={{ fontSize: 12 }}>💵</Text>
                    <Text style={{ fontFamily: F.s, fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase', color: c.mutedForeground }}>
                      Dividend Schedule
                    </Text>
                  </View>
                  <Text style={{ fontFamily: F.b, fontSize: 12.5, color: c.foreground }}>
                    {dividendEvent?.detail?.startsWith('Quarterly') ? 'Regular Quarterly Dividend' : 'Growth Reinvestment'}
                  </Text>
                  <Text numberOfLines={1} style={{ fontFamily: F.r, fontSize: 11, color: c.mutedForeground }}>
                    {dividendEvent?.detail ?? 'No cash dividend declared.'}
                  </Text>
                </View>
              </View>

              {/* Major Corporate Catalyst (if published) */}
              {catalystEvent && (
                <View style={{ backgroundColor: c.secondary, borderRadius: 8, padding: 9, gap: 2 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <Text style={{ fontSize: 12 }}>🚀</Text>
                    <Text style={{ fontFamily: F.s, fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase', color: c.mutedForeground }}>
                      Key Catalyst / Conference
                    </Text>
                  </View>
                  <Text style={{ fontFamily: F.m, fontSize: 12, lineHeight: 16, color: c.foreground }}>
                    {catalystEvent.detail}
                  </Text>
                </View>
              )}

              {/* Significant Published News Impacting the Stock */}
              {data?.news && data.news.length > 0 && (
                <View style={{ gap: 5, marginTop: 2 }}>
                  <Text style={{ fontFamily: F.s, fontSize: 10, letterSpacing: 0.5, textTransform: 'uppercase', color: c.mutedForeground }}>
                    Significant Published News & Catalysts
                  </Text>
                  {data.news.map((item, idx) => (
                    <Pressable
                      key={idx}
                      accessibilityRole="link"
                      accessibilityLabel={`Read: ${item.title}`}
                      onPress={() => openLink(item.link)}
                      style={({ pressed }) => ({
                        flexDirection: 'row',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 8,
                        paddingVertical: 5,
                        paddingHorizontal: 8,
                        borderRadius: 6,
                        backgroundColor: c.secondary,
                        opacity: pressed ? 0.7 : 1,
                      })}
                    >
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={2} style={{ fontFamily: F.m, fontSize: 12, color: c.foreground, lineHeight: 16 }}>
                          {item.title}
                        </Text>
                        <Text style={{ fontFamily: F.r, fontSize: 10.5, color: c.mutedForeground, marginTop: 1 }}>
                          {item.publisher} · {item.date}
                        </Text>
                      </View>
                      <Feather name="external-link" size={12} color={c.highlight} style={{ marginTop: 2 }} />
                    </Pressable>
                  ))}
                </View>
              )}
            </>
          )}
        </View>
      )}
    </Card>
  );
}
