---
name: add-crud-feature
description: >-
  Adds a user-scoped CRUD feature to the psiquia Next.js app: Prisma model, Zod schema, server actions, dashboard
  UI and tests. Use when asked to add or extend an entity (e.g. patients, payments, notes) or to add a new
  create/update/delete operation to an existing entity.
---

# Add a CRUD feature (psiquia)

The canonical example is `Appointment`: `src/prisma/schema.prisma`, `src/modules/<contexto>/presentation/schemas/`,
`src/actions/appointments.ts`, `src/components/dashboard/appointment-dialog.tsx`.
Read those first and mirror their patterns.

## Prerequisites

- Read `GEMINI.md` (scope, stack).
- Confirm the entity fits the scope. External integrations and consumption tracking are out of scope.

## Steps

1. **Model.** Add it to `src/prisma/schema.prisma` following the Appointment shape: `@id @default(uuid()) @db.Uuid`,
   a `userId` relation with `onDelete: Cascade`, `created_at`/`updated_at`, `@@index([userId, ...])`, `@@map("snake_plural")`.
2. **SQL mirror.** Add the `CREATE TABLE`, index, `ENABLE ROW LEVEL SECURITY` and
   `REVOKE ALL ... FROM anon, authenticated` lines to `src/prisma/rls-lockdown.sql`.
   Supabase is only a private database, so every table must be locked against the Data API.
3. **Sync DB.** Run `npx prisma generate`, then ask the user before `npx prisma migrate dev`.
4. **Validation.** Add a Zod schema to `src/modules/<contexto>/presentation/schemas/` from
   [entity-schema.ts.template](./assets/entity-schema.ts.template). Messages are in PT-BR.
5. **Server actions.** Prisma and business rules go in `src/modules/<domain>/application/`; the action only authenticates, validates, delegates and responds. Create `src/actions/<entity>.ts` from
   [entity-actions.ts.template](./assets/entity-actions.ts.template). Every action must:
   - start with `requireUserId()` and return a friendly message when there is no session,
   - validate with `schema.safeParse` and return `fieldErrors` on failure,
   - scope every query by `userId` (use `findFirst({ where: { id, userId } })` before update/delete),
   - call `revalidatePath("/dashboard")` after writes,
   - return `ActionResult<DTO>` with dates serialized as ISO strings,
   - catch errors and use `getFriendlyErrorMessage` (never leak raw errors).
6. **UI.** Add a client component under `src/components/dashboard/` using the existing shadcn `Dialog`,
   `Input`, `Label`, `Select`. For selects with icons use the `shadcn-select-with-icon` skill.
7. **Tests.** Add schema tests to `tests/` (valid case, empty name, boundary values).
8. **Verify.** Run [verify.ps1](./scripts/verify.ps1) from the project root and fix every error.

## Done when

- Create, read, update and delete work from the UI.
- Refreshing the page keeps the data.
- A second user cannot see or modify the first user's rows.
- `verify.ps1` exits 0.

## Don't

- Don't query without `userId` scoping.
- Don't trust client-provided `userId`. Always read it from the session.
- Don't add abstractions (repositories, generic CRUD helpers). One actions file per entity is enough.
