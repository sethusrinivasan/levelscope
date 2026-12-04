module.exports = ({ config }) => {
  const rawBaseUrl = process.env.EXPO_BASE_URL ? process.env.EXPO_BASE_URL.trim() : '';
  const baseUrl = rawBaseUrl ? `/${rawBaseUrl.replace(/^\/+|\/+$/g, '')}` : '';

  if (!baseUrl || baseUrl === '/') {
    return config;
  }

  return {
    ...config,
    experiments: {
      ...config.experiments,
      baseUrl,
    },
  };
};
