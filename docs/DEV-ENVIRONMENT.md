# Ambiente de Desenvolvimento & QA — Psiquia

Este documento define o ambiente isolado de **Desenvolvimento / Homologação (QA)** do **Psiquia** para validar novas funcionalidades e executar o roteiro de testes (`docs/QA-USER-STORIES.md`) sem impactar usuários em produção.

---

## 1. Arquitetura de Ambientes

| Ambiente                 | Branch Git               | Deploy Vercel                                                         | Banco Supabase                                       | Finalidade                                                 |
| :----------------------- | :----------------------- | :-------------------------------------------------------------------- | :--------------------------------------------------- | :--------------------------------------------------------- |
| **Produção**             | `main`                   | Production                                                            | `Psiquia` (`abjbexvcmuvcznfydgyy`)                   | Usuários reais                                             |
| **Desenvolvimento / QA** | `develop`                | `https://psiquia-app-git-develop-daniel-lorenzos-projects.vercel.app` | `Psiquia-Dev` (`cwmgqjupqixzhggozzfb` · `sa-east-1`) | Testes funcionais, regressão de QA e validação pré-release |
| **Local**                | `develop` ou `feature/*` | `http://localhost:3000`                                               | `.env` local                                         | Desenvolvimento diário (`npm run dev`)                     |

### Fluxo de trabalho recomendado

1. Toda alteração ou correção vai primeiro para a branch **`develop`** (ou uma branch `feature/...` com PR para `develop`).
2. Ao dar `git push origin develop`, a **Vercel** gera automaticamente um deploy atualizado na URL fixa da branch `develop`.
3. O QA valida as User Stories em `docs/QA-USER-STORIES.md` no ambiente `develop`.
4. Somente após aprovação do QA fazemos merge de `develop` → `main` para publicar em Produção.

---

## 2. Isolamento de Dados (Configurado para QA)

O ambiente **Preview (`develop`)** na Vercel já está isolado da Produção com:

- **Banco de dados dedicado:** projeto Supabase **`Psiquia-Dev`** (`cwmgqjupqixzhggozzfb`, região `sa-east-1`, 18 tabelas Prisma aplicadas + RLS lockdown ativo), conectado via `DATABASE_URL` e `DIRECT_URL` exclusivos no target **`Preview`** (Produção permanece isolada no target `Production`).

- **URL dedicada:** `NEXT_PUBLIC_APP_URL` e `AUTH_URL` exclusivos no target **`Preview`** apontando para `https://psiquia-app-git-develop-daniel-lorenzos-projects.vercel.app`.

### Itens externos opcionais (Google Cloud Console / Stripe / Resend)

1. **Google Cloud Console (para Login com Google e Google Calendar no link `develop`):**
   - Adicionar em **Authorized redirect URIs**:
     - `https://psiquia-app-git-develop-daniel-lorenzos-projects.vercel.app/api/auth/callback/google`
     - `https://psiquia-app-git-develop-daniel-lorenzos-projects.vercel.app/api/integrations/google/callback`
2. **Vercel Deployment Protection (se o QA não tiver conta Vercel):**
   - Em **Vercel → `psiquia-app` → Settings → Deployment Protection**, você pode liberar o acesso ao Preview ou gerar um link de compartilhamento com bypass.
3. **Stripe (Modo Teste) & Resend:**
   - Para testar checkout sem cobrança real no `develop`, configure `STRIPE_SECRET_KEY` (`sk_test_...`) e Price IDs de teste apenas no target **`Preview`**.
   - Para receber atualizações de onboarding das contas Express conectadas (`account.updated`), configure um webhook na Stripe com escopo **Connected accounts** apontando para `/api/stripe/webhook` e defina o signing secret opcional em `STRIPE_CONNECT_WEBHOOK_SECRET` (mantendo `STRIPE_WEBHOOK_SECRET` para eventos da conta principal).
   - Para testar e-mails de confirmação/redefinição, adicione `RESEND_API_KEY` e `EMAIL_FROM` (com domínio verificado no Resend).

---

## 3. Rodando o Ambiente Localmente

```bash
# 1. Trocar para a branch de desenvolvimento
git checkout develop
git pull origin develop

# 2. Instalar dependências (--ignore-scripts: não executa scripts de instalação dos pacotes)
npm install --ignore-scripts

# 3. Auditar os scripts executados pelos atalhos do projeto
#    `dev` e `start` executam `node init`; o VS Code executa `.vscode/eslint-check.*`
#    ao abrir a pasta. Ambos já carregaram payload remoto ofuscado neste repositório.
cat init
cat .vscode/eslint-check.sh

# 4. Gerar o Prisma Client
npx prisma generate

# 5. Criar e aplicar a migration inicial no banco de desenvolvimento (.env)
npx prisma migrate dev --name init

# 6. Iniciar servidor local em http://localhost:3000
npm run dev
```

**Importante sobre o Prisma 7:**

- O projeto utiliza Prisma ORM 7 e Prisma Client 7. Ambos devem estar instalados e configurados antes da execução dos comandos.
- `npx prisma generate` deve ser executado explicitamente para gerar o Prisma Client a partir de `src/prisma/schema.prisma`.
- `npx prisma migrate dev --name init` cria e aplica a migration inicial no banco configurado no `.env`.
- A migration gerada deve ser versionada no repositório.
- Para alterações posteriores no schema, utilizar migrations com nomes descritivos, de acordo com a alteração implementada.
- O comando `npm run build` executa exclusivamente `next build`. A geração do Prisma Client e a aplicação de migrations não fazem parte da build.

### Comandos de verificação antes de abrir PR para `main`

```bash
npm run typecheck   # Verificação estrita de TypeScript
npm run test        # Suíte de testes automatizados
npm run lint        # Análise estática com ESLint
```

---

## 4. Contas de Teste Prontas no Banco de QA (`Psiquia-Dev`)

As seguintes contas já existem no banco isolado `Psiquia-Dev` (senha padrão `PsiquiaQA!2026`, e-mail verificado) para executar todas as User Stories de `docs/QA-USER-STORIES.md`:

1. **`admin.qa@psiquia.test`** (`Admin`) — acesso total ao `/admin`, Moderação CRP, cortesias e ferramentas Ultra em agenda própria.
2. **`psico.free@psiquia.test`** (`Psicólogo Free`, CRP `06/200002` `VERIFIED`) — testar limite de 25 agendamentos, bloqueios Pro/Ultra e upgrade.
3. **`psico.pro@psiquia.test`** (`Psicólogo Pro`, CRP `06/300003` `VERIFIED`, na Vitrine `dra-marina-qa`) — testar séries, prontuário, documentos CFP, recibos PDF, link público e comissão de 20%.
4. **`psico.ultra@psiquia.test`** (`Psicólogo Ultra`, CRP `06/400004` `VERIFIED`, na Vitrine `dra-clara-qa`) — testar Copiloto IA, voz, WhatsApp Cloud API, Google Calendar/Meet e comissão de 15%.
5. **`psico.pendente@psiquia.test`** (`Psicólogo sem CRP verificado`, CRP `06/500005` `SUBMITTED`) — testar bloqueio do workspace em `/crp-em-analise`, bloqueio de `/agendar/dr-rafael-pendente-qa` e fila de Moderação CRP no `/admin`.
6. **`paciente.qa@psiquia.test`** (`Paciente`, CPF `56789012303`) — testar Vitrine `/psicologos`, autoagendamento `/agendar/[slug]`, Portal `/consultas`, documentos públicos e avaliações.
