// Passo a passo do cadastro, na ordem do Tinder: celular → regras da casa → nome → aniversário → gênero →
// quem você quer ver → o que procura → distância → interesses → fotos → localização.
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/lib/session';
import { api, GENDER_LABEL, GOALS, type Gender, type Goal, type Me } from '@/lib/api';
import { Btn, Chip, INTERESTS, PhotoGrid, getLocation } from '@/components/ui';
import PhoneVerify from '@/components/PhoneVerify';
import EmailVerify from '@/components/EmailVerify';
import { useCatalog } from '@/lib/useCatalog';
import { C, s } from '@/lib/theme';

const ORDER = ['phone', 'email', 'rules', 'name', 'birthdate', 'gender', 'showMe', 'goal', 'distance', 'interests', 'photos', 'location'] as const;
type Step = (typeof ORDER)[number];
const OPTIONAL: Step[] = ['goal', 'distance', 'interests'];
const RULES = [
  ['Seja você mesmo.', 'Use fotos, idade e bio verdadeiras.'],
  ['Cuide da sua segurança.', 'Não compartilhe dados pessoais rápido demais e marque encontros em lugares públicos.'],
  ['Pegue leve.', 'Respeite todo mundo e trate os outros como você gostaria de ser tratado.'],
  ['Seja proativo.', 'Denuncie qualquer comportamento inadequado.'],
];

function Option({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ padding: 15, borderRadius: 99, borderWidth: 2, borderColor: on ? C.g2 : C.line, marginTop: 10 }}>
      <Text style={{ textAlign: 'center', fontWeight: '700', fontSize: 16, color: on ? C.g2 : C.fg }}>{label}</Text>
    </Pressable>
  );
}

const confirmAge = (age: number) =>
  Platform.OS === 'web'
    ? Promise.resolve(window.confirm(`Você tem ${age} anos? Não será possível mudar depois.`))
    : new Promise<boolean>((res) => Alert.alert(`Você tem ${age} anos?`, 'Não será possível mudar depois.', [
      { text: 'Editar', style: 'cancel', onPress: () => res(false) }, { text: 'Confirmar', onPress: () => res(true) }]));

