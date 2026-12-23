# Module: `billing`

Gerencia assinaturas (Cartão e Pix), upgrades Pro → Ultra, portal Stripe, reembolsos de 7 dias e Stripe Connect Express.

- **Application**:
  - `application/billing-summary.application.ts` — `getBillingSummaryForUserId` e normalização de estado da assinatura.
  - `application/billing-checkout.application.ts` — criação de Checkout Sessions (cartão recorrente, upgrade fixo no cartão, Pix avulso/upgrade), portal Stripe, sincronização pós-checkout e solicitação de reembolso.
  - `application/stripe-connect.application.ts` — onboarding Express, sincronização de status e link do dashboard de repasses.
- **Entry points**: `src/actions/billing.ts` e `src/actions/connect.ts` (adaptadores finos `"use server"`).
- **Nota**: `getAppBaseUrl` vive em `@/shared/config/app-url` (desacoplado de `src/lib/stripe.ts`).
