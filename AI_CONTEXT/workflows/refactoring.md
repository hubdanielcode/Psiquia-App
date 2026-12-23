# Workflow: Refactoring

1. Confirmar baseline verde (`npm run typecheck` + `npm test`).
2. Escolher uma fatia pequena (um módulo ou um acoplamento transversal).
3. Extrair para `src/shared/` ou `src/modules/<dominio>/` mantendo adaptadores compatíveis.
4. Verificar ausência de imports cross-action e regressões.
5. Executar `npm run typecheck`, `npm test` e `npm run build` ao final do ciclo.
6. Atualizar `docs/architecture/refactoring-roadmap.md`.
