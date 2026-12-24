# Módulo `assistant`

Implementa o copiloto de IA do Psiquia Ultra, com texto e comandos de voz, usando a Gemini Interactions API (`store: false`). Aplica minimização de dados conforme LGPD e diretrizes do CFP: não encaminha CPF, e-mail ou notas clínicas brutas. As ações propostas são sanitizadas e verificadas contra horários e bloqueios reais.

- **Aplicação:**
  - `application/copilot.application.ts` — `executeCopilotTurn`, montagem do contexto clínico e financeiro mínimo, alternância entre modelos Gemini, registro de uso e sanitização de `proposedAction`.
- **Ponto de entrada:** `src/actions/assistant.ts` (adaptador fino com `"use server"`, `requireProfessionalActionContext` e Zod).
