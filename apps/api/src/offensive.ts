// "Tem certeza?" (Are You Sure?) e "Isso te incomodou?" (Does This Bother You?), como no Tinder.
// Detecta mensagem com xingamento, assédio sexual, ameaça ou preconceito em português.
// A pessoa ainda pode enviar; quem recebe ganha um atalho para denunciar.

// Remove acentos, troca números/símbolos usados para disfarçar letras e junta letras repetidas.
export function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[@4]/g, 'a').replace(/3/g, 'e').replace(/[1!|]/g, 'i').replace(/0/g, 'o').replace(/[5$]/g, 's').replace(/7/g, 't')
    .replace(/[*_.\-]+/g, '')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/\s+/g, ' ')
    .trim();
}

// Termos e expressões (já normalizados). Palavras soltas são comparadas como palavra inteira;
// expressões com espaço, como trecho do texto.
const WORDS = [
  // xingamentos e ofensas pessoais
  'vadia', 'vagabunda', 'vagabundo', 'piranha', 'puta', 'putinha', 'prostituta', 'arrombada', 'arrombado', 'cuzao', 'cuzona',
  'babaca', 'otaria', 'otario', 'imbecil', 'idiota', 'retardada', 'retardado', 'mongoloide', 'escrota', 'escroto', 'nojenta', 'nojento',
  'baranga', 'canhao', 'bucho', 'tribufu', 'baleia', 'feiosa', 'desgracada', 'desgracado', 'corna', 'corno',
  'fdp', 'vsf', 'vtnc', 'tnc', 'pnc', 
  // preconceito (ofensa contra grupo)
  'viado', 'veado', 'bicha', 'bichinha', 'sapatao', 'traveco', 'macaco', 'macaca', 'crioulo', 'crioula', 'neguinho', 'favelado', 'favelada',
  // conteúdo sexual explícito / assédio
  'buceta', 'boceta', 'xoxota', 'xereca', 'xota', 'piroca', 'pica', 'caceta', 'pau', 'boquete', 'punheta', 'siririca',
  'gozar', 'gozada', 'foder', 'fuder', 'transar', 'nude', 'nudes', 'peitos', 'bunda', 'rabuda', 'rabo', 'tesuda', 'safada', 'safadinha',
];
const PHRASES = [
  'filho da puta', 'filha da puta', 'vai se foder', 'vai se fuder', 'vai tomar no cu', 'toma no cu', 'tomar no cu', 'vai a merda',
  'cala a boca', 'cala boca', 'some daqui', 'ninguem te quer', 'ninguem vai te querer', 'sua feia', 'seu feio', 'sua burra', 'seu burro', 'sua gorda', 'seu gordo', 'sua idiota', 'seu lixo', 'sua lixo',
  'manda nude', 'manda foto pelada', 'manda foto sem roupa', 'foto pelada', 'sem roupa', 'quero te comer', 'vou te comer', 'te comer',
  'me chupa', 'chupa meu', 'chupar seu', 'senta aqui', 'senta no meu', 'sentar no meu', 'quanto voce cobra', 'quanto cobra o programa',
  'vou te matar', 'te matar', 'vou te pegar', 'sei onde voce mora', 'vou te achar', 'se mata', 'se matar', 'morre',
];
// Também compara com as letras repetidas reduzidas a uma ("safadaaa" → "safada", "arrombada" → "arombada").
const single = (s: string) => s.replace(/(.)\1+/g, '$1');
const ALL_WORDS = [...new Set([...WORDS, ...WORDS.map(single)])];
const ALL_PHRASES = [...new Set([...PHRASES, ...PHRASES.map(single)])];
const wordRe = new RegExp(`(^|[^a-z])(${ALL_WORDS.join('|')})([^a-z]|$)`);

export function isOffensive(text: string | null | undefined) {
  if (!text) return false;
  const t = normalize(text);
  if (!t) return false;
  for (const v of [t, single(t)]) {
    if (wordRe.test(v)) return true;
    const spaced = ` ${v.replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ')} `;
    if (ALL_PHRASES.some((p) => spaced.includes(` ${p} `))) return true;
  }
  return false;
}
