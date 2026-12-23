# Module: `appointments`

Gerencia agendamentos, séries recorrentes, conflitos de horário, janela do `/painel`, pagamentos, ciclo de vida de leads e links do Google Meet.

- **Application**:
  - `application/appointments-helpers.server.ts` — `CONFLICT_WINDOW_MS`, `assertFreeAppointmentCapacity`, `syncAcquisitionLeadPaymentStatus`, `handleAcquisitionLeadsOnAppointmentDelete` (reutilizando `resolveLeadStatusOnAppointmentDelete`).
  - `application/appointments-queries.application.ts` — `getDashboardAppointmentsForUser` e `getAppointmentsInRangeForUser`.
  - `application/appointments-mutations.application.ts` — criação, série recorrente, atualização, status de pagamento, exclusão e geração de link Google Meet.
- **Shared / Cross-module dependencies**:
  - `@/shared/contracts/appointments.dto` (`AppointmentDTO`, `serializeAppointment`)
  - `@/shared/schedule/schedule-guard.server` (`loadUserScheduleGuard`)
  - `@/modules/patients/application/patient-linking.application` (`resolveOrCreatePatientIdInTx`)
- **Entry point**: `src/actions/appointments.ts` (adaptador fino `"use server"`).
- **Critical rules**: Limite Free (25 agendamentos sob `pg_advisory_xact_lock`), bloqueio de edição/exclusão durante holds ativos de pagamento, UTC-3 e verificação de conflitos.
