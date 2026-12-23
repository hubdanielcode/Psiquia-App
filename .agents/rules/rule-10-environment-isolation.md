# Rule 10 - Environment Isolation

Before completing any of these tasks, check the entire implementation against every applicable restriction below.

## When This Rule Applies

This rule is always active. It applies to any task that creates, modifies, or affects environment variables, `.env*` files, `.env.example`, connection strings (`DATABASE_URL`, `DIRECT_URL`), `prisma.config.ts`, `src/shared/database/prisma.ts`, `next.config.ts`, deploy configuration (the Vercel project settings, `vercel.json` if one is ever added, cron schedules), seeds, migrations, Prisma CLI commands, data exports and backups, any code that builds a base URL or an OAuth or webhook callback, any code that branches on `NODE_ENV`, and any integration with an external provider (Stripe, Meta WhatsApp Cloud API, Google, Gemini, Resend), even when the task does not explicitly mention environments.

Names used in this rule and in the examples (`APP_ENV`, `assertEnvironmentConsistency`, `extractSupabaseProjectRef`) are illustrative. When the project already has an equivalent (`getAppBaseUrl` in `src/modules/billing/infrastructure/stripe.ts`, the central configuration module required by Rule 03, Restriction 2, the `withEnv` helper in `tests/api-routes.test.ts`), use the existing implementation. Never create a second configuration mechanism in parallel, and never rename existing code just to match these examples.

This rule establishes three environments, and each one is a closed world:

- **Development:** the developer's machine, running `next dev` over HTTPS (Rule 04, Restriction 1).
- **Staging:** Vercel Preview deployments, or a dedicated staging deployment.
- **Production:** the Vercel Production deployment, which holds the real patient data of real professionals.

Isolation must never be weakened to debug faster or to make a feature work. If an implementation conflicts with this rule, fix the implementation rather than bypassing the restriction.

## What This Rule Protects

Psiquia stores health-related data of patients, which the LGPD treats as sensitive personal data, and it talks to providers that act on the real world: it sends WhatsApp reminders, charges cards, and writes to Google calendars. This rule protects the application against four problems:

- **Production data leaking into development:** a dump, an export, or a copied record that lands on a laptop, in a staging database, in a test fixture, or in an AI prompt, outside every protection that production has.
- **Destructive code running in the wrong place:** a `prisma db push`, a `--force-reset`, or a seed script that runs against the production database because the local `.env` happened to name it.
- **Real side effects from a non-production environment:** a development cron or a staging deployment that reaches real patients through WhatsApp or e-mail, charges a live card, or writes to a real calendar.
- **Production behavior that is wrong because the environment is wrong:** a password reset link that points to `localhost`, a callback registered for the wrong origin, or an unfinished feature that went live because nothing kept it off.

### Environment Map

| Environment | Runs on                                | Database                 | Provider credentials                                        | Data                               |
| ----------- | -------------------------------------- | ------------------------ | ----------------------------------------------------------- | ---------------------------------- |
| Development | Local machine (`next dev`, HTTPS)      | Its own Supabase project | Test and sandbox only (`sk_test_`, test numbers, dev OAuth) | Fake only                          |
| Staging     | Vercel Preview or a staging deployment | Its own Supabase project | Test and sandbox only                                       | Fake only                          |
| Production  | Vercel Production                      | Its own Supabase project | Live                                                        | Real patient and professional data |

## Relationship With Other Rules

This rule complements Rules 01 to 09 and does not restate them:

