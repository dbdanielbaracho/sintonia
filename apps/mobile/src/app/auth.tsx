// Entrada no estilo Tinder: Apple (iPhone), Google, Facebook, número de celular — e e-mail como alternativa.
// A conta nasce na hora; o perfil é preenchido no passo a passo (onboarding).
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { SafeAreaView } from 'react-native-safe-area-context';
import * as AppleAuthentication from 'expo-apple-authentication';
import Constants from 'expo-constants';
import { Ionicons } from '@expo/vector-icons';
import { useSession } from '@/lib/session';
import { api, WEB_URL } from '@/lib/api';
import { Btn, Field } from '@/components/ui';
import PhoneVerify from '@/components/PhoneVerify';
import EmailVerify from '@/components/EmailVerify';
import { C, GRAD, s } from '@/lib/theme';

type Mode = 'welcome' | 'phone' | 'email' | 'forgot' | 'trouble';
interface AuthConfig { phone: boolean; google: { clientId: string } | null; apple: boolean; facebook: { appId: string } | null; email: boolean; emailCode: boolean; passwordReset: boolean }
const extra = (Constants.expoConfig?.extra ?? {}) as any;

// Google Sign-In nativo (só em build nativo, não no Expo Go nem na web)
async function googleIdToken(): Promise<string | null> {
  const { GoogleSignin, isSuccessResponse } = await import('@react-native-google-signin/google-signin');
  GoogleSignin.configure({ webClientId: extra.googleWebClientId ?? undefined, iosClientId: extra.googleIosClientId ?? undefined });
  if (Platform.OS === 'android') await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
  const r = await GoogleSignin.signIn();
  return isSuccessResponse(r) ? r.data.idToken : null;
}

// Facebook: no iOS usa o "Limited Login" (token OIDC); no Android, o access token
async function facebookToken(): Promise<{ accessToken?: string; idToken?: string } | null> {
  const { LoginManager, AccessToken, AuthenticationToken } = await import('react-native-fbsdk-next');
  const r = await LoginManager.logInWithPermissions(['public_profile', 'email'], 'limited');
  if (r.isCancelled) return null;
  if (Platform.OS === 'ios') {
    const t = await AuthenticationToken.getAuthenticationTokenIOS();
    return t?.authenticationToken ? { idToken: t.authenticationToken } : null;
  }
  const t = await AccessToken.getCurrentAccessToken();
  return t?.accessToken ? { accessToken: t.accessToken } : null;
}

