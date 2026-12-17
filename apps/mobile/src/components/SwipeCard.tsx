import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Animated, Dimensions, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { media, goalLabel, type Profile } from '../lib/api';
import { C } from '../lib/theme';
import { VerifiedBadge } from './ui';
import { ModeHighlight } from './Modes';

export type SwipeAction = 'like' | 'pass' | 'superlike';
export interface SwipeCardHandle { fling: (a: SwipeAction) => void }
const W = Dimensions.get('window').width;
const H = Dimensions.get('window').height;
const THRESHOLD = 120;

const SwipeCard = forwardRef<SwipeCardHandle, { profile: Profile; top: boolean; onSwipe: (a: SwipeAction) => void; onInfo: () => void }>(
  ({ profile, top, onSwipe, onInfo }, ref) => {
    const pos = useRef(new Animated.ValueXY()).current;
    const [photo, setPhoto] = useState(0);
    const gone = useRef(false);

    const fling = (a: SwipeAction) => {
      if (gone.current) return;
      gone.current = true;
      const to = a === 'superlike' ? { x: 0, y: -H } : { x: a === 'like' ? W * 1.5 : -W * 1.5, y: 40 };
      Animated.timing(pos, { toValue: to, duration: 280, useNativeDriver: true }).start(() => onSwipe(a));
    };
    useImperativeHandle(ref, () => ({ fling }));

    const pan = useRef(
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 8 || Math.abs(g.dy) > 8,
        onPanResponderMove: Animated.event([null, { dx: pos.x, dy: pos.y }], { useNativeDriver: false }),
        onPanResponderRelease: (_, g) => {
          if (g.dy < -THRESHOLD && Math.abs(g.dx) < THRESHOLD) fling('superlike');
          else if (g.dx > THRESHOLD || g.vx > 1.2) fling('like');
          else if (g.dx < -THRESHOLD || g.vx < -1.2) fling('pass');
          else Animated.spring(pos, { toValue: { x: 0, y: 0 }, friction: 5, useNativeDriver: true }).start();
        },
      }),
    ).current;

    const rotate = pos.x.interpolate({ inputRange: [-W, 0, W], outputRange: ['-15deg', '0deg', '15deg'] });
    const likeO = pos.x.interpolate({ inputRange: [20, THRESHOLD], outputRange: [0, 1], extrapolate: 'clamp' });
    const nopeO = pos.x.interpolate({ inputRange: [-THRESHOLD, -20], outputRange: [1, 0], extrapolate: 'clamp' });
    const superO = pos.y.interpolate({ inputRange: [-THRESHOLD, -30], outputRange: [1, 0], extrapolate: 'clamp' });
    const photos = profile.photos;

    return (
      <Animated.View
        {...(top ? pan.panHandlers : {})}
        style={[st.card, { zIndex: top ? 2 : 1, transform: top ? [...pos.getTranslateTransform(), { rotate }] : [{ scale: 0.95 }] }]}
      >
        <Image source={{ uri: media(photos[photo]?.url) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
        <LinearGradient colors={['transparent', 'rgba(0,0,0,.85)']} style={[StyleSheet.absoluteFill, { top: '45%' }]} />
        <View style={st.bars}>{photos.map((p, i) => <View key={p.id} style={[st.bar, i === photo && { backgroundColor: '#fff' }]} />)}</View>
        <View style={st.taps}>
          <Pressable style={{ flex: 1 }} onPress={() => setPhoto(Math.max(0, photo - 1))} />
          <Pressable style={{ flex: 1 }} onPress={() => setPhoto(Math.min(photos.length - 1, photo + 1))} />
        </View>
        <Animated.Text style={[st.stamp, { left: 24, color: C.like, borderColor: C.like, opacity: likeO, transform: [{ rotate: '-16deg' }] }]}>CURTI</Animated.Text>
        <Animated.Text style={[st.stamp, { right: 24, color: C.nope, borderColor: C.nope, opacity: nopeO, transform: [{ rotate: '16deg' }] }]}>NÃO</Animated.Text>
        <Animated.Text style={[st.stamp, { alignSelf: 'center', top: '55%', color: C.super, borderColor: C.super, opacity: superO }]}>SUPER</Animated.Text>
        {profile.superlikedYou && <Text style={st.ribbon}>⭐ Te deu um Super Like</Text>}
        {!!profile.recommendedBy?.length && <Text style={[st.ribbon, { top: profile.superlikedYou ? 56 : 22, backgroundColor: C.g2 }]}>💘 Recomendado por {profile.recommendedBy.slice(0, 2).join(' e ')}{profile.recommendedBy.length > 2 ? ` +${profile.recommendedBy.length - 2}` : ''}</Text>}
        {!!profile.note && <Text style={st.note}>💬 “{profile.note}”</Text>}
        <View style={st.info} pointerEvents="box-none">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
              <Text style={st.name}>{profile.name} <Text style={{ fontWeight: '400' }}>{profile.age}</Text></Text>
              {profile.verified && <VerifiedBadge size={24} />}
            </View>
            <Pressable onPress={onInfo} hitSlop={10}><Ionicons name="information-circle" size={30} color="#fff" /></Pressable>
          </View>
          <ModeHighlight p={profile} />
          {profile.recentlyActive && <Text style={st.line}><Text style={{ color: C.like }}>●</Text> Ativo recentemente</Text>}
          {photo === 0 && !!goalLabel(profile.relationshipGoal) && <Text style={[st.line, { backgroundColor: 'rgba(255,255,255,.2)', alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 3, borderRadius: 99, overflow: 'hidden' }]}>{goalLabel(profile.relationshipGoal)!.emoji} {goalLabel(profile.relationshipGoal)!.label}</Text>}
          {photo === 0 && !!profile.job && <Text style={st.line}>💼 {profile.job}</Text>}
          {profile.distanceKm != null && <Text style={st.line}>📍 a {profile.distanceKm} km</Text>}
          {photo === 1 && !!profile.bio && <Text style={st.line} numberOfLines={3}>{profile.bio}</Text>}
          {photo > 1 && !!profile.prompts?.[(photo - 2) % Math.max(1, profile.prompts.length)] && (() => {
            const pr = profile.prompts[(photo - 2) % profile.prompts.length];
            return <View style={{ marginTop: 6 }}><Text style={[st.line, { opacity: 0.85 }]}>{pr.q}</Text><Text style={[st.line, { fontSize: 20, fontWeight: '700' }]}>{pr.a}</Text></View>;
          })()}
          {photo > 1 && !profile.prompts?.length && !!profile.interests.length && <Text style={st.line}>{profile.interests.slice(0, 4).join(' · ')}</Text>}
        </View>
      </Animated.View>
    );
  },
);
SwipeCard.displayName = 'SwipeCard';
export default SwipeCard;

