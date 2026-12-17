import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, media, canUse, isOn, planFor, PLAN_NAME, type Me, type Profile } from '../api';
import { useCatalog } from '../hooks/useCatalog';
import { useSession } from '../session';
import PhotoManager from '../components/PhotoManager';
import ProfileSheet from '../components/ProfileSheet';
import { upsell } from '../components/Paywall';
import { VerifiedBadge } from '../components/SwipeCard';
import { ProfileFields, draftFrom, detectLocation, type Draft } from '../components/ProfileFields';
import { EmailVerify } from './Auth';
import { SongsEditor } from '../components/Modes';
import NotificationSettings from '../components/Notifications';
import { PromptsEditor, LifestyleEditor, AnthemEditor, VerifyFlow, extrasFrom, type Extras } from '../components/ProfileExtras';

function PassportPicker({ me, setMe, flash }: { me: Me; setMe: (m: Me) => void; flash: (m: string) => void }) {
  const catalog = useCatalog();
  const pp = planFor(catalog, 'passport');
  const [q, setQ] = useState('');
  const [results, setResults] = useState<{ city: string; lat: number; lng: number }[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setResults([]); return; }
    const t = setTimeout(() => api(`/places?q=${encodeURIComponent(q)}`).then(setResults).catch(() => {}), 350);
    return () => clearTimeout(t);
  }, [q]);
  const choose = async (c: { city: string; lat: number; lng: number }) => {
    try { setMe(await api<Me>('/me/passport', { method: 'PUT', body: c })); setQ(''); flash(`✈️ Agora você está em ${c.city}`); }
    catch (e: any) { if (!upsell(e)) flash(e.message); }
  };
  return (
    <div className="field">
      <span>Localização</span>
      <button type="button" className={!me.passport ? 'loc-option on' : 'loc-option'} onClick={async () => setMe(await api<Me>('/me/passport', { method: 'DELETE' }))}>
        📍 Minha localização atual {me.city && <small>{me.city}</small>}
      </button>
      {me.passport && <button type="button" className="loc-option on">✈️ {me.passport.city}</button>}
      {isOn(catalog, 'passport') && <input placeholder={canUse(me, catalog, 'passport') ? '✈️ Passaporte: buscar outra cidade' : `✈️ Passaporte (${PLAN_NAME[pp]}): buscar outra cidade`} value={q}
        onFocus={() => !canUse(me, catalog, 'passport') && upsell({ code: `upgrade_${pp}`, message: 'Com o Passaporte você conversa com gente de qualquer cidade antes de viajar.' })}
        onChange={(e) => setQ(e.target.value)} />}
      {results.map((c) => <button type="button" key={`${c.lat},${c.lng}`} className="loc-option" onClick={() => choose(c)}>{c.city}</button>)}
    </div>
  );
}

