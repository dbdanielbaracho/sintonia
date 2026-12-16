// Opções do perfil, no mesmo formato do Tinder ("Mais sobre mim" e "Estilo de vida").
// O app busca este catálogo em /api/catalog, então dá para mudar textos sem publicar o app de novo.
export const PROMPTS = [
  'Meu domingo perfeito é…',
  'Uma coisa que ninguém imagina sobre mim',
  'O jeito mais rápido de me conquistar',
  'Meu lugar favorito na cidade',
  'Eu topo qualquer coisa que envolva…',
  'Minha opinião polêmica é…',
  'Estou procurando alguém que…',
  'A música que eu canto no chuveiro',
  'Minha comida de conforto',
  'O melhor presente que já ganhei',
  'Meu maior orgulho',
  'A gente vai se dar bem se…',
  'Primeiro encontro ideal',
  'Viagem dos sonhos',
  'Meu talento secreto',
] as const;

export const LIFESTYLE = {
  zodiac: { label: 'Signo', options: ['Áries', 'Touro', 'Gêmeos', 'Câncer', 'Leão', 'Virgem', 'Libra', 'Escorpião', 'Sagitário', 'Capricórnio', 'Aquário', 'Peixes'] },
  education: { label: 'Escolaridade', options: ['Ensino médio', 'Técnico', 'Superior incompleto', 'Superior completo', 'Pós-graduação', 'Mestrado', 'Doutorado'] },
  familyPlans: { label: 'Planos para família', options: ['Quero ter filhos', 'Não quero ter filhos', 'Tenho filhos e quero mais', 'Tenho filhos e não quero mais', 'Ainda não sei'] },
  communication: { label: 'Estilo de comunicação', options: ['Vivo no WhatsApp', 'Prefiro ligação', 'Chamada de vídeo', 'Mensagem curta', 'Encontro pessoalmente'] },
  loveLanguage: { label: 'Linguagem do amor', options: ['Palavras de afirmação', 'Tempo de qualidade', 'Presentes', 'Atos de serviço', 'Toque físico'] },
  pets: { label: 'Pets', options: ['Cachorro', 'Gato', 'Outros pets', 'Sem pets, mas quero', 'Sem pets', 'Alérgico'] },
  drinking: { label: 'Bebida', options: ['Não bebo', 'Socialmente', 'Nos fins de semana', 'Frequentemente', 'Parei de beber'] },
  smoking: { label: 'Cigarro', options: ['Não fumo', 'Fumo socialmente', 'Fumo', 'Tentando parar'] },
  workout: { label: 'Atividade física', options: ['Todo dia', 'Frequentemente', 'Às vezes', 'Nunca'] },
  diet: { label: 'Alimentação', options: ['Como de tudo', 'Vegetariano', 'Vegano', 'Pescetariano', 'Low carb', 'Outra'] },
  sleep: { label: 'Hábitos de sono', options: ['Madrugador', 'Coruja', 'Depende do dia'] },
} as const;
export type LifestyleKey = keyof typeof LIFESTYLE;

export const VERIFY_POSES = [
  'Faça um joinha 👍 com a mão direita',
  'Mostre a palma da mão aberta ✋ ao lado do rosto',
  'Faça o sinal de paz ✌️ e sorria',
  'Aponte para o seu queixo ☝️',
  'Coloque a mão na cabeça 🙋',
] as const;
