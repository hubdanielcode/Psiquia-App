# Learned Rules

<!-- Append new rules below this marker -->
1. [UX] Never render clickable links (such as "Ver horários") on fictional/mock psychologist profiles — because clicking them leads patients to an empty page with no real professional; only render clickable booking links for real professionals fetched from the database.
2. [UX] Never display fake placeholder metrics, invented testimonials, or "placeholder" disclaimers on public-facing pages — because they undermine trust and credibility; present real, verifiable platform guarantees instead.
3. [UX] Supersedes rule 2: Metrics and testimonials are permitted on the landing page without a "placeholder" label/badge, while clickable psychologist booking cards must still only render real professionals from the database.
4. [ARCH] Always name internal code files (actions, lib modules, components, tests) in English (e.g. `tax.ts`, `tax-utils.ts`, `tax-workspace.tsx`), reserving Portuguese strictly for user-facing UI text and public URL routes (e.g. `/fiscal`, `/agendar`).
5. [STYLE] Never use `[class*="bg-..."]` or `[class*="text-..."]` substring selectors for dark-mode CSS overrides — because they match Tailwind `hover:`, `focus:`, and `disabled:` utility classes and apply hover colors permanently; always use exact escaped class selectors (e.g. `.bg-white`, `.text-\[\#0F1D3A\]`) and semantic CSS variables.
