# Módulo `appointments`

Gerencia agendamentos, séries recorrentes, conflitos de horário, janela do `/painel`, pagamentos, ciclo de vida de leads e links do Google Meet.

- **Aplicação:**
  - `application/appointments-helpers.server.ts` — `CONFLICT_WINDOW_MS`, `assertFreeAppointmentCapacity`, `syncAcquisitionLeadPaymentStatus` e `handleAcquisitionLeadsOnAppointmentDelete`, reutilizando `resolveLeadStatusOnAppointmentDelete`.
  - `application/appointments-queries.application.ts` — `getDashboardAppointmentsForUser` e `getAppointmentsInRangeForUser`.
  - `application/appointments-mutations.application.ts` — criação, séries recorrentes, atualização, estado de pagamento, exclusão e geração de links do Google Meet.

- **Dependências compartilhadas e entre módulos:**
  - `@/shared/contracts/appointments.dto` (`AppointmentDTO`, `serializeAppointment`).
  - `@/shared/schedule/schedule-guard.server` (`loadUserScheduleGuard`).
  - `@/modules/patients/application/patient-linking.application` (`resolveOrCreatePatientIdInTx`).

- **Ponto de entrada:** `src/actions/appointments.ts` (adaptador fino com `"use server"`).

- **Regras críticas:** limite Free de 25 agendamentos protegido por `pg_advisory_xact_lock`; bloqueio de edição e exclusão durante retenções de pagamento ativas; uso de UTC-3 e verificação de conflitos.
