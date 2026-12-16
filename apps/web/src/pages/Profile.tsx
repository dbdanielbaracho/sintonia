import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, media, type Me, type Profile } from '../api';
import { useSession } from '../session';
import PhotoManager from '../components/PhotoManager';
import ProfileSheet from '../components/ProfileSheet';
import { ProfileFields, draftFrom, detectLocation, type Draft } from '../components/ProfileFields';

export default function ProfilePage() {
  const { me, setMe, logout } = useSession();
  const [tab, setTab] = useState<'edit' | 'settings'>('edit');
  const [draft, setDraft] = useState<Draft>(draftFrom(me!));
  const [prefs, setPrefs] = useState({ minAge: me!.minAge, maxAge: me!.maxAge, maxDistanceKm: me!.maxDistanceKm, discoverable: me!.discoverable });
  const [msg, setMsg] = useState('');
  const [preview, setPreview] = useState(false);
  const [blocked, setBlocked] = useState<Profile[]>([]);
  const [delPwd, setDelPwd] = useState('');

  useEffect(() => { if (tab === 'settings') api<Profile[]>('/blocks').then(setBlocked).catch(() => {}); }, [tab]);
  if (!me) return null;

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(''), 2500); };
  const save = async (body: object) => {
    try { setMe(await api<Me>('/me', { method: 'PATCH', body })); flash('Salvo ✓'); }
    catch (e: any) { flash(e.message); }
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

  return (
    <div className="page">
      <div className="me-head">
        <img src={media(me.photos[0]?.url ?? '')} alt="" />
        <div>
          <h2>{me.name}, {me.age}</h2>
          {me.isPremium && <span className="tag gold">Premium até {new Date(me.premiumUntil!).toLocaleDateString('pt-BR')}</span>}
          <button className="link" onClick={() => setPreview(true)}>Ver como os outros me veem</button>
        </div>
      </div>
      <div className="segmented">
        <button className={tab === 'edit' ? 'on' : ''} onClick={() => setTab('edit')}>Editar perfil</button>
        <button className={tab === 'settings' ? 'on' : ''} onClick={() => setTab('settings')}>Configurações</button>
      </div>

      {tab === 'edit' ? (
        <>
          <PhotoManager />
          <ProfileFields draft={draft} onChange={setDraft} />
          <button className="btn btn-primary sticky-save" onClick={() => save(draft)}>Salvar perfil</button>
        </>
      ) : (
        <div className="form">
          <h4>Descoberta</h4>
          <label>Distância máxima: <b>{prefs.maxDistanceKm} km</b>
            <input type="range" min={1} max={300} value={prefs.maxDistanceKm} onChange={(e) => setPrefs({ ...prefs, maxDistanceKm: +e.target.value })} />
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
          <button className="btn btn-outline" onClick={updateLocation}>Atualizar minha localização {me.city && `(${me.city})`}</button>

          <h4>Assinatura</h4>
          <Link className="btn btn-gold" to="/premium">{me.isPremium ? 'Gerenciar Premium' : 'Conhecer o Premium'}</Link>

          <h4>Bloqueados</h4>
          {blocked.length === 0 ? <p className="muted">Ninguém bloqueado.</p> : blocked.map((b) => (
            <div key={b.id} className="row between">
              <span>{b.name}</span>
              <button className="link" onClick={async () => { await api(`/blocks/${b.id}`, { method: 'DELETE' }); setBlocked(blocked.filter((x) => x.id !== b.id)); }}>Desbloquear</button>
            </div>
          ))}

          {me.isAdmin && <><h4>Administração</h4><Link className="btn btn-outline" to="/admin">Painel de moderação</Link></>}

          <h4>Conta</h4>
          <p className="muted">{me.email}</p>
          <button className="btn btn-outline" onClick={logout}>Sair</button>
          <p className="muted small"><Link to="/termos">Termos de Uso</Link> · <Link to="/privacidade">Política de Privacidade</Link></p>
          <details className="danger-zone">
            <summary>Excluir conta</summary>
            <input type={me.hasPassword ? 'password' : 'text'} placeholder={me.hasPassword ? 'Confirme sua senha' : 'Digite EXCLUIR'} value={delPwd} onChange={(e) => setDelPwd(e.target.value)} />
            <button className="btn btn-danger" disabled={!delPwd} onClick={deleteAccount}>Excluir minha conta</button>
          </details>
        </div>
      )}
      {msg && <div className="toast">{msg}</div>}
      {preview && <ProfileSheet profile={me} onClose={() => setPreview(false)} />}
    </div>
  );
}
