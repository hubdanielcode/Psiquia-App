---
trigger: always_on
description: Append-only list of lessons learned from user corrections and mistakes in the psiquia project.
---

# Learned Rules

Append-only. Format: `N. [CATEGORY] Never/Always do X — because Y`.
Categories: `[STYLE], [CODE], [ARCH], [TOOL], [PROCESS], [DATA], [UX], [OTHER]`.
The process for maintaining this file is defined in the "Ruleset" section of `GEMINI.md`.
h

<!-- New rules are appended below this line. Do not edit above this section. -->

1. [STYLE] Never wrap an icon and `<SelectValue />` inside a direct child `<span>` of Shadcn's `<SelectTrigger>` — because `[&>span]:line-clamp-1` applies `display: -webkit-box; -webkit-box-orient: vertical` and stacks the icon above the text instead of keeping them side-by-side in a horizontal `flex` row (use a `<div className="flex min-w-0 items-center gap-2">` wrapper instead).
2. [UX] Always link the header brand logo (`<BrandLogo />`) to `/` regardless of authentication state — because users on `/dashboard` expect clicking the logo to navigate back to the landing page (`/`).
3. [ARCH] Always include `pg`, `@prisma/adapter-pg`, and `bcryptjs` in `serverExternalPackages` in `next.config.ts` when using Prisma 7 with Next.js — because letting Webpack bundle native/driver-adapter server packages alongside stale `.next/cache` causes `__webpack_modules__[moduleId] is not a function` runtime errors.
4. [ARCH] Always call `@google/genai` `interactions.create` with `{ timeout_ms: 15_000, retries: { strategy: "none" } }`, `thinking_level: "low"`, and automatic transient failover (`gemini-4-hydrogen` -> `gemini-3.5-flash-lite` -> `gemini-4-argon`) — because leaving SDK default retries on a single model causes ~37s chat hangs during 503 high-demand spikes and default thinking budgets can exhaust small `max_output_tokens`.
5. [UX] Always use neutral `(00)` DDD in phone/WhatsApp input placeholders and validation examples (e.g. `(00) 90000-0000`) instead of regional `(11)` — because the user prefers a neutral area code placeholder across Brazil.
6. [STYLE] Always use high-contrast text selection (`selection:bg-[#7A00AA] selection:text-[#FFFFFF]` globally and `selection:bg-[#14101F] selection:text-[#FFFFFF]` on `#7A00AA` purple surfaces) — because light lavender `#DAB5FF` on light gray `#E5E5E5` lacked sufficient contrast.
7. [CODE] Never define masks or regexes in a helper file without wiring them into every matching form input (`onChange` mask + client-side validation) and Zod schema — because unwired patterns like `REGEX.PERSON_NAME` still let users type digits, extra spaces, and symbols (`dsadasdas1321321A   312312 @`) into name inputs.
8. [CODE] Always block 3+ identical consecutive letters (`(\p{L})\1{2,}` case-insensitive) live in `maskPersonName` and require nome e sobrenome (2+ words) via `REGEX.FULL_NAME` on user-facing full-name fields — because allowing arbitrary letter strings still lets keyboard-mashing gibberish like `AAAAAAAAAAAAAAAAASSSSSSSSSSSSSs` pass validation.
9. [UX] Always format `masks.sessionPrice` as a cent-shift BRL mask with `.` thousands separators capped at 6 digits (`9.999,99`, e.g. `15000` → `150,00`, `125000` → `1.250,00`) — because unformatted 6-digit integer decimal typing produced `100000,00` without thousands separators.
10. [STYLE] Always give `<DialogContent>` `grid-cols-[minmax(0,1fr)] overflow-x-hidden` (and give flex banners inside it `min-w-0 w-full flex-wrap` + `min-w-0 flex-1` on text blocks) when displaying long URLs alongside action buttons — because Shadcn's default `grid` uses `auto` track sizing, letting an unguarded URL + button row widen the entire dialog horizontally and clip inputs/footer buttons.
11. [ARCH] Never import server modules that use `node:*` builtins (e.g. `node:crypto`, `node:fs`) from `"use client"` components; extract pure browser-safe helpers into a separate module and re-export from the server module — because Next.js Webpack fails production builds with `UnhandledSchemeError: Reading from "node:crypto" is not handled by plugins`.
