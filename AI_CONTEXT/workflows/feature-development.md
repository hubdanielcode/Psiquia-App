# Workflow: Feature Development

1. Ler `AI_CONTEXT/AGENTS.md` e o `README.md` do módulo alvo.
2. Definir contrato (Zod + DTO em `src/shared/contracts/` se compartilhado).
3. Implementar pure core + testes unitários.
4. Implementar caso de uso em `src/modules/<dominio>/application/`.
5. Conectar ao adaptador em `src/actions/` ou rota em `src/app/`.
6. Executar `npm run typecheck` e `npm test`.
