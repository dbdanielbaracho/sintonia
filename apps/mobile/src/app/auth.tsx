import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSession } from '@/lib/session';
import { GENDER_LABEL, type Gender } from '@/lib/api';
import { Btn, Chip, Field } from '@/components/ui';
import { C, GRAD, s } from '@/lib/theme';

export default function Auth() {
  const { login, register } = useSession();
  const [mode, setMode] = useState<'welcome' | 'login' | 'register'>('welcome');
  const [f, setF] = useState({ email: '', password: '', name: '', birthdate: '', gender: '' as Gender | '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setError('');
    setBusy(true);
    try {
      if (mode === 'login') await login(f.email.trim(), f.password);
      else {
        if (!f.gender) throw new Error('Escolha seu gênero');
        const m = f.birthdate.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
        if (!m) throw new Error('Data de nascimento no formato DD/MM/AAAA');
        await register({ ...f, email: f.email.trim(), birthdate: `${m[3]}-${m[2]}-${m[1]}` });
      }
    } catch (e: any) { setError(e.message); } finally { setBusy(false); }
  };

  const maskDate = (v: string) => {
    const d = v.replace(/\D/g, '').slice(0, 8);
    return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/');
  };

  if (mode === 'welcome')
    return (
      <LinearGradient colors={GRAD} style={{ flex: 1, justifyContent: 'center', padding: 28 }}>
        <Text style={{ fontSize: 72, textAlign: 'center' }}>💞</Text>
        <Text style={{ color: '#fff', fontSize: 46, fontWeight: '900', textAlign: 'center', letterSpacing: -2 }}>sintonia</Text>
        <Text style={{ color: '#fff', fontSize: 16, textAlign: 'center', marginBottom: 30 }}>Deslize, dê match e converse com pessoas perto de você.</Text>
        <Pressable style={[s.btn, { backgroundColor: '#fff' }]} onPress={() => setMode('register')}><Text style={[s.btnText, { color: C.g2 }]}>Criar conta</Text></Pressable>
        <Pressable style={[s.btn, { borderWidth: 2, borderColor: '#fff' }]} onPress={() => setMode('login')}><Text style={s.btnText}>Já tenho conta</Text></Pressable>
        <Text style={{ color: '#fff', opacity: 0.85, fontSize: 12, textAlign: 'center', marginTop: 18 }}>Somente maiores de 18 anos.</Text>
      </LinearGradient>
    );

  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
          <Text style={[s.link, { textAlign: 'left', paddingHorizontal: 0 }]} onPress={() => setMode('welcome')}>← Voltar</Text>
          <Text style={s.h1}>{mode === 'login' ? 'Entrar' : 'Criar conta'}</Text>
          {mode === 'register' && (
            <>
              <Field label="Primeiro nome" value={f.name} maxLength={40} onChangeText={(name) => setF({ ...f, name })} />
              <Field label="Data de nascimento" placeholder="DD/MM/AAAA" keyboardType="number-pad" value={f.birthdate} onChangeText={(v) => setF({ ...f, birthdate: maskDate(v) })} />
              <Text style={s.label}>Eu sou</Text>
              <View style={s.chips}>{(Object.keys(GENDER_LABEL) as Gender[]).map((g) => <Chip key={g} label={GENDER_LABEL[g]} on={f.gender === g} onPress={() => setF({ ...f, gender: g })} />)}</View>
            </>
          )}
          <Field label="E-mail" autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={f.email} onChangeText={(email) => setF({ ...f, email })} />
          <Field label="Senha" secureTextEntry value={f.password} onChangeText={(password) => setF({ ...f, password })} />
          {!!error && <Text style={s.error}>{error}</Text>}
          <Btn title={busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : 'Continuar'} disabled={busy} onPress={submit} />
          <Text style={s.link} onPress={() => setMode(mode === 'login' ? 'register' : 'login')}>
            {mode === 'login' ? 'Não tem conta? Cadastre-se' : 'Já tem conta? Entrar'}
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
