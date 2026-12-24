# Módulo `booking`

Gerencia a configuração do perfil público, fiscal e Pix, além do fluxo público de agendamento online (`/agendar/[slug]`).

- **Aplicação:**
  - `application/booking-profile.application.ts` — leitura e atualização de `BookingAndFiscalProfileDTO` e das configurações Pix.
  - `application/public-booking.application.ts` — `getPublicBookingPageBySlug`, `recordPublicProfileViewBySlug` e `createPublicBookingForUser` (bloqueio transacional, retenções de pagamento, comissão no servidor e Stripe Connect).

- **Contratos compartilhados:** `@/shared/contracts/booking.dto` (`BookingAndFiscalProfileDTO`) e `@/shared/schedule/schedule-mappers`.

- **Ponto de entrada:** `src/actions/booking.ts` (adaptador fino com `"use server"`, sessão, validação Zod, rate limit e `revalidatePath`).
