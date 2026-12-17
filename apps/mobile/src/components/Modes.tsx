// Modos do Descobrir (Para você, Double Date, Música, Astrologia, Universitário), Super Boost e
// "Tem certeza?"/"Isso te incomodou?" — como no Tinder.
import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Image } from 'expo-image';
import { api, media, type Me, type Mode, type ModeInfo, type Profile, type Song } from '@/lib/api';
import { useCatalog } from '@/lib/useCatalog';
import { useSession } from '@/lib/session';
import EmailVerify from '@/components/EmailVerify';
import { Btn } from '@/components/ui';
import { C, s } from '@/lib/theme';

const ICON: Record<Mode, string> = { for_you: '🔥', double_date: '👯', music: '🎵', astrology: '✨', college: '🎓' };

export function ModeBar({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  const [modes, setModes] = useState<ModeInfo[]>([]);
  const { me } = useSession();
  useEffect(() => { api<ModeInfo[]>('/modes').then(setModes).catch(() => {}); }, [me]);
  if (modes.length <= 1) return null;
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingVertical: 6 }}>
      {modes.map((m) => (
        <Pressable key={m.id} onPress={() => onChange(m.id)} style={[s.chip, mode === m.id && { backgroundColor: C.g1, borderColor: C.g1 }]}>
          <Text style={[s.chipText, { fontWeight: '600' }, mode === m.id && { color: '#fff' }]}>{ICON[m.id]} {m.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

export function Avatars({ people, size = 36 }: { people: Profile[]; size?: number }) {
  return (
    <View style={{ flexDirection: 'row' }}>
      {people.map((p, i) => <Image key={p.id} source={{ uri: media(p.photos[0]?.url) }} style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 2, borderColor: '#fff', marginLeft: i ? -size / 3 : 0 }} />)}
    </View>
  );
}

export function ModeHighlight({ p }: { p: Profile }) {
  let text = '';
  const shared = [...(p.sharedSongs ?? []).map((x) => x.title), ...(p.sharedArtists ?? [])];
  if (shared.length) text = `🎵 Em comum: ${[...new Set(shared)].slice(0, 3).join(', ')}`;
  else if (p.sharedSongs && p.songs.length) text = `🎵 Ouve ${p.songs[0].artist}`;
  else if (p.compatibility != null && p.zodiac) text = `${p.zodiac.emoji} ${p.zodiac.label} · ${p.compatibility}% compatível`;
  if (!text) return null;
  return <Text style={{ color: '#fff', backgroundColor: 'rgba(255,255,255,.22)', alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 99, overflow: 'hidden', fontWeight: '600', fontSize: 13, marginBottom: 4 }}>{text}</Text>;
}

// Instagram, faculdade, signo e músicas no perfil aberto.
export function ProfileModeInfo({ p }: { p: Profile }) {
  return (
    <>
      {!!p.college && <Text style={{ marginTop: 4 }}>🎓 Estuda na {p.college}</Text>}
      {!!p.zodiac && <Text style={{ marginTop: 4 }}>{p.zodiac.emoji} {p.zodiac.label}{p.compatibility != null ? ` · ${p.compatibility}% compatível` : ''}</Text>}
      {!!p.instagram && (
        <Text style={{ marginTop: 8, color: '#c13584', fontWeight: '700' }} onPress={() => Linking.openURL(`https://www.instagram.com/${p.instagram}/`)}>◎ @{p.instagram}</Text>
      )}
      {!!p.songs?.length && (
        <>
          <Text style={s.h4}>Minhas músicas</Text>
          {p.songs.slice(0, 6).map((x) => <SongRow key={x.appleId ?? x.title} song={x} />)}
        </>
      )}
    </>
  );
}

function SongRow({ song, onRemove, onPress }: { song: Song; onRemove?: () => void; onPress?: () => void }) {
  return (
    <Pressable onPress={onPress} style={[s.row, { paddingVertical: 6 }]}>
      {song.image ? <Image source={{ uri: song.image }} style={{ width: 44, height: 44, borderRadius: 8 }} /> : <Text style={{ fontSize: 26 }}>🎵</Text>}
      <View style={{ flex: 1 }}><Text style={{ fontWeight: '700' }} numberOfLines={1}>{song.title}</Text><Text style={s.muted} numberOfLines={1}>{song.artist}</Text></View>
      {onRemove && <Text style={{ color: C.nope, fontWeight: '600' }} onPress={onRemove}>Remover</Text>}
    </Pressable>
  );
}

export function SongsEditor({ value, onChange, max }: { value: Song[]; onChange: (v: Song[]) => void; max: number }) {
  const catalog = useCatalog();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Song[]>([]);
  useEffect(() => {
    if (!catalog?.features.songs || q.trim().length < 2) return;
    const t = setTimeout(() => api<Song[]>(`/music?q=${encodeURIComponent(q)}`).then(setResults).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [q, catalog?.features.songs]);
  const key = (x: Song) => x.appleId ?? `${x.title}|${x.artist}`;
  return (
    <View>
      <Text style={s.label}>Minhas músicas ({value.length}/{max})</Text>
      {value.map((x) => <SongRow key={key(x)} song={x} onRemove={() => onChange(value.filter((v) => key(v) !== key(x)))} />)}
      {value.length < max && <TextInput style={s.input} placeholder="Buscar música ou artista" placeholderTextColor={C.muted} value={q} onChangeText={(t) => { setQ(t); if (t.trim().length < 2) setResults([]); }} />}
      {q.trim().length >= 2 && results.map((r) => (
        <SongRow key={key(r)} song={r} onPress={() => {
          if (value.length < max && !value.some((v) => key(v) === key(r))) onChange([...value, { title: r.title, artist: r.artist, appleId: r.appleId, image: r.image }]);
          setQ(''); setResults([]);
        }} />
      ))}
    </View>
  );
}

export function ModeSetup({ mode, onReady }: { mode: Mode; onReady: () => void }) {
  const { me, setMe } = useSession();
  const catalog = useCatalog();
  const [songs, setSongs] = useState<Song[]>(me?.songs ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (body: object) => {
    setBusy(true); setError('');
    try { setMe(await api<Me>('/me', { method: 'PATCH', body })); onReady(); } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <ScrollView contentContainerStyle={{ padding: 18, gap: 6 }}>
      {mode === 'music' && <>
        <Text style={{ fontSize: 48, textAlign: 'center' }}>🎵</Text>
        <Text style={[s.h2, { textAlign: 'center' }]}>Modo Música</Text>
        <Text style={[s.muted, { textAlign: 'center' }]}>Escolha as músicas que você mais ouve. Quem tem mais músicas e artistas em comum com você aparece primeiro.</Text>
        <SongsEditor value={songs} onChange={setSongs} max={catalog?.limits.musicSongsMax ?? 20} />
        <Btn title="Entrar no Modo Música" disabled={!songs.length || busy} onPress={() => save({ songs })} />
      </>}
      {mode === 'astrology' && <>
        <Text style={{ fontSize: 48, textAlign: 'center' }}>✨</Text>
        <Text style={[s.h2, { textAlign: 'center' }]}>Modo Astrologia</Text>
        <Text style={[s.muted, { textAlign: 'center' }]}>Seu signo é {me?.mySign ? `${me.mySign.emoji} ${me.mySign.label}` : '—'}. Ative para ver a compatibilidade dos signos e mostrar o seu no perfil.</Text>
        <Btn title="Ativar Modo Astrologia" disabled={busy} onPress={() => save({ astroOn: true })} />
      </>}
      {mode === 'college' && <>
        <Text style={{ fontSize: 48, textAlign: 'center' }}>🎓</Text>
        <EmailVerify startPath="/me/college/start" verifyPath="/me/college/verify" onDone={(d: Me) => { setMe(d); onReady(); }}
          title="Modo Universitário" hint="Conheça pessoas da sua faculdade. Confirme o e-mail da faculdade (ex.: voce@usp.br). Ele não aparece no perfil — só o nome da faculdade." />
      </>}
      {!!error && <Text style={s.error}>{error}</Text>}
    </ScrollView>
  );
}

export interface BoostUsage {
  boostsMonthlyLeft: number; boostCredits: number; boostUntil: string | null;
  superBoostCredits: number; superBoostUntil: string | null; superBoostPeak: boolean; superBoostHours: { start: number; end: number };
}

function BoostOption({ icon, title, text, sub, onPress, disabled, highlight }: { icon: string; title: string; text: string; sub: string; onPress: () => void; disabled?: boolean; highlight?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={{ flexDirection: 'row', gap: 12, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: highlight ? '#c7a6ff' : C.line, backgroundColor: highlight ? '#f7f1ff' : '#fff', marginTop: 10, opacity: disabled ? 0.5 : 1 }}>
      <Text style={{ fontSize: 26 }}>{icon}</Text>
      <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', fontSize: 16 }}>{title}</Text><Text>{text}</Text><Text style={s.muted}>{sub}</Text></View>
    </Pressable>
  );
}

export function BoostSheet({ usage, onBoost, onSuperBoost, onClose }: { usage: BoostUsage | null; onBoost: () => void; onSuperBoost: () => void; onClose: () => void }) {
  const catalog = useCatalog();
  const superActive = !!usage?.superBoostUntil && new Date(usage.superBoostUntil) > new Date();
  const boostActive = superActive || (!!usage?.boostUntil && new Date(usage.boostUntil) > new Date());
  const superLabel = superActive ? 'Ativo agora' : !usage?.superBoostCredits ? 'Comprar Super Boost'
    : usage.superBoostPeak ? `${usage.superBoostCredits} disponível(is) — ative agora` : `Disponível das ${usage.superBoostHours.start}h às ${usage.superBoostHours.end}h`;
  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(20,10,30,.55)', justifyContent: 'flex-end' }} onPress={onClose}>
        <Pressable style={{ backgroundColor: '#fff', borderTopLeftRadius: 22, borderTopRightRadius: 22, padding: 22, paddingBottom: 36 }} onPress={() => {}}>
          <Text style={s.h2}>Seja visto por mais gente</Text>
          <BoostOption icon="⚡" title="Boost" text={`Fique entre os primeiros perfis da sua região por ${catalog?.limits.boostMinutes ?? 30} minutos.`}
            sub={`${(usage?.boostsMonthlyLeft ?? 0) + (usage?.boostCredits ?? 0)} disponível(is)`} onPress={onBoost} disabled={boostActive} />
          <BoostOption icon="🚀" title="Super Boost" text={`Muito mais visibilidade por ${catalog?.limits.superBoostHours ?? 3} horas, no horário de pico.`}
            sub={superLabel} onPress={onSuperBoost} disabled={superActive || (!usage?.superBoostPeak && !!usage?.superBoostCredits)} highlight />
          <Text style={s.link} onPress={onClose}>Agora não</Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function AreYouSureModal({ text, onEdit, onSend }: { text: string; onEdit: () => void; onSend: () => void }) {
  return (
    <Modal transparent animationType="fade" onRequestClose={onEdit}>
      <Pressable style={{ flex: 1, backgroundColor: 'rgba(20,10,30,.55)', justifyContent: 'center', padding: 24 }} onPress={onEdit}>
        <Pressable style={{ backgroundColor: '#fff', borderRadius: 22, padding: 22 }} onPress={() => {}}>
          <Text style={{ fontSize: 40, textAlign: 'center' }}>🤔</Text>
          <Text style={[s.h2, { textAlign: 'center' }]}>Tem certeza?</Text>
          <Text style={[s.muted, { textAlign: 'center' }]}>Sua mensagem pode ser ofensiva para a outra pessoa. Que tal reescrever? Mensagens desrespeitosas podem levar ao bloqueio da sua conta.</Text>
          <Text style={{ fontStyle: 'italic', backgroundColor: C.soft, padding: 10, borderRadius: 8, marginTop: 10 }}>“{text}”</Text>
          <Btn title="Editar mensagem" onPress={onEdit} />
          <Text style={s.link} onPress={onSend}>Enviar mesmo assim</Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function BotherYou({ onReport }: { onReport: () => void }) {
  return (
    <Text style={{ fontSize: 12, marginTop: 6, borderTopWidth: 1, borderColor: 'rgba(0,0,0,.1)', paddingTop: 4 }}>
      Isso te incomodou? <Text style={{ color: C.nope, fontWeight: '700' }} onPress={onReport}>Denunciar</Text>
    </Text>
  );
}
