# Module: `assistant`

Copiloto IA do Psiquia Ultra (texto e comandos de voz) via Gemini Interactions API (`store: false`), com minimização de dados LGPD/CFP (nunca encaminha CPF, e-mail ou notas clínicas brutas) e sanitização estrita das ações propostas contra horários e bloqueios reais.

- **Application**:
  - `application/copilot.application.ts` — `executeCopilotTurn`, montagem de contexto clínico/financeiro mínimo, failover de modelos Gemini, logging de uso e sanitização de `proposedAction`.
- **Entry points**: `src/actions/assistant.ts` (adaptador fino `"use server"` com `requireProfessionalActionContext` e Zod).
