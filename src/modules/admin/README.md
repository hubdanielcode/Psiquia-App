# Módulo `admin`

Gerencia o painel administrativo (`/admin`), a moderação de CRP (`/admin/crp`), usuários, assinaturas de cortesia, sessões, Vitrine, leads e reembolsos.

- **Aplicação:**
  - `application/crp-queue.application.ts` — leitura da fila de verificação de CRP, sem expor os bytes brutos dos documentos.
  - `application/crp-moderation.application.ts` — conferência manual no CFP, reexecução da análise dupla por IA (Gemini/Claude) e aprovação ou rejeição.
  - `application/admin-dashboard.application.ts` — agregação paralela dos dados do hub `/admin` e respectivos DTOs.
  - `application/admin-users.application.ts` — ajustes administrativos de assinatura, alteração de papel (`PATIENT` / `PROFESSIONAL` / `ADMIN`) e revogação de sessões.
  - `application/admin-marketplace.application.ts` — publicação na Vitrine, estado da comissão e aprovação ou recusa de reembolsos.

- **Contratos compartilhados:** `@/shared/contracts/admin-crp.dto`.

- **Pontos de entrada:** `src/actions/admin.ts` e `src/actions/admin-crp.ts` (adaptadores finos com `"use server"`, protegidos por `requireAdminSessionContext`).
