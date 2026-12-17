import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { emailSuggestion } from '@/lib/emailTypo';
import { Btn } from '@/components/ui';
import { C, s } from '@/lib/theme';

// E-mail → código de 6 dígitos. Usado em "Problemas para entrar?" e no passo "Qual é o seu e-mail?".
export default function EmailVerify({ startPath, verifyPath, onDone, title, hint, login, signup }: {
  startPath: string; verifyPath: string; onDone: (d: any) => void | Promise<void>; title: string; hint: string; login?: boolean; signup?: boolean;
}) {
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  useEffect(() => { if (wait > 0) { const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); } }, [wait]);
  const run = async (fn: () => Promise<void>) => { setError(''); setBusy(true); try { await fn(); } catch (e: any) { setError(e.message); } finally { setBusy(false); } };
  const send = () => run(async () => { await api(startPath, { body: { email: email.trim(), ...(signup ? { signup: true } : {}) } }); setCode(''); setWait(30); setStep('code'); });

  if (step === 'email')
    return (
      <View>
        <Text style={s.h1}>{title}</Text>
        <Text style={s.muted}>{hint}</Text>
        <TextInput style={[s.input, { marginTop: 18 }]} autoCapitalize="none" keyboardType="email-address" autoComplete="email" placeholder="seu@email.com" placeholderTextColor={C.muted} value={email} onChangeText={setEmail} />
        {!!emailSuggestion(email) && (
          <Text style={[s.muted, { marginTop: 8 }]}>Você quis dizer <Text style={{ color: C.g1, fontWeight: '700' }} onPress={() => setEmail(emailSuggestion(email)!)}>{emailSuggestion(email)}</Text>?</Text>
        )}
        {!!error && <Text style={s.error}>{error}</Text>}
        <Btn title={busy ? 'Enviando…' : 'Enviar código'} disabled={busy || !email.includes('@')} onPress={send} />
      </View>
    );
  return (
    <View>
      <Text style={s.h1}>Digite o código</Text>
      <Text style={s.muted}>{login ? `Se houver uma conta com ${email.trim()}, enviamos` : `Enviamos para ${email.trim()}`} um código de 6 dígitos. Confira também o spam. <Text style={{ color: C.g1 }} onPress={() => setStep('email')}>Trocar e-mail</Text></Text>
      <TextInput style={[s.input, { marginTop: 18, fontSize: 28, letterSpacing: 12, textAlign: 'center' }]} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode"
        maxLength={6} placeholder="••••••" placeholderTextColor={C.muted} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} />
      {!!error && <Text style={s.error}>{error}</Text>}
      <Btn title={busy ? 'Confirmando…' : 'Continuar'} disabled={busy || code.length < 6}
        onPress={() => run(async () => { await onDone(await api(verifyPath, { body: { email: email.trim(), code } })); })} />
      <Text style={[s.link, wait > 0 && { color: C.muted }]} onPress={wait > 0 || busy ? undefined : send}>
        {wait > 0 ? `Reenviar código em ${wait}s` : 'Reenviar código'}
      </Text>
    </View>
  );
}
