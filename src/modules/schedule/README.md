# Módulo `schedule`

Gerencia a configuração dos horários de atendimento (`06:00`–`22:00`), a duração das sessões (`30`, `45`, `50` ou `60` minutos), os dias ativos e os bloqueios semanais ou por data.

- **Aplicação:** `application/schedule.application.ts`.

- **Dependências compartilhadas:** `@/shared/schedule/schedule-mappers`, `@/shared/database` e `@/shared/contracts/action-result`.

- **Ponto de entrada:** `src/actions/schedule.ts` (adaptador fino com `"use server"`).

- **Testes:** `tests/clinic-utils.test.ts` (ou equivalente) e `tests/shared-foundation.test.ts`.
