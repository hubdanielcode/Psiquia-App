# Module Boundaries — Psiquia

Cada módulo representa um contexto de negócio claro e possui um `README.md` com suas responsabilidades e limites.

| Módulo | Responsabilidade Principal | Legado Relacionado |
| --- | --- | --- |
| `authentication` | Login, cadastro, verificação de e-mail, reset de senha, sessão | `src/actions/auth.ts`, `src/auth.ts`, `src/auth.config.ts` |
| `patients` | Cadastro de pacientes, pacotes, histórico e vínculo com agenda | `src/actions/patients.ts` |
| `appointments` | Agendamentos, recorrência, conflitos, pagamento e Meet link | `src/actions/appointments.ts` |
| `schedule` | Horários de atendimento, duração de sessão e bloqueios | `src/actions/schedule.ts` |
| `booking` | Link público `/agendar/[slug]`, disponibilidade e checkout de reserva | `src/actions/booking.ts` |
| `clinical` | Prontuário criptografado (AES-256-GCM), documentos clínicos e verificação | `src/actions/clinical-notes.ts`, `src/actions/clinical-documents.ts`, `src/actions/document-verification.ts` |
| `billing` | Assinaturas Pro/Ultra, Pix, Stripe Checkout, Portal, Connect e reembolsos | `src/actions/billing.ts`, `src/actions/connect.ts` |
| `directory` | Vitrine pública de psicólogos, filtros e métricas de divulgação | `src/actions/directory.ts` |
| `tax` | Perfil fiscal, recibos e exportação Receita Saúde | `src/actions/tax.ts` |
| `reviews` | Avaliações verificadas de pacientes após consulta | `src/actions/reviews.ts` |
| `integrations` | Google Calendar/Meet e Meta WhatsApp Cloud API | `src/actions/integrations.ts` |
| `assistant` | Copiloto Gemini (chat/áudio, contexto, sanitização de propostas) | `src/actions/assistant.ts` |
| `admin` | Painel administrativo, fila CRP, usuários, leads e reembolsos | `src/actions/admin.ts`, `src/actions/admin-crp.ts` |

## Recursos Compartilhados (`src/shared/`)

- `src/shared/contracts/` — Tipos compartilhados (`ActionResult`, `AppointmentDTO`, `BookingAndFiscalProfileDTO`, `AdminCrpSubmissionDTO`).
- `src/shared/config/` — Configuração independente de provedores (`app-url.ts`).
- `src/shared/auth/` — Wrappers de contexto de sessão e autorização.
- `src/shared/database/` — Re-export canônico do singleton Prisma.
- `src/shared/errors/` — Logs seguros e tradução de erros para PT-BR.
- `src/shared/schedule/` — Mapper puro e loader compartilhado de `ClinicScheduleConfig` + `BlockedSlot`.
- `src/shared/billing/` — Verificação centralizada de acesso Pro/Ultra (`isUserPro`) e utilitários de recibo (`formatReceiptNumber`).