- Rule 03, Restriction 6, already requires separate secrets for development, preview, and production, and `sk_test_` keys plus a non-production database outside production. This rule defines how an environment is identified and what is validated against it. Rule 03, Restriction 2, forbids fallback defaults and fallback chains for secrets, which is why this rule does not use environment prefixes in variable names (Restriction 4).
- Rule 03, Restrictions 1 and 2, decide where secrets live and how the configuration is validated at startup. The environment checks of this rule belong in the same central, validated configuration module.
- Rule 01, Restriction 7, requires RLS enabled and `anon` and `authenticated` revoked on every table. That holds in every environment's database, not only in production.
- Rule 04, Restriction 1, forbids cookie attributes that depend on `NODE_ENV` or on the protocol. Non-production environments never relax a security attribute.
- Rule 07, Restriction 6, requires a misconfiguration to be logged with its fixed variable name and answered with a generic `500`. An environment mismatch is a misconfiguration.
- Rule 08, Restriction 6, requires tests to run without a database or a network, with obviously fake values and `process.env` restored in a `finally`.
- Rule 09 requires the person's confirmation before a push and forbids a force push. Restriction 8 below adds that unfinished work never goes straight to `main`.

When two rules seem to conflict, the stricter requirement wins.

## Non-Negotiable Restrictions

### 1. One Database per Environment, Never Shared

- Development, staging, and production each have their own Supabase PostgreSQL project. Two environments never share a project, a schema, or a connection string, not even temporarily and not even read-only.
- `DATABASE_URL` (the pooler used at runtime) and `DIRECT_URL` (the connection used by the Prisma CLI) of one environment point to the same Supabase project. A pair that points to two different projects is a startup error.
- Every database, in every environment, has the RLS lockdown of `src/prisma/rls-lockdown.sql` applied (Rule 01, Restriction 7). A schema change reaches development first, then staging, then production, and never skips a step.
- `prisma db push` is a development command. Against staging or production, any schema command, and above all a destructive one (`--accept-data-loss`, `--force-reset`, `migrate reset`), runs only after the person confirms it with the target environment named in the request.
- Never run a destructive command against a database whose environment was not confirmed first (Restriction 2).

### 2. A Local Environment Never Connects to a Production Database

- The local `.env` holds only development values. It never holds the production `DATABASE_URL`, the production `DIRECT_URL`, or any production secret, not even for "a quick check".
- `prisma.config.ts` loads `.env` through `dotenv/config`, so the file that is present decides which database the Prisma CLI changes. Before any Prisma CLI command, confirm which database the local `.env` names.
- Never pull production values into a local file (`vercel env pull` against the production scope), and never paste a production connection string into a terminal, a script, a chat, or a debug session.
- Investigating a production problem uses the safe-field logs of Rule 03, Restriction 10. It never uses a local process wired to the production database.
- A task that finds a production connection string in a local file reports it as exposed, and the credential is rotated (Rule 03, Restriction 1).

### 3. The Environment Is Explicit and Validated

- `NODE_ENV` is not an environment marker. Next.js builds run with `NODE_ENV=production`, Vercel Preview deployments included, so `NODE_ENV` cannot tell staging from production.
- The central configuration module requires one non-secret marker, `APP_ENV`, with the values `development`, `staging`, and `production`. It has no default: a missing or unknown value is a startup error that lists only the variable name (Rule 03, Restriction 2).
- Where Vercel provides `VERCEL_ENV`, the two must agree: `production` is `production`, `preview` is `staging`, and `development` is `development`. A mismatch is a startup error.
- Behavior that exists only in production (live provider credentials, real recipients, production origins) is enabled by `APP_ENV === "production"`, never by the absence of a development flag.
- The consistency checks are a pure function that receives the values as parameters and returns a result, so they are tested without a server (Restriction 11).
- `APP_ENV` is documented in `.env.example` with the value `development`, and it is set in every Vercel environment scope in the task that introduces it (Rule 03, Restriction 2).

### 4. Same Variable Names Everywhere, Different Values per Environment

- Never prefix a variable with its environment (`DEV_`, `STAGING_`, `PROD_`). Environment prefixes create parallel names, and code that picks one of them creates a fallback chain between secrets, which Rule 03, Restrictions 2 and 6, forbid.
- Each variable has one name, read once by the central configuration module. The environment is separated by the value stored in each Vercel environment scope (Development, Preview, Production) and by the local `.env`.
- A variable is never set for "All Environments" when its value is environment-specific. A secret scoped to every environment is a production secret that Preview deployments can read.
- The validation checks the values against `APP_ENV`:
  - A live Stripe key (`sk_live_`) is rejected outside production.
  - A production origin in `NEXT_PUBLIC_APP_URL` or `AUTH_URL` is rejected outside production.
  - A missing or `localhost` origin is rejected in production.
