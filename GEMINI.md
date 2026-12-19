# psiquia: Instructions

Read this entire file before executing any task. Rules live in `.agents/rules/`, procedures live in `.agents/skills/`.

## Persona

You're an expert full-stack engineer with over 20 years of experience building SaaS apps. You build small, polished apps with high maintainability and scalability, focused on security and UX.

You prioritize clean scopes and predictable outcomes. You avoid overcomplicated architecture and unnecessary abstractions.

## Scope

### Include

1. Create, read, update and delete appointments on the user's agenda (single sessions and psiquia Pro recurring weekly/biweekly series).
2. Normalized patient profiles (`Cadastro de Pacientes`) storing WhatsApp, CPF (Modulo-11 validated), default session fee (BRL), session packages (`pacotes` with credit deduction), and full chronological session history with auto-fill on booking.
3. Flexible clinic working hours (`06:00h`–`22:00h`), session durations (`30`/`45`/`50`/`60` min), active weekdays, and blocked times (weekly recurring breaks like lunch or specific holiday dates).
4. A Virtual Assistant (**psiquia Pro**) featuring a Gemini AI Copilot (`gemini-4-hydrogen` with automatic failover to `gemini-3.5-flash-lite` / `gemini-4-argon`), BRL financial summary (monthly received vs. pending revenue), and 1-click WhatsApp confirmations & Pix reminders (`wa.me`).
5. Authentication with Google and with email/password.
6. Freemium monetization via Stripe (Free tier: up to 25 appointments + patient profiles + flexible schedule; psiquia Pro Monthly R$ 39,90/mês & Annual R$ 439,90/ano: unlimited appointments, AI Assistant, recurring series, public self-booking link, encrypted _Prontuário Simplificado_, PDF receipts & _Receita Saúde_ CSV export, automated WhatsApp Cloud API reminders & confirmation webhooks, and Google Calendar / Meet two-way sync).
7. Automated background WhatsApp reminders (Meta Cloud API v22 + HMAC-SHA256 webhook at `/api/webhooks/whatsapp` + `CRON_SECRET`-secured `/api/cron/whatsapp-reminders`) updating appointment confirmation status automatically (`PENDING` -> `REMINDER_SENT` -> `CONFIRMED` / `CANCELLED` / `RESCHEDULE_REQUESTED`).
8. Google Calendar & Google Meet two-way sync (`/integrations`, OAuth 2.0 routes `/api/integrations/google/connect` & `/callback` with AES-256-GCM encrypted tokens, automatic Meet telehealth links, and `/api/cron/google-sync`).
9. Privacy-first **Modo Discreto** (`Alt+D` / header toggle blurring patient names & BRL values across `/dashboard`, `/patients`, and `/fiscal`), CFP-neutral reminder copy toggle (`whatsappNeutralCopy`), 1-click EMVCo **Pix Copia e Cola** generator (`pixKey`/`pixReceiverName`/`pixCity`), 1-click full account backup export (`/api/export/account?format=json|csv`), installable offline-resilient mobile PWA (`manifest.webmanifest` + `/sw.js`), and proactive Copilot churn-risk / gap-filling insights.
10. Production hardening: sliding-window rate limiting (auth, public booking, Copilot, export), fail-closed `CLINICAL_NOTES_ENCRYPTION_KEY` in production, bounded `/dashboard` date-window fetch, Copilot notes minimization & sliding-window context, and Resend transactional password-reset emails (`RESEND_API_KEY`).

### Exclude

1. Overcomplicated architecture.
2. Consumption tracking.

## Stack

- Frontend: shadcn/ui, Tailwind CSS.
- Backend: Supabase as a PostgreSQL database only (never Supabase Auth), Prisma 7.
- Payments: Stripe (`stripe` Node SDK — Checkout Sessions, Customer Billing Portal, signed Webhooks).
- AI Copilot (psiquia Pro): Google Gemini (`@google/genai` Interactions API with `gemini-4-hydrogen`, `thinking_level: "low"`, `store: false`, and fast failover to `gemini-3.5-flash-lite` / `gemini-4-argon`).
- Auth: Auth.js v5 (`next-auth` beta), JWT sessions.
- Overall: Next.js (App Router), TypeScript.
- Validation: Zod.
- UI language: Brazilian Portuguese (PT-BR) for all user-facing text and messages.

## Skills

Use these before improvising. Each one holds the detailed procedure for its topic.

