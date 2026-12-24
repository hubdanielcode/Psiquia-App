# Módulo `directory`

Gerencia a Vitrine pública de psicólogos (`/psicologos`), o painel de divulgação (`/divulgacao`) e o envio de CRP para verificação.

- **Aplicação:**
  - `application/directory-search.application.ts` — busca pública, filtros, elegibilidade, ordenação com Ultra/Admin primeiro e notas médias. Nunca seleciona `crpDocumentData`.
  - `application/marketing-dashboard.application.ts` — painel do profissional com leads, comissão, estado do CRP e Stripe Connect.
  - `application/directory-profile.application.ts` — publicação do perfil na Vitrine, aceite de comissão, prontidão do Stripe Connect e elegibilidade do CRP.
  - `application/crp-submission.application.ts` — envio de CRP e documentos; persiste os dados **antes** da pré-análise por IA dupla, com limite de 25 segundos.
  - `application/profile-hub.application.ts` — leitura e atualização do perfil da conta e do perfil profissional público.

- **Pontos de entrada:** `src/actions/directory.ts` e `src/actions/profile.ts` (adaptadores finos com `"use server"`, sessão, rate limit, Zod e `revalidatePath`).

- **Regras sensíveis:** o rate limit público fica no ponto de entrada; as decisões de comissão e elegibilidade pertencem exclusivamente ao módulo.
