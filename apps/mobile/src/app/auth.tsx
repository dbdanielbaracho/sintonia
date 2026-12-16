import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as AppleAuthentication from 'expo-apple-authentication';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/lib/session';
import { api, GENDER_LABEL, WEB_URL, type Gender } from '@/lib/api';
import { Btn, Chip, Field } from '@/components/ui';
import { C, GRAD, s } from '@/lib/theme';

type Mode = 'welcome' | 'login' | 'register' | 'forgot' | 'social';
interface AuthConfig { google: { clientId: string } | null; apple: boolean; facebook: { appId: string } | null; passwordReset: boolean }

const extra = (Constants.expoConfig?.extra ?? {}) as any;

// O Google Sign-In nativo só existe em builds nativos (não no Expo Go nem na web).
async function googleIdToken(): Promise<string | null> {
  const mod = await import('@react-native-google-signin/google-signin');
  const { GoogleSignin, isSuccessResponse } = mod;
  GoogleSignin.configure({ webClientId: extra.googleWebClientId ?? undefined, iosClientId: extra.googleIosClientId ?? undefined });
  if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const r = await GoogleSignin.signIn();
  return isSuccessResponse(r) ? r.data.idToken : null;
}

// Facebook: no iOS usa o "Limited Login" (token OIDC); no Android, o access token.
async function facebookToken(): Promise<{ token: string; kind: 'access' | 'id' } | null> {
  const { LoginManager, AccessToken, AuthenticationToken } = await import('react-native-fbsdk-next');
  const r = await LoginManager.logInWithPermissions(['public_profile', 'email'], 'limited');
  if (r.isCancelled) return null;
  if (Platform.OS === 'ios') {
    const t = await AuthenticationToken.getAuthenticationTokenIOS();
    return t?.authenticationToken ? { token: t.authenticationToken, kind: 'id' } : null;
  }
  const t = await AccessToken.getCurrentAccessToken();
  return t?.accessToken ? { token: t.accessToken, kind: 'access' } : null;
}

