# Módulo `integrations`

Gerencia integrações externas do Psiquia Ultra: Meta WhatsApp Cloud API (lembretes automáticos, logs e estados de confirmação) e Google Calendar / Google Meet (preferências, sincronização bidirecional e desconexão).

- **Aplicação:**
  - `application/integrations-overview.application.ts` — `getIntegrationsOverviewForUser` e DTOs da visão geral.
  - `application/whatsapp-automation.application.ts` — configurações da automação de WhatsApp, disparo imediato de lembretes e atualização de `confirmationStatus`, respeitando retenções de pagamento.
  - `application/google-calendar.application.ts` — preferências, sincronização bidirecional e desconexão do Google Calendar.

- **Ponto de entrada:** `src/actions/integrations.ts` (adaptador fino com `"use server"`).
