# Module: `integrations`

Gerencia integrações externas do Psiquia Ultra: Meta WhatsApp Cloud API (lembretes automáticos, logs e status de confirmação) e Google Calendar / Google Meet (preferências, sincronização bidirecional e desconexão).

- **Application**:
  - `application/integrations-overview.application.ts` — `getIntegrationsOverviewForUser` e DTOs de visão geral.
  - `application/whatsapp-automation.application.ts` — configurações de automação WhatsApp, disparo imediato de lembretes e atualização de `confirmationStatus` (respeitando holds de pagamento).
  - `application/google-calendar.application.ts` — preferências, sincronização bidirecional e desconexão do Google Calendar.
- **Entry points**: `src/actions/integrations.ts` (adaptador fino `"use server"`).
