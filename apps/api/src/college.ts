// Modo Universitário: só entra quem confirma um e-mail da faculdade (como o College Mode do Tinder,
// que usa o e-mail .edu). No Brasil, aceita *.edu.br, *.edu, universidades públicas e privadas conhecidas
// e os domínios extras cadastrados no painel admin.
import { cfg } from './settings.js';

const WEBMAIL = new Set(['gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.com.br', 'outlook.com', 'outlook.com.br', 'live.com', 'msn.com',
  'yahoo.com', 'yahoo.com.br', 'icloud.com', 'me.com', 'uol.com.br', 'bol.com.br', 'terra.com.br', 'ig.com.br', 'globo.com', 'protonmail.com', 'proton.me', 'aol.com']);

// Universidades com domínio próprio fora do .edu.br (o nome que aparece no perfil vem do domínio).
const KNOWN = /^(usp|unicamp|unesp|unifesp|unb|uerj|uff|ufrj|ufmg|ufsc|ufrgs|ufpr|ufpe|ufba|ufc|ufpa|ufam|ufg|ufu|ufscar|ufjf|ufv|ufla|ufop|ufes|ufal|ufpb|ufrn|ufpi|ufma|ufs|ufms|ufmt|ufro|ufac|ufrr|unifap|uft|unir|ufabc|ufcg|ufersa|ufpel|ufsm|furg|unipampa|uffs|utfpr|udesc|uel|uem|uepg|unioeste|unicentro|uenp|unirio|ufrrj|cefet-?[a-z]*|puc[a-z-]*|mackenzie|fgv|insper|espm|faap|fei|ibmec|unisinos|unisul|unifor|unip|uninove|anhembi|fmu|senac|sp\.senac|inatel|ita|ime)$/;

export function collegeDomain(email: string): string | null {
  const domain = email.trim().toLowerCase().split('@')[1] ?? '';
  if (!domain || WEBMAIL.has(domain)) return null;
  if (cfg().college.extraDomains.some((d) => domain === d || domain.endsWith(`.${d}`))) return domain;
  if (domain.endsWith('.edu') || domain.endsWith('.edu.br')) return domain;
  const parts = domain.split('.');
  // aluno.ufmg.br, usp.br, ime.usp.br … → a parte antes de ".br" precisa ser uma universidade conhecida
  if (parts.at(-1) === 'br' && parts.length >= 2 && KNOWN.test(parts.at(-2)!)) return domain;
  return null;
}

// Agrupa e-mails da mesma universidade: dac.unicamp.br e unicamp.br → unicamp.br
export function collegeKey(domain: string) {
  const parts = domain.split('.');
  if (domain.endsWith('.edu.br')) return parts.slice(-3).join('.');
  if (domain.endsWith('.br') || domain.endsWith('.edu')) return parts.slice(-2).join('.');
  return domain;
}

export function collegeName(domain: string) {
  const key = collegeKey(domain);
  return key.split('.')[0].toUpperCase();
}
