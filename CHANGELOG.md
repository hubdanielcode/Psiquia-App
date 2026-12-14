# Changelog — psiquia

Registro cronológico (mais recente no topo) das alterações do projeto para retomada rápida de contexto.

## Índice Rápido

| Data/Hora (UTC-3) | Tipo | Escopo | Resumo | Status |
| :--- | :--- | :--- | :--- | :--- |
| 14/12/2026 20:29 | `fix` | `billing` | Exibição correta do selo Psiquia Ultra no Painel, Perfil e Cobrança | Concluído |
| 14/12/2026 20:10 | `feat` | `admin` | Separação de assinantes Pro e Ultra nos gráficos e KPIs do Painel Admin | Concluído |
| 14/12/2026 20:09 | `feat` | `copilot` | Reconhecimento de voz no Copiloto IA para agendamento por voz em 1 toque | Concluído |
| 14/12/2026 17:22 | `skill` | `agents` | Criação da skill automática `generate-changelog` e registro no `GEMINI.md` | Concluído |

---

## Histórico de Alterações

### [2026-12-14 20:29 UTC-3] Exibição correta do selo Psiquia Ultra no Painel, Perfil e Cobrança (`fix` · `billing`)

- **O quê:** Corrigida a exibição do badge **Psiquia Pro** para usuários com assinatura **Psiquia Ultra** no `/painel`, `/perfil` e `/planos`, pois `billing.isPro` é verdadeiro para ambos os planos pagos (`PRO` e `ULTRA`) e a interface não verificava `isUltra` antes.
- **Quando:** 14/12/2026 às 20:29 (UTC-3).
- **Como:**
  - `src/components/ui/badge.tsx` *(alterado)* — adicionada a variante `ultraSoft` (índigo compatível com modo claro e escuro).
  - `src/components/dashboard/dashboard-workspace.tsx` *(alterado)* — verificação de `billing.isUltra` antes de `billing.isPro` para exibir o badge **Psiquia Ultra** com ícone `Zap`, além de mensagens de confirmação de checkout neutras.
  - `src/actions/profile.ts` e `src/components/profile/profile-hub-client.tsx` *(alterados)* — adicionado `isUltra` ao `ProfileHubDTO` para exibir **Psiquia Ultra** no cartão de Plano e Cobrança.
  - `src/components/billing/billing-panel.tsx` *(alterado)* — ícone `Zap`, destaque índigo (`ultraSoft`) e texto de renovação/cancelamento diferenciando Ultra de Pro.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:10 UTC-3] Separação de usuários Pro e Ultra no Analytics Admin (`feat` · `admin`)

- **O quê:** Diferenciados assinantes **Psiquia Pro** e **Psiquia Ultra** (pagos mensais, anuais e cortesia) no motor de analytics e nos gráficos/KPIs do `/admin`, evitando que usuários Ultra sejam agrupados como Pro.
- **Quando:** 14/12/2026 às 20:10 (UTC-3).
- **Como:**
  - `src/lib/analytics-utils.ts` *(alterado)* — uso de `resolveActivePlan` para separar contadores `proUsers` / `paidProUsers` / `compedProUsers` e `ultraUsers` / `paidUltraUsers` / `compedUltraUsers`, adição de `ultraUsers` em `PlatformGrowthPoint`, `costPerUltraUserBrlCents` nos KPIs e fatias dedicadas (`ULTRA_MONTHLY`, `ULTRA_YEARLY`, `ULTRA_COMPED`) em `planBreakdown`.
  - `src/components/admin/admin-hub-client.tsx` *(alterado)* — adicionada a série **Usuários Ultra** (`#6366F1`) no gráfico de crescimento mensal, atualizada a descrição do gráfico **Distribuição de Planos** e ajustados os cards de KPI (`MRR Estimado`, `Custo IA por Usuário Ultra` e `Total de Usuários`) para exibir Pro e Ultra separadamente.
  - `src/lib/__tests__/admin-analytics.test.ts` *(alterado)* — adicionado teste unitário cobrindo separação de Pro e Ultra (pagos e cortesia) em KPIs, série de crescimento, MRR e `planBreakdown`.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:09 UTC-3] Reconhecimento de voz no Copiloto IA para agendamentos rápidos (`feat` · `copilot`)

