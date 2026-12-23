# UTC-3 Date Edge Cases (psiquia)

Read this before modifying date parsing, week grids, reminders, or date tests.

## 1. UTC midnight and year-end rollovers

- `2026-12-31` at `22:00` UTC-3 is `2027-01-01T01:00:00.000Z` in UTC.
- Using `.getUTCFullYear()` or `.toISOString().slice(0, 10)` directly will put it in **2027** (`01/01/27`) instead of `31/12/26`.
- Always read calendar fields via `getUTC3Parts(date)`, `formatDateDDMMYY(date)`, or `formatDateISOKeyUTC3(date)`.

## 2. `new Date("YYYY-MM-DD")` shifts one day back in UTC-3

- JavaScript parses date-only ISO strings (`"2026-12-05"`) as **UTC midnight** (`2026-12-05T00:00:00.000Z`), which is `2026-12-04 21:00` in UTC-3.
- Never pass a raw `<input type="date">` value to `new Date(...)`. Convert it with `isoDateToDDMMYY(isoDate)` (`"05/12/26"`) and parse with `parseDDMMYYToUTC3Date(formatted, hour, minute)`.

## 3. Impossible calendar dates & leap years

- JS `Date.UTC(2026, 1, 31)` silently overflows `31/02/26` into `03/03/26`.
- `parseDDMMYYToUTC3Date` and `isoDateToDDMMYY` prevent this by round-tripping the built date and verifying `year`, `monthIndex`, and `day` still match.
- Leap years: `29/02/28` is valid; `29/02/26` must return `null`.

## 4. Two-digit year (`YY`) & numeric bounds (`DD/MM/YY`)

- Display and input strings follow strict zero-padded `DD/MM/YY` (`REGEX.DATE_DD_MM_YY`: `/^(0[1-9]|[12]\d|3[01])\/(0[1-9]|1[0-2])\/(\d{2})$/`).
- `parseDDMMYYToUTC3Date` resolves two-digit years `00`–`99` to `2000`–`2099` (`2000 + Number(yy)`).
- Legacy `DD/MMMM/YYYY` (e.g. `"05/Dezembro/2026"`), 4-digit `"05/12/2026"`, unpadded `"5/12/26"`, ISO `"2026-12-05"`, and out-of-range months (`"05/13/26"`, `"05/00/26"`) must all return `null`.

## 5. Monday-to-Sunday week alignment

- Weeks in psiquia run **Monday → Sunday** (`PT_BR_WEEKDAYS`), not Sunday → Saturday.
- In JS, `getUTCDay()` returns `0` for Sunday. `getWeekDaysUTC3` maps Sunday (`0`) to `-6` days back so Sunday stays at the end of its own week instead of jumping to the next week.
- Test anchors on **Sunday** and across **year boundaries** (e.g., Dec 29 – Jan 4: `29/12/25` – `04/01/26`).

## 6. Working-hour boundaries

- Default valid hours are integers `8` through `20` inclusive (`WORKING_HOURS`: `08:00h` to `20:00h`, 1-hour steps).
- `7` and `21` must be rejected by `appointmentInputSchema`; `8` and `20` must be accepted (custom clinic hours `06:00h`–`22:00h` are handled by `flexibleAppointmentInputSchema`).
- Note: `parseDDMMYYToUTC3Date` accepts `0..23` for general use — the `8..20` restriction is enforced by `appointmentInputSchema` in `src/modules/<contexto>/presentation/schemas/`.
