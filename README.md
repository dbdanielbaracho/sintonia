# Sintonia 💞

App de namoro completo: deslizar perfis, match, chat em tempo real, Premium, moderação. Funciona na **web** e no **celular** (iPhone e Android), com um backend só.

```
apps/
  api/     Backend Node + Express + PostgreSQL + Socket.io (também serve o web app compilado)
  web/     Web app React + Vite
  mobile/  App Expo (React Native) — iOS e Android
```

## Funcionalidades

| Área | O que tem |
|---|---|
| Cadastro (igual ao Tinder) | Entrar com celular (código por SMS), Google, Apple, Facebook ou e-mail. Depois, passo a passo: confirmar celular → regras da casa → primeiro nome → aniversário (menor de 18 é bloqueado, não pode mudar depois) → gênero → quem quer ver → o que procura → distância → interesses → mínimo de 2 fotos → localização |
| Conta | Sessão com refresh token rotativo, recuperar senha, sair, excluir conta |
| Perfil | Até 6 fotos (reordenar, principal), bio, profissão, escola, cidade, interesses, gênero |
| Descoberta | Pilha de cartas com arrastar (curtir / não / Super Like para cima), filtros de distância, idade e gênero nos dois sentidos, distância aproximada |
| Match | Match quando os dois curtem, tela "Deu match!", lista de novos matches |
| Chat | Tempo real (Socket.io), "digitando…", "Visto", não lidas, histórico paginado, quebra-gelos, desfazer match |
| Segurança | Bloquear, denunciar (7 motivos), denúncia já bloqueia e desfaz match, painel de moderação com banimento |
| Premium | Curtidas ilimitadas, ver quem curtiu, voltar atrás, 5 Super Likes/dia, Boost de 30 min — pagamento via Stripe Checkout |
| Limites grátis | 100 curtidas e 1 Super Like por dia |
| Notificações | Push no celular (Expo) para match, Super Like e mensagens quando o app está fechado |

## Rodar localmente

Requisitos: Node 20+ e PostgreSQL.

```bash
npm install
cp apps/api/.env.example apps/api/.env      # ajuste DATABASE_URL
npm run migrate -w apps/api
npm run seed -w apps/api                    # 40 perfis demo em SP (senha: sintonia123)
npm run dev:api                             # http://localhost:4000
npm run dev:web                             # http://localhost:5173
npm test -w apps/api                        # teste ponta a ponta (com a API rodando)
```

Login demo: `demo1@sintonia.app` … `demo40@sintonia.app`, senha `sintonia123`.

### App mobile

```bash
cd apps/mobile
npm install
EXPO_PUBLIC_API_URL=http://SEU-IP-NA-REDE:4000 npx expo start
```

Abra no celular com um development build (`npx expo run:android` / `run:ios`, ou `npx eas-cli build --profile development`). Para publicar nas lojas: `npx eas-cli build` e `npx eas-cli submit`. Notificações push exigem um projeto EAS (`npx eas-cli init`).

## Produção

Site e API no ar: **https://sintonia.predibeacon.com** (subdomínio de teste; também responde em sintonia-production-ba24cf01.up.railway.app. Railway, projeto `sintonia`: serviço `sintonia`, banco `Postgres`, bucket `fotos`). Cada push na branch `main` faz deploy automático e as migrações rodam sozinhas.

### Chaves que você precisa criar e colar no Railway (serviço `sintonia` → Variables)

