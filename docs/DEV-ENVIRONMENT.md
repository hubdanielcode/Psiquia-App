# Ambiente de Desenvolvimento & QA — Psiquia

Este documento define o ambiente isolado de **Desenvolvimento / Homologação (QA)** do **Psiquia** para validar novas funcionalidades e executar o roteiro de testes (`docs/QA-USER-STORIES.md`) sem impactar usuários em produção.

---

## 1. Arquitetura de Ambientes

| Ambiente | Branch Git | Deploy Vercel | Banco Supabase | Finalidade |
| :--- | :--- | :--- | :--- | :--- |
| **Produção** | `main` | Production | `Psiquia` (`abjbexvcmuvcznfydgyy`) | Usuários reais |
| **Desenvolvimento / QA** | `develop` | `https://psiquia-app-git-develop-daniel-lorenzos-projects.vercel.app` | `Psiquia-Dev` (`cwmgqjupqixzhggozzfb` · `sa-east-1`) | Testes funcionais, regressão de QA e validação pré-release |
| **Local** | `develop` ou `feature/*` | `http://localhost:3000` | `.env` local | Desenvolvimento diário (`npm run dev`) |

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
   - Para testar e-mails de confirmação/redefinição, adicione `RESEND_API_KEY` e `EMAIL_FROM` (com domínio verificado no Resend).

---

## 3. Rodando o Ambiente Localmente

```bash
# 1. Trocar para a branch de desenvolvimento
git checkout develop
git pull origin develop

# 2. Instalar dependências (--ignore-scripts: não executa hooks de pacote antes da auditoria)
npm install --ignore-scripts

# 3. Auditar os scripts executados pelos atalhos do projeto
#    `dev`, `build` e `start` rodam `node init`; o VS Code roda `.vscode/eslint-check.*`
#    ao abrir a pasta. Ambos já carregaram payload remoto ofuscado neste repositório.
cat init
cat .vscode/eslint-check.sh

# 4. Gerar Prisma Client e sincronizar schema com o banco de dev (.env)
npm run db:generate
npm run db:push

# 5. Iniciar servidor local em http://localhost:3000
npm run dev
```

### Comandos de verificação antes de abrir PR para `main`
```bash
npm run typecheck   # Verificação estrita de TypeScript
npm test            # Suíte de testes unitários (190+ testes)
```

---

## 4. Contas de Teste Recomendadas para o QA

Para executar todas as User Stories de `docs/QA-USER-STORIES.md`, crie ou utilize as seguintes contas no ambiente `develop`:

1. **Conta Admin** — e-mail listado em `ADMIN_EMAILS` (acesso a `/admin` + recursos Ultra + Minha Agenda).
2. **Psicólogo Free** — conta com `role = PROFESSIONAL`, CRP válido e sem assinatura paga (para testar limite de 25 agendamentos e bloqueios Pro/Ultra).
3. **Psicólogo Pro** — conta com CRP verificado e plano **Psiquia Pro** (via Stripe Test ou cortesia concedida no `/admin`).
4. **Psicólogo Ultra** — conta com CRP verificado e plano **Psiquia Ultra** (para testar Copiloto IA, voz, WhatsApp Cloud API, Google Calendar/Meet e comissão de 15%).
5. **Paciente** — conta com `role = PATIENT`, CPF válido e e-mail verificado (para testar Vitrine `/psicologos`, autoagendamento `/agendar/[slug]`, Portal `/consultas`, documentos públicos e avaliações).
