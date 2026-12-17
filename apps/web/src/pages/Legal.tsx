import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api';

// Os dados da empresa vêm do servidor (variáveis LEGAL_* no Railway).
interface LegalInfo { controller: string; document: string; email: string; address: string; updated: string }
let cached: LegalInfo = { controller: 'Sintonia', document: '', email: 'privacidade@sintonia.app', address: '', updated: '16 de dezembro de 2026' };

function useLegal() {
  const [info, setInfo] = useState(cached);
  useEffect(() => { api<LegalInfo>('/legal').then((d) => { cached = d; setInfo(d); }).catch(() => {}); }, []);
  return info;
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  const LEGAL = useLegal();
  return (
    <div className="legal">
      <Link to="/" className="link back">← Voltar</Link>
      <h1>{title}</h1>
      <p className="muted">Última atualização: {LEGAL.updated}</p>
      {children}
      <p className="muted">
        Responsável: {LEGAL.controller}{LEGAL.document && ` — ${LEGAL.document}`}{LEGAL.address && ` — ${LEGAL.address}`}. Contato: <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>
      </p>
    </div>
  );
}

export function Terms() {
  return (
    <Shell title="Termos de Uso">
      <h3>1. Quem pode usar</h3>
      <p>O Sintonia é exclusivo para maiores de 18 anos. Ao criar uma conta você declara ter 18 anos ou mais e informar dados verdadeiros. Contas de menores são removidas assim que identificadas.</p>
      <h3>2. Sua conta</h3>
      <p>Você é responsável pela sua senha e por tudo que acontece na sua conta. Cada pessoa pode ter apenas uma conta. Você pode excluí-la a qualquer momento em Perfil → Configurações.</p>
      <h3>3. Regras de convivência</h3>
      <p>É proibido: usar fotos de outra pessoa ou perfis falsos; publicar nudez, violência ou conteúdo de ódio; assediar, ameaçar ou discriminar; pedir dinheiro, aplicar golpes ou divulgar produtos e serviços; compartilhar dados de terceiros; usar robôs ou automações. Violações podem levar à remoção de conteúdo, suspensão ou banimento sem aviso prévio.</p>
      <h3>4. Segurança nos encontros</h3>
      <p>Não fazemos verificação de antecedentes. Encontre pessoas em lugares públicos, avise alguém de confiança e nunca envie dinheiro a quem conheceu pelo app. Denuncie comportamentos suspeitos pelo botão "Denunciar".</p>
      <h3>5. Conteúdo que você publica</h3>
      <p>As fotos e textos continuam sendo seus. Você nos autoriza a exibi-los dentro do Sintonia para outras pessoas usuárias enquanto sua conta existir. Fotos podem passar por análise automática para bloquear conteúdo proibido.</p>
      <h3>6. Premium</h3>
      <p>O Premium é um pagamento único, sem renovação automática, que libera recursos extras pelo período contratado. Pelo Código de Defesa do Consumidor você pode desistir em até 7 dias após a compra pedindo reembolso pelo e-mail de contato. Contas banidas por violar estes Termos perdem o período restante.</p>
      <h3>7. Limitações</h3>
      <p>O serviço é oferecido como está. Não garantimos matches nem nos responsabilizamos pela conduta de outras pessoas usuárias, dentro ou fora do app, nos limites da lei.</p>
      <h3>8. Mudanças e foro</h3>
      <p>Podemos atualizar estes Termos e avisaremos no app quando houver mudança relevante. Aplica-se a lei brasileira, ficando eleito o foro do domicílio do consumidor.</p>
      <p><Link to="/privacidade">Leia também a Política de Privacidade.</Link></p>
    </Shell>
  );
}

