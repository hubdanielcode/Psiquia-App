# Module: `admin`

Gerencia painel administrativo (`/admin`), moderação de CRP (`/admin/crp`), usuários, assinaturas cortesia, sessões, Vitrine, leads e reembolsos.

- **Application**:
  - `application/crp-queue.application.ts` — leitura da fila de verificação de CRP (sem expor bytes brutos de documentos).
  - `application/crp-moderation.application.ts` — conferência manual no CFP, reexecução de IA dupla (Gemini/Claude) e aprovação/rejeição.
  - `application/admin-dashboard.application.ts` — agregação paralela de dados do `/admin` Hub e DTOs.
  - `application/admin-users.application.ts` — overrides de assinatura, troca de papel (`PATIENT` / `PROFESSIONAL` / `ADMIN`) e revogação de sessões.
  - `application/admin-marketplace.application.ts` — toggle de publicação na Vitrine, status de comissão e aprovação/recusa de reembolsos.
- **Shared contracts**: `@/shared/contracts/admin-crp.dto`.
- **Entry points**: `src/actions/admin.ts` e `src/actions/admin-crp.ts` (adaptadores finos `"use server"`, fail-closed via `requireAdminSessionContext`).
