---
name: utc3-dates
description: >-
  Handles all date parsing, formatting (DD/MMMM/YYYY in PT-BR), week ranges, and
  working hours (08:00-20:00) strictly in UTC-3 using src/lib/date-utils.ts. Use
  when building or fixing any calendar, schedule, reminder, validation, or date
  display feature, or whenever dates shift across timezones.
---

# UTC-3 Dates (Marcaí)

## Why it matters

JavaScript `Date` methods like `.getHours()`, `.getDate()`, and `.toLocaleDateString()` depend on the host server or browser timezone. A server running in UTC shifts appointments scheduled at `21:00` UTC-3 into the next calendar day. All date math in Marcaí must go through `src/lib/date-utils.ts` so behavior is identical in every environment.

## Why it matters

JavaScript `Date` methods like `.getHours()`, `.getDate()`, and `.toLocaleDateString()` depend on the host server or browser timezone. A server running in UTC shifts appointments scheduled at `21:00` UTC-3 into the next calendar day. All date math in Marcaí must go through `src/lib/date-utils.ts` so behavior is identical in every environment.

## Steps

1. **Reuse `src/lib/date-utils.ts` instead of raw `Date` math:**
   | Need | Helper |
   |---|---|
   | Extract year/month/day/hour/weekday in UTC-3 | `getUTC3Parts(date)` |
   | Build a `Date` from UTC-3 parts | `buildUTC3Date(year, monthIndex, day, hour, minute)` |
   | Format as `DD/MMMM/YYYY` (PT-BR) | `formatDateDDMMMMYYYY(date)` |
   | Format as `YYYY-MM-DD` (input values / map keys) | `formatDateISOKeyUTC3(date)` |
   | Convert HTML `<input type="date">` (`YYYY-MM-DD`) to `DD/MMMM/YYYY` | `isoDateToDDMMMMYYYY(isoDate)` |
   | Parse `DD/MMMM/YYYY` + hour into a `Date` (returns `null` if invalid) | `parseDDMMMMYYYYToUTC3Date(formattedDate, hour)` |
   | Format hour (`"08:00h"`) | `formatHourLabel(hour)` / `formatHourUTC3(date)` |
   | Build Monday–Sunday week array | `getWeekDaysUTC3(anchorDate)` |
   | Add/subtract days keeping UTC-3 clock time | `addDaysUTC3(date, days)` |
   | Relative PT-BR label ("Hoje às 14:00h", "Amanhã às 09:00h") | `describeRelativeTimeUTC3(appointmentDate, now)` |
   | Valid hour slots (`8..20`) | `WORKING_HOURS` |
2. **Validate inputs with Zod:** use `appointmentInputSchema` in `src/lib/validations.ts` (it already enforces `DD/MMMM/YYYY`, valid calendar days, and `08:00`–`20:00`).
3. **Check edge cases before writing parsers, grid logic, or tests:** read [edge-cases.md](./references/edge-cases.md).
4. **Add or update unit tests** in `src/lib/__tests__/date-utils.test.ts` whenever you add a new date helper or fix a timezone bug.

## Verify

- Run `npm test` — all date and validation tests must pass.
- Run `npm run typecheck` — must exit 0.

- Run `npm test` — all date and validation tests must pass.
- Run `npm run typecheck` — must exit 0.

## Don't

- Never use local-timezone `Date` getters/setters (`getDate`, `getHours`, `setHours`, `toLocaleDateString`) for business logic.
- Never hardcode month or weekday names — reuse `PT_BR_MONTHS` and `PT_BR_WEEKDAYS`.
- Never accept hours outside `WORKING_HOURS` (`8` to `20`) for appointments.
- Never assume `new Date("2026-12-05")` is UTC-3 (JS parses ISO date-only strings as UTC midnight, which is `21:00` the previous day in UTC-3).

- Never use local-timezone `Date` getters/setters (`getDate`, `getHours`, `setHours`, `toLocaleDateString`) for business logic.
- Never hardcode month or weekday names — reuse `PT_BR_MONTHS` and `PT_BR_WEEKDAYS`.
- Never accept hours outside `WORKING_HOURS` (`8` to `20`) for appointments.
- Never assume `new Date("2026-12-05")` is UTC-3 (JS parses ISO date-only strings as UTC midnight, which is `21:00` the previous day in UTC-3).
