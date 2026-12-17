// Compartilhar um link: menu nativo do celular quando existe; senão, copia o link.
export async function shareLink(url: string, text: string, title = 'Sintonia'): Promise<'shared' | 'copied' | 'cancel'> {
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); return 'shared'; }
    catch (e: any) { if (e?.name === 'AbortError') return 'cancel'; }
  }
  try { await navigator.clipboard.writeText(url); return 'copied'; }
  catch { window.prompt('Copie o link:', url); return 'copied'; }
}
export const whatsappLink = (text: string, url: string) => `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;

export const fmtDay = (d: Date) => d.toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
export const fmtTime = (d: Date) => d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
