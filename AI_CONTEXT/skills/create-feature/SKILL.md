# Skill: Create Feature

1. Identifique o domínio em `src/modules/<dominio>/` (consulte `AI_CONTEXT/architecture/module-boundaries.md`).
2. Se houver regra de negócio sem I/O, implemente como função pura e teste em `src/lib/__tests__/*.test.ts`.
3. Crie o caso de uso em `src/modules/<dominio>/application/` recebendo `userId` explícito (nunca chame `auth()` dentro do caso de uso).
4. Exponha a entrada em `src/actions/<dominio>.ts` apenas para autenticar, aplicar rate limit (se aplicável), validar com Zod, chamar o caso de uso, revalidar rotas e retornar `ActionResult` de `@/shared/contracts/action-result`.
5. Rode `npm run typecheck` e `npm test`.
