# ADR-002: Module Boundaries and Zero Cross-Action Imports

- **Status**: Accepted
- **Date**: 2026-12-23

## Context

Todos os arquivos de `src/actions/` importavam `ActionResult` de `@/actions/auth`. Além disso, `patients.ts` importava `AppointmentDTO` de `appointments.ts`, `tax.ts` importava `BookingAndFiscalProfileDTO` de `booking.ts`, e `admin.ts` importava `getAdminCrpQueueForCurrentUser` e `AdminCrpSubmissionDTO` de `admin-crp.ts`.

## Decision

- Mover `ActionResult` e DTOs compartilhados para `src/shared/contracts/`.
- Proibir imports `@/actions/*` dentro de `src/actions/*`, `src/modules/*` e `src/shared/*`.
- Serviços e casos de uso em `src/modules/*/application/` nunca chamam `auth()`, `cookies()`, `headers()` ou `revalidatePath()`.

## Consequences

- Entry points tornam-se independentes e fáceis de evoluir ou substituir.
- Reuso de código acontece via `src/shared/` ou casos de uso de `src/modules/`, nunca via outra Action.
