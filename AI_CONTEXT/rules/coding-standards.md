# Rules — Coding Standards (Psiquia)

1. Nomes de arquivos internos, pastas, funções e tipos em **inglês**; textos exibidos ao usuário e rotas públicas em **português (PT-BR)**.
2. Evite overengineering: prefira funções puras e módulos pequenos a classes, repositories genéricos ou frameworks internos.
3. Server Actions (`src/actions/*.ts`) devem ser adaptadores finos: autenticar, aplicar rate limit (quando sensível/público), validar com Zod, delegar ao caso de uso em `src/modules/`, revalidar rotas e retornar `ActionResult`.
4. Nunca importe outro arquivo de `@/actions/*` dentro de uma Action, módulo ou componente para compartilhar tipos — use `@/shared/contracts/*`.
5. Sempre trate datas de agenda em **UTC-3** usando `src/lib/date-utils.ts`.
6. Valores monetários são armazenados como inteiros em **centavos BRL** (`>= 0`).