export function Privacy() {
  const LEGAL = useLegal();
  return (
    <Shell title="Política de Privacidade">
      <p>Esta política explica como tratamos seus dados pessoais, em conformidade com a Lei Geral de Proteção de Dados (Lei 13.709/2018 — LGPD).</p>
      <h3>1. Dados que coletamos</h3>
      <ul>
        <li><b>Cadastro:</b> número de celular (confirmado por SMS), e-mail (confirmado por código), nome, data de nascimento e gênero. Se entrar com Google ou Apple, recebemos dessas contas apenas o identificador, o nome e o e-mail.</li>
        <li><b>Perfil:</b> fotos, bio, profissão, escola, cidade, interesses, perguntas e respostas, informações de estilo de vida, altura, música preferida e preferências de busca.</li>
        <li><b>Verificação do perfil:</b> se você pedir o selo de verificado, a selfie enviada é comparada com suas fotos (podemos usar o serviço de reconhecimento facial da Amazon Web Services) e fica guardada de forma privada, só para essa análise.</li>
        <li><b>Modos e extras do perfil (opcionais):</b> seu @ do Instagram (só aparece para quem deu match com você), as músicas que você escolhe para o Modo Música, o signo (calculado pela sua data de nascimento, só aparece se você ativar o Modo Astrologia) e, no Modo Universitário, o e-mail da faculdade — usado só para confirmar onde você estuda; no perfil aparece apenas o nome da faculdade.</li>
        <li><b>Mensagens:</b> para evitar assédio, o texto das mensagens é analisado automaticamente na hora do envio; se parecer ofensivo, pedimos confirmação ("Tem certeza?") e quem recebe pode denunciar com um toque. Também vale para o chat em grupo do Double Date.</li>
        <li><b>Share My Date (opcional):</b> se você planejar um encontro, guardamos dia, horário, lugar e recado. Quem recebe o seu link vê essas informações e o nome e a foto principal do seu match; quem tem conta no Sintonia também vê o perfil dele. O link para de funcionar 1 dia depois do encontro ou quando você cancela.</li>
        <li><b>Matchmaker:</b> quando alguém abre uma sessão de Matchmaker, os amigos convidados (até 15, por 24 horas, mesmo sem conta) veem perfis da descoberta dessa pessoa — inclusive o seu, se você aparecer para ela — e podem recomendá-los. Eles não veem distância exata, Instagram nem conversas, e não podem curtir nem mandar mensagem. Perfis em Modo Incógnito não aparecem no Matchmaker.</li>
        <li><b>Notificações:</b> se você permitir, guardamos o identificador do seu aparelho ou navegador para enviar avisos de match, mensagens e curtidas (pelos serviços de notificação do Google, da Apple, da Mozilla ou da Microsoft, conforme o aparelho). Você escolhe quais receber em Configurações → Notificações.</li>
        <li><b>Contatos bloqueados:</b> se você usar "bloquear contatos", seu celular transforma cada número em um código irreversível (hash) antes de enviar; não recebemos nem guardamos os números.</li>
        <li><b>Localização aproximada:</b> usada para mostrar pessoas próximas. Outras pessoas veem só a distância arredondada, nunca sua posição.</li>
        <li><b>Uso:</b> curtidas, matches, mensagens, denúncias, bloqueios e data do último acesso.</li>
        <li><b>Pagamento:</b> processado pelo Stripe. Não armazenamos dados de cartão.</li>
      </ul>
      <h3>2. Dados sensíveis</h3>
      <p>Informações como gênero e preferências podem revelar orientação sexual, que é dado sensível pela LGPD. Tratamos esses dados com base no seu consentimento, dado ao criar a conta, apenas para o funcionamento do app.</p>
      <h3>3. Para que usamos</h3>
      <p>Mostrar perfis compatíveis, permitir matches e conversas, enviar notificações, garantir segurança (moderação de fotos, análise de denúncias e prevenção de fraude), processar o Premium e cumprir obrigações legais. Não vendemos seus dados.</p>
      <h3>4. Com quem compartilhamos</h3>
      <p>Seu perfil é exibido a outras pessoas usuárias. Usamos fornecedores que processam dados em nosso nome: hospedagem e armazenamento (Railway), e-mail (Resend), SMS (Twilio), pagamentos (Stripe), moderação de imagens (Sightengine), verificação de selfie (Amazon Web Services), notificações (Expo), GIFs (Tenor/Giphy), músicas (catálogo da Apple Music) e login (Google e Apple). Alguns ficam fora do Brasil, com as garantias previstas na LGPD. Também podemos compartilhar dados com autoridades quando a lei exigir.</p>
      <h3>5. Por quanto tempo</h3>
      <p>Enquanto sua conta existir. Ao excluir a conta, apagamos perfil, fotos, matches e mensagens imediatamente, exceto registros que a lei nos obriga a guardar (como registros de acesso por 6 meses, pelo Marco Civil da Internet).</p>
      <h3>6. Seus direitos</h3>
      <p>Você pode confirmar o tratamento, acessar, corrigir, pedir portabilidade ou exclusão dos seus dados e revogar o consentimento. Boa parte disso está no próprio app (editar perfil, excluir conta). Para o restante, escreva para <a href={`mailto:${LEGAL.email}`}>{LEGAL.email}</a>, contato do nosso Encarregado de Dados. Você também pode reclamar à ANPD.</p>
      <h3>7. Segurança</h3>
      <p>Usamos conexão criptografada (HTTPS), login sem senha por códigos de uso único, controle de acesso e armazenamento privado de fotos. Nenhum sistema é 100% seguro; em caso de incidente relevante, avisaremos você e a ANPD.</p>
      <p><Link to="/excluir-dados">Como excluir seus dados.</Link> <Link to="/termos">Leia também os Termos de Uso.</Link></p>
    </Shell>
  );
}

// Página exigida pela Apple/Google: como a pessoa apaga a conta e os dados.
export function DataDeletion() {
  const LEGAL = useLegal();
  return (
    <Shell title="Como excluir sua conta e seus dados">
      <p>Você pode apagar sua conta do Sintonia a qualquer momento, inclusive se entrou com Google ou Apple.</p>
      <h3>Pelo app ou pelo site</h3>
      <ol>
        <li>Entre no Sintonia (<a href="https://sintonia.predibeacon.com">sintonia.predibeacon.com</a> ou o app).</li>
        <li>Vá em <b>Perfil → Configurações</b>.</li>
        <li>No fim da página, toque em <b>Excluir conta</b>, digite <b>EXCLUIR</b> e confirme.</li>
      </ol>
      <p>Na hora, apagamos seu perfil, fotos, selfies de verificação, curtidas, matches, mensagens (inclusive do Double Date), duplas, encontros compartilhados, sessões do Matchmaker, aparelhos para notificações e contatos bloqueados. Se você tiver assinatura, cancele antes em Configurações → Gerenciar assinatura.</p>
      <h3>Sem acesso à conta</h3>
      <p>Escreva para <a href={`mailto:${LEGAL.email}?subject=Excluir%20minha%20conta%20do%20Sintonia`}>{LEGAL.email}</a> com o assunto "Excluir minha conta", informando o celular ou e-mail da conta. Confirmamos que é você e apagamos tudo em até 15 dias.</p>
      <p className="muted">Guardamos apenas o que a lei obriga, como registros de acesso por 6 meses (Marco Civil da Internet).</p>
    </Shell>
  );
}
