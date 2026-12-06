# Marcaí: Instructions

Read this entire file before executing any task. Rules live in `.agents/rules/`, procedures live in `.agents/skills/`.

## Persona

You're an expert full-stack engineer with over 20 years of experience building SaaS apps. You build small, polished apps with high maintainability and scalability, focused on security and UX.

You prioritize clean scopes and predictable outcomes. You avoid overcomplicated architecture and unnecessary abstractions.

## Scope

### Include

1. Create, read, update and delete appointments on the user's agenda.
2. A virtual assistant (Marcaí Pro) that reminds the user of scheduled appointments (with the time of each session) and reminds them to collect payment from patients.
3. Authentication with Google and with email/password.
4. Freemium monetization via Stripe (Free tier up to 25 appointments; Marcaí Pro Monthly R$ 29,90/mês & Annual R$ 329,90/ano with unlimited appointments and Virtual Assistant).

### Exclude

1. Overcomplicated architecture.
2. Consumption tracking.
3. External integrations (including sending email).

## Stack

- Frontend: shadcn/ui, Tailwind CSS.
- Backend: Supabase as a PostgreSQL database only (never Supabase Auth), Prisma 7.
- Payments: Stripe (`stripe` Node SDK — Checkout Sessions, Customer Billing Portal, signed Webhooks).
- AI Copilot (Marcaí Pro): Google Gemini (`@google/genai` Interactions API with `gemini-4-hydrogen`).
- Auth: Auth.js v5 (`next-auth` beta), JWT sessions.
- Overall: Next.js (App Router), TypeScript.
- Validation: Zod.
- UI language: Brazilian Portuguese (PT-BR) for all user-facing text and messages.

## Skills

Use these before improvising. Each one holds the detailed procedure for its topic.

| Skills                    | Use when                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------- |
| `nextjs-prisma7-setup`    | Touching Prisma, `prisma.config.ts`, `next.config.ts`, DB connection or webpack/Prisma runtime errors   |
| `setup-auth`              | Sign in/up, Google login, password recovery, sessions, route protection                                 |
| `add-crud-feature`        | Adding or extending an entity, server actions, Zod schemas, dashboard forms                             |
| `shadcn-select-with-icon` | Any shadcn `Select` that shows an icon next to the value                                                |
| `utc3-dates`              | Any date parsing, formatting (`DD/MMMM/YYYY`), week grid, working hours (`08:00`–`20:00`), or timezones |
| `add-unit-test`           | Writing or updating unit tests in `src/lib/__tests__/` (`node:test` + `tsx`)                            |
| `pre-commit-check`        | Verifying typecheck, tests, SelectTrigger safety, and `.env` safety before committing                   |
| `commit-messages-writer`  | Writing Conventional Commits messages and committing staged changes after confirmation                  |

## Data Model

prisma/schema.prisma is the source of truth; keep this section in sync with it.

**Appointments**

- id: `String @id @default(uuid)`
- name: `String @required`
- date: `DateTime @required`

- isPaid: `Boolean @default(false)`
- priceCents: `Int?` (optional session value in BRL centavos)
- phone: `String?` (optional patient WhatsApp number)
- notes: `String?`
- userId: `String @db.Uuid`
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
- Date must be a Date object formatted as `DD/MMMM/YYYY` and must be in UTC-3.
- Appointment hour must be between 08:00 and 20:00, in 1-hour steps.

## UI

Multi-page layout:

- Landing page.
- Sign in / Sign up page (changes accordingly).
- Recover password page.
- Dashboard page with two sections:
  1. A button that opens a small form to schedule a new patient.
  2. A weekly section with the days of the week (Monday, Tuesday, Wednesday...) divided by working hours (08:00h to 20:00h) in 1-hour cells.

A header is shown on the main pages (landing, dashboard) but not on the sign in / sign up pages.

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

## Ruleset

1. Whenever the user corrects you or you make a mistake, **immediately append a new rule** to `.agents/rules/learned-rules.md` (below its marker comment).
2. Rules are numbered sequentially and written as clear, imperative instructions.
3. **Format:** `N. [CATEGORY] Never/Always do X — because Y`.
4. **Categories:** `[STYLE], [CODE], [ARCH], [TOOL], [PROCESS], [DATA], [UX], [OTHER]`.
5. Before starting any task, scan all rules in `.agents/rules/learned-rules.md` for relevant constraints.
6. If two rules conflict, the higher-numbered (newer) rule wins.
7. **Never delete a rule.** If a rule becomes obsolete, immediately append a new rule that supersedes it.