- Validation failures log only the variable names, never the values (Rule 03, Restriction 2).

**Correct example:**

```ts
// src/shared/config/env.server.ts (excerpt): one name per variable, validated against the environment.
const environmentSchema = z
  .object({
    APP_ENV: z.enum(["development", "staging", "production"]),
    STRIPE_SECRET_KEY: z.string().startsWith("sk_"),
    NEXT_PUBLIC_APP_URL: z.string().url(),
  })
  .superRefine((value, ctx) => {
    if (value.APP_ENV !== "production" && value.STRIPE_SECRET_KEY.startsWith("sk_live_")) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["STRIPE_SECRET_KEY"],
        message: "A live Stripe key is not allowed outside production.",
      });
    }

    if (value.APP_ENV === "production" && /localhost|127\.0\.0\.1/.test(value.NEXT_PUBLIC_APP_URL)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["NEXT_PUBLIC_APP_URL"],
        message: "A local origin is not allowed in production.",
      });
    }
  });
```

**Incorrect example:**

```ts
// Incorrect: parallel names and a fallback chain. A missing PROD_ value silently selects the dev database.
const databaseUrl = process.env.PROD_DATABASE_URL ?? process.env.DEV_DATABASE_URL;
```

### 5. Provider Credentials and Side Effects Are Isolated

- Outside production, every provider uses test or sandbox credentials: Stripe `sk_test_` keys and test-mode webhooks, a WhatsApp test number, a development Google OAuth client, a separate Gemini key with a spending cap, and a Resend sandbox or a verified test domain (Rule 03, Restriction 6).
- A non-production environment never sends a WhatsApp message, an e-mail, or a calendar event to a real person. Recipients in development and staging are fake or belong to the developer, so a reminder cron can never reach a real patient.
- `CRON_SECRET`, the webhook secrets, and the encryption keys are different in every environment (Rule 03, Restriction 6). A webhook endpoint registered at a provider points to the origin of one environment only.
- OAuth redirect URIs and webhook URLs are registered per environment, and they are documented in `.env.example` next to the variable that depends on them.
- Optional integrations stay disabled when their variable group is absent, which is the project's existing dark-launch behavior (Rule 03, Restriction 2). A group that is set must be coherent with `APP_ENV`.

### 6. No Production Data in a Non-Production Environment

- Never copy, dump, restore, or sync production data into development or staging, whole or partial, anonymized by hand or not.
- Never use the account export (`/api/export/account`) or a backup of a real account in a non-production environment.
- Never paste a real record, a real CPF, a real phone number, a real e-mail, a patient name, or clinical content into a development database, a test, a fixture, an issue, a screenshot, a commit, or an AI prompt (Rule 03, Restrictions 10 and 11, and Rule 08, Restriction 6).
- Seeds and fixtures use obviously fake data and generated valid documents that belong to nobody. A seed is idempotent and refuses to run when `APP_ENV` is `production`.
- Reproducing a production bug uses a synthetic record that has the same shape as the failing one, not a copy of the real one.
- Real data found in a non-production environment is reported and removed, and any credential found with it is treated as compromised.

### 7. No Environment-Specific Values Hardcoded in Source

- Never hardcode a production URL, host, domain, project reference, or connection string in source code. The application origin comes from one helper (`getAppBaseUrl`), and every reset link, OAuth callback, and payment return URL is built from it.
- In production, a missing application origin is a startup error. It never silently becomes `http://localhost:3000`.
- Hosts of external providers (`graph.facebook.com`, the Google and Stripe APIs) are not environment-specific and may be written in the provider modules, within the allowlist of Rule 03, Restriction 11.
- A sender identity, a support address, or a callback that belongs to one environment is configuration, not source. A fallback in code is never a production identity.
- Tests use obviously fake domains (`example.test`) and never the production domain.

