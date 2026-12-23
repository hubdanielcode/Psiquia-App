# Dependency Rules — Psiquia

## Direção Permitida

```text
app / components
  -> actions (adaptadores "use server")
  -> modules/*/application
  -> modules/*/domain  |  shared/*  |  lib/*-utils (puros)
  -> modules/*/infrastructure  |  lib/prisma  |  provedores externos
```

## Proibições Estritas

1. **Zero cross-action imports**: Um arquivo em `src/actions/` não importa funções nem tipos de outro arquivo em `src/actions/`.
2. **Services e módulos de domínio não importam Actions nem UI**: Nenhum arquivo em `src/modules/*/application`, `domain/` ou `src/shared/` importa de `@/actions/*`, `src/app/*` ou `src/components/*`.
3. **Pure core sem I/O**: Regras puras nunca importam `@/lib/prisma`, `node:*`, `next/headers`, `next/cache` ou `process.env`.
4. **Provedores não carregam config genérica**: Módulos não relacionados a Stripe não devem importar `getAppBaseUrl` de `@/lib/stripe` — use `@/shared/config/app-url`.
5. **Client Components seguros**: Nenhum componente cliente pode importar módulos que dependam direta ou indiretamente de `node:*` ou `server-only`.
6. **Sem duplicação de mappers críticos**: `ClinicScheduleConfig` + `BlockedSlot`, `AppointmentDTO` e `receiptNumber` têm uma única implementação compartilhada.
