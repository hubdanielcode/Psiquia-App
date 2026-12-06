---
trigger: always_on
description: Append-only list of lessons learned from user corrections and mistakes in the Marcaí project.
---

# Learned Rules

Append-only. Format: `N. [CATEGORY] Never/Always do X — because Y`.
Categories: `[STYLE], [CODE], [ARCH], [TOOL], [PROCESS], [DATA], [UX], [OTHER]`.
The process for maintaining this file is defined in the "Ruleset" section of `GEMINI.md`.

<!-- New rules are appended below this line. Do not edit above this section. -->

1. [STYLE] Never wrap an icon and `<SelectValue />` inside a direct child `<span>` of Shadcn's `<SelectTrigger>` — because `[&>span]:line-clamp-1` applies `display: -webkit-box; -webkit-box-orient: vertical` and stacks the icon above the text instead of keeping them side-by-side in a horizontal `flex` row (use a `<div className="flex min-w-0 items-center gap-2">` wrapper instead).
2. [UX] Always link the header brand logo (`<BrandLogo />`) to `/` regardless of authentication state — because users on `/dashboard` expect clicking the logo to navigate back to the landing page (`/`).
3. [ARCH] Always include `pg`, `@prisma/adapter-pg`, and `bcryptjs` in `serverExternalPackages` in `next.config.ts` when using Prisma 7 with Next.js — because letting Webpack bundle native/driver-adapter server packages alongside stale `.next/cache` causes `__webpack_modules__[moduleId] is not a function` runtime errors.
