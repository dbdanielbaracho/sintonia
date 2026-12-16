import type { ExpoConfig, ConfigContext } from 'expo/config';

// Valores vindos do ambiente (EAS secrets / .env) completam o app.json.
export default ({ config }: ConfigContext): ExpoConfig => {
  const plugins = [...(config.plugins ?? [])];
  if (process.env.GOOGLE_IOS_URL_SCHEME)
    plugins.push(['@react-native-google-signin/google-signin', { iosUrlScheme: process.env.GOOGLE_IOS_URL_SCHEME }]);
  if (process.env.FACEBOOK_APP_ID)
    plugins.push(['react-native-fbsdk-next', {
      appID: process.env.FACEBOOK_APP_ID,
      clientToken: process.env.FACEBOOK_CLIENT_TOKEN,
      displayName: 'Sintonia',
      scheme: `fb${process.env.FACEBOOK_APP_ID}`,
      advertiserIDCollectionEnabled: false,
      autoLogAppEventsEnabled: false,
      isAutoInitEnabled: true,
      iosUserTrackingPermission: false,
    }]);
  return {
    ...config,
    name: config.name ?? 'Sintonia',
    slug: config.slug ?? 'sintonia',
    plugins,
    extra: {
      ...config.extra,
      apiUrl: process.env.EXPO_PUBLIC_API_URL ?? config.extra?.apiUrl,
      googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? null,
      googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? null,
      facebookEnabled: !!process.env.FACEBOOK_APP_ID,
      eas: { projectId: process.env.EAS_PROJECT_ID ?? config.extra?.eas?.projectId },
    },
  };
};
