import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { api } from '@/lib/api';
import { Btn } from '@/components/ui';
import { C, s } from '@/lib/theme';

const DDIS = ['+55', '+351', '+1', '+54', '+34'];
const toE164 = (raw: string, ddi: string) => (raw.trim().startsWith('+') ? `+${raw.replace(/\D/g, '')}` : `${ddi}${raw.replace(/\D/g, '')}`);

// Número de celular → código por SMS. Usado na entrada e no passo "Confirme seu celular".
export default function PhoneVerify({ startPath, verifyPath, onDone, title }: { startPath: string; verifyPath: string; onDone: (d: any) => void | Promise<void>; title?: string }) {
  const [step, setStep] = useState<'number' | 'code'>('number');
  const [ddi, setDdi] = useState('+55');
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  useEffect(() => { if (wait > 0) { const t = setTimeout(() => setWait(wait - 1), 1000); return () => clearTimeout(t); } }, [wait]);
  const full = toE164(phone, ddi);
  const run = async (fn: () => Promise<void>) => { setError(''); setBusy(true); try { await fn(); } catch (e: any) { setError(e.message); } finally { setBusy(false); } };
  const send = () => run(async () => { await api(startPath, { body: { phone: full } }); setCode(''); setWait(30); setStep('code'); });

  if (step === 'number')
    return (
      <View>
        <Text style={s.h1}>{title ?? 'Qual é o seu número?'}</Text>
        <Text style={s.muted}>Vamos enviar um código por SMS para confirmar que é você. Seu número não aparece no perfil.</Text>
        <View style={[s.row, { marginTop: 18 }]}>
          <Pressable style={[s.input, { paddingHorizontal: 10 }]} onPress={() => setDdi(DDIS[(DDIS.indexOf(ddi) + 1) % DDIS.length])}>
            <Text style={{ fontSize: 16 }}>{ddi} ▾</Text>
          </Pressable>
          <TextInput style={[s.input, { flex: 1 }]} keyboardType="phone-pad" autoComplete="tel" placeholder="11 99999-8888" placeholderTextColor={C.muted} value={phone} onChangeText={setPhone} />
        </View>
        {!!error && <Text style={s.error}>{error}</Text>}
        <Btn title={busy ? 'Enviando…' : 'Continuar'} disabled={busy || phone.replace(/\D/g, '').length < 8} onPress={send} />
      </View>
    );
  return (
    <View>
      <Text style={s.h1}>Digite o código</Text>
      <Text style={s.muted}>Enviamos um código para {full}. <Text style={{ color: C.g1 }} onPress={() => setStep('number')}>Trocar número</Text></Text>
      <TextInput style={[s.input, { marginTop: 18, fontSize: 28, letterSpacing: 12, textAlign: 'center' }]} keyboardType="number-pad" autoComplete="sms-otp" textContentType="oneTimeCode"
        maxLength={6} placeholder="••••••" placeholderTextColor={C.muted} value={code} onChangeText={(v) => setCode(v.replace(/\D/g, ''))} />
      {!!error && <Text style={s.error}>{error}</Text>}
      <Btn title={busy ? 'Confirmando…' : 'Continuar'} disabled={busy || code.length < 4}
        onPress={() => run(async () => { await onDone(await api(verifyPath, { body: { phone: full, code } })); })} />
      <Text style={[s.link, wait > 0 && { color: C.muted }]} onPress={wait > 0 || busy ? undefined : send}>
        {wait > 0 ? `Reenviar código em ${wait}s` : 'Reenviar código'}
      </Text>
    </View>
  );
}
