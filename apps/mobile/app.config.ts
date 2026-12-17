import type { ExpoConfig, ConfigContext } from 'expo/config';

// Valores vindos do ambiente (EAS secrets / .env) completam o app.json.
export default ({ config }: ConfigContext): ExpoConfig => {
  const plugins = [...(config.plugins ?? [])];
  if (process.env.GOOGLE_IOS_URL_SCHEME)
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: process.env.GOOGLE_IOS_URL_SCHEME }]);
  return {
    ...config,
    name: config.name ?? 'Sintonia',
    slug: config.slug ?? 'sintonia',
    plugins,
    // Notificações no Android (FCM): o google-services.json do Firebase vem como arquivo secreto do EAS (GOOGLE_SERVICES_JSON).
    android: { ...config.android, ...(process.env.GOOGLE_SERVICES_JSON ? { googleServicesFile: process.env.GOOGLE_SERVICES_JSON } : {}) },
    extra: {
      ...config.extra,
      apiUrl: process.env.EXPO_PUBLIC_API_URL ?? config.extra?.apiUrl,
      googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? null,
      googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? null,
      eas: { projectId: process.env.EAS_PROJECT_ID ?? config.extra?.eas?.projectId },
    },
  };
};