| Recurso | Onde criar | Variáveis |
|---|---|---|
| Login por celular (SMS), igual ao Tinder | twilio.com → Verify → Create Service (ative Fraud Guard e libere só os países que você atende) | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SERVICE_SID` — com isso ligado, **toda conta passa a confirmar um celular**, como no Tinder |
| E-mail (recuperar senha) | resend.com → API Keys, e verifique seu domínio | `RESEND_API_KEY`, `EMAIL_FROM` (ex.: `Sintonia <no-reply@seudominio.com>`) |
| Login com Google | console.cloud.google.com → APIs e serviços → Credenciais → ID do cliente OAuth: um do tipo **Web** (origem: o domínio do site), um **iOS** (bundle `app.sintonia.mobile`) e um **Android** (pacote `app.sintonia.mobile` + SHA-1 do EAS) | `GOOGLE_CLIENT_IDS` = IDs Web e iOS separados por vírgula (o Web primeiro) |
| Login com Apple | developer.apple.com (conta de US$ 99/ano) → Identifiers → ative "Sign in with Apple" no app `app.sintonia.mobile` | `APPLE_CLIENT_IDS=app.sintonia.mobile` |
| Login com Facebook | developers.facebook.com → Criar app (tipo Consumidor) → produto "Login do Facebook"; em Configurações → Básico pegue o ID e a chave secreta e cadastre o domínio do site e os pacotes iOS/Android `app.sintonia.mobile` | `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` (no Railway) e `FACEBOOK_APP_ID` + `FACEBOOK_CLIENT_TOKEN` (no EAS, para o app) |
| Moderação de fotos | sightengine.com → API keys | `SIGHTENGINE_USER`, `SIGHTENGINE_SECRET` |
| Premium | dashboard.stripe.com → Developers → API keys e Webhooks (`/api/premium/webhook`, eventos `checkout.session.completed` e `checkout.session.async_payment_succeeded`) | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` |

Sem a chave, o recurso fica escondido no app (nada quebra). Dados da empresa nas páginas legais (preencher depois, direto no Railway, sem mexer em código): `LEGAL_COMPANY` (razão social ou nome), `LEGAL_DOCUMENT` (CNPJ/CPF), `LEGAL_EMAIL` (contato/encarregado LGPD), `LEGAL_ADDRESS` (opcional).

### Publicar o app nas lojas

```bash
cd apps/mobile
npx eas-cli@latest login
npx eas-cli@latest init                      # cria o projeto EAS (necessário para push)
npx eas-cli@latest env:create --name EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID --value ...
npx eas-cli@latest env:create --name EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID --value ...
npx eas-cli@latest env:create --name GOOGLE_IOS_URL_SCHEME --value com.googleusercontent.apps....
npx eas-cli@latest build --platform all --profile production
npx eas-cli@latest submit --platform all
```

Requer conta Apple Developer (US$ 99/ano) e Google Play Console (US$ 25 uma vez). Nas lojas, declare o app como de relacionamento/namoro, classificação 18+ (Play) / 17+ (App Store), e use a URL `/privacidade` como política de privacidade.

## Deploy no Railway

O repositório já tem `railway.json`. Um único serviço roda a API **e** o site.

1. No Railway: **New Project → Deploy from GitHub repo** → escolha este repositório.
2. Adicione um banco: **+ New → Database → PostgreSQL**. Em *Variables* do serviço, crie `DATABASE_URL = ${{Postgres.DATABASE_URL}}`.
3. Variáveis obrigatórias: `JWT_SECRET` (texto aleatório longo), `NODE_ENV=production`, `APP_URL` (o domínio público), `ADMIN_EMAILS` (seu e-mail).
4. Fotos: crie um **Bucket** no Railway (ou use Cloudflare R2) e preencha `BUCKET_*`. Sem bucket, as fotos somem a cada deploy.
5. Gere um domínio em *Settings → Networking*. As migrações rodam sozinhas a cada deploy.
6. (Opcional) Premium: `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET`, com webhook apontando para `https://SEU-DOMINIO/api/premium/webhook` (eventos `checkout.session.completed` e `checkout.session.async_payment_succeeded`).
7. No app mobile, aponte `EXPO_PUBLIC_API_URL` para o domínio do Railway.

## Antes de lançar de verdade

- Domínio próprio (ex.: sintonia.app.br) apontado para o Railway.
- Verificação de selfie (selo de perfil verificado).
- Revisão jurídica dos Termos e da Política de Privacidade (rascunhos já publicados).
- Política de privacidade e classificação etária nas lojas (App Store exige 17+, Google Play pede declaração de app de namoro).
