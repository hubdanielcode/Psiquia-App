# Módulo `patients`

Gerencia cadastro de pacientes, pacotes de sessões, histórico cronológico e vínculo com agendamentos.

- **Domínio:**
  - `domain/patient-name.ts` — normalização pura de nomes, reutilizada por `patients` e `appointments`.
  - `domain/patient-mappers.ts` — `PatientDTO`, `PatientHistoryDTO` e mapper puro `serializePatient`.

- **Aplicação:**
  - `application/patient-linking.application.ts` — `linkUnlinkedAppointmentsToPatient`, `syncUnlinkedAgendaPatients` e `resolveOrCreatePatientIdInTx`, fonte única do vínculo paciente↔agenda.
  - `application/patients.application.ts` — casos de uso de listagem, histórico, criação, conversão de agendamento, atualização, adição de pacote e exclusão.
  - `application/patient-portal.application.ts` — consultas e documentos do portal do paciente e ativação de conta profissional (`SUBMITTED`).

- **Pontos de entrada:** `src/actions/patients.ts` e `src/actions/patient-portal.ts` (adaptadores finos com `"use server"`).

- **Nota de evolução:** `listPatientsForUser` ainda chama `syncUnlinkedAgendaPatients` para preservar o comportamento atual; avaliar mover essa reconciliação para uma operação explícita no futuro.
