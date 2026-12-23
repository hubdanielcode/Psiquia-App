# Skill: Debug System

1. Reproduza o sintoma com evidência (logs seguros, teste unitário ou `typecheck`).
2. Localize o domínio dono da regra em `src/modules/` ou `src/lib/`.
3. Corrija a causa raiz sem afrouxar validações, ownership, RLS ou testes.
4. Adicione um teste de regressão em `src/lib/__tests__/` e valide `npm run typecheck` e `npm test`.
