# Architecture Decisions (Índice)

Os registros completos ficam em `docs/adr/`. Resumo das decisões ativas:

1. **ADR-001 — Monólito Modular**: Mantemos uma única aplicação Next.js organizada por domínios em `src/modules/` e código transversal em `src/shared/`, sem microserviços nem abstrações dogmáticas.
2. **ADR-002 — Fronteiras de Módulos e Proibição de Cross-Action Imports**: Server Actions são entry points públicos; nenhuma Action importa outra Action ou tipos dela. Contratos compartilhados vivem em `src/shared/contracts/`.
3. **ADR-003 — Estratégia de Migração Incremental (Adapter/Facade)**: Arquivos em `src/actions/` permanecem como adaptadores finos delegando para `src/modules/`, preservando contratos de componentes e rotas enquanto o legado é reduzido sem regressões.
4. **ADR-004 — Estratégia de Testes (`node:test`)**: O runner oficial é `node:test` executado via `tsx --require ./test-setup.cjs --test src/lib/__tests__/*.test.ts`. A configuração legada de Vitest não é o runner ativo e não deve ser misturada com `node:test`.
5. **ADR-005 — Infraestrutura e Configuração Compartilhada**: Helpers transversais (`getAppBaseUrl`, `loadUserScheduleGuard`, `mapScheduleConfigRow`, `formatReceiptNumber`, `isUserPro`) vivem fora de módulos de provedores específicos (ex.: fora de `stripe.ts`).