const st = StyleSheet.create({
  card: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 18, overflow: 'hidden', backgroundColor: '#2b2633', elevation: 6, shadowColor: '#28143c', shadowOpacity: 0.2, shadowRadius: 14, shadowOffset: { width: 0, height: 8 } },
  bars: { position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', gap: 4 },
  bar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,.4)' },
  taps: { position: 'absolute', top: 0, left: 0, right: 0, bottom: '35%', flexDirection: 'row' },
  stamp: { position: 'absolute', top: 48, fontSize: 38, fontWeight: '900', borderWidth: 5, borderRadius: 10, paddingHorizontal: 12, letterSpacing: 2 },
  ribbon: { position: 'absolute', top: 22, alignSelf: 'center', backgroundColor: C.super, color: '#fff', paddingHorizontal: 12, paddingVertical: 4, borderRadius: 99, fontWeight: '700', overflow: 'hidden' },
  note: { position: 'absolute', top: 56, left: 14, right: 14, backgroundColor: 'rgba(255,255,255,.95)', color: C.fg, padding: 10, borderRadius: 14, overflow: 'hidden', fontSize: 14 },
  info: { position: 'absolute', left: 0, right: 0, bottom: 0, padding: 18 },
  name: { color: '#fff', fontSize: 30, fontWeight: '800' },
  line: { color: '#fff', fontSize: 15, marginTop: 4 },
});
