# ADR-004: Shared Configuration Outside Provider Modules

- **Status**: Accepted

## Decision

Helpers transversais (`getAppBaseUrl`, `loadUserScheduleGuard`, `mapScheduleConfigRow`, `formatReceiptNumber`, `isUserPro`) vivem fora dos módulos de provedores, como o `stripe.ts`.
