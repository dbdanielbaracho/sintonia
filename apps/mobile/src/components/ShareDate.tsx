// Share My Date (como no Tinder): planeje o encontro com o match e mande o link para amigos ou família.
import { useEffect, useMemo, useRef, useState, type ComponentRef } from 'react';
import { Linking, Modal, Platform, Pressable, ScrollView, Share, Text, View } from 'react-native';
import { Image } from 'expo-image';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { api, media, type DatePlan, type Profile } from '../lib/api';
import { useCatalog } from '../lib/useCatalog';
import { C, s } from '../lib/theme';
import { Btn, Chip, Field, confirmAsync } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDay = (d: Date) => d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
const fmtTime = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const TIMES = Array.from({ length: 48 }, (_, i) => `${pad(Math.floor(i / 2))}:${i % 2 ? '30' : '00'}`);

export async function shareText(message: string, url: string) {
  try { await Share.share(Platform.OS === 'ios' ? { message, url } : { message: `${message} ${url}` }); } catch { /* cancelado */ }
}

export default function ShareDateModal({ matchId, other, onClose }: { matchId: string; other: Profile; onClose: () => void }) {
  const catalog = useCatalog();
  const daysAhead = catalog?.limits.shareDateDaysAhead ?? 30;
  const days = useMemo(() => Array.from({ length: daysAhead + 1 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; }), [daysAhead]);
  const [plan, setPlan] = useState<DatePlan | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [f, setF] = useState({ day: '', time: '20:00', place: '', address: '', note: '' });
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const timesRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const daysRef = useRef<ComponentRef<typeof ScrollView>>(null);

  useEffect(() => {
    api<DatePlan[]>(`/dates?matchId=${matchId}`).then((l) => { setPlan(l[0] ?? null); setEditing(!l[0]); }).catch(() => setEditing(true)).finally(() => setLoaded(true));
  }, [matchId]);

  const startEdit = () => {
    if (plan) { const d = new Date(plan.startsAt); setF({ day: dayKey(d), time: fmtTime(d), place: plan.place, address: plan.address ?? '', note: plan.note ?? '' }); }
    setEditing(true);
  };
  const save = async () => {
    setErr('');
    if (!f.day) return setErr('Escolha o dia.');
    if (f.place.trim().length < 2) return setErr('Diga onde vai ser o encontro.');
    const [y, m, d] = f.day.split('-').map(Number);
    const [hh, mm] = f.time.split(':').map(Number);
    const body = { startsAt: new Date(y, m - 1, d, hh, mm).toISOString(), place: f.place.trim(), address: f.address.trim() || null, note: f.note.trim() || null };
    setBusy(true);
    try {
      const p = plan ? await api<DatePlan>(`/dates/${plan.id}`, { method: 'PATCH', body }) : await api<DatePlan>('/dates', { body: { ...body, matchId } });
      setPlan(p); setEditing(false);
      setMsg(plan ? 'Encontro atualizado. Quem tem o link já vê a mudança.' : 'Encontro salvo! Agora mande o link.');
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  const cancel = async () => {
    if (!plan || !(await confirmAsync('Cancelar encontro?', 'Quem tem o link vai ver que foi cancelado.'))) return;
    await api(`/dates/${plan.id}`, { method: 'DELETE' });
    setPlan(null); setF({ day: '', time: '20:00', place: '', address: '', note: '' }); setEditing(true); setMsg('Encontro cancelado.');
  };
  const text = plan ? `Vou sair com ${other.name} ${fmtDay(new Date(plan.startsAt))} às ${fmtTime(new Date(plan.startsAt))}, no ${plan.place}. Detalhes:` : '';

  return (
    <Modal animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={s.screen}>
        <View style={[s.row, { padding: 14, borderBottomWidth: 1, borderColor: C.line }]}>
          <Image source={{ uri: media(other.photos[0]?.url) }} style={{ width: 44, height: 44, borderRadius: 22 }} />
          <View style={{ flex: 1 }}><Text style={{ fontWeight: '800', fontSize: 18 }}>Share My Date</Text><Text style={s.muted}>Seu encontro com {other.name}</Text></View>
          <Pressable onPress={onClose} hitSlop={10} accessibilityLabel="Fechar"><Ionicons name="close" size={28} color={C.muted} /></Pressable>
        </View>
        <ScrollView contentContainerStyle={[s.pad, { gap: 12 }]} keyboardShouldPersistTaps="handled">
          {!loaded ? <Text style={s.muted}>Carregando…</Text> : editing ? (
            <>
              <Text style={s.muted}>Conte para amigos ou família onde e quando vai ser. Eles recebem um link com o nome e a foto de {other.name}, o lugar e o horário, e veem na hora se você mudar algo. {other.name} não é avisado(a).</Text>
              <Text style={s.label}>Dia</Text>
              <ScrollView ref={daysRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {days.map((d, i) => (
                  <View key={dayKey(d)} onLayout={f.day === dayKey(d) && i > 1 ? (e) => daysRef.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 40), animated: false }) : undefined}>
                    <Chip on={f.day === dayKey(d)} onPress={() => setF({ ...f, day: dayKey(d) })}
                      label={i === 0 ? 'Hoje' : i === 1 ? 'Amanhã' : d.toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric', month: 'short' })} />
                  </View>
                ))}
              </ScrollView>
              <Text style={s.label}>Horário</Text>
              {/* Começa mostrando o horário escolhido (20:00 por padrão), não a madrugada. */}
              <ScrollView ref={timesRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {TIMES.map((t) => (
                  <View key={t} onLayout={f.time === t ? (e) => timesRef.current?.scrollTo({ x: Math.max(0, e.nativeEvent.layout.x - 80), animated: false }) : undefined}>
                    <Chip label={t} on={f.time === t} onPress={() => setF({ ...f, time: t })} />
                  </View>
                ))}
              </ScrollView>
              <Field label="Onde" placeholder="Ex.: Café do Centro" maxLength={120} value={f.place} onChangeText={(v) => setF({ ...f, place: v })} />
              <Field label="Endereço (opcional)" placeholder="Rua, número, bairro" maxLength={200} value={f.address} onChangeText={(v) => setF({ ...f, address: v })} />
              <Field label="Recado (opcional)" placeholder="Ex.: Te mando mensagem quando chegar em casa" maxLength={300} multiline value={f.note} onChangeText={(v) => setF({ ...f, note: v })} />
              {!!err && <Text style={s.error}>{err}</Text>}
              <Btn title={plan ? 'Salvar alterações' : 'Salvar encontro'} disabled={busy} onPress={save} />
              {plan && <Btn title="Voltar" variant="outline" onPress={() => setEditing(false)} />}
            </>
          ) : plan && (
            <>
              <View style={{ backgroundColor: C.soft, borderRadius: 14, padding: 14, gap: 8 }}>
                <Text>📅 <Text style={{ fontWeight: '700' }}>{fmtDay(new Date(plan.startsAt))}</Text> às <Text style={{ fontWeight: '700' }}>{fmtTime(new Date(plan.startsAt))}</Text></Text>
                <Text>📍 <Text style={{ fontWeight: '700' }}>{plan.place}</Text>{plan.address ? `\n${plan.address}` : ''}</Text>
                {!!plan.note && <Text>💬 {plan.note}</Text>}
              </View>
              <Btn title="Compartilhar link" onPress={() => shareText(text, plan.url)} />
              <Btn title="Mandar pelo WhatsApp" variant="outline" onPress={() => Linking.openURL(`https://wa.me/?text=${encodeURIComponent(`${text} ${plan.url}`)}`)} />
              <View style={[s.row, { justifyContent: 'space-between' }]}>
                <Text style={s.link} onPress={startEdit}>Editar</Text>
                <Text style={[s.link, { color: C.nope }]} onPress={cancel}>Cancelar encontro</Text>
              </View>
              <Text style={s.muted}>O link para de funcionar 1 dia depois do encontro.</Text>
            </>
          )}
          {!!msg && <Text style={{ color: '#138a4b' }}>{msg}</Text>}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}
