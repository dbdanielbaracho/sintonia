// Cria perfis de demonstração perto de São Paulo. Uso: npm run seed -w apps/api
// Senha de todos: sintonia123  (e-mails demo1@sintonia.app ... demo40@sintonia.app)
import bcrypt from 'bcryptjs';
import { pool, q, one } from './db.js';

const WOMEN = ['Ana', 'Beatriz', 'Camila', 'Duda', 'Fernanda', 'Gabi', 'Helena', 'Isabela', 'Júlia', 'Larissa', 'Marina', 'Natália', 'Paula', 'Rafaela', 'Sofia', 'Taís', 'Valentina', 'Yasmin', 'Clara', 'Lívia'];
const MEN = ['André', 'Bruno', 'Caio', 'Diego', 'Eduardo', 'Felipe', 'Gustavo', 'Henrique', 'Igor', 'João', 'Lucas', 'Matheus', 'Nicolas', 'Otávio', 'Pedro', 'Rafael', 'Samuel', 'Thiago', 'Vitor', 'Davi'];
const JOBS = ['Designer', 'Engenheira de software', 'Médico veterinário', 'Professora', 'Arquiteto', 'Jornalista', 'Chef', 'Advogada', 'Produtor musical', 'Fotógrafa'];
const INTERESTS = ['Música ao vivo', 'Viagens', 'Café', 'Trilhas', 'Cinema', 'Cozinhar', 'Yoga', 'Futebol', 'Games', 'Vinho', 'Praia', 'Pets', 'Livros', 'Dança', 'Fotografia'];
const BIOS = [
  'Procurando alguém pra dividir um pastel na feira de domingo.',
  'Playlist boa e conversa melhor ainda.',
  'Se você topa um show de última hora, já temos algo em comum.',
  'Meu cachorro aprova antes de mim 🐶',
  'Viciada em café e em planejar viagens que talvez aconteçam.',
];
const pick = <T,>(a: readonly T[], i: number) => a[i % a.length];

async function main() {
  if (process.env.NODE_ENV === 'production') throw new Error('Não rode o seed em produção');
  const hash = await bcrypt.hash('sintonia123', 10);
  for (let i = 0; i < 40; i++) {
    const woman = i % 2 === 0;
    const name = woman ? WOMEN[i / 2] : MEN[(i - 1) / 2];
    const email = `demo${i + 1}@sintonia.app`;
    if (await one('SELECT 1 FROM users WHERE email=$1', [email])) continue;
    const year = 1988 + (i % 15);
    const u = await one<{ id: string }>(
      `INSERT INTO users(email,password_hash,name,birthdate,gender,show_me,bio,job,city,interests,lat,lng,onboarded,show_me_set,terms_accepted_at,relationship_goal)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'São Paulo',$9,$10,$11,true,true,now(),$12) RETURNING id`,
      [
        email, hash, name, `${year}-0${(i % 9) + 1}-1${i % 9}`, woman ? 'woman' : 'man',
        woman ? ['man', 'woman', 'nonbinary'] : ['woman', 'man', 'nonbinary'],
        pick(BIOS, i), pick(JOBS, i),
        [pick(INTERESTS, i), pick(INTERESTS, i + 3), pick(INTERESTS, i + 7)],
        -23.55 + (Math.random() - 0.5) * 0.3, -46.63 + (Math.random() - 0.5) * 0.3,
        ['long_term', 'short_open_long', 'figuring_out', 'friends'][i % 4],
      ],
    );
    const folder = woman ? 'women' : 'men';
    for (let p = 0; p < 3; p++)
      await q('INSERT INTO photos(user_id,url,position) VALUES ($1,$2,$3)', [
        u!.id, `https://randomuser.me/api/portraits/${folder}/${(i * 3 + p) % 99}.jpg`, p,
      ]);
  }
  // Metade dos perfis demo já "curtiu" todo mundo, para você ver matches acontecendo.
  await q(`INSERT INTO swipes(swiper_id, swiped_id, action)
           SELECT d.id, u.id, 'like' FROM users d, users u
            WHERE d.email LIKE 'demo%@sintonia.app' AND d.id <> u.id AND random() < 0.5
           ON CONFLICT DO NOTHING`);
  console.log('[seed] ok — 40 perfis demo criados');
  await pool.end();
}
main().catch((e) => { console.error(e); process.exit(1); });