export default function Onboarding() {
  const catalog = useCatalog();
  const { me, setMe, logout } = useSession();
  const firstMissing = me ? ORDER.findIndex((st) => me.missingSteps.includes(st)) : 0;
  const [idx, setIdx] = useState(firstMissing < 0 ? ORDER.length - 1 : firstMissing);
  const [name, setName] = useState(me?.name ?? '');
  const [birth, setBirth] = useState({ d: '', m: '', y: '' });
  const [gender, setGender] = useState<Gender | ''>((me?.gender as Gender) ?? '');
  const [showMe, setShowMe] = useState<'man' | 'woman' | 'everyone' | ''>('');
  const [goal, setGoal] = useState<Goal | null>(me?.relationshipGoal ?? null);
  const [distance, setDistance] = useState(me?.maxDistanceKm ?? 50);
  const [interests, setInterests] = useState<string[]>(me?.interests ?? []);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  if (!me) return null;

  const step = ORDER[idx];
  const needed = (st: Step, m: Me = me) => m.missingSteps.includes(st) || OPTIONAL.includes(st);
  const next = (m: Me = me) => {
    let i = idx + 1;
    while (i < ORDER.length && !needed(ORDER[i], m)) i++;
    setIdx(Math.min(i, ORDER.length - 1));
    setError('');
  };
  const back = () => { let i = idx - 1; while (i > 0 && !needed(ORDER[i])) i--; setIdx(Math.max(i, 0)); };
  const save = async (body: object) => {
    setBusy(true); setError('');
    try { const m = await api<Me>('/me', { method: 'PATCH', body }); setMe(m); next(m); }
    catch (e: any) { setError(e.message); if (e.code === 'underage') setTimeout(logout, 4000); }
    finally { setBusy(false); }
  };

  const birthIso = birth.y.length === 4 && birth.m && birth.d ? `${birth.y}-${birth.m.padStart(2, '0')}-${birth.d.padStart(2, '0')}` : '';
  const ageNow = (() => {
    if (!birthIso) return null;
    const b = new Date(`${birthIso}T00:00:00`); if (Number.isNaN(b.getTime())) return null;
    const n = new Date(); let a = n.getFullYear() - b.getFullYear();
    if (n.getMonth() < b.getMonth() || (n.getMonth() === b.getMonth() && n.getDate() < b.getDate())) a--;
    return a;
  })();
  const visible = ORDER.filter((st) => needed(st));
  const progress = Math.max(visible.indexOf(step), 0) / Math.max(visible.length - 1, 1);
  const big = { fontSize: 22, borderBottomWidth: 2, borderColor: C.line, paddingVertical: 10, color: C.fg } as const;
  const skip = <Text style={s.link} onPress={() => next()}>Pular</Text>;

  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
          <View style={{ height: 4, backgroundColor: C.line, borderRadius: 2, marginBottom: 14, overflow: 'hidden' }}>
            <View style={{ height: 4, width: `${Math.round(progress * 100)}%`, backgroundColor: C.g2 }} />
          </View>
          {idx > 0 && step !== 'phone' && step !== 'email' && step !== 'rules' && <Text style={[s.link, { textAlign: 'left', paddingHorizontal: 0 }]} onPress={back}>←</Text>}

          {step === 'phone' && <PhoneVerify title="Confirme seu celular" startPath="/me/phone/start" verifyPath="/me/phone/verify" onDone={(m: Me) => { setMe(m); next(m); }} />}

          {step === 'email' && <EmailVerify title="Qual é o seu e-mail?" startPath="/me/email/start" verifyPath="/me/email/verify" onDone={(m: Me) => { setMe(m); next(m); }}
            hint="Não perca o acesso à sua conta: confirme seu e-mail. Ele não aparece no perfil." />}

          {step === 'rules' && (
            <>
              <Text style={{ fontSize: 56 }}>💞</Text>
              <Text style={s.h1}>Boas-vindas ao Sintonia.</Text>
              <Text style={s.muted}>Siga estas regras da casa.</Text>
              {RULES.map(([t, d]) => (
                <View key={t} style={{ marginTop: 16 }}><Text style={{ fontWeight: '800', fontSize: 17 }}>✔ {t}</Text><Text style={s.muted}>{d}</Text></View>
              ))}
              {!!error && <Text style={s.error}>{error}</Text>}
              <Btn title="Eu concordo" disabled={busy} onPress={() => save({ acceptRules: true })} style={{ marginTop: 24 }} />
            </>
          )}

          {step === 'name' && (
            <>
              <Text style={s.h1}>Qual é o seu primeiro nome?</Text>
              <TextInput autoFocus style={big} maxLength={40} placeholder="Digite seu primeiro nome" placeholderTextColor={C.muted} value={name} onChangeText={setName} />
              <Text style={[s.muted, { marginTop: 8 }]}>É assim que ele vai aparecer no seu perfil. Não dá para mudar depois.</Text>
              {!!error && <Text style={s.error}>{error}</Text>}
              <Btn title="Próximo" disabled={busy || !name.trim()} onPress={() => save({ name: name.trim() })} />
            </>
          )}

          {step === 'birthdate' && (
            <>
              <Text style={s.h1}>Quando é o seu aniversário?</Text>
              <View style={[s.row, { marginTop: 10 }]}>
                {(['d', 'm', 'y'] as const).map((k) => (
                  <TextInput key={k} style={[big, { flex: k === 'y' ? 1.6 : 1, textAlign: 'center' }]} keyboardType="number-pad" maxLength={k === 'y' ? 4 : 2}
                    placeholder={k === 'd' ? 'DD' : k === 'm' ? 'MM' : 'AAAA'} placeholderTextColor={C.muted} value={birth[k]} onChangeText={(v) => setBirth({ ...birth, [k]: v.replace(/\D/g, '') })} />
                ))}
              </View>
              <Text style={[s.muted, { marginTop: 8 }]}>Seu perfil mostra sua idade, não sua data de nascimento.{ageNow != null && ageNow >= 0 ? ` Você tem ${ageNow} anos.` : ''}</Text>
              {!!error && <Text style={s.error}>{error}</Text>}
              <Btn title="Próximo" disabled={busy || ageNow == null} onPress={async () => { if (ageNow != null && (await confirmAge(ageNow))) save({ birthdate: birthIso }); }} />
            </>
          )}

          {step === 'gender' && (
            <>
              <Text style={s.h1}>Qual é o seu gênero?</Text>
              {(Object.keys(GENDER_LABEL) as Gender[]).map((g) => <Option key={g} label={GENDER_LABEL[g]} on={gender === g} onPress={() => setGender(g)} />)}
              {!!error && <Text style={s.error}>{error}</Text>}
              <Btn title="Próximo" disabled={busy || !gender} onPress={() => save({ gender })} />
            </>
          )}

          {step === 'showMe' && (
            <>
              <Text style={s.h1}>Quem você quer ver?</Text>
              {([['woman', 'Mulheres'], ['man', 'Homens'], ['everyone', 'Todo mundo']] as const).map(([k, l]) => <Option key={k} label={l} on={showMe === k} onPress={() => setShowMe(k)} />)}
              {!!error && <Text style={s.error}>{error}</Text>}
              <Btn title="Próximo" disabled={busy || !showMe} onPress={() => save({ showMe: showMe === 'everyone' ? ['man', 'woman', 'nonbinary'] : [showMe] })} />
            </>
          )}

          {step === 'goal' && (
            <>
              <Text style={s.h1}>O que você procura?</Text>
              <Text style={s.muted}>Tudo bem se mudar. Tem gente pra todo mundo.</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
                {GOALS.map((g) => (
                  <Pressable key={g.id} onPress={() => setGoal(g.id)} style={{ width: '31%', backgroundColor: goal === g.id ? '#fdeefa' : C.soft, borderWidth: 2, borderColor: goal === g.id ? C.g2 : 'transparent', borderRadius: 14, padding: 10, alignItems: 'center', gap: 4 }}>
                    <Text style={{ fontSize: 28 }}>{g.emoji}</Text>
                    <Text style={{ fontSize: 12, fontWeight: '600', textAlign: 'center' }}>{g.label}</Text>
                  </Pressable>
                ))}
              </View>
              <Btn title="Próximo" disabled={busy || !goal} onPress={() => save({ relationshipGoal: goal })} />
              {skip}
            </>
          )}

          {step === 'distance' && (
            <>
              <Text style={s.h1}>Qual a sua preferência de distância?</Text>
              <Text style={s.muted}>Defina a distância máxima de quem você quer ver.</Text>
              <View style={[s.row, { justifyContent: 'center', marginVertical: 24, gap: 20 }]}>
                <Pressable onPress={() => setDistance(Math.max(1, distance - 5))} style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 24, color: C.g2 }}>−</Text></Pressable>
                <Text style={{ fontSize: 32, fontWeight: '800', minWidth: 110, textAlign: 'center' }}>{distance} km</Text>
                <Pressable onPress={() => setDistance(Math.min(160, distance + 5))} style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1.5, borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}><Text style={{ fontSize: 24, color: C.g2 }}>+</Text></Pressable>
              </View>
              <Btn title="Próximo" disabled={busy} onPress={() => save({ maxDistanceKm: distance })} />
              {skip}
            </>
          )}

          {step === 'interests' && (
            <>
              <Text style={s.h1}>Do que você gosta?</Text>
              <Text style={s.muted}>Escolha até 5 interesses para mostrar no seu perfil.</Text>
              <View style={[s.chips, { marginTop: 14 }]}>
                {(catalog?.interests ?? INTERESTS).map((i) => (
                  <Chip key={i} label={i} on={interests.includes(i)}
                    onPress={() => setInterests(interests.includes(i) ? interests.filter((x) => x !== i) : interests.length < 5 ? [...interests, i] : interests)} />
                ))}
              </View>
              <Btn title={`Próximo (${interests.length}/5)`} disabled={busy || !interests.length} onPress={() => save({ interests })} />
              {skip}
            </>
          )}

          {step === 'photos' && (
            <>
              <Text style={s.h1}>Adicione suas fotos recentes</Text>
              <Text style={s.muted}>Adicione pelo menos {me.minPhotos} fotos para continuar.</Text>
              <PhotoGrid />
              <Btn title="Próximo" disabled={me.photos.length < me.minPhotos} onPress={() => next()} />
            </>
          )}

          {step === 'location' && (
            <>
              <Text style={{ fontSize: 56 }}>📍</Text>
              <Text style={s.h1}>Permitir sua localização</Text>
              <Text style={s.muted}>Você vai precisar permitir sua localização para usar o Sintonia. Outras pessoas veem só a distância aproximada.</Text>
              {!!error && <Text style={s.error}>{error}</Text>}
              <Btn title="Permitir" disabled={busy} onPress={async () => {
                setBusy(true); setError('');
                try { setMe(await api<Me>('/me/location', { method: 'PUT', body: await getLocation() })); }
                catch (e: any) { setError(e.message); }
                finally { setBusy(false); }
              }} />
            </>
          )}

          <Text style={[s.link, { color: C.muted, marginTop: 20 }]} onPress={logout}>Sair</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
