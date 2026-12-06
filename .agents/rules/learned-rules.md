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
4. [ARCH] Always call `@google/genai` `interactions.create` with `{ timeout_ms: 15_000, retries: { strategy: "none" } }`, `thinking_level: "low"`, and automatic transient failover (`gemini-4-hydrogen` -> `gemini-3.5-flash-lite` -> `gemini-4-argon`) — because leaving SDK default retries on a single model causes ~37s chat hangs during 503 high-demand spikes and default thinking budgets can exhaust small `max_output_tokens`.
4. [STYLE] Never set global `selection:text-[#7A00AA]` on `body` (and always pair solid `#7A00AA` containers with `selection:bg-[#FFFFFF] selection:text-[#7A00AA]`) — because selecting text inside `#7A00AA` purple bubbles renders purple text on a purple background and makes the text disappear.
5. [STYLE] Always use `selection:bg-[#DAB5FF] selection:text-[#282828]` for text selection across the app (superseding Rule #4's `#FFFFFF`/`#7A00AA` bubble override) — because `#DAB5FF` lavender highlight with `#282828` text keeps selected text clearly visible on both `#FFFFFF` and `#7A00AA` backgrounds per user preference.
6. [STYLE] Always use `selection:text-[#DAB5FF]` for the selected text color itself, paired with `selection:bg-[#7A00AA]` on light surfaces and `selection:bg-[#282828]` on `#7A00AA` purple surfaces (superseding Rule #5) — because the user explicitly requested `#DAB5FF` as the selected text color rather than the highlight background.
