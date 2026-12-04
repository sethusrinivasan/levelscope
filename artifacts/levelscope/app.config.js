module.exports = ({ config }) => {
  const buildNumber =
    process.env.EXPO_PUBLIC_BUILD_NUMBER ||
    process.env.GITHUB_RUN_NUMBER ||
    String(config.android?.versionCode ?? 1);
  const buildTimestamp =
    process.env.EXPO_PUBLIC_BUILD_TIMESTAMP || new Date().toISOString();

  // Populate EXPO_PUBLIC_* so Metro inlines build metadata across web static bundles and native.
  if (!process.env.EXPO_PUBLIC_APP_VERSION) {
    process.env.EXPO_PUBLIC_APP_VERSION = config.version ?? '1.0.0';
  }
  if (!process.env.EXPO_PUBLIC_BUILD_NUMBER) {
    process.env.EXPO_PUBLIC_BUILD_NUMBER = buildNumber;
  }
  if (!process.env.EXPO_PUBLIC_BUILD_TIMESTAMP) {
    process.env.EXPO_PUBLIC_BUILD_TIMESTAMP = buildTimestamp;
  }

  const rawBaseUrl = process.env.EXPO_BASE_URL ? process.env.EXPO_BASE_URL.trim() : '';
  const baseUrl = rawBaseUrl ? `/${rawBaseUrl.replace(/^\/+|\/+$/g, '')}` : '';

  const nextConfig = {
    ...config,
    extra: {
      ...config.extra,
      version: config.version ?? '1.0.0',
      buildNumber,
      buildTimestamp,
    },
  };

  if (!baseUrl || baseUrl === '/') {
    return nextConfig;
  }

  return {
    ...nextConfig,
    experiments: {
      ...config.experiments,
      baseUrl,
    },
  };
};
