# ADR-002: Fronteiras entre módulos e proibição de imports entre Actions

- **Estado:** Aceito
- **Data:** 23/12/2026

## Contexto

Todos os arquivos de `src/actions/` importavam `ActionResult` de `@/actions/auth`. Além disso, `patients.ts` importava `AppointmentDTO` de `appointments.ts`, `tax.ts` importava `BookingAndFiscalProfileDTO` de `booking.ts`, e `admin.ts` importava `getAdminCrpQueueForCurrentUser` e `AdminCrpSubmissionDTO` de `admin-crp.ts`. Essas dependências acoplavam pontos de entrada que deveriam ser independentes.

## Decisão

- Mover `ActionResult` e DTOs compartilhados para `src/shared/contracts/`.
- Proibir imports `@/actions/*` dentro de `src/actions/*`, `src/modules/*` e `src/shared/*`.
- Serviços e casos de uso em `src/modules/*/application/` não chamam `auth()`, `cookies()`, `headers()` ou `revalidatePath()`.
- Um módulo não deve importar detalhes internos de outro módulo; integrações entre contextos devem ocorrer por contratos e interfaces públicas explícitas.

## Consequências

- Os pontos de entrada tornam-se independentes e mais fáceis de evoluir ou substituir.
- O reuso ocorre por `src/shared/` ou por interfaces públicas dos módulos, nunca por outra Action.
- Mudanças internas em um módulo têm menor probabilidade de quebrar consumidores externos.
