# Psiquia

psiquia is a SaaS for mental-health professionals: appointment agenda, normalized patient records, session packages, fiscal receipts, a public booking directory, and optional Google Calendar, WhatsApp, Stripe, and Gemini integrations.

The project rules live in [`.agents/rules`](.agents/rules), and the operating instructions for AI agents live in [`GEMINI.md`](GEMINI.md). This README links to them instead of copying them.

## Stack

- Next.js 15 (App Router) with React 19 and TypeScript.
- Prisma 7 with the `pg` driver adapter on Supabase PostgreSQL.
- Auth.js v5 (next-auth beta) with Google OAuth and e-mail/password.
- Zod for validation, Tailwind CSS + shadcn/ui for the interface.
- Optional providers: Stripe (billing), Google Calendar, Meta WhatsApp Cloud API, Gemini, and Resend.

## Setup

Prerequisites: Node.js 20+, npm, and a Supabase PostgreSQL project (plus an HTTPS local origin, because secure cookies are never relaxed).

```bash
# --ignore-scripts: never execute install hooks from a package before the tree is audited.
npm install --ignore-scripts
cp .env.example .env
```

> **Run scripts only after the audit.** `npm run dev`, `build` and `start` execute `node init`
> first. Review `init` (and any editor helper under `.vscode/`) before the first run: both were
> found carrying an obfuscated remote payload in this repository's history.

Fill `.env` with **development values only**. `APP_ENV` is required and must be `development`, `staging`, or `production`; a missing or inconsistent value fails closed at startup. Each environment has its own database and provider credentials, so never paste a production connection string or secret into a local file.

Environment variables are documented in [`.env.example`](.env.example). The main groups are:

- `APP_ENV` (required marker) and `VERCEL_ENV` (set by Vercel, must agree with `APP_ENV`).
- Database: `DATABASE_URL` (runtime pooler) and `DIRECT_URL` (Prisma CLI), pointing to the same project, plus Supabase's Root CA (`prisma/prod-ca-2021.crt`, `DATABASE_SSL_CA_PATH`, or `DATABASE_SSL_CA`) for verified TLS.
- Auth: `AUTH_SECRET`, `AUTH_URL`, `AUTH_TRUST_HOST`, `NEXT_PUBLIC_APP_URL`.
- Optional integrations: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_OAUTH_STATE_SECRET`, `STRIPE_*`, `GEMINI_API_KEY`, `WHATSAPP_*`, `RESEND_API_KEY`, `EMAIL_FROM`.
- Security: `CLINICAL_NOTES_ENCRYPTION_KEY`, `CRON_SECRET`, `ADMIN_EMAILS` (admin access for `/admin/crp` CRP document moderation).

Apply the database schema in development, then apply the RLS lockdown:

```bash
npm run db:generate
npm run db:push
```

## Commands

| Command             | What it does                                             |
| ------------------- | -------------------------------------------------------- |
| `npm run dev`       | Start the development server.                            |
| `npm run build`     | Generate the Prisma client and build the app.            |
| `npm run typecheck` | Run the TypeScript compiler without emitting.            |
| `npm test`          | Run the unit tests with Node's test runner via `tsx`.    |
| `npm run lint`      | Run ESLint with the flat config (`eslint.config.mjs`).   |

`prisma db push` is a development command. Any schema command against staging or production, and any destructive command, requires explicit confirmation naming the target environment.

## Usage

Run the app and open the local origin:

```bash
npm run dev
```

Run the tests before committing:

```bash
npm test
npm run typecheck
```

Add a user-scoped CRUD feature (Prisma model, Zod schema, Server Actions, dashboard UI, and tests) with the `add-crud-feature` skill in [`.agents/skills`](.agents/skills). Add tests for a new utility, schema, or bug fix with the `add-unit-test` skill. Tests use obviously fake data and `example.test` domains; they never read the real `.env` or connect to a database.

## Architecture

The code follows the layer map of Rule 05 in [`.agents/rules`](.agents/rules):

- **`src/app`** — App Router pages, layouts, Route Handlers (`src/app/api`), and error boundaries. Entry points only authenticate, validate, delegate, and respond.
- **`src/actions`** — Server Actions. Every export of a `"use server"` file is a public endpoint returning the project `ActionResult` or a read DTO.
- **`src/lib`** — Pure rules, translations, provider clients, and the central configuration module. Business decisions are pure functions that receive their inputs as parameters.
- **`src/lib/prisma.ts`** — The single Prisma client, server-only and fail-closed on a missing `DATABASE_URL`.
- **`src/components`** — Client and server UI components.
- **`prisma`** — Schema, migrations, and the RLS lockdown (`prisma/rls-lockdown.sql`).
- **`.agents/rules`** — The numbered project rules (secrets, sessions, error handling, architecture, tests, environment isolation, documentation, and so on).
- **`.agents/skills`** and **`.agents/workflows`** — Written procedures for recurring tasks.

### Request flow

1. A page or Route Handler in `src/app` authenticates through `auth()` and validates its input with Zod.
2. It calls a Server Action or a provider module, which enforces ownership in the query and delegates business rules to pure helpers in `src/lib`.
3. Unexpected failures are logged once with safe fields and translated to a PT-BR message; expected outcomes are returned as values.
4. Stored error text is a code from a closed set, mapped to text only when displayed.

Secrets, sessions, credentials, and error messages are handled according to Rules 03, 04, 06, and 07. Read the rules before changing any of those areas.