export default function Auth() {
  const { login, register, acceptSession } = useSession();
  const [mode, setMode] = useState<Mode>('welcome');
  const [tab, setTab] = useState<'login' | 'register'>('login');
  const [cfg, setCfg] = useState<AuthConfig | null>(null);
  const [appleOk, setAppleOk] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const [showPwd, setShowPwd] = useState(false);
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
  const go = (m: Mode) => { setMode(m); setError(''); setInfo(''); };

  const withApple = () => run(async () => {
    const c = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    if (!c.identityToken) throw new Error('A Apple não retornou o login');
    await acceptSession(await api('/auth/apple', { body: { idToken: c.identityToken, name: c.fullName?.givenName ?? null } }));
  });
  const withGoogle = () => run(async () => {
    const idToken = await googleIdToken();
    if (idToken) await acceptSession(await api('/auth/google', { body: { idToken } }));
  });
  const withFacebook = () => run(async () => {
    const t = await facebookToken();
    if (t) await acceptSession(await api('/auth/facebook', { body: t }));
  });
  const submitEmail = () => run(async () => {
    if (mode === 'forgot') {
      await api('/auth/forgot-password', { body: { email: email.trim() } });
      setInfo('Se existir uma conta com esse e-mail, enviamos um link para criar uma nova senha.');
      return;
    }
    if (tab === 'login') await login(email.trim(), password);
    else {
      if (password.length < 8) throw new Error('A senha precisa ter pelo menos 8 caracteres');
      if (password !== password2) throw new Error('As senhas não são iguais. Digite a mesma senha nos dois campos.');
      await register({ email: email.trim(), password });
    }
  });

  const native = Platform.OS !== 'web';
  const showApple = !!cfg?.apple && appleOk;
  const showGoogle = !!cfg?.google && native && !!(extra.googleWebClientId || extra.googleIosClientId);
  const showFacebook = !!cfg?.facebook && native && !!extra.facebookEnabled;
  const legal = (light: boolean) => (
    <Text style={{ color: light ? '#fff' : C.muted, fontSize: 12, textAlign: 'center', marginVertical: 14, lineHeight: 18 }}>
      Ao continuar, você concorda com nossos <Text style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL(`${WEB_URL}/termos`)}>Termos</Text>. Saiba como tratamos seus dados na nossa <Text style={{ textDecorationLine: 'underline' }} onPress={() => Linking.openURL(`${WEB_URL}/privacidade`)}>Política de Privacidade</Text>.
    </Text>
  );
  const pill = (icon: any, label: string, onPress: () => void, bg = '#fff', fg = C.fg) => (
    <Pressable style={[s.btn, { backgroundColor: bg, flexDirection: 'row', gap: 8, borderWidth: bg === 'transparent' ? 2 : 0, borderColor: '#fff' }]} onPress={onPress} disabled={busy}>
      <Ionicons name={icon} size={18} color={fg} /><Text style={[s.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );

  if (mode === 'welcome')
    return (
      <LinearGradient colors={GRAD} style={{ flex: 1, justifyContent: 'flex-end', padding: 28, paddingBottom: 48 }}>
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <Text style={{ fontSize: 72, textAlign: 'center' }}>💞</Text>
          <Text style={{ color: '#fff', fontSize: 46, fontWeight: '900', textAlign: 'center', letterSpacing: -2 }}>sintonia</Text>
        </View>
        {legal(true)}
        {showApple && (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={99} style={{ height: 52, marginTop: 12 }} onPress={withApple}
          />
        )}
        {showGoogle && pill('logo-google', 'Continuar com Google', withGoogle)}
        {showFacebook && pill('logo-facebook', 'Continuar com Facebook', withFacebook, '#1877f2', '#fff')}
        {cfg?.phone && pill('chatbubble-ellipses', 'Continuar com número de celular', () => go('phone'))}
        {cfg?.email && pill('mail', 'E-mail e senha (ambiente de testes)', () => go('email'), 'transparent', '#fff')}
        {!!error && <Text style={{ color: '#fff', backgroundColor: 'rgba(0,0,0,.25)', padding: 8, borderRadius: 10, marginTop: 10 }}>{error}</Text>}
        {cfg?.emailCode && <Text style={{ color: '#fff', textAlign: 'center', textDecorationLine: 'underline', marginTop: 16, fontWeight: '600' }} onPress={() => go('trouble')}>Problemas para entrar?</Text>}
      </LinearGradient>
    );

  return (
    <SafeAreaView style={s.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
          <Text style={[s.link, { textAlign: 'left', paddingHorizontal: 0 }]} onPress={() => go(mode === 'forgot' ? 'email' : 'welcome')}>← Voltar</Text>
          {mode === 'phone' && <PhoneVerify startPath="/auth/phone/start" verifyPath="/auth/phone/verify" onDone={acceptSession} />}
          {mode === 'trouble' && <EmailVerify login startPath="/auth/email/start" verifyPath="/auth/email/verify" onDone={acceptSession}
            title="Entrar com e-mail" hint="Digite o e-mail da sua conta. Vamos mandar um código para você entrar — sem senha." />}
          {(mode === 'email' || mode === 'forgot') && (
            <>
              {mode === 'email' ? (
                <View style={{ flexDirection: 'row', backgroundColor: C.soft, borderRadius: 12, padding: 4 }}>
                  {(['login', 'register'] as const).map((t) => (
                    <Pressable key={t} onPress={() => setTab(t)} style={{ flex: 1, padding: 9, borderRadius: 9, backgroundColor: tab === t ? '#fff' : 'transparent' }}>
                      <Text style={{ textAlign: 'center', fontWeight: '600', color: tab === t ? C.fg : C.muted }}>{t === 'login' ? 'Entrar' : 'Criar conta'}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : <><Text style={s.h1}>Esqueci minha senha</Text><Text style={s.muted}>Enviaremos um link para criar uma nova senha.</Text></>}
              <Field label="E-mail" autoCapitalize="none" keyboardType="email-address" autoComplete="email" value={email} onChangeText={setEmail} />
              {mode === 'email' && <Field label="Senha" secureTextEntry={!showPwd} autoCapitalize="none" autoComplete={tab === 'login' ? 'current-password' : 'new-password'} value={password} onChangeText={setPassword} />}
              {mode === 'email' && tab === 'register' && <Field label="Repita a senha" secureTextEntry={!showPwd} autoCapitalize="none" autoComplete="new-password" value={password2} onChangeText={setPassword2} />}
              {mode === 'email' && tab === 'register' && !!password2 && password !== password2 && <Text style={s.error}>As senhas não são iguais</Text>}
              {mode === 'email' && <Text style={[s.link, { textAlign: 'left', paddingHorizontal: 0 }]} onPress={() => setShowPwd(!showPwd)}>{showPwd ? 'Esconder senha' : 'Mostrar senha'}</Text>}
              {!!error && <Text style={s.error}>{error}</Text>}
              {!!info && <Text style={{ color: '#0b7a52', marginTop: 8 }}>{info}</Text>}
              <Btn title={busy ? 'Aguarde…' : mode === 'forgot' ? 'Enviar link' : tab === 'login' ? 'Entrar' : 'Criar conta'} disabled={busy} onPress={submitEmail} />
              {mode === 'email' && tab === 'login' && cfg?.passwordReset && <Text style={s.link} onPress={() => go('forgot')}>Esqueci minha senha</Text>}
              {mode === 'email' && tab === 'register' && legal(false)}
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
