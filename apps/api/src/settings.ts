// Parâmetros do Sintonia editáveis pelo painel de administração (tabela settings, chave 'config').
// Tudo aqui tem um valor padrão; o que o administrador salvar substitui o padrão sem publicar código.
import { z } from 'zod';
import { one, q } from './db.js';
import { PROMPTS, LIFESTYLE } from './catalog.js';

export const PLANS = ['free', 'plus', 'gold', 'platinum'] as const;
const planEnum = z.enum(PLANS);
const perPlan = (min: number, max: number) => z.object({ free: z.number().int().min(min).max(max), plus: z.number().int().min(min).max(max), gold: z.number().int().min(min).max(max), platinum: z.number().int().min(min).max(max) });

// Recursos que podem ser ligados/desligados e (os pagos) atribuídos a um plano.
export const FEATURES = {
  unlimitedLikes: { label: 'Curtidas ilimitadas', paid: true },
  rewind: { label: 'Voltar atrás', paid: true },
  passport: { label: 'Passaporte', paid: true },
  incognito: { label: 'Modo Incógnito', paid: true },
  likesYou: { label: 'Ver quem curtiu você', paid: true },
  topPicks: { label: 'Destaques do dia', paid: true },
  priorityLikes: { label: 'Curtida prioritária', paid: true },
  messageBeforeMatch: { label: 'Mensagem antes do match', paid: true },
  readReceipts: { label: 'Confirmação de leitura', paid: true },
  superlike: { label: 'Super Like', paid: false },
  boost: { label: 'Boost', paid: false },
  verification: { label: 'Verificação por selfie (selo azul)', paid: false },
  video: { label: 'Videochamada', paid: false },
  gifs: { label: 'GIFs no chat', paid: false },
  anthem: { label: 'Meu hino', paid: false },
  contactsBlock: { label: 'Bloquear contatos da agenda', paid: false },
  superBoost: { label: 'Super Boost', paid: false },
  instagram: { label: 'Instagram no perfil', paid: false },
  areYouSure: { label: 'Aviso "Tem certeza?" no chat', paid: false },
  doubleDate: { label: 'Double Date', paid: false },
  musicMode: { label: 'Modo Música', paid: false },
  astrologyMode: { label: 'Modo Astrologia', paid: false },
  collegeMode: { label: 'Modo Universitário', paid: false },
  shareMyDate: { label: 'Share My Date (compartilhar encontro)', paid: false },
  matchmaker: { label: 'Matchmaker (amigos recomendam)', paid: false },
} as const;
export type FeatureKey = keyof typeof FEATURES;
type PaidKey = { [K in FeatureKey]: (typeof FEATURES)[K]['paid'] extends true ? K : never }[FeatureKey];
const featureKeys = Object.keys(FEATURES) as FeatureKey[];
const paidKeys = featureKeys.filter((k) => FEATURES[k].paid) as PaidKey[];

