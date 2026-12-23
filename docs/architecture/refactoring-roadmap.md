# Refactoring Roadmap — Psiquia

## Fases do processo de refatoração

### Fase 0 — Estabilização e Diagnóstico

**Status:** Concluída ✅

- Baseline verificada: `npm run typecheck` OK, `npm run test` com 412/412 testes passando.
- Divergência de RLS corrigida em `src/prisma/rls-lockdown.sql` (`pix_plan_payments` e `plan_refund_records` adicionadas — 21/21 modelos cobertos).

### Fase 1 — Definição da Arquitetura

**Status:** Concluída ✅

- Criado `AI_CONTEXT/` (`AGENTS.md`, `architecture/`, `rules/`, `skills/`, `workflows/`).
- Criados ADRs em `docs/adr/` e este roadmap em `docs/architecture/`.

### Fase 2 — Infraestrutura Compartilhada (`src/shared/`)

**Status:** Concluída ✅

- `contracts/` (`ActionResult`, `AppointmentDTO`, `BookingAndFiscalProfileDTO`, `AdminCrpSubmissionDTO`).
- `config/app-url.ts` (`getAppBaseUrl` desacoplado de `stripe.ts`).
- `auth/`, `database/`, `errors/`, `schedule/` (`mapScheduleConfigRow`, `mapBlockedSlotRow`, `loadUserScheduleGuard`), `billing/` (`formatReceiptNumber`, `isUserPro`).
- Zero imports cross-action restantes em `src/actions/*.ts`.

### Fase 3 — Módulos Centrais (`src/modules/`)

**Status:** Concluída ✅

- Todos os 19 arquivos de `src/actions/*.ts` convertidos em adaptadores finos `"use server"`, com regras de negócio e operações Prisma extraídas para `src/modules/`: `schedule`, `tax`, `reviews`, `clinical` (notes, documents e document-verification), `admin` (hub, usuários, marketplace, fila e moderação de CRP), `patients` (mappers, vínculo, CRUD/histórico/pacotes e portal do paciente), `appointments` (helpers, queries, mutations e Meet), `booking` (profile e public booking), `directory` (busca, painel, perfil, envio de CRP e hub de perfil), `billing` (assinaturas, checkout, portal, reembolsos e Stripe Connect), `authentication` (sign-in, sign-up/verificação de e-mail e reset de senha), `assistant` (Copiloto IA texto e voz) e `integrations` (WhatsApp Cloud e Google Calendar/Meet).

### Fase 4 — Decomposição de Componentes Grandes

**Status:** Concluída ✅

- Decompostos `appointment-dialog.tsx` (1.140 → 628 linhas), `virtual-assistant-drawer.tsx` (1.364 → 479 linhas), `patients-workspace.tsx` (1.267 → 392 linhas), `marketing-dashboard-client.tsx` (1.135 → 403 linhas) e `admin-hub-client.tsx` (1.345 → 221 linhas) em hooks e subcomponentes coesos.

### Fase 5 — Governança e CI

**Status:** Concluída ✅

- Adicionado workflow GitHub Actions em `.github/workflows/ci.yml` (`prisma generate`, `npm run typecheck`, `npm run test` e `npm run build`).
- Adicionada suíte automatizada de governança arquitetural em `tests/architecture-boundaries.test.ts` (zero imports cross-action, zero violações de camada em `src/modules/` e `src/shared/`, e cobertura 100% de RLS em `src/prisma/rls-lockdown.sql`).
- Removida a configuração legada não utilizada do Vitest (`vitest.config.js` e `vitest.setup.ts`).
- Gestão de schema: o schema e os arquivos de banco agora ficam em `src/prisma/`. Os scripts `db:push` e `db:generate` foram removidos; usar `npx prisma generate` e o fluxo `npx prisma migrate dev` para desenvolvimento. A adoção de migrações em ambientes existentes exige baseline e validação do estado real do banco antes de aplicar alterações.

### Fase 6 — Clareza e Modularização Final

**Status:** Concluída ✅

- Extraído o processamento de eventos de `src/app/api/stripe/webhook/route.ts` (546 → 57 linhas) para `src/modules/billing/application/stripe-webhook.application.ts`.
- Decompostos `dashboard-workspace.tsx` (938 → 356 linhas), `auth-form.tsx` (935 → 382 linhas), `admin-crp-queue-client.tsx` (840 → 445 linhas) e `profile-hub-client.tsx` (815 → 373 linhas) em hooks e subcomponentes coesos.
- Criado o guia didático `docs/architecture/how-it-works.md` explicando a arquitetura do projeto em linguagem simples.