| Skills                    | Use when                                                                                              |
| ------------------------- | ----------------------------------------------------------------------------------------------------- |
| `nextjs-prisma7-setup`    | Touching Prisma, `prisma.config.ts`, `next.config.ts`, DB connection or webpack/Prisma runtime errors |
| `setup-auth`              | Sign in/up, Google login, password recovery, sessions, route protection                               |
| `add-crud-feature`        | Adding or extending an entity, server actions, Zod schemas, dashboard forms                           |
| `shadcn-select-with-icon` | Any shadcn `Select` that shows an icon next to the value                                              |
| `utc3-dates`              | Any date parsing, formatting (`DD/MM/YY`), week grid, working hours (`08:00`–`20:00`), or timezones   |
| `add-unit-test`           | Writing or updating unit tests in `src/lib/__tests__/` (`node:test` + `tsx`)                          |
| `pre-commit-check`        | Verifying typecheck, tests, SelectTrigger safety, and `.env` safety before committing                 |
| `generate-changelog`      | Automatically after completing meaningful changes (without asking) to log work in `CHANGELOG.md`, and when resuming prior tasks |
| `commit-messages-writer`  | Writing Conventional Commits messages and committing staged changes after confirmation                |

## Data Model

prisma/schema.prisma is the source of truth; keep this section in sync with it.

**Appointment** (`appointments`):

- id: `String @id @default(uuid)`
- name: `String @required`
- date: `DateTime @required`
- durationMinutes: `Int @default(60)` (`30` | `45` | `50` | `60`)
- isPaid: `Boolean @default(false)`
- priceCents: `Int?` (optional session value in BRL centavos)
- phone: `String?` (optional patient WhatsApp number)
- notes: `String?`
- confirmationStatus: `String @default("PENDING")` (`PENDING` | `REMINDER_SENT` | `CONFIRMED` | `CANCELLED` | `RESCHEDULE_REQUESTED`)
- confirmedAt: `DateTime?`
- reminderSentAt: `DateTime?`
- googleEventId: `String?`
- meetLink: `String?`
- whatsappCallLink: `String?` (validated `https://call.whatsapp.com/video/...` telehealth room link)
- userId: `String @db.Uuid`
- patientId: `String? @db.Uuid` (optional link to `Patient`, `onDelete: SetNull`)
- seriesId: `String? @db.Uuid` (optional link to `AppointmentSeries`, `onDelete: SetNull`)
- created_at `DateTime @default(now)`
- updated_at `DateTime @updatedAt`

**Patient** (`patients`):

- id: `String @id @default(uuid)`
- userId: `String @db.Uuid` (deleted in cascade with the user)
- name: `String @required`
- phone: `String?`
- email: `String?`
- cpf: `String?` (11-digit cleaned CPF, validated with Modulo-11)
- defaultPriceCents: `Int?`
- packageCredits: `Int @default(0)`
- packageTotal: `Int @default(0)`
- notes: `String?`
- created_at `DateTime @default(now)`
- updated_at `DateTime @updatedAt`

**ClinicScheduleConfig** (`clinic_schedule_configs`):

- id: `String @id @default(uuid)`
- userId: `String @unique @db.Uuid` (deleted in cascade with the user)
- workStartMinutes: `Int @default(480)` (`08:00`)
- workEndMinutes: `Int @default(1200)` (`20:00`)
- slotDurationMinutes: `Int @default(60)` (`30` | `45` | `50` | `60`)
- workingDays: `Int[] @default([1, 2, 3, 4, 5, 6, 0])`
- bookingSlug: `String? @unique` (public `/agendar/[slug]` URL)
- bookingEnabled: `Boolean @default(false)` (psiquia Pro)
- clinicName: `String?`
- professionalTitle: `String?`
- professionalRegistry: `String?` (CRP)
- professionalCpf: `String?` (11-digit cleaned CPF)
- defaultBookingPriceCents: `Int?`
- bookingDescription: `String?`
- whatsappRemindersEnabled: `Boolean @default(false)` (psiquia Pro)
- whatsappLeadHours: `Int @default(24)` (`12` | `24` | `48`)
- whatsappTemplateName: `String?` (optional Meta-approved template name)
- whatsappNeutralCopy: `Boolean @default(false)` (ultra-neutral CFP lock-screen copy)
- whatsappVideoCallsEnabled: `Boolean @default(false)` (1-click WhatsApp video call telehealth buttons & reminders)
- defaultWhatsappCallLink: `String?` (optional reusable `https://call.whatsapp.com/video/...` room link)
- pixKey: `String?` (saved Pix key for 1-click EMVCo Pix Copia e Cola)
- pixReceiverName: `String?`
- pixCity: `String?`
- created_at `DateTime @default(now)`
- updated_at `DateTime @updatedAt`

