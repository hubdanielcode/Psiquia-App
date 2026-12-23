# Rules — Database (Psiquia)

- O Supabase é usado **apenas** como PostgreSQL (nunca Supabase Auth).
- `prisma/schema.prisma` é a fonte de verdade do schema.
- Não altere `prisma/schema.prisma` durante refatorações estruturais sem necessidade real e aprovação explícita.
- Toda tabela mapeada via `@@map(...)` deve constar em `prisma/rls-lockdown.sql` com RLS habilitado e privilégios revogados de `anon` e `authenticated`.
- Evite consultas Prisma dentro de loops (`for`/`map` com `await prisma...`); prefira `Promise.all`, `findMany` ou transações.
- Ao evoluir o schema para produção, priorize migrations versionadas em `prisma/migrations/` em vez de depender apenas de `prisma db push`.
