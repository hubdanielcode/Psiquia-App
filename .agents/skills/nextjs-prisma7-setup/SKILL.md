---
name: nextjs-prisma7-setup
description: >-
  Sets up or repairs Prisma 7 with the pg driver adapter (Supabase Postgres) in a Next.js App Router project.
  Use when adding Prisma to a Next.js app, editing next.config.ts or prisma.config.ts, or when the dev server
  throws "__webpack_modules__[moduleId] is not a function", "Cannot find module @/prisma/generated/prisma/client",
  or Prisma connection errors.
---

# Next.js + Prisma 7 + Supabase setup

Prisma 7 differs from older versions: the connection URL lives in `prisma.config.ts` (not in `schema.prisma`),
the client is generated into the source tree, and a driver adapter is required.

## Steps

1. Install dependencies:
   `npm i @prisma/client @prisma/adapter-pg pg dotenv` and `npm i -D prisma @types/pg tsx`.
2. Create `src/prisma/schema.prisma` with this header. Do NOT put `url` in the datasource:
   ```prisma
   generator client {
     provider = "prisma-client"
     output   = "./generated/prisma"
   }
   datasource db {
     provider = "postgresql"
   }
   ```
3. Copy [prisma.config.ts](./assets/prisma.config.ts.template) to the project root as `prisma.config.ts`.
4. Copy [prisma.ts](./assets/prisma.ts.template) to `src/shared/database/prisma.ts`. Always import `prisma` from `@/shared/database/prisma`
   and types from `@/prisma/generated/prisma/client`. Never instantiate `PrismaClient` anywhere else.
5. Merge [next.config.ts](./assets/next.config.ts.template) into `next.config.ts`. The `serverExternalPackages`
   line is mandatory.
6. Add to `.env` (never commit it) and mirror placeholders in `.env.example`:
   - `DATABASE_URL`: Supabase transaction pooler, port 6543, with `?pgbouncer=true&connection_limit=1`.
   - `DIRECT_URL`: session pooler, port 5432, used by `prisma db push` / migrations.
7. In `package.json`, keep `"build": "prisma generate && next build"`; do not add `db:push` or `db:generate` scripts. Run Prisma commands directly with `npx`. Add `/src/prisma/generated/prisma` to `.gitignore`.
8. Run `npx prisma generate`, then use `npx prisma migrate dev` for the development migration workflow.

## Verify

- `npm run typecheck` passes (the generated client resolves).
- `npm run dev` starts and a page that queries the DB renders without errors.

## Troubleshooting

Read [troubleshooting.md](./references/troubleshooting.md) when you see runtime webpack errors,
SSL errors, or "too many connections".

## Don't

- Don't put `url` in `schema.prisma` datasource (Prisma 7 rejects it).
- Don't use Supabase client libraries or Supabase Auth. Supabase is the database only.
- Don't commit `.env` or print its contents.
- Don't run `prisma db push` against production data without asking the user.