- **O quê:** Adicionado agendamento por voz no Assistente Virtual (Psiquia Ultra) usando gravação via `MediaRecorder` e processamento multimodal inline no Gemini (`@google/genai` Interactions API), com botão rápido de voz no `/painel` e confirmação segura em 1 toque.
- **Quando:** 14/12/2026 às 20:09 (UTC-3).
- **Como:**
  - `next.config.ts` *(alterado)* — `Permissions-Policy` atualizado de `microphone=()` para `microphone=(self)`.
  - `src/lib/voice-utils.ts` *(criado)* — normalização de MIME types (`webm`/`mp4`/`m4a`/`ogg`/`aac`/`wav`/`mpeg`), seleção de codec por navegador, cálculo de bytes base64, limites (45s / 1,5 MB), formatação `MM:SS` e mensagens de erro de microfone em PT-BR.
  - `src/lib/assistant-copilot.ts` *(alterado)* — adicionado `copilotVoiceRequestSchema` e suporte retrocompatível ao campo opcional `transcript` em `rawCopilotResponseSchema` e `CopilotReplyDTO`.
  - `src/lib/ai-pricing.ts` *(alterado)* — adicionada a chave `COPILOT_VOICE` ("Copiloto IA (Voz)") para telemetria separada de custos/uso.
  - `src/actions/assistant.ts` *(alterado)* — extraído helper compartilhado `executeCopilotTurn`, adicionada lista compacta de pacientes cadastrados (sem CPF/notas clínicas, preservando LGPD/CFP) e criada a Server Action `askAssistantCopilotWithAudioAction` (`store: false`, áudio inline + transcrição e ação estruturada na mesma chamada).
  - `src/hooks/use-voice-recorder.ts` *(criado)* — hook cliente com `MediaRecorder`, nível de áudio ao vivo (`AnalyserNode`), limite automático de 45s e encerramento garantido das trilhas do microfone ao cancelar, enviar ou fechar o drawer.
  - `src/components/layout/assistant-context.tsx` *(alterado)* — adicionados `autoStartVoice`, `openWithVoice()` e `consumeAutoStartVoice()`.
  - `src/components/dashboard/virtual-assistant-drawer.tsx` *(alterado)* — botão de microfone no compositor, barra de gravação com timer/nível de áudio/cancelar/enviar, bolha otimista atualizada com a transcrição (`discreet-blur`) e auto-start vindo do Painel.
  - `src/components/dashboard/dashboard-workspace.tsx` *(alterado)* — adicionado atalho rápido **Voz** ao lado de **Assistente Virtual** na barra de ações do `/painel`.
  - `src/lib/__tests__/voice-utils.test.ts` *(criado)* e `src/lib/__tests__/assistant-copilot.test.ts` *(alterado)* — 7 novos testes cobrindo validação de áudio, MIME types, erros de microfone e `transcript`.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (184/184 testes passando, 0 falhas).
- **Retomada:** Realizar teste manual no navegador (Desktop e Safari/iOS PWA) validando permissão de microfone, agendamento por voz com paciente cadastrado, bloqueio de conflito e Modo Discreto (`Alt+D`).

### [2026-12-14 17:22 UTC-3] Skill automática `generate-changelog` e inicialização do `CHANGELOG.md` (`skill` · `agents`)

- **O quê:** Criada a skill `generate-changelog` para registrar automaticamente (sem perguntar) todas as alterações relevantes do projeto em `CHANGELOG.md`, facilitando retomadas rápidas de contexto em sessões futuras.
- **Quando:** 14/12/2026 às 17:22 (UTC-3).
- **Como:**
  - Definido formato padronizado com **Índice Rápido** + blocos **O quê / Quando / Como / Resultado / Retomada** em ordem cronológica reversa (UTC-3).
  - `.agents/skills/generate-changelog/SKILL.md` *(criado)* — instruções de disparo automático, critérios de inclusão/exclusão, fluxo de retomada e checklist de verificação.
  - `.agents/skills/generate-changelog/assets/entry.template.md` *(criado)* — template reutilizável para entradas do changelog.
  - `GEMINI.md` *(alterado)* — skill adicionada à tabela `## Skills` e regra de disparo automático + leitura na retomada adicionada em `## Verification`.
  - `CHANGELOG.md` *(criado)* — inicializado na raiz do projeto com esta primeira entrada validada.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (177/177 testes passando, 0 falhas).
- **Retomada:** Nas próximas tarefas implementadas ou modificadas, a skill será acionada automaticamente ao final da verificação para pré-pender novas entradas no topo de `CHANGELOG.md`.