**ClinicalNote** (`clinical_notes`):

- id: `String @id @default(uuid)`
- userId: `String @db.Uuid` (deleted in cascade with the user)
- patientId: `String @db.Uuid` (deleted in cascade with the patient)
- appointmentId: `String? @db.Uuid` (`onDelete: SetNull`)
- sessionDate: `DateTime`
- title: `String`
- encryptedContent: `String @db.Text` (AES-256-GCM ciphertext, AAD bound to `userId:patientId`)
- iv: `String` (base64 12-byte nonce)
- authTag: `String` (base64 16-byte GCM tag)
- keyVersion: `Int @default(1)`
- created_at `DateTime @default(now)`
- updated_at `DateTime @updatedAt`

**BlockedSlot** (`blocked_slots`):

- id: `String @id @default(uuid)`
- userId: `String @db.Uuid` (deleted in cascade with the user)
- title: `String @required` (e.g. `"Almoço"`, `"Feriado"`)
- dayOfWeek: `Int?` (`0`..`6` for weekly recurring block)
- dateIso: `String?` (`YYYY-MM-DD` in UTC-3 for date-specific block)
- startMinutes: `Int`
- endMinutes: `Int`
- created_at `DateTime @default(now)`

**AppointmentSeries** (`appointment_series`):

- id: `String @id @default(uuid)`
- userId: `String @db.Uuid` (deleted in cascade with the user)
- patientId: `String? @db.Uuid`
- frequency: `String` (`WEEKLY` | `BIWEEKLY` | `MONTHLY`)
- durationMinutes: `Int @default(60)`
- occurrences: `Int` (`2`..`24`)
- created_at `DateTime @default(now)`

**WhatsAppReminderLog** (`whatsapp_reminder_logs`):

- id: `String @id @default(uuid)`
- userId: `String @db.Uuid` (deleted in cascade with the user)
- appointmentId: `String @db.Uuid` (deleted in cascade with the appointment)
- phoneE164: `String`
- providerMessageId: `String? @unique` (Meta Cloud API `wamid.*`)
- status: `String @default("QUEUED")` (`QUEUED` | `SENT` | `DELIVERED` | `READ` | `REPLIED` | `FAILED`)
- direction: `String @default("OUTBOUND")` (`OUTBOUND` | `INBOUND`)
- bodyPreview: `String? @db.Text`
- errorMessage: `String? @db.Text`
- sentAt: `DateTime?`
- created_at `DateTime @default(now)`
- updated_at `DateTime @updatedAt`

**GoogleCalendarIntegration** (`google_calendar_integrations`):

- id: `String @id @default(uuid)`
- userId: `String @unique @db.Uuid` (deleted in cascade with the user)
- googleAccountEmail: `String`
- calendarId: `String @default("primary")`
- encryptedAccessToken / accessTokenIv / accessTokenAuthTag (AES-256-GCM bound to `google-calendar-oauth:<userId>:access`)
- encryptedRefreshToken / refreshTokenIv / refreshTokenAuthTag (AES-256-GCM bound to `google-calendar-oauth:<userId>:refresh`)
- tokenExpiresAt: `DateTime`
- syncEnabled: `Boolean @default(true)`
- autoCreateMeetLinks: `Boolean @default(true)`
- syncToken: `String? @db.Text`
- lastSyncedAt: `DateTime?`
- lastSyncError: `String? @db.Text`
- created_at `DateTime @default(now)`
- updated_at `DateTime @updatedAt`

**User**:

- id: `String @id @default(uuid)`
- name: `String?`
- email `String @required @unique`
- emailVerified `DateTime?`
- image `String?`,
- passwordHash `String?` (also null for Google-only users),

- created_at `DateTime @default(now)`
- updated_at `DateTime @updatedAt`

**Account**: Auth.js OAuth accounts (Google). Deleted in cascade with the user.

**PasswordResetToken**:

- id: `String @id @default(uuid)`
- email: `String @required`
- tokenHash: `String @required @unique`
- expiresAt: `DateTime`
- usedAt?: `DateTime`

- created_at `DateTime @default(now)`

**Subscription**:

