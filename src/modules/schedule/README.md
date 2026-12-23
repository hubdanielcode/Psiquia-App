# Module: `schedule`

Gerencia configuração de horários de atendimento (`06:00`–`22:00`), duração de sessão (`30`/`45`/`50`/`60` min), dias ativos e bloqueios semanais/por data.

- **Application**: `application/schedule.application.ts`
- **Shared dependencies**: `@/shared/schedule/schedule-mappers`, `@/shared/database`, `@/shared/contracts/action-result`
- **Entry point**: `src/actions/schedule.ts` (adaptador fino `"use server"`)
- **Tests**: `src/lib/__tests__/clinic-utils.test.ts` (ou equivalente) e `src/lib/__tests__/shared-foundation.test.ts`