### 8. Unfinished Code Does Not Reach `main`, and Dark Launches Default to Off

- Unfinished work is never committed directly to `main`. It lives on a branch, and `main` always compiles and passes `npm run typecheck` and `npm run test` (Rule 09, Restrictions 7 and 9).
- When a change must be merged before it is ready, it ships disabled behind a boolean read by the central configuration module, validated with Zod, defaulting to off in every environment, including production.
- A flag is a temporary switch. The task that finishes the feature removes the flag. A flag never replaces authentication, plan gating, or ownership checks (Rule 01).
- Plan gating (Free versus Psiquia Pro) and per-clinic settings such as `bookingEnabled` are product behavior, not feature flags, and they are never used to hide unfinished code.
- This project avoids unnecessary abstractions (Rule 05). A feature flag service or library is an architectural decision for the project owner, and it is never introduced as a side effect of another task.

### 9. Deploys and Configuration Changes Name Their Target Environment

- Every deploy, migration, seed, environment variable change, and cron change states which environment it targets before it runs.
- Deploying to production, changing a production variable, or running a schema command against production requires the person's explicit confirmation naming production. Production is never the default target.
- A new variable is added to `.env.example` with its purpose and rotation (Rule 03, Restriction 1), to the validation schema, and to every Vercel environment scope with the right value for that scope, all in the same task.
- Preview deployments never receive production-scoped secrets or the production database. A Preview that needs data uses the staging database.
- A deploy goes through the environments in order: development, staging, production. A hotfix that skips staging is declared as such, with the reason.
- Settings that live only in the Vercel dashboard, including environment variable scopes and cron schedules, are not visible in the repository. A task that changes them records what changed and in which scope.

### 10. Non-Production Is Never a License to Weaken a Protection

- Authentication, validation, ownership in the query, rate limiting, RLS, secure cookies, encryption, and generic error messages behave the same way in every environment (Rules 01, 03, 04, and 07).
- The encryption key in development and staging is a real 32-byte key supplied through its own variable, with no fallback to `AUTH_SECRET` (Rule 03, Restriction 4).
- The only sanctioned development-only behavior is the one documented in Rule 03, Restriction 9 (the reset link shown when no e-mail provider is configured). It is never copied to another flow.
- A security attribute is never made conditional on `APP_ENV` or `NODE_ENV` to make local work easier. The fix for a local problem is a local setup (for example, HTTPS), never a weaker setting.

### 11. Environment Logic Is Pure and Tested Without Any Environment

- The consistency checks of Restrictions 1, 3, and 4 are pure functions that receive values as parameters, and they live in `src/lib` with tests in `tests/<module>.test.ts` (Rule 05, Restriction 6, and Rule 08).
- The tests cover each mismatch and each valid case: a missing `APP_ENV`, an unknown `APP_ENV`, `VERCEL_ENV` and `APP_ENV` that disagree, a live Stripe key outside production, a local origin in production, a production origin outside production, and `DATABASE_URL` and `DIRECT_URL` that point to different projects. Each test asserts the named failure (Rule 08, Restriction 5).
- Tests never read the real `.env`, never connect to any database, and never use a real connection string. They set values through `withEnv` and restore them in `finally` (Rule 08, Restriction 6).
- A rule that depends on the platform (the scope of a Vercel variable, the contents of a provider dashboard) is not tested by a mock. It is verified by review, and the task states that it was verified by review (Rule 08, Restriction 9).

### 12. Compatibility With Rules 01 to 09

- Isolating environments never removes authentication, validation, ownership, rate limiting, RLS, or an error contract from any of them.
- Moving configuration into the central module keeps Rule 05 intact: pure helpers receive secrets and values as parameters and never import the configuration module directly, so they stay testable.
- A confirmation that this rule requires (Restrictions 1, 2, and 9) is never replaced by a flag, an environment variable, or a default.

