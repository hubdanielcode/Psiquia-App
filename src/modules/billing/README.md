# Módulo `billing`

Gerencia assinaturas por cartão e Pix, upgrades Pro → Ultra, portal Stripe, reembolsos de 7 dias e Stripe Connect Express.

- **Aplicação:**
  - `application/billing-summary.application.ts` — `getBillingSummaryForUserId` e normalização do estado da assinatura.
  - `application/billing-checkout.application.ts` — criação de Checkout Sessions (cartão recorrente, upgrade fixo no cartão, Pix avulso/upgrade), portal Stripe, sincronização pós-checkout e solicitação de reembolso.
  - `application/stripe-connect.application.ts` — onboarding Express, sincronização de estado e link do painel de repasses.

- **Pontos de entrada:** `src/actions/billing.ts` e `src/actions/connect.ts` (adaptadores finos com `"use server"`).

- **Observação:** `getAppBaseUrl` está em `@/shared/config/app-url`, desacoplado de `@/modules/billing/infrastructure/stripe`.
