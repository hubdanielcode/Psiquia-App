# Module: `booking`

Gerencia configuração de perfil público/fiscal/Pix e o fluxo público de agendamento online (`/agendar/[slug]`).

- **Application**:
  - `application/booking-profile.application.ts` — leitura/atualização de `BookingAndFiscalProfileDTO` e configurações Pix.
  - `application/public-booking.application.ts` — `getPublicBookingPageBySlug`, `recordPublicProfileViewBySlug` e `createPublicBookingForUser` (lock transacional, holds de pagamento, comissão no servidor e Stripe Connect).
- **Shared contracts**: `@/shared/contracts/booking.dto` (`BookingAndFiscalProfileDTO`), `@/shared/schedule/schedule-mappers`.
- **Entry point**: `src/actions/booking.ts` (adaptador fino `"use server"` com sessão, validação Zod, rate limit e `revalidatePath`).
