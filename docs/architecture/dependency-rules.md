# Dependency Rules — Psiquia

## Direção permitida

```text
Next.js app / route handlers
  -> module presentation (or src/actions as legacy adapters)
  -> module application
  -> module domain

module infrastructure
  -> implements ports/contracts consumed by application/domain

shared
  -> transversal application capabilities; never owns business rules

lib
  -> pure, framework-independent primitives; never imports shared or modules
```

## Regras

1. **Zero cross-action imports:** arquivos em `src/actions/` não importam funções nem tipos de outros arquivos de `src/actions/`.
2. **Core sem I/O:** `domain` não importa `infrastructure`, `presentation`, Prisma, Next.js, `server-only`, `node:*` ou `process.env`.
3. **Application sem framework:** `application` não importa UI, `src/app`, `src/components`, `src/actions`, Prisma nem SDK concreto de provedor. Dependências externas entram por ports.
4. **Infrastructure implementa, não define política:** detalhes de banco, SDK e provedores ficam em `infrastructure`; contratos consumidos por casos de uso ficam nas camadas internas.
5. **Presentation adapta protocolos:** Server Actions, Route Handlers, schemas de entrada e componentes não implementam regras de negócio.
6. **Sem acesso a internos de outro módulo:** integrações entre contextos usam contratos/serviços públicos e não caminhos internos arbitrários.
7. **Shared não é domínio global:** somente capacidades transversais sem proprietário único podem ficar em `src/shared`.
8. **Lib é independente:** `src/lib` não importa `src/modules`, `src/shared`, Next.js, Prisma ou SDKs externos. Não colocar regras de negócio em `lib`.
9. **Client Components seguros:** componentes cliente não podem importar módulos que dependam direta ou indiretamente de `node:*` ou `server-only`.
10. **Sem duplicação de mappers críticos:** `ClinicScheduleConfig` + `BlockedSlot`, `AppointmentDTO` e `receiptNumber` têm uma única implementação compartilhada.

## Estado da migração

Os consumidores e testes foram atualizados para os caminhos canônicos; não devem ser adicionadas fachadas de compatibilidade em `src/lib`.
