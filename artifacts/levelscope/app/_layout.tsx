import React, { useEffect } from 'react';
import { Platform } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { AppProvider } from '@/context/AppContext';
import { RefreshProvider } from '@/context/RefreshContext';
import { OrderBookProvider } from '@/context/OrderBookContext';
import { GoogleAuthProvider } from '@/context/GoogleAuthContext';
import { FlightRecorderProvider } from '@/context/FlightRecorderContext';
import { AnalysisCache, ANALYSIS_CACHE_OPTIONS } from '@/context/AnalysisCache';
import { LaunchDisclaimer } from '@/components/LaunchDisclaimer';
import { setBaseUrl } from '@workspace/api-client-react';
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
  Inter_700Bold,
  useFonts,
} from '@expo-google-fonts/inter';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';

const apiOrigin =
  process.env.EXPO_PUBLIC_API_URL ||
  (process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}` : '');

const isGitHubPages =
  Platform.OS === 'web' &&
  typeof window !== 'undefined' &&
  window.location?.hostname?.endsWith('.github.io');

if (apiOrigin) {
  setBaseUrl(apiOrigin);
} else if (Platform.OS !== 'web' || isGitHubPages) {
  setBaseUrl('https://levelscope.pages.dev');
}

SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: { queries: {
    ...ANALYSIS_CACHE_OPTIONS,
    retry: (failureCount, error) => {
      const status = (error as { status?: number }).status;
      return status !== 400 && status !== 404 && failureCount < 2;
    },
    retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 5000),
  } },
});

function RootLayoutNav() {
  return (
    <Stack screenOptions={{ headerBackTitle: 'Back' }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="about-data" options={{ title: 'About This Data' }} />
      <Stack.Screen name="feedback" options={{ title: 'Feedback & Diagnostics' }} />
    </Stack>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <ErrorBoundary>
        <StatusBar style="dark" />
        <QueryClientProvider client={queryClient}>
          <FlightRecorderProvider>
          <LaunchDisclaimer>
          <AnalysisCache>
          <AppProvider>
            <RefreshProvider>
              <GoogleAuthProvider>
              <OrderBookProvider>
                <GestureHandlerRootView style={{ flex: 1 }}>
                  <KeyboardProvider>
                    <RootLayoutNav />
                  </KeyboardProvider>
                </GestureHandlerRootView>
              </OrderBookProvider>
              </GoogleAuthProvider>
            </RefreshProvider>
          </AppProvider>
          </AnalysisCache>
          </LaunchDisclaimer>
          </FlightRecorderProvider>
        </QueryClientProvider>
      </ErrorBoundary>
    </SafeAreaProvider>
  );
}
