# Workflow: Code Review

1. Verificar fronteiras de dependência (`AI_CONTEXT/architecture/dependency-rules.md`).
2. Verificar isolamento de dados (`userId` da sessão + ownership nas queries + `select` explícito).
3. Verificar se nenhum segredo ou `.env*` real foi incluído.
4. Verificar se erros usam `logSafeError` e `getFriendlyErrorMessage`.
5. Confirmar que `npm run typecheck` e `npm test` passam sem testes ignorados ou enfraquecidos.
