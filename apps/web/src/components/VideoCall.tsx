// Videochamada entre matches (como o "Face to Face" do Tinder): WebRTC direto entre os dois navegadores,
// com o servidor só repassando a sinalização. Montado uma vez no app; qualquer tela inicia com startCall().
import { useEffect, useRef, useState } from 'react';
import { api, media, type Profile } from '../api';
import { useSession } from '../session';
import { Icon } from './Icon';

type State = 'idle' | 'calling' | 'ringing' | 'connecting' | 'live';
interface Peer { matchId: string; name: string; photo?: string }

export function startCall(matchId: string, user: Pick<Profile, 'name' | 'photos'>) {
  window.dispatchEvent(new CustomEvent('call:start', { detail: { matchId, name: user.name, photo: user.photos[0]?.url } }));
}

export default function VideoCall() {
  const { socket } = useSession();
  const [state, setState] = useState<State>('idle');
  const [peer, setPeer] = useState<Peer | null>(null);
  const [muted, setMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [error, setError] = useState('');
  const pc = useRef<RTCPeerConnection | null>(null);
  const local = useRef<MediaStream | null>(null);
  const localVideo = useRef<HTMLVideoElement>(null);
  const remoteVideo = useRef<HTMLVideoElement>(null);
  const pending = useRef<any[]>([]);
  const ring = useRef<number | undefined>(undefined);

  const cleanup = () => {
    window.clearTimeout(ring.current);
    pc.current?.close(); pc.current = null;
    local.current?.getTracks().forEach((t) => t.stop()); local.current = null;
    pending.current = [];
    setState('idle'); setPeer(null); setMuted(false); setCamOff(false);
  };

  const prepare = async (matchId: string) => {
    const { iceServers } = await api<{ iceServers: RTCIceServer[] }>('/rtc-config');
    const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: true });
    local.current = stream;
    if (localVideo.current) localVideo.current.srcObject = stream;
    const conn = new RTCPeerConnection({ iceServers });
    stream.getTracks().forEach((t) => conn.addTrack(t, stream));
    conn.onicecandidate = (e) => e.candidate && socket?.emit('call:signal', { matchId, candidate: e.candidate });
    conn.ontrack = (e) => { if (remoteVideo.current) remoteVideo.current.srcObject = e.streams[0]; setState('live'); };
    conn.onconnectionstatechange = () => { if (['failed', 'disconnected', 'closed'].includes(conn.connectionState)) { setError('A chamada caiu.'); cleanup(); } };
    pc.current = conn;
    for (const s of pending.current) await handleSignal(s);
    pending.current = [];
    return conn;
  };

  const handleSignal = async (p: any) => {
    const conn = pc.current;
    if (!conn) { pending.current.push(p); return; }
    if (p.sdp) {
      await conn.setRemoteDescription(p.sdp);
      if (p.sdp.type === 'offer') {
        const answer = await conn.createAnswer();
        await conn.setLocalDescription(answer);
        socket?.emit('call:signal', { matchId: p.matchId, sdp: conn.localDescription });
      }
    } else if (p.candidate) {
      try { await conn.addIceCandidate(p.candidate); } catch { /* candidato antigo */ }
    }
  };

  useEffect(() => {
    const onStart = async (e: Event) => {
      const d = (e as CustomEvent<Peer>).detail;
      if (state !== 'idle') return;
      setError(''); setPeer(d); setState('calling');
      try {
        await prepare(d.matchId);
        socket?.emit('call:invite', { matchId: d.matchId, video: true });
        ring.current = window.setTimeout(() => { socket?.emit('call:end', { matchId: d.matchId }); setError('Ninguém atendeu.'); cleanup(); }, 45000);
      } catch { setError('Permita o acesso à câmera e ao microfone.'); cleanup(); }
    };
    window.addEventListener('call:start', onStart);
    return () => window.removeEventListener('call:start', onStart);
  });

  useEffect(() => {
    if (!socket) return;
    const onInvite = (p: any) => {
      if (state !== 'idle') { socket.emit('call:reject', { matchId: p.matchId, busy: true }); return; }
      setError(''); setPeer({ matchId: p.matchId, name: p.fromName ?? 'Seu match' }); setState('ringing');
      api(`/matches/${p.matchId}/messages`).then((d) => setPeer((x) => x && { ...x, photo: d.user.photos[0]?.url })).catch(() => {});
    };
    const onAccept = async (p: any) => {
      if (!pc.current || p.matchId !== peer?.matchId) return;
      window.clearTimeout(ring.current);
      setState('connecting');
      const offer = await pc.current.createOffer();
      await pc.current.setLocalDescription(offer);
      socket.emit('call:signal', { matchId: p.matchId, sdp: pc.current.localDescription });
    };
    const onReject = (p: any) => { if (p.matchId === peer?.matchId) { setError(p.app ? 'Está atendendo pelo navegador — a chamada vai chegar em instantes.' : p.busy ? 'Está em outra chamada.' : 'Chamada recusada.'); cleanup(); } };
    const onEnd = (p: any) => { if (p.matchId === peer?.matchId) cleanup(); };
    const onSignal = (p: any) => { if (p.matchId === peer?.matchId) handleSignal(p); };
    socket.on('call:invite', onInvite); socket.on('call:accept', onAccept); socket.on('call:reject', onReject);
    socket.on('call:end', onEnd); socket.on('call:signal', onSignal);
    return () => {
      socket.off('call:invite', onInvite); socket.off('call:accept', onAccept); socket.off('call:reject', onReject);
      socket.off('call:end', onEnd); socket.off('call:signal', onSignal);
    };
  });

  const accept = async () => {
    if (!peer) return;
    setState('connecting');
    try { await prepare(peer.matchId); socket?.emit('call:accept', { matchId: peer.matchId }); }
    catch { setError('Permita o acesso à câmera e ao microfone.'); socket?.emit('call:reject', { matchId: peer.matchId }); cleanup(); }
  };
  const reject = () => { if (peer) socket?.emit('call:reject', { matchId: peer.matchId }); cleanup(); };
  const hangup = () => { if (peer) socket?.emit('call:end', { matchId: peer.matchId }); cleanup(); };
  const toggleMic = () => { local.current?.getAudioTracks().forEach((t) => (t.enabled = muted)); setMuted(!muted); };
  const toggleCam = () => { local.current?.getVideoTracks().forEach((t) => (t.enabled = camOff)); setCamOff(!camOff); };

  if (state === 'idle') return error ? <div className="toast" onClick={() => setError('')}>{error}</div> : null;

  return (
    <div className="call">
      <video ref={remoteVideo} className="call-remote" autoPlay playsInline />
      <video ref={localVideo} className="call-local" autoPlay playsInline muted />
      {state !== 'live' && (
        <div className="call-wait">
          {peer?.photo && <img src={media(peer.photo)} alt="" />}
          <h2>{peer?.name}</h2>
          <p>{state === 'calling' ? 'Chamando…' : state === 'ringing' ? 'quer fazer uma videochamada' : 'Conectando…'}</p>
        </div>
      )}
      <div className="call-actions">
        {state === 'ringing' ? (
          <>
            <button className="call-btn end" onClick={reject} aria-label="Recusar"><Icon name="x" size={28} /></button>
            <button className="call-btn ok" onClick={accept} aria-label="Atender">📹</button>
          </>
        ) : (
          <>
            <button className={muted ? 'call-btn off' : 'call-btn'} onClick={toggleMic} aria-label="Microfone">{muted ? '🔇' : '🎙️'}</button>
            <button className="call-btn end" onClick={hangup} aria-label="Desligar"><Icon name="x" size={28} /></button>
            <button className={camOff ? 'call-btn off' : 'call-btn'} onClick={toggleCam} aria-label="Câmera">{camOff ? '🚫' : '📷'}</button>
          </>
        )}
      </div>
    </div>
  );
}
