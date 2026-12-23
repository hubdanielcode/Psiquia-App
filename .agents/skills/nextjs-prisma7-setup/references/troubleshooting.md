# Troubleshooting Prisma 7 + Next.js

| Symptom | Cause | Fix |
|---|---|---|
| `__webpack_modules__[moduleId] is not a function` | Webpack bundled `pg` / adapter / `bcryptjs` next to a stale `.next/cache` | Make sure `serverExternalPackages` lists `pg`, `@prisma/adapter-pg`, `bcryptjs`; stop the dev server; delete `.next`; restart (`npm run dev:clean`) |
| `Cannot find module '@/prisma/generated/prisma/client'` | Client not generated yet | `npx prisma generate` |
| `The datasource property url is no longer supported` | `url` left in `schema.prisma` | Remove it; URL belongs in `prisma.config.ts` |
| Self-signed certificate / SSL error with Supabase | Pool without SSL options | Keep the `ssl: { rejectUnauthorized: false }` branch for supabase hosts |
| `too many connections` in dev | Multiple clients created on hot reload | Keep the `globalThis` caching in `src/shared/database/prisma.ts` |
| `prisma db push` hangs | Using the 6543 transaction pooler | Use `DIRECT_URL` (port 5432) |