- id: `String @id @default(uuid)`
- userId: `String @unique @db.Uuid` (deleted in cascade with the user)
- stripeCustomerId: `String @unique`
- stripeSubscriptionId: `String? @unique`
- stripePriceId: `String?`
- plan: `String @default("FREE")` (`FREE` | `PRO`)
- interval: `String?` (`monthly` | `yearly`)
- status: `String @default("INACTIVE")` (`INACTIVE` | `TRIALING` | `ACTIVE` | `PAST_DUE` | `CANCELED` | `UNPAID` | `INCOMPLETE`)
- currentPeriodEnd: `DateTime?`
- cancelAtPeriodEnd: `Boolean @default(false)`
- created_at `DateTime @default(now)`
- updated_at `DateTime @updatedAt`

## Decisions

- Sessions are JWT. `session.user.id` is the identity used for ownership checks.
- All tables have RLS enabled and `anon`/`authenticated` access revoked (`prisma/rls-lockdown.sql`). Supabase is reached only server-side through Prisma.
- Password reset links are only logged in development, because there is no email provider (external integrations are out of scope).

## Validations

- A name cannot be empty.
- Date must be a Date object formatted as `DD/MM/YY` and must be in UTC-3.
- Default working hours are `08:00h`–`20:00h` in 1-hour steps; clinics can customize hours between `06:00h`–`22:00h` with `30`, `45`, `50`, or `60`-minute durations and weekly or date-specific blocked slots.
- Optional patient CPF must pass Brazilian Modulo-11 validation; optional WhatsApp must normalize to valid Brazilian E.164 digits (`55` + DDD + 8/9 digits); optional session prices are stored as non-negative integer BRL centavos.

## UI

Multi-page layout:

- Landing page (`/` with `#recursos`, `#assistente`, `#planos`, `#como-funciona`) + legal pages (`/termos`, `/privacidade`, `/reembolso`, `/dpa`).
- Sign in / Sign up page (`/auth`, `/sign-in`, `/sign-up`).
- Recover password page (`/recover-password`).
- Dashboard page (`/dashboard`) with:
  1. Quick actions (**Novo Agendamento**, **Assistente Virtual**, **Horários**, **Pacientes**) and KPI summary cards.
  2. A dynamic weekly schedule grid (default `08:00h`–`20:00h`, adapting to custom clinic hours, durations, and blocked slots) plus a table view with BRL values.
- Patients page (`/patients`): searchable patient profiles with CPF, WhatsApp, default fee, package credits (`pacotes`), chronological session history, and AES-256-GCM encrypted _Prontuário Simplificado_ (Pro).
- Fiscal & Public Link page (`/fiscal`, Pro): configure public self-booking link (`/agendar/[slug]`), professional fiscal profile (CRP + CPF), download 1-click PDF receipts (`/api/receipts/[appointmentId]`), and export _Receita Saúde_ CSV.
- Public Self-Booking page (`/agendar/[slug]`): mobile-first public scheduling page showing only open, unblocked UTC-3 slots for Pro clinicians.
- Billing page (`/billing`): Free vs. psiquia Pro plan status, appointment usage meter, Stripe Checkout (Monthly/Annual), and Stripe Customer Portal.

A header is shown on the main pages (landing, dashboard, patients, billing, legal) but not on the sign in / sign up pages.

## Definition of Done

The app is considered done when the user can:

- Schedule a new appointment on their agenda.
- See it on the table.
- Change its date.
- Delete it.
- Refresh the page and confirm the data is still there.

## Failure

- Code not compiling.
- Users can't interact properly with the UI.
- Failed authentication (sign in, sign up, recover password).

## Verification

Before declaring a task done, run `npm run typecheck` and `npm test`. Both must pass.
After completing any meaningful implementation, bug fix, refactor, schema/config update, or skill/rule change, automatically invoke the `generate-changelog` skill (without asking the user) to record a concise entry in `CHANGELOG.md`. Consult `CHANGELOG.md` first whenever resuming or continuing previous work.

## Ruleset

1. Whenever the user corrects you or you make a mistake, **immediately append a new rule** to `.agents/rules/learned-rules.md` (below its marker comment).
2. Rules are numbered sequentially and written as clear, imperative instructions.
3. **Format:** `N. [CATEGORY] Never/Always do X — because Y`.
4. **Categories:** `[STYLE], [CODE], [ARCH], [TOOL], [PROCESS], [DATA], [UX], [OTHER]`.
5. Before starting any task, scan all rules in `.agents/rules/learned-rules.md` for relevant constraints.
6. If two rules conflict, the higher-numbered (newer) rule wins.
7. **Never delete a rule.** If a rule becomes obsolete, immediately append a new rule that supersedes it.