export const ConfigSchema = z.object({
  enabled: z.object(Object.fromEntries(featureKeys.map((k) => [k, z.boolean()])) as Record<FeatureKey, z.ZodBoolean>),
  featurePlan: z.object(Object.fromEntries(paidKeys.map((k) => [k, planEnum.exclude(['free'])])) as Record<PaidKey, z.ZodEnum<any>>),
  limits: z.object({
    freeLikes: z.number().int().min(1).max(1000),
    likesWindowHours: z.number().int().min(1).max(168),
    superlikesWeekly: perPlan(0, 100),
    boostsMonthly: perPlan(0, 30),
    boostMinutes: z.number().int().min(5).max(240),
    topPicksPerDay: z.number().int().min(1).max(50),
    noteMaxChars: z.number().int().min(20).max(500),
    minPhotos: z.number().int().min(1).max(9),
    maxPhotos: z.number().int().min(1).max(9),
    bioMaxChars: z.number().int().min(50).max(1000),
    messageMaxChars: z.number().int().min(100).max(5000),
    maxDistanceKm: z.number().int().min(10).max(500),
    verifyAutoApprove: z.number().int().min(70).max(100),
    superBoostHours: z.number().int().min(1).max(12),
    superBoostPeakStart: z.number().int().min(0).max(23),
    superBoostPeakEnd: z.number().int().min(1).max(24),
    musicSongsMax: z.number().int().min(3).max(50),
    doubleDateFriends: z.number().int().min(1).max(10),
    shareDateDaysAhead: z.number().int().min(1).max(90),
    matchmakerHours: z.number().int().min(1).max(168),
    matchmakerMaxFriends: z.number().int().min(1).max(50),
  }).refine((l) => l.minPhotos <= l.maxPhotos, { message: 'o mínimo de fotos não pode passar do máximo', path: ['minPhotos'] })
    .refine((l) => l.superBoostPeakStart < l.superBoostPeakEnd, { message: 'o horário de pico precisa começar antes de terminar', path: ['superBoostPeakStart'] }),
  // Modo Universitário: domínios de e-mail aceitos além dos reconhecidos automaticamente (*.edu, *.edu.br, universidades públicas…)
  college: z.object({ extraDomains: z.array(z.string().trim().toLowerCase().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'domínio inválido, ex.: faculdade.com.br')).max(200) }),
  // Preço por faixa de idade e por país (como o Tinder): percentual sobre o preço base. 100 = preço base.
  pricing: z.object({
    ageTiers: z.array(z.object({ minAge: z.number().int().min(18).max(99), percent: z.number().int().min(20).max(500) })).min(1).max(10),
    countries: z.array(z.object({ code: z.string().regex(/^[A-Z]{2}$/, 'código do país com 2 letras, ex.: US'), percent: z.number().int().min(20).max(500) })).max(100),
    defaultCountry: z.string().regex(/^[A-Z]{2}$/),
  }),
  promo: z.object({
    percent: z.number().int().min(0).max(90),
    until: z.string().datetime({ offset: true }).nullable(),
    label: z.string().trim().max(60),
  }),
  planFeatures: z.object({ plus: z.array(z.string().trim().min(1).max(80)).max(10), gold: z.array(z.string().trim().min(1).max(80)).max(10), platinum: z.array(z.string().trim().min(1).max(80)).max(10) }),
  catalog: z.object({
    prompts: z.array(z.string().trim().min(3).max(80)).min(3).max(60),
    interests: z.array(z.string().trim().min(2).max(30)).min(5).max(100),
    lifestyle: z.record(z.string(), z.object({ label: z.string().trim().min(2).max(40), options: z.array(z.string().trim().min(1).max(40)).min(2).max(20) })),
  }),
});
export type Config = z.infer<typeof ConfigSchema>;

