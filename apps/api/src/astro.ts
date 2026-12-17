// Modo Astrologia: signo solar pela data de nascimento e compatibilidade pelos elementos (como os apps de astrologia fazem).
export const SIGNS = [
  { id: 'capricornio', label: 'Capricórnio', emoji: '♑', element: 'terra', from: [12, 22] },
  { id: 'aquario', label: 'Aquário', emoji: '♒', element: 'ar', from: [1, 20] },
  { id: 'peixes', label: 'Peixes', emoji: '♓', element: 'agua', from: [2, 19] },
  { id: 'aries', label: 'Áries', emoji: '♈', element: 'fogo', from: [3, 21] },
  { id: 'touro', label: 'Touro', emoji: '♉', element: 'terra', from: [4, 20] },
  { id: 'gemeos', label: 'Gêmeos', emoji: '♊', element: 'ar', from: [5, 21] },
  { id: 'cancer', label: 'Câncer', emoji: '♋', element: 'agua', from: [6, 21] },
  { id: 'leao', label: 'Leão', emoji: '♌', element: 'fogo', from: [7, 23] },
  { id: 'virgem', label: 'Virgem', emoji: '♍', element: 'terra', from: [8, 23] },
  { id: 'libra', label: 'Libra', emoji: '♎', element: 'ar', from: [9, 23] },
  { id: 'escorpiao', label: 'Escorpião', emoji: '♏', element: 'agua', from: [10, 23] },
  { id: 'sagitario', label: 'Sagitário', emoji: '♐', element: 'fogo', from: [11, 22] },
] as const;
export type Sign = (typeof SIGNS)[number];

export function signOf(birthdate: string | Date | null | undefined): Sign | null {
  if (!birthdate) return null;
  const d = birthdate instanceof Date ? birthdate : new Date(`${String(birthdate).slice(0, 10)}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  const m = d.getUTCMonth() + 1, day = d.getUTCDate();
  // O signo é o último cuja data de início já passou no ano (Capricórnio vira o ano).
  const order = [...SIGNS].sort((a, b) => a.from[0] - b.from[0] || a.from[1] - b.from[1]);
  let found: Sign = SIGNS[0];
  for (const s of order) if (m > s.from[0] || (m === s.from[0] && day >= s.from[1])) found = s;
  if (m === 1 && day < 20) return SIGNS[0];
  return found;
}

const GOOD: Record<string, string> = { fogo: 'ar', ar: 'fogo', terra: 'agua', agua: 'terra' };
// Mesmo elemento ou elementos que combinam (fogo+ar, terra+água) = alta; o resto, média.
export function compatibility(a: Sign | null, b: Sign | null) {
  if (!a || !b) return null;
  if (a.id === b.id) return 88;
  if (a.element === b.element) return 92;
  if (GOOD[a.element] === b.element) return 85;
  // Signos opostos no zodíaco se atraem.
  const ia = SIGNS.findIndex((s) => s.id === a.id), ib = SIGNS.findIndex((s) => s.id === b.id);
  if (Math.abs(ia - ib) === 6) return 78;
  return 60;
}
export const signPublic = (s: Sign | null) => (s ? { id: s.id, label: s.label, emoji: s.emoji } : null);
