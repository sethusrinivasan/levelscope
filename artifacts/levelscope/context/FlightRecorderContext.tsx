import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Dimensions, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { usePathname } from 'expo-router';
import { BUILD_INFO } from '@/lib/build-info';
import {
  flightRecorder,
  type FlightEvent,
  type FlightRecorderBundle,
  type FlightScreenshot,
} from '@/lib/flight-recorder';

type FlightRecorderCtx = {
  enabled: boolean;
  setEnabled: (next: boolean) => void;
  events: FlightEvent[];
  droppedCount: number;
  sessionStartedAt: string;
  clearLogs: () => Promise<void>;
  recordInteraction: (name: string, detail?: Record<string, unknown>) => void;
  buildBundle: (options: {
    explicitUserConsent: boolean;
    includeLogs: boolean;
    includeScreenshot: boolean;
    screenshot?: FlightScreenshot | null;
    userFeedback?: {
      category: 'bug' | 'idea' | 'data' | 'other';
      message: string;
    };
  }) => FlightRecorderBundle;
};

const FlightRecorderContext = createContext<FlightRecorderCtx | null>(null);

export function FlightRecorderProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const unsubscribe = flightRecorder.subscribe(() => setTick((t) => t + 1));
    const uninstallGlobals = flightRecorder.installGlobalObservers();
    flightRecorder.record('lifecycle', 'app_boot', {
      platform: Platform.OS,
      version: BUILD_INFO.version,
      buildNumber: BUILD_INFO.buildNumber,
    });
    void flightRecorder.attachStorage({
      getItem: (k) => AsyncStorage.getItem(k),
      setItem: (k, v) => AsyncStorage.setItem(k, v),
      removeItem: (k) => AsyncStorage.removeItem(k),
    });
    return () => {
      unsubscribe();
      uninstallGlobals();
    };
  }, []);

  useEffect(() => {
    if (!pathname) return;
    flightRecorder.record('navigation', 'route_change', { path: pathname });
  }, [pathname]);

  const setEnabled = useCallback((next: boolean) => {
    flightRecorder.setEnabled(next);
  }, []);

  const clearLogs = useCallback(() => flightRecorder.clear(), []);

  const recordInteraction = useCallback((name: string, detail?: Record<string, unknown>) => {
    flightRecorder.record('interaction', name, detail);
  }, []);

  const buildBundle = useCallback<FlightRecorderCtx['buildBundle']>(
    (options) => {
      const dims = Dimensions.get('window');
      const userAgent =
        Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.userAgent : undefined;
      const origin =
        Platform.OS === 'web' && typeof window !== 'undefined' ? window.location?.origin : undefined;
      let timezone: string | undefined;
      try {
        timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      } catch {
        timezone = undefined;
      }
      return flightRecorder.buildBundle({
        ...options,
        app: {
          name: 'LevelScope',
          version: BUILD_INFO.version,
          buildNumber: BUILD_INFO.buildNumber,
          deployedAt: BUILD_INFO.formattedTimestamp,
        },
        environment: {
          platform: Platform.OS,
          userAgent,
          viewport: `${Math.round(dims.width)}x${Math.round(dims.height)}`,
          timezone,
          currentPath: pathname || '/',
          origin,
        },
      });
    },
    [pathname],
  );

  const value = useMemo<FlightRecorderCtx>(() => {
    const stats = flightRecorder.getStats();
    return {
      enabled: stats.enabled,
      setEnabled,
      events: flightRecorder.getEvents(),
      droppedCount: stats.droppedCount,
      sessionStartedAt: stats.sessionStartedAt,
      clearLogs,
      recordInteraction,
      buildBundle,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, setEnabled, clearLogs, recordInteraction, buildBundle]);

  return <FlightRecorderContext.Provider value={value}>{children}</FlightRecorderContext.Provider>;
}

export function useFlightRecorder() {
  const ctx = useContext(FlightRecorderContext);
  if (!ctx) throw new Error('useFlightRecorder must be inside FlightRecorderProvider');
  return ctx;
}
