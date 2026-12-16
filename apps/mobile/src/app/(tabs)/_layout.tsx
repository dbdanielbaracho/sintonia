import { Tabs, router } from 'expo-router';
import { Pressable, Text } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/lib/session';
import { C } from '@/lib/theme';

export default function TabsLayout() {
  const { unread, me } = useSession();
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: C.g2,
        tabBarInactiveTintColor: '#b4b0c0',
        headerTitle: () => <Text style={{ fontSize: 26, fontWeight: '900', color: C.g2, letterSpacing: -1 }}>sintonia</Text>,
        headerTitleAlign: 'left',
        headerShadowVisible: false,
        headerRight: () => (me?.isPremium ? null : (
          <Pressable onPress={() => router.push('/premium')} style={{ marginRight: 16, backgroundColor: '#fff3c4', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 99 }}>
            <Text style={{ color: '#7a5200', fontWeight: '700', fontSize: 13 }}>Premium ✦</Text>
          </Pressable>
        )),
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Descobrir', tabBarIcon: ({ color, size }) => <Ionicons name="flame" color={color as string} size={size} /> }} />
      <Tabs.Screen name="likes" options={{ title: 'Curtidas', tabBarIcon: ({ color, size }) => <Ionicons name="star" color={color as string} size={size} /> }} />
      <Tabs.Screen name="matches" options={{ title: 'Conversas', tabBarBadge: unread || undefined, tabBarIcon: ({ color, size }) => <Ionicons name="chatbubbles" color={color as string} size={size} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'Perfil', tabBarIcon: ({ color, size }) => <Ionicons name="person" color={color as string} size={size} /> }} />
    </Tabs>
  );
}