export const DEFAULT_CONFIG: Config = {
  enabled: Object.fromEntries(featureKeys.map((k) => [k, true])) as Record<FeatureKey, boolean>,
  featurePlan: {
    unlimitedLikes: 'plus', rewind: 'plus', passport: 'plus', incognito: 'plus',
    likesYou: 'gold', topPicks: 'gold',
    priorityLikes: 'platinum', messageBeforeMatch: 'platinum', readReceipts: 'platinum',
  },
  limits: {
    freeLikes: 50, likesWindowHours: 12,
    superlikesWeekly: { free: 1, plus: 1, gold: 5, platinum: 5 },
    boostsMonthly: { free: 0, plus: 0, gold: 1, platinum: 1 },
    boostMinutes: 30, topPicksPerDay: 10, noteMaxChars: 140,
    minPhotos: 2, maxPhotos: 9, bioMaxChars: 500, messageMaxChars: 2000,
    maxDistanceKm: 160, verifyAutoApprove: 90,
    superBoostHours: 3, superBoostPeakStart: 18, superBoostPeakEnd: 23, musicSongsMax: 20, doubleDateFriends: 3,
    shareDateDaysAhead: 30, matchmakerHours: 24, matchmakerMaxFriends: 15,
  },
  college: { extraDomains: [] },
  pricing: { ageTiers: [{ minAge: 18, percent: 100 }], countries: [], defaultCountry: 'BR' },
  promo: { percent: 0, until: null, label: '' },
  planFeatures: {
    plus: ['Curtidas ilimitadas', 'Voltar atrás ilimitado', 'Passaporte: procure em qualquer cidade', 'Modo Incógnito'],
    gold: ['Tudo do Plus', 'Veja quem curtiu você', 'Destaques do dia', '5 Super Likes por semana', '1 Boost por mês'],
    platinum: ['Tudo do Gold', 'Curtida prioritária: seja visto antes', 'Mensagem antes do match', 'Confirmação de leitura'],
  },
  catalog: {
    prompts: [...PROMPTS],
    interests: ['Música ao vivo', 'Viagens', 'Café', 'Trilhas', 'Cinema', 'Cozinhar', 'Yoga', 'Futebol', 'Games', 'Vinho', 'Praia', 'Pets', 'Livros', 'Dança', 'Fotografia', 'Arte', 'Academia', 'Séries', 'Balada', 'Karaokê'],
    lifestyle: JSON.parse(JSON.stringify(LIFESTYLE)),
  },
};

// Mescla o que está salvo com o padrão (campos novos ganham o padrão; valores inválidos são ignorados).
function merge(base: any, saved: any): any {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return saved ?? base;
  const out: any = { ...base };
  if (saved && typeof saved === 'object') for (const k of Object.keys(saved)) out[k] = k in base ? merge(base[k], saved[k]) : saved[k];
  return out;
}

let current: Config = DEFAULT_CONFIG;
export const cfg = () => current;

export async function loadConfig() {
  const row = await one<{ value: any }>("SELECT value FROM settings WHERE key='config'").catch(() => null);
  const merged = merge(DEFAULT_CONFIG, row?.value ?? {});
  const ok = ConfigSchema.safeParse(merged);
  current = ok.success ? ok.data : DEFAULT_CONFIG;
  if (!ok.success) console.warn('[config] configuração salva inválida, usando padrões:', ok.error.issues[0]?.message);
  return current;
}

export async function saveConfig(next: Config, adminId: string) {
  await q(
    `INSERT INTO settings(key, value, updated_by) VALUES ('config', $1, $2)
     ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now(), updated_by=EXCLUDED.updated_by`,
    [JSON.stringify(next), adminId],
  );
  return loadConfig();
}

// Várias instâncias do servidor: cada uma relê a configuração a cada 15 s.
export function startConfigRefresh() {
  loadConfig().catch(() => {});
  setInterval(() => { loadConfig().catch(() => {}); }, 15_000).unref();
}

export const promoActive = (c = cfg()) => c.promo.percent > 0 && (!c.promo.until || new Date(c.promo.until) > new Date());
export const applyPromo = (cents: number, c = cfg()) => (promoActive(c) ? Math.max(100, Math.round((cents * (100 - c.promo.percent)) / 100)) : cents);

// Percentual de preço para a pessoa: faixa de idade (a maior idade mínima que ela alcança) × país.
export function priceFactor(age: number | null, country: string | null, c = cfg()) {
  const tiers = [...c.pricing.ageTiers].sort((a, b) => a.minAge - b.minAge);
  const tier = age == null ? tiers[0] : [...tiers].reverse().find((t) => age >= t.minAge) ?? tiers[0];
  const cc = (country ?? c.pricing.defaultCountry).toUpperCase();
  const ctry = c.pricing.countries.find((x) => x.code === cc);
  return (tier.percent / 100) * ((ctry?.percent ?? 100) / 100);
}
export const personalPrice = (base: number, age: number | null, country: string | null, c = cfg()) =>
  Math.max(100, Math.round((base * priceFactor(age, country, c)) / 10) * 10);
