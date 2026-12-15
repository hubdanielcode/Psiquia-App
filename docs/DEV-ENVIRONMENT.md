# Ambiente de Desenvolvimento & QA — Psiquia

Este documento define o ambiente isolado de **Desenvolvimento / Homologação (QA)** do **Psiquia** para validar novas funcionalidades e executar o roteiro de testes (`docs/QA-USER-STORIES.md`) sem impactar usuários em produção.

---

## 1. Arquitetura de Ambientes

| Ambiente | Branch Git | Deploy Vercel | Finalidade |
| :--- | :--- | :--- | :--- |
| **Produção** | `main` | Production | Usuários reais (`psiquia.com.br` / domínio principal) |
| **Desenvolvimento / QA** | `develop` | Preview (`develop`) | Testes funcionais, regressão de QA e validação pré-release |
| **Local** | `develop` ou `feature/*` | `http://localhost:3000` | Desenvolvimento diário (`npm run dev`) |

### Fluxo de trabalho recomendado
1. Toda alteração ou correção vai primeiro para a branch **`develop`** (ou uma branch `feature/...` com PR para `develop`).
2. Ao dar `git push origin develop`, a **Vercel** gera automaticamente um deploy atualizado na URL fixa da branch `develop`.
3. O QA valida as User Stories em `docs/QA-USER-STORIES.md` no ambiente `develop`.
4. Somente após aprovação do QA fazemos merge de `develop` → `main` para publicar em Produção.

---

## 2. Isolamento de Dados (Importante para QA)

> **Atenção:** Por padrão, variáveis criadas com target `Production + Preview` na Vercel são compartilhadas entre `main` e `develop`. Para garantir que os testes de QA **nunca criem pacientes, agendamentos ou cobranças no banco de Produção**, configure os itens abaixo **exclusivamente no target `Preview`** (ou scoped para a branch `develop`) na Vercel (`psiquia-app → Settings → Environment Variables`):

| Variável (Target: `Preview` / `develop`) | O que configurar |
| :--- | :--- |
| `DATABASE_URL` | Connection string (pooler) de um projeto Supabase separado (`Psiquia-Dev`) |
| `DIRECT_URL` | Connection string direta do projeto `Psiquia-Dev` |
| `NEXT_PUBLIC_APP_URL` | URL fixa de Preview da branch `develop` na Vercel |
| `AUTH_URL` | Mesma URL fixa de Preview da branch `develop` na Vercel |
| `STRIPE_SECRET_KEY` | Chave **Test Mode** (`sk_test_...`) do Stripe |
| `STRIPE_WEBHOOK_SECRET` | Secret do webhook apontando para a URL `develop` (`/api/stripe/webhook`) |
| `STRIPE_PRICE_ID_PRO_MONTHLY` / `YEARLY` | Price IDs criados no Stripe **Test Mode** |
| `STRIPE_PRICE_ID_ULTRA_MONTHLY` / `YEARLY` | Price IDs criados no Stripe **Test Mode** |
| `RESEND_API_KEY` & `EMAIL_FROM` | Chave Resend + remetente verificado para testar verificação de e-mail e recuperação de senha |
| `ADMIN_EMAILS` | E-mails de quem fará moderação de CRP e testes de Admin no QA |

### Checklist de configuração externa para o ambiente `develop`
1. **Supabase (`Psiquia-Dev`):**
   - Criar projeto separado `Psiquia-Dev` no Supabase (plano Free suporta até 2 projetos ativos).
   - Aplicar o schema e o lockdown RLS no banco de Dev:
     ```bash
     npx prisma db push
     ```
     e executar `prisma/rls-lockdown.sql` no SQL Editor do projeto `Psiquia-Dev`.
2. **Google Cloud Console (OAuth Login + Google Calendar):**
   - Adicionar em **Authorized redirect URIs**:
     - `https://<URL-DEVELOP>/api/auth/callback/google`
     - `https://<URL-DEVELOP>/api/integrations/google/callback`
3. **Stripe (Modo Teste):**
   - Usar cartões de teste oficiais do Stripe (ex.: `4242 4242 4242 4242`) nos testes de assinatura Pro/Ultra e Marketplace.

---

## 3. Rodando o Ambiente Localmente

```bash
# 1. Trocar para a branch de desenvolvimento
git checkout develop
git pull origin develop

# 2. Instalar dependências
npm install

# 3. Gerar Prisma Client e sincronizar schema com o banco de dev (.env)
npm run db:generate
npm run db:push

# 4. Iniciar servidor local em http://localhost:3000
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
