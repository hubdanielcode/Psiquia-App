# Workflow: Release

1. Garantir working tree limpa e revisada na branch alvo.
2. Conferir `prisma/rls-lockdown.sql` contra todos os modelos de `prisma/schema.prisma`.
3. Executar `npm run typecheck`, `npm test` e `npm run build`.
4. Confirmar variáveis de ambiente necessárias em `.env.example` (sem valores reais).
5. Solicitar confirmação explícita antes de criar commits, tags ou push.
