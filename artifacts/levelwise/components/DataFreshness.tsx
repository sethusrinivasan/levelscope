import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { F } from '@/components/ui';

export const STALE_AFTER_MS = 24 * 60 * 60 * 1000;

export function analysisAge(fetchedAt: string, now = Date.now()) {
  const refreshed = Date.parse(fetchedAt);
  if (!Number.isFinite(refreshed)) return { stale: true, age: 'an unknown time ago' };
  const elapsed = Math.max(0, now - refreshed);
  const minutes = Math.floor(elapsed / 60000);
  const hours = Math.floor(minutes / 60);
  const days = Math.floor(hours / 24);
  const age = minutes < 1 ? 'just now' :
    minutes < 60 ? `${minutes} minute${minutes === 1 ? '' : 's'} ago` :
    hours < 24 ? `${hours} hour${hours === 1 ? '' : 's'}${minutes % 60 ? ` ${minutes % 60}m` : ''} ago` :
    `${days} day${days === 1 ? '' : 's'}${hours % 24 ? ` ${hours % 24}h` : ''} ago`;
  return { stale: elapsed >= STALE_AFTER_MS, age };
}

export function DataFreshness({ fetchedAt, compact = false, showCachedLabel = true }: { fetchedAt: string; compact?: boolean; showCachedLabel?: boolean }) {
  const c = useColors();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const { stale, age } = analysisAge(fetchedAt, Math.max(now, Date.now()));
  return (
    <View testID={compact ? 'watchlist-data-freshness' : 'analysis-data-freshness'} style={{ gap: 4 }}>
      <Text style={{ fontFamily: F.s, fontSize: compact ? 11 : 12, color: stale ? c.resistance : c.mutedForeground }}>
        {stale ? 'STALE · ' : showCachedLabel ? 'Cached · ' : ''}Last refreshed {age}
      </Text>
      {!compact && <Text style={{ fontFamily: F.r, fontSize: 11, lineHeight: 16, color: c.mutedForeground }}>
        {new Date(fetchedAt).toLocaleString()} · Updates only when you refresh. Marked stale after 24 hours.
      </Text>}
    </View>
  );
}
