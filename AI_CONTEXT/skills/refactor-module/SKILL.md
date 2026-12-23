# Skill: Refactor Module

1. Mapeie todas as exportações públicas e consumidores do módulo antes de mover código.
2. Separe em pequenas etapas: contratos -> regras puras -> casos de uso -> adaptador fino em `src/actions/`.
3. Nunca altere comportamento funcional nem o schema Prisma durante uma refatoração estrutural.
4. Remova imports cross-action e duplicações reutilizando `src/shared/`.
5. Valide `npm run typecheck` e `npm test` após cada fatia.
