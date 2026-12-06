# UTC-3 Date Edge Cases (Marcaí)

Read this before modifying date parsing, week grids, reminders, or date tests.

## 1. UTC midnight and year-end rollovers
- `2026-12-31` at `22:00` UTC-3 is `2027-01-01T01:00:00.000Z` in UTC.
- Using `.getUTCFullYear()` or `.toISOString().slice(0, 10)` directly will put it in **2027** instead of `31/Dezembro/2026`.
- Always read calendar fields via `getUTC3Parts(date)` or `formatDateISOKeyUTC3(date)`.

## 2. `new Date("YYYY-MM-DD")` shifts one day back in UTC-3
- JavaScript parses date-only ISO strings (`"2026-12-05"`) as **UTC midnight** (`2026-12-05T00:00:00.000Z`), which is `2026-12-04 21:00` in UTC-3.
- Never pass a raw `<input type="date">` value to `new Date(...)`. Convert it with `isoDateToDDMMMMYYYY(isoDate)` and parse with `parseDDMMMMYYYYToUTC3Date(formatted, hour)`.

## 3. Impossible calendar dates & leap years
- JS `Date.UTC(2026, 1, 31)` silently overflows `31/Fevereiro/2026` into `03/Março/2026`.
- `parseDDMMMMYYYYToUTC3Date` and `isoDateToDDMMMMYYYY` prevent this by round-tripping the built date and verifying `year`, `monthIndex`, and `day` still match.
- Leap years: `29/Fevereiro/2028` is valid; `29/Fevereiro/2026` must return `null`.

## 4. Month casing and accents
- Users or tests may type `"marco"`, `"MARÇO"`, or `"Março"`.
- `parseDDMMMMYYYYToUTC3Date` normalizes accents and case (`normalizeMonthText`), while `formatDateDDMMMMYYYY` always outputs canonical PT-BR capitalization (`"Março"`).

## 5. Monday-to-Sunday week alignment
- Weeks in Marcaí run **Monday → Sunday** (`PT_BR_WEEKDAYS`), not Sunday → Saturday.
- In JS, `getUTCDay()` returns `0` for Sunday. `getWeekDaysUTC3` maps Sunday (`0`) to `-6` days back so Sunday stays at the end of its own week instead of jumping to the next week.
- Test anchors on **Sunday** and across **year boundaries** (e.g., Dec 29 – Jan 4).

## 6. Working-hour boundaries
- Valid hours are integers `8` through `20` inclusive (`WORKING_HOURS`: `08:00h` to `20:00h`, 1-hour steps).
- `7` and `21` must be rejected by `appointmentInputSchema`; `8` and `20` must be accepted.
- Note: `parseDDMMMMYYYYToUTC3Date` accepts `0..23` for general use — the `8..20` restriction is enforced by `appointmentInputSchema` in `src/lib/validations.ts`.