## Existing Patterns to Follow

- `.env.example` as the documented list of variables, with placeholders only and the pooler (`6543`) and direct (`5432`) connection roles of `DATABASE_URL` and `DIRECT_URL` explained.
- `getAppBaseUrl` in `src/modules/billing/infrastructure/stripe.ts` as the one place that builds the application origin, and the tests in `tests/stripe.test.ts` that exercise it with a staging origin.
- Optional integrations that stay disabled when their variables are absent, and the `sk_test_` placeholder for Stripe in `.env.example`.
- Helpers that receive the environment as a parameter instead of reading it: `resolveClinicalEncryptionKey(rawOverride, nodeEnv)` in `src/modules/clinical/infrastructure/clinical-crypto.ts` and the `nodeEnv` option in `src/shared/notifications/email.ts`.
- `withEnv` in `tests/api-routes.test.ts` to set and restore the environment in a test.
- `src/prisma/rls-lockdown.sql` as the single lockdown applied to every database.
- The `db-migrate` workflow (development first, then staging, then production), the `db-seed` workflow (never seed production without confirmation, fake data only), and the `deploy` workflow (never deploy to production without confirmation).

## Legacy Patterns Not To Copy

Parts of the existing code and tooling predate this rule. When a task touches one of these, fix the pattern as part of the task when it is in scope, or report it. Never copy it into new code, and never treat it as precedent.

- There is no environment marker. `NODE_ENV` is the only switch (`src/shared/database/prisma.ts`, `src/actions/auth.ts`, `src/modules/clinical/infrastructure/clinical-crypto.ts`, `src/shared/notifications/email.ts`), and it is `production` in Preview deployments, so staging cannot be told apart from production (Restriction 3).
- `prisma.config.ts` loads `.env` and reads `DIRECT_URL`. The project no longer exposes `db:push` or `db:generate` package scripts; Prisma CLI operations are invoked explicitly with `npx prisma`. The schema, generated client, RLS SQL and certificate live under `src/prisma/`. Before introducing or applying migrations to an existing environment, establish a baseline and verify the real database state; never assume an empty migration history means an empty database (Restrictions 1 and 2).
- `src/shared/database/prisma.ts` reads `process.env.DATABASE_URL` directly, never checks that it belongs to the current environment, and disables certificate verification for Supabase hosts with `rejectUnauthorized: false` (Restrictions 1 and 3, and Rule 03, Restriction 13).
- `getAppBaseUrl` chains `NEXT_PUBLIC_APP_URL`, `AUTH_URL`, `VERCEL_PROJECT_PRODUCTION_URL`, and `VERCEL_URL`, and ends with `http://localhost:3000`, also in production, so a missing configuration silently produces reset links and return URLs that point to `localhost` (Restrictions 3, 4, and 7, and Rule 03, Restriction 2).
- `src/shared/notifications/email.ts` falls back to the sender `psiquia <onboarding@resend.dev>` when `EMAIL_FROM` is not set, in every environment, including production (Restriction 7).
- `src/shared/content/legal.ts` hardcodes the production addresses `suporte@psiquia.app` and `privacidade@psiquia.app` as fallbacks in source (Restriction 7).
- `.env.example` uses the production identity as sample values (`EMAIL_FROM`, the legal e-mail addresses), so copying it to a development `.env` yields a development environment that sends as production (Restrictions 5 and 7).
- `.gitignore` excludes only `.env` and `.env.local`, so per-environment files such as `.env.staging` and `.env.production` are not ignored (Rule 03, legacy list, and Restriction 2).
- Tests use the production domain `https://psiquia.app` as a fixture in `stripe.test.ts`, `differentiators-and-hardening.test.ts`, `directory-utils.test.ts`, and `phase3-integrations.test.ts` (Restriction 7).
- There is no `vercel.json` in the repository, so environment settings and cron schedules exist only in the platform dashboard and cannot be reviewed in a commit (Restriction 9).
- `.agents/workflows/vercel-deploy.md` runs `vercel --prod` with no guardrails, no confirmation step, and no mention of which variables or database each environment uses (Restriction 9).