export default function Auth() {
  const { login, register, social, completeSocial } = useSession();
  const [mode, setMode] = useState<Mode>('welcome');
  const [cfg, setCfg] = useState<AuthConfig | null>(null);
  const [appleOk, setAppleOk] = useState(false);
  const [f, setF] = useState({ email: '', password: '', name: '', birthdate: '', gender: '' as Gender | '', terms: false });
  const [signupToken, setSignupToken] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<AuthConfig>('/auth/config').then(setCfg).catch(() => {});
    if (Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setAppleOk).catch(() => {});
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setError(''); setInfo(''); setBusy(true);
    try { await fn(); } catch (e: any) { if (e?.code !== 'ERR_REQUEST_CANCELED') setError(e.message ?? 'Algo deu errado'); } finally { setBusy(false); }
  };

  const afterSocial = (r: Awaited<ReturnType<typeof social>>) => {
    if (r) { setSignupToken(r.signupToken); setF((x) => ({ ...x, name: r.suggestedName ?? x.name })); setMode('social'); }
  };

  const withApple = () => run(async () => {
    const c = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    if (!c.identityToken) throw new Error('A Apple não retornou o login');
    afterSocial(await social('apple', c.identityToken, c.fullName?.givenName ?? null));
  });

  const withGoogle = () => run(async () => {
    const token = await googleIdToken();
    if (token) afterSocial(await social('google', token));
  });

  const withFacebook = () => run(async () => {
    const t = await facebookToken();
    if (t) afterSocial(await social('facebook', t.token, null, t.kind));
  });

  const toIso = (v: string) => {
    const m = v.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!m) throw new Error('Data de nascimento no formato DD/MM/AAAA');
    return `${m[3]}-${m[2]}-${m[1]}`;
  };
  const maskDate = (v: string) => { const d = v.replace(/\D/g, '').slice(0, 8); return [d.slice(0, 2), d.slice(2, 4), d.slice(4)].filter(Boolean).join('/'); };

  const submit = () => run(async () => {
    if (mode === 'login') return login(f.email.trim(), f.password);
    if (mode === 'forgot') {
      await api('/auth/forgot-password', { body: { email: f.email.trim() } });
      setInfo('Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha.');
      return;
    }
    if (!f.gender) throw new Error('Escolha seu gênero');
    if (!f.terms) throw new Error('Aceite os Termos de Uso e a Política de Privacidade para continuar');
    const base = { name: f.name, birthdate: toIso(f.birthdate), gender: f.gender, acceptTerms: true };
    if (mode === 'social') return completeSocial({ ...base, signupToken });
    await register({ ...base, email: f.email.trim(), password: f.password });
  });

  const showGoogle = !!cfg?.google && Platform.OS !== 'web' && !!(extra.googleWebClientId || extra.googleIosClientId);
  const showApple = !!cfg?.apple && appleOk;
  const showFacebook = !!cfg?.facebook && Platform.OS !== 'web' && !!extra.facebookEnabled;

  if (mode === 'welcome')
    return (
      <LinearGradient colors={GRAD} style={{ flex: 1, justifyContent: 'center', padding: 28 }}>
        <Text style={{ fontSize: 72, textAlign: 'center' }}>💞</Text>
        <Text style={{ color: '#fff', fontSize: 46, fontWeight: '900', textAlign: 'center', letterSpacing: -2 }}>sintonia</Text>
        <Text style={{ color: '#fff', fontSize: 16, textAlign: 'center', marginBottom: 30 }}>Deslize, dê match e converse com pessoas perto de você.</Text>
        {showApple && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={99}
            style={{ height: 52, marginTop: 12 }}
            onPress={withApple}
          />
        )}
        {showGoogle && (
          <Pressable style={[s.btn, { backgroundColor: '#fff', flexDirection: 'row', gap: 8 }]} onPress={withGoogle} disabled={busy}>
            <Ionicons name="logo-google" size={18} color={C.fg} /><Text style={[s.btnText, { color: C.fg }]}>Continuar com Google</Text>
          </Pressable>
        )}
        {showFacebook && (
          <Pressable style={[s.btn, { backgroundColor: '#1877f2', flexDirection: 'row', gap: 8 }]} onPress={withFacebook} disabled={busy}>
            <Ionicons name="logo-facebook" size={18} color="#fff" /><Text style={s.btnText}>Continuar com Facebook</Text>
          </Pressable>
        )}
        <Pressable style={[s.btn, { backgroundColor: '#fff' }]} onPress={() => setMode('register')}><Text style={[s.btnText, { color: C.g2 }]}>Criar conta com e-mail</Text></Pressable>
        <Pressable style={[s.btn, { borderWidth: 2, borderColor: '#fff' }]} onPress={() => setMode('login')}><Text style={s.btnText}>Já tenho conta</Text></Pressable>
        {!!error && <Text style={{ color: '#fff', backgroundColor: 'rgba(0,0,0,.25)', padding: 8, borderRadius: 10, marginTop: 10 }}>{error}</Text>}
        <Text style={{ color: '#fff', opacity: 0.9, fontSize: 12, textAlign: 'center', marginTop: 18 }}>
          Somente maiores de 18 anos.{'\n'}
          <Text style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL(`${WEB_URL}/termos`)}>Termos de Uso</Text> · <Text style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL(`${WEB_URL}/privacidade`)}>Privacidade</Text>
        </Text>
      </LinearGradient>
    );

  const title = { login: 'Entrar', register: 'Criar conta', forgot: 'Esqueci minha senha', social: 'Complete seu cadastro' }[mode];

  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
          <Text style={[s.link, { textAlign: 'left', paddingHorizontal: 0 }]} onPress={() => { setMode('welcome'); setError(''); setInfo(''); }}>← Voltar</Text>
          <Text style={s.h1}>{title}</Text>
          {mode === 'forgot' && <Text style={s.muted}>Digite o e-mail da sua conta e enviaremos um link para criar uma nova senha.</Text>}
          {mode === 'social' && <Text style={s.muted}>Falta pouco! Só precisamos de mais alguns dados.</Text>}
          {(mode === 'register' || mode === 'social') && (
            <>
              <Field label="Primeiro nome" value={f.name} maxLength={40} onChangeText={(name) => setF({ ...f, name })} />
              <Field label="Data de nascimento" placeholder="DD/MM/AAAA" keyboardType="number-pad" value={f.birthdate} onChangeText={(v) => setF({ ...f, birthdate: maskDate(v) })} />
              <Text style={s.label}>Eu sou</Text>
              <View style={s.chips}>{(Object.keys(GENDER_LABEL) as Gender[]).map((g) => <Chip key={g} label={GENDER_LABEL[g]} on={f.gender === g} onPress={() => setF({ ...f, gender: g })} />)}</View>
            </>
          )}
          {mode !== 'social' && <Field label="E-mail" autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={f.email} onChangeText={(email) => setF({ ...f, email })} />}
          {(mode === 'login' || mode === 'register') && <Field label="Senha" secureTextEntry value={f.password} onChangeText={(password) => setF({ ...f, password })} />}
          {(mode === 'register' || mode === 'social') && (
            <View style={[s.row, { marginTop: 16, alignItems: 'flex-start' }]}>
              <Switch value={f.terms} onValueChange={(terms) => setF({ ...f, terms })} trackColor={{ true: C.g2 }} />
              <Text style={{ flex: 1, fontSize: 13 }}>
                Tenho 18 anos ou mais e aceito os <Text style={{ color: C.g1, textDecorationLine: 'underline' }} onPress={() => Linking.openURL(`${WEB_URL}/termos`)}>Termos de Uso</Text> e a <Text style={{ color: C.g1, textDecorationLine: 'underline' }} onPress={() => Linking.openURL(`${WEB_URL}/privacidade`)}>Política de Privacidade</Text>.
              </Text>
            </View>
          )}
          {!!error && <Text style={s.error}>{error}</Text>}
          {!!info && <Text style={{ color: '#0b7a52', marginTop: 8 }}>{info}</Text>}
          <Btn title={busy ? 'Aguarde…' : mode === 'login' ? 'Entrar' : mode === 'forgot' ? 'Enviar link' : 'Continuar'} disabled={busy} onPress={submit} />
          {mode === 'login' && cfg?.passwordReset && <Text style={s.link} onPress={() => setMode('forgot')}>Esqueci minha senha</Text>}
          {(mode === 'login' || mode === 'register') && (
            <Text style={s.link} onPress={() => setMode(mode === 'login' ? 'register' : 'login')}>
              {mode === 'login' ? 'Não tem conta? Cadastre-se' : 'Já tem conta? Entrar'}
            </Text>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
