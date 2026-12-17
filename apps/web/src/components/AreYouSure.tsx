// "Tem certeza?" (antes de enviar uma mensagem ofensiva) e "Isso te incomodou?" (para quem recebe), como no Tinder.
export function AreYouSureDialog({ text, onEdit, onSend }: { text: string; onEdit: () => void; onSend: () => void }) {
  return (
    <div className="sheet-backdrop" onClick={onEdit}>
      <div className="dialog" onClick={(e) => e.stopPropagation()}>
        <div className="big-emoji">🤔</div>
        <h3>Tem certeza?</h3>
        <p className="muted">Sua mensagem pode ser ofensiva para a outra pessoa. Que tal reescrever? Mensagens desrespeitosas podem levar ao bloqueio da sua conta.</p>
        <blockquote className="ays-quote">“{text}”</blockquote>
        <button className="btn btn-primary" onClick={onEdit}>Editar mensagem</button>
        <button className="link" onClick={onSend}>Enviar mesmo assim</button>
      </div>
    </div>
  );
}

export function BotherYou({ onReport }: { onReport: () => void }) {
  return (
    <div className="bother">
      <span>Isso te incomodou?</span>
      <button className="link inline danger" onClick={onReport}>Denunciar</button>
    </div>
  );
}