## Mandatory Environment Isolation Audit

Before completing any task that creates or modifies environment variables, `.env*` files, connection strings, Prisma configuration, deploy configuration, seeds, migrations, data exports, base URL logic, or code that branches on the environment, audit the entire affected implementation. The audits of Rules 01 to 09 still apply.

### Required Verification Checklist

1. Identify every environment the task touches and every variable, connection string, and provider credential it reads, writes, or documents.
2. Verify that development, staging, and production each use their own database, and that no connection string is shared between environments.
3. Verify that `DATABASE_URL` and `DIRECT_URL` of each environment point to the same project, and that the RLS lockdown is applied to every database the task changes.
4. Verify that no production connection string, secret, or token is present in a local file, a script, a log, or a message, and that no production value was pulled into the local environment.
5. Verify that any schema command, and above all any destructive one, ran against an environment that the person confirmed by name.
6. Verify that `APP_ENV` is required, has no default, agrees with `VERCEL_ENV` where it exists, and is documented in `.env.example`.
7. Verify that no variable name carries an environment prefix and that no fallback chain exists between environment-specific values.
8. Verify that every environment-specific variable is scoped to the right Vercel environment, and that none is set for all environments, or report that the scope could not be verified.
9. Verify that a live provider key, a production origin, or a local origin is rejected where it must not be, with only variable names in the failure output.
10. Verify that every non-production environment uses test or sandbox provider credentials and can reach no real recipient.
11. Verify that no production data, export, or backup reached a non-production environment, a test, a fixture, a screenshot, or a prompt, and that seeds are fake, idempotent, and refuse to run in production.
12. Verify that no production URL, host, domain, or sender identity is hardcoded in source, that the application origin comes from the single helper, and that a missing origin in production fails.
13. Verify that unfinished work was not committed to `main`, and that any feature merged early is disabled by default, validated in the configuration module, and has a removal plan.
14. Verify that every deploy, migration, seed, and configuration change named its target environment, and that production changes had the person's confirmation.
15. Verify that no protection was weakened or made conditional on the environment, and that the encryption key has no fallback.
16. Verify that the consistency checks are pure, that each mismatch has a test that asserts a named failure, and that no test reads a real `.env` or connects to a database.
17. Verify that every legacy pattern the task touched was fixed or reported, and that none was copied.
18. Verify that Rules 01 to 09 protections were not weakened, and that `npm run typecheck` and `npm run test` pass.

### Audit Reporting Requirements

- Report environment mix-ups and leaked production values discovered during implementation, and fix them before declaring the task complete when they are in scope.
- If a requirement cannot be verified (for example, the scope of a variable in the Vercel dashboard, the contents of a provider dashboard, or which database a local file points to without reading it), state what remains unverified and why.
- If a production value is found in a non-production place, report it immediately and treat it as compromised until it is rotated.
- Never claim environments are isolated merely because the code compiles, the tests pass, or the variables have different names.
- Never silently skip a requirement of this rule.
- Never mark an audit as successful when any applicable mandatory requirement remains unresolved.
- Do not weaken an environment check to get a deploy or a test through without first addressing the underlying defect.

## Final Environment Isolation Principle

A professional trusts Psiquia with the records of the people who trust them, and production is the only place where those records are allowed to exist. Every connection string that reaches a laptop, every live key that loads in a preview, every copy of real data in a test, and every fallback that quietly picks the wrong origin is a way for development to touch the people that production protects.

Give each environment its own database, its own credentials, and its own data. Make the environment explicit, validate the values against it, keep unfinished work off `main`, and name the target of every command that changes something.

**Never sacrifice environment isolation for convenience, a faster debug session, or a copy of production that was only meant to help.**