export default function ProfilePage() {
  const { me, setMe, logout } = useSession();
  const catalog = useCatalog();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<'edit' | 'settings'>(params.get('tab') === 'settings' ? 'settings' : 'edit');
  const [draft, setDraft] = useState<Draft>(draftFrom(me!));
  const [extras, setExtras] = useState<Extras>(extrasFrom(me!));
  const [prefs, setPrefs] = useState({ minAge: me!.minAge, maxAge: me!.maxAge, maxDistanceKm: me!.maxDistanceKm, discoverable: me!.discoverable });
  const [msg, setMsg] = useState('');
  const [preview, setPreview] = useState(false);
  const [verify, setVerify] = useState(false);
  const [blocked, setBlocked] = useState<Profile[]>([]);
  const [delPwd, setDelPwd] = useState('');
  const [emailEdit, setEmailEdit] = useState(false);
  const [collegeEdit, setCollegeEdit] = useState(false);
  const [instagram, setInstagram] = useState(me?.instagram ?? '');
  const [songs, setSongs] = useState(me?.songs ?? []);

  useEffect(() => { if (tab === 'settings') api<Profile[]>('/blocks').then(setBlocked).catch(() => {}); }, [tab]);
  if (!me) return null;

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2500); };
  const save = async (body: object) => {
    try { setMe(await api<Me>('/me', { method: 'PATCH', body })); flash('Salvo ✓'); }
    catch (e: any) { if (!upsell(e)) flash(e.message); }
  };
  const updateLocation = async () => {
    try { setMe(await api<Me>('/me/location', { method: 'PUT', body: await detectLocation() })); flash('Localização atualizada ✓'); }
    catch (e: any) { flash(e.message); }
  };
  const deleteAccount = async () => {
    if (!confirm('Excluir sua conta para sempre? Fotos, matches e conversas serão apagados.')) return;
    try { await api('/me', { method: 'DELETE', body: me.hasPassword ? { password: delPwd } : { confirm: delPwd } }); await logout(); }
    catch (e: any) { flash(e.message); }
  };
  const portal = async () => {
    try { const { url } = await api('/premium/portal', { body: {} }); window.location.href = url; }
    catch (e: any) { flash(e.message); }
  };
  const filled = [me.bio, me.job, me.prompts.length, Object.keys(me.lifestyle).length, me.interests.length, me.anthem, me.photos.length >= 4, me.verified].filter(Boolean).length;

  return (
    <div className="page">
      <div className="me-head">
        <div className="me-avatar">
          <img src={media(me.photos[0]?.url ?? '')} alt="" />
          <svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="16" /><circle cx="18" cy="18" r="16" style={{ strokeDasharray: `${(filled / 8) * 100} 100` }} /></svg>
        </div>
        <div>
          <h2>{me.name}, {me.age} {me.verified && <VerifiedBadge />}</h2>
          <small className="muted">Perfil {Math.round((filled / 8) * 100)}% completo</small>
          {!me.verified && isOn(catalog, 'verification') && (me.verificationPending
            ? <p className="muted small">🛡️ Verificação em análise</p>
            : <button className="link inline" onClick={() => setVerify(true)}>🛡️ Verificar meu perfil</button>)}
          <button className="link inline" onClick={() => setPreview(true)}>Ver como os outros me veem</button>
        </div>
      </div>

      <div className={`plan-card plan-${me.plan}`} onClick={() => nav('/premium')}>
        <b>{me.plan === 'free' ? 'Sintonia Grátis' : `Sintonia ${PLAN_NAME[me.plan]}`}</b>
        <span>{me.plan === 'free' ? 'Veja quem curtiu você e muito mais →' : me.planUntil ? `Ativo até ${new Date(me.planUntil).toLocaleDateString('pt-BR')}` : 'Ativo'}</span>
        <small>⭐ {me.superlikeCredits} Super Likes extras · ⚡ {me.boostCredits} Boosts</small>
      </div>

      <div className="segmented">
        <button className={tab === 'edit' ? 'on' : ''} onClick={() => setTab('edit')}>Editar perfil</button>
        <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}>Configurações</button>
      </div>

      {tab === 'edit' ? (
        <>
          <h4 className="sec">Fotos <small className="muted">({me.photos.length}/{me.maxPhotos ?? 9})</small></h4>
          <PhotoManager />
          <ProfileFields draft={draft} onChange={setDraft} />
          <PromptsEditor value={extras.prompts} onChange={(prompts) => setExtras({ ...extras, prompts })} />
          <LifestyleEditor value={extras.lifestyle} height={extras.heightCm} onChange={(lifestyle) => setExtras({ ...extras, lifestyle })} onHeight={(heightCm) => setExtras({ ...extras, heightCm })} />
          {isOn(catalog, 'anthem') && <AnthemEditor value={extras.anthem} onChange={(anthem) => setExtras({ ...extras, anthem })} />}
          {isOn(catalog, 'musicMode') && <SongsEditor value={songs} onChange={setSongs} max={catalog?.limits.musicSongsMax ?? 20} />}
          {isOn(catalog, 'instagram') && (
            <label className="field">
              <span>Instagram <small className="muted">(só aparece para quem deu match com você)</small></span>
              <input placeholder="@seuinstagram" value={instagram} maxLength={60} autoCapitalize="none" onChange={(e) => setInstagram(e.target.value)} />
            </label>
          )}
          <button className="btn btn-primary sticky-save" onClick={() => save({
            ...draft, ...extras, prompts: extras.prompts.filter((p) => p.a.trim()),
            ...(isOn(catalog, 'instagram') ? { instagram: instagram.trim() || null } : {}),
            ...(isOn(catalog, 'musicMode') ? { songs } : {}),
          })}>Salvar perfil</button>
        </>
      ) : (
        <div className="form">
          <h4>Conta</h4>
          {me.plan !== 'free' && me.hasSubscription && <button className="btn btn-outline" onClick={portal}>Gerenciar assinatura</button>}
          <Link className="btn btn-gold" to="/premium">{me.plan === 'free' ? 'Conhecer Plus, Gold e Platinum' : 'Ver planos'}</Link>
          {me.phone && <p className="muted small">Celular: {me.phone}</p>}
          <div className="row between">
            <span className="muted small">E-mail: {me.email ? `${me.email}${me.emailVerified ? " ✓ confirmado" : ""}` : "nenhum"}</span>
            <button className="link inline" onClick={() => setEmailEdit(true)}>{me.email ? 'Alterar' : 'Adicionar'}</button>
          </div>

          <h4>Descoberta</h4>
          <PassportPicker me={me} setMe={setMe} flash={flash} />
          <button className="btn btn-outline" onClick={updateLocation}>Atualizar minha localização</button>
          <label>Distância máxima: <b>{prefs.maxDistanceKm} km</b>
            <input type="range" min={1} max={catalog?.limits.maxDistanceKm ?? 160} value={prefs.maxDistanceKm} onChange={(e) => setPrefs({ ...prefs, maxDistanceKm: +e.target.value })} />
          </label>
          <label>Idade: <b>{prefs.minAge} – {prefs.maxAge}{prefs.maxAge === 99 ? '+' : ''}</b>
            <div className="row">
              <input type="range" min={18} max={99} value={prefs.minAge} onChange={(e) => setPrefs({ ...prefs, minAge: Math.min(+e.target.value, prefs.maxAge) })} />
              <input type="range" min={18} max={99} value={prefs.maxAge} onChange={(e) => setPrefs({ ...prefs, maxAge: Math.max(+e.target.value, prefs.minAge) })} />
            </div>
          </label>
          <label className="switch">
            <input type="checkbox" checked={prefs.discoverable} onChange={(e) => setPrefs({ ...prefs, discoverable: e.target.checked })} />
            Aparecer na descoberta
          </label>
          <button className="btn btn-primary" onClick={() => save(prefs)}>Salvar preferências</button>

          <h4>Notificações</h4>
          <NotificationSettings me={me} setMe={setMe} />

          {(isOn(catalog, 'doubleDate') || isOn(catalog, 'astrologyMode') || isOn(catalog, 'collegeMode') || isOn(catalog, 'matchmaker')) && <h4>Modos</h4>}
          {isOn(catalog, 'doubleDate') && <Link className="btn btn-outline" to="/double-date">👯 Double Date: minhas duplas</Link>}
          {isOn(catalog, 'matchmaker') && <Link className="btn btn-outline" to="/matchmaker">💘 Matchmaker: amigos recomendam</Link>}
          {isOn(catalog, 'astrologyMode') && <label className="switch">
            <input type="checkbox" checked={me.astroOn} onChange={(e) => save({ astroOn: e.target.checked })} />
            <span>✨ Modo Astrologia <small className="muted">— mostra seu signo{me.mySign ? ` (${me.mySign.emoji} ${me.mySign.label})` : ''} e a compatibilidade</small></span>
          </label>}
          {isOn(catalog, 'collegeMode') && (me.college ? (
            <div className="row between">
              <span className="muted small">🎓 Modo Universitário: {me.college} ({me.collegeEmail})</span>
              <button className="link inline danger" onClick={async () => { setMe(await api<Me>('/me/college', { method: 'DELETE' })); flash('Faculdade removida'); }}>Remover</button>
            </div>
          ) : <button className="btn btn-outline" onClick={() => setCollegeEdit(true)}>🎓 Confirmar e-mail da faculdade</button>)}

          <h4>Privacidade</h4>
          {isOn(catalog, 'incognito') && <label className="switch">
            <input type="checkbox" checked={me.incognito} onChange={(e) => save({ incognito: e.target.checked })} />
            <span>🕶️ Modo Incógnito <small className="muted">— só quem você curtir vê seu perfil ({PLAN_NAME[planFor(catalog, 'incognito')]})</small></span>
          </label>}
          {isOn(catalog, 'contactsBlock') && <p className="muted small">📵 Bloquear contatos da agenda: disponível no app para celular.</p>}

          <h4>Bloqueados</h4>
          {blocked.length === 0 ? <p className="muted">Ninguém bloqueado.</p> : blocked.map((b) => (
            <div key={b.id} className="row between">
              <span>{b.name}</span>
              <button className="link" onClick={async () => { await api(`/blocks/${b.id}`, { method: 'DELETE' }); setBlocked(blocked.filter((x) => x.id !== b.id)); }}>Desbloquear</button>
            </div>
          ))}

          {me.isAdmin && <><h4>Administração</h4><Link className="btn btn-outline" to="/admin">Painel de moderação</Link></>}

          <h4>Legal</h4>
          <p className="muted small"><Link to="/termos">Termos de Uso</Link> · <Link to="/privacidade">Política de Privacidade</Link></p>
          <button className="btn btn-outline" onClick={logout}>Sair</button>
          <details className="danger-zone">
            <summary>Excluir conta</summary>
            <input type={me.hasPassword ? 'password' : 'text'} placeholder={me.hasPassword ? 'Confirme sua senha' : 'Digite EXCLUIR'} value={delPwd} onChange={(e) => setDelPwd(e.target.value)} />
            <button className="btn btn-danger" disabled={!delPwd} onClick={deleteAccount}>Excluir minha conta</button>
          </details>
        </div>
      )}
      {msg && <div className="toast">{msg}</div>}
      {preview && <ProfileSheet profile={me} onClose={() => setPreview(false)} />}
      {verify && <VerifyFlow onClose={() => setVerify(false)} />}
      {collegeEdit && (
        <div className="sheet-backdrop" onClick={() => setCollegeEdit(false)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <EmailVerify title="E-mail da faculdade" hint="Para o Modo Universitário. Use o e-mail da faculdade (ex.: voce@usp.br). Ele não aparece no perfil — só o nome da faculdade."
              startPath="/me/college/start" verifyPath="/me/college/verify" onDone={(m: Me) => { setMe(m); setCollegeEdit(false); flash('Faculdade confirmada ✓'); }} />
          </div>
        </div>
      )}
      {emailEdit && (
        <div className="sheet-backdrop" onClick={() => setEmailEdit(false)}>
          <div className="dialog" onClick={(e) => e.stopPropagation()}>
            <EmailVerify title="Seu e-mail" hint="Vamos mandar um código para confirmar. É por ele que você entra num aparelho novo."
              startPath="/me/email/start" verifyPath="/me/email/verify" onDone={(m: Me) => { setMe(m); setEmailEdit(false); flash('E-mail confirmado ✓'); }} />
          </div>
        </div>
      )}
    </div>
  );
}
