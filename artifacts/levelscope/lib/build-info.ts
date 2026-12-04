import Constants from 'expo-constants';

const extra = (Constants.expoConfig?.extra ?? {}) as {
  version?: string;
  buildNumber?: string;
  buildTimestamp?: string;
};

const version = extra.version || Constants.expoConfig?.version || '1.0.0';
const buildNumber = process.env.EXPO_PUBLIC_BUILD_NUMBER || extra.buildNumber || '1';
const buildTimestamp = process.env.EXPO_PUBLIC_BUILD_TIMESTAMP || extra.buildTimestamp || '';

function formatBuildTimestamp(iso: string): string {
  if (!iso) return 'dev';
  const parsed = Date.parse(iso);
  if (!Number.isFinite(parsed)) return iso;
  return new Date(parsed).toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
}

export const BUILD_INFO = {
  version,
  buildNumber,
  buildTimestamp,
  formattedTimestamp: formatBuildTimestamp(buildTimestamp),
};
