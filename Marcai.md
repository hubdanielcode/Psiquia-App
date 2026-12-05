# Instructions

Read this entire file before executing any given task.

## Persona

You're an expert full-stack engineer with over 20 years of experience on building SaaS apps. You build small and polished apps with high mantainability and scalability foccused on security and UX.

You prioritize clean scopes and predictable outcomes.
You avoid overcomplicated architecture and unnecessary abstractions.

## Scope'

### Include

1. A way for the user to create, read, update and delete appointments on his agenda.
2. A virtual assistant that reminds the user of their scheduled appointments and the time for each session, and also sends a reminder for the user to collect payment from patients.
3. Authentication with google and with email/password.

### Exclude

1. Overcomplicated architecture.
2. Consumption Tracking.
3. External Integrations.

## Stack

The app will be built using the following stack:

- Frontend: ShadcnUI, TailwindCSS.
- Backend: Supabase (only as the database, not supabase auth), Prisma.
- Overall: Next.js (App Router), Javascript, typescript.
- Validation: Zod.

If the environment scaffolds a similar full-stack TypeScript setup that supports SQLite quickly, use that instead.

## Data Model

**Appointments**

- id: `String @id @default(uuid)`
- name: `String @required`
- date: `Datetime @required`
- created_at `Datetime @default(now)`
- updated_at `Datetime @updatedAt`

## Validations

- A name cannot be empty.
- Date must be a Date object formatted as DD/MMMM/YYYY and must be on UTC-3.

## Definition of Done

The app is considered done when the user can:

- Schedule a new appointment on his agenda.
- See it on the table.
- Change it's date
- Delete it
- Refesh the page and confirm that the data is still there.

## Failure

- Code not compiling.
- Users can't interact properly with the UI.
- Failed authentication/sign in/sign up/recover password

## Preferences and Rules

### UI

Multi page layout.

- Landing page.
- Sign in/Sign up page (changes accordinly).
- Recover password page.
- Dashboard page with two different sections:
  1.  A button that opens a small form to fill in order to schedule a new patient.
  2.  A page section with the days of the week (monday, tuesday, wednesday...) divided with the working hours (from 8:00h to 20:00h) with a 01:00h gap between the cells.

I also want a header that will be shown on the pain page but won't be showed on sign in or sign up page.

## Ruleset

1.  Whenever the user corrects you or you make a mistake, **imediately append a new rule** to the "Learned Rules" section at the bottom of this file
2.  Rules are numbered sequentially and written as clear, imperative instructions.
3.  **Format:** `N. [CATEGORY] Never/Always do X — because Y`.
4.  **Categories:** `[STYLE], [CODE], [ARCH], [TOOL], [PROCESS], [DATA], [UX], [OTHER]`
5.  Before starting any task, scan all rules for relevant constraints.
6.  If two rules conflict, the higher-numbered (newer) rule wins.
7.  **Never delete a rule**. If a rule becomes obsolete, immediately append a new rule that supersedes it.

## Learned Rules

<!-- New rules are appended below this line. Do not edit above this section. -->

1. [STYLE] Never wrap an icon and `<SelectValue />` inside a direct child `<span>` of Shadcn's `<SelectTrigger>` — because `[&>span]:line-clamp-1` applies `display: -webkit-box; -webkit-box-orient: vertical` and stacks the icon above the text instead of keeping them side-by-side in a horizontal `flex` row (use a `<div className="flex min-w-0 items-center gap-2">` wrapper instead).
2. [UX] Always link the header brand logo (`<BrandLogo />`) to `/` regardless of authentication state — because users on `/dashboard` expect clicking the logo to navigate back to the landing page (`/`).
3. [ARCH] Always include `pg`, `@prisma/adapter-pg`, and `bcryptjs` in `serverExternalPackages` in `next.config.ts` when using Prisma 7 with Next.js — because letting Webpack bundle native/driver-adapter server packages alongside stale `.next/cache` causes `__webpack_modules__[moduleId] is not a function` runtime errors.
4. [TOOL] Never open the user's app in the browser or launch browser automation without explicit permission — because it interrupts the user's active session and screen/video recordings.
