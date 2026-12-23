# Module: `directory`

Gerencia a Vitrine pública de psicólogos (`/psicologos`), o painel de divulgação (`/divulgacao`) e o envio de CRP para verificação.

- **Application**:
  - `application/directory-search.application.ts` — busca pública (filtros, elegibilidade, ordenação Ultra/Admin primeiro e notas médias). Nunca seleciona `crpDocumentData`.
  - `application/marketing-dashboard.application.ts` — painel do profissional: leads, comissão, estado do CRP e do Stripe Connect.
  - `application/directory-profile.application.ts` — publicação do perfil na Vitrine (aceite de comissão, Stripe Connect pronto, elegibilidade de CRP).
  - `application/crp-submission.application.ts` — envio de CRP e documentos; persiste **antes** da pré-análise por IA dupla (limite de 25 s).
  - `application/profile-hub.application.ts` — leitura e atualização do perfil de conta e perfil profissional público.
- **Entry points**: `src/actions/directory.ts` e `src/actions/profile.ts` (adaptadores finos `"use server"`: sessão, rate limit, Zod, `revalidatePath`).
- **Regras sensíveis**: o rate limit público fica no entry point; a decisão de comissão e de elegibilidade vive só no módulo.
