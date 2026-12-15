# Changelog — psiquia

Registro cronológico (mais recente no topo) das alterações do projeto para retomada rápida de contexto.

## Índice Rápido

| Data/Hora        | Tipo    | Escopo     | Resumo                                                                                                            | Status    |
| :--------------- | :------ | :--------- | :---------------------------------------------------------------------------------------------------------------- | :-------- |
| 14/12/2026 23:04 | `feat`  | `patients` | Permite redimensionamento horizontal arrastando a borda esquerda do painel de Sessões/Prontuário/Documentos       | Concluído |
| 14/12/2026 23:03 | `fix`   | `patients` | Garante vínculo e contagem de sessões retroativas ao sincronizar, cadastrar, editar ou abrir histórico            | Concluído |
| 14/12/2026 22:57 | `fix`   | `app`      | Corrige 9 itens de UX/bugs: header, landing, especialidades, datepicker Windows, cadastro, pacientes e documentos | Concluído |
| 14/12/2026 21:14 | `style` | `billing`  | Padroniza bulletpoints (`Check`) do Psiquia Ultra no mesmo verde-água (`#0D9488`) dos demais planos               | Concluído |
| 14/12/2026 21:06 | `style` | `billing`  | Troca dos tons roxos (`indigo`) do card Psiquia Ultra para o azul oficial da marca (`#005EFF`)                    | Concluído |
| 14/12/2026 20:55 | `fix`   | `navbar`   | Mantém links de âncora na landing page (`/`) com scroll suave até a seção correspondente                          | Concluído |
| 14/12/2026 20:51 | `fix`   | `copilot`  | Endurecimento do gravador de voz pós code review (cancelamento, throttle 75ms, `onerror` e deps estáveis)         | Concluído |
| 14/12/2026 20:50 | `fix`   | `billing`  | Alinhamento, proporção e hierarquia visual da grade de 3 planos                                                   | Concluído |
| 14/12/2026 20:50 | `fix`   | `billing`  | Alinhamento, proporção e hierarquia visual da grade de 3 planos                                                   | Concluído |
| 14/12/2026 20:29 | `fix`   | `billing`  | Exibição correta do selo Psiquia Ultra no Painel, Perfil e Cobrança                                               | Concluído |
| 14/12/2026 20:10 | `feat`  | `admin`    | Separação de assinantes Pro e Ultra nos gráficos e KPIs do Painel Admin                                           | Concluído |
| 14/12/2026 20:09 | `feat`  | `copilot`  | Reconhecimento de voz no Copiloto IA para agendamento por voz em 1 toque                                          | Concluído |
| 14/12/2026 17:22 | `skill` | `agents`   | Criação da skill automática `generate-changelog` e registro no `GEMINI.md`                                        | Concluído |

---

## Histórico de Alterações

### [2026-12-14 23:04 UTC-3] Redimensionamento horizontal do painel do paciente (`feat` · `patients`)

- **O quê:** Adicionada alça lateral (`cursor-ew-resize`) na borda esquerda do painel lateral de **Sessões / Prontuário / Documentos** para permitir redimensionar a largura arrastando para o lado (com duplo clique para restaurar a largura padrão de `512px`).
- **Quando:** 14/12/2026 às 23:04 (UTC-3).
- **Como:**
  - `src/components/patients/patients-workspace.tsx` _(alterado)_ — removida trava `sm:max-w-lg`, adicionados estado `sheetWidth` (`380px` a `1120px`, respeitando `100vw` no mobile), handler `handleSheetResizeStart` via `pointermove`/`pointerup` e separador visual na borda esquerda.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 23:03 UTC-3] Vínculo e contagem de sessões retroativas em Pacientes (`fix` · `patients`)

- **O quê:** Corrigida a exibição de `0 sessões` para pacientes com consultas marcadas de maneira retroativa, garantindo vínculo automático em todas as operações de pacientes e agendamentos.
- **Quando:** 14/12/2026 às 23:03 (UTC-3).
- **Como:**
  - `src/actions/patients.ts` _(alterado)_ — removida seleção de colunas ainda não migradas (`users.cpf`/`users.phone`) em `syncUnlinkedAgendaPatients`, adicionada normalização de nome sem acentos (`NFD`) e criado `linkUnlinkedAppointmentsToPatient` chamado em `createPatientAction`, `updatePatientAction` e `getPatientHistoryAction` (recontando `appointmentCount` e `unpaidCount`).
  - `src/actions/appointments.ts` _(alterado)_ — normalização sem acentos em `resolveOrCreatePatientIdInTx` e vínculo automático preservado também em `updateAppointmentAction`.
  - `src/components/patients/patients-workspace.tsx` _(alterado)_ — atualiza o card do paciente na lista ao abrir o histórico com a contagem sincronizada.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 22:57 UTC-3] Pacote de 9 correções de UX, cadastro, agenda e documentos (`fix` · `app`)

- **O quê:** Resolvidos 9 itens pendentes de interface, validação e fluxo clínico: remoção da duplicação de **Minhas Consultas**, exibição completa das especialidades nos cards, landing page fixa no fluxo de etapas (sem listar psicólogos), calendário datepicker estilo Windows no agendamento, campos obrigatórios (nome completo, CPF e telefone) no cadastro, conversão automática de pacientes da agenda para **Pacientes Cadastrados**, remoção do placeholder de foto no card de paciente e correção da emissão/envio por WhatsApp e atualização automática da aba **Documentos**.
- **Quando:** 14/12/2026 às 22:57 (UTC-3).
- **Como:**
  - `src/components/layout/header.tsx` _(alterado)_ — removido link duplicado **Minhas Consultas** do `visibleNavLinks` e do dropdown do usuário, mantendo apenas o botão principal no header.
  - `src/app/(main)/page.tsx` e `src/components/landing/calendar-mockup.tsx` _(alterados)_ — removida busca/exibição de psicólogos na página inicial, exibindo sempre o passo a passo de agendamento na aba **Para Pacientes** e mantendo a grade semanal na aba **Para Psicólogos**.
  - `src/components/directory/directory-workspace.tsx` _(alterado)_ — removidos `.slice(0, 4)` e o badge `+N` para exibir todas as especialidades no card.
  - `src/components/ui/calendar-date-picker.tsx` _(criado)_, `src/components/dashboard/appointment-dialog.tsx` e `src/components/booking/public-booking-client.tsx` _(alterados)_ — criado datepicker estilo Windows 11 100% em UTC-3 (popover no modal do psicólogo e inline com dias livres na página pública do paciente).
  - `prisma/schema.prisma`, `src/lib/validations.ts`, `src/actions/auth.ts`, `src/components/auth/auth-form.tsx` _(alterados)_ — adicionados `cpf` e `phone` em `User` e tornados obrigatórios junto ao nome completo no cadastro de qualquer conta; cliente Prisma regerado via `npm run db:generate`.
  - `src/actions/patients.ts`, `src/actions/appointments.ts` e `src/components/patients/patients-workspace.tsx` _(alterados)_ — criada sincronização automática `syncUnlinkedAgendaPatients` (para agendamentos existentes sem `patientId`), auto-criação/vínculo em `createAppointmentAction` e `createAppointmentSeriesAction`, e removido o placeholder de avatar/foto do card de paciente cadastrado.
  - `src/actions/clinical-documents.ts`, `src/components/patients/document-send-dialog.tsx` e `src/components/patients/patients-workspace.tsx` _(alterados)_ — substituído `getPublicAppUrl()` por `getAppBaseUrl()` (calculado antes do `create` no banco), corrigida a regex `/documentos/` em `extractShareToken` e adicionado refetch automático da aba **Documentos** ao emitir ou alternar de aba.
  - `src/lib/__tests__/validations.test.ts` e `src/lib/__tests__/masks-and-regex.test.ts` _(alterados)_ — atualizados testes de `signUpSchema` cobrindo obrigatoriedade de CPF e telefone.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).
- **Retomada:** Executar `npm run db:push` no banco de dados alvo para aplicar as colunas `cpf` e `phone` na tabela `users`.

### [2026-12-14 21:14 UTC-3] Padronização dos bulletpoints do card Psiquia Ultra (`style` · `billing`)

- **O quê:** Alterada a cor dos ícones `Check` (bulletpoints) do card **Psiquia Ultra** para o mesmo verde-água (`bg-[#ECFDFB] text-[#0D9488]`) usado nos cards Gratuito e Psiquia Pro.
- **Quando:** 14/12/2026 às 21:14 (UTC-3).
- **Como:**
  - `src/components/billing/pricing-section.tsx` _(alterado)_ — trocado `bg-[#EBF3FF] text-[#005EFF]` por `bg-[#ECFDFB] text-[#0D9488]` nos itens da lista de recursos do Psiquia Ultra.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 21:06 UTC-3] Remoção dos tons roxos (`indigo`) no card Psiquia Ultra (`style` · `billing`)

- **O quê:** Substituídos os detalhes em `indigo` (que puxavam para roxo no modo escuro) no card do plano **Psiquia Ultra** pela paleta oficial azul do Psiquia (`#005EFF` / `#EBF3FF`).
- **Quando:** 14/12/2026 às 21:06 (UTC-3).
- **Como:**
  - `src/components/billing/pricing-section.tsx` _(alterado)_ — atualizados a borda gradiente (`from-[#005EFF] via-[#005EFF]/70 to-[#0D9488]`), o ícone `Zap` (`text-[#005EFF]`), a tag **Mais completo** (variante `default` azul), os bulletpoints `Check` (`bg-[#EBF3FF] text-[#005EFF]`) e o botão de gerenciamento do portal Stripe para o azul oficial.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:55 UTC-3] Navegação por âncora com scroll suave na navbar (`fix` · `navbar`)

- **O quê:** Removida a sobrescrita que redirecionava o link **Planos** da navbar para `/planos` quando o psicólogo estava logado, garantindo permanência na página principal (`/`) com rolagem suave até cada seção correspondente (`#para-pacientes`, `#para-psicologos`, `#planos`).
- **Quando:** 14/12/2026 às 20:55 (UTC-3).
- **Como:**
  - `src/components/layout/header.tsx` _(alterado)_ — mantido `NAV_LINKS` com `/#planos` também para psicólogos autenticados e adicionado `handleAnchorClick` para realizar `scrollIntoView({ behavior: "smooth", block: "start" })` e `history.replaceState` sem navegação de página quando já estiver em `/`.
  - `src/app/(main)/page.tsx` _(alterado)_ — adicionado `scroll-mt-16` nas seções `#para-pacientes`, `#para-psicologos`, `#planos` e `#como-funciona` para compensar a altura do header fixo.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:51 UTC-3] Endurecimento do gravador de voz pós code review (`fix` · `copilot`)

- **O quê:** Corrigidos 4 pontos levantados no code review do agendamento por voz para evitar vazamento de microfone, re-renderizações excessivas e travamento em erro de hardware.
- **Quando:** 14/12/2026 às 20:51 (UTC-3).
- **Como:**
  - `src/hooks/use-voice-recorder.ts` _(alterado)_ — checagem `cancelledRef.current` logo após `getUserMedia` (evita microfone aberto se o drawer fechar durante o prompt de permissão), handler `recorder.onerror` para desconexão de microfone/Bluetooth e throttle de `75ms` no medidor `audioLevel`.
  - `src/components/dashboard/virtual-assistant-drawer.tsx` _(alterado)_ — desestruturação de `status`, `startRecording` e `cancelRecording` nas dependências dos `useEffect` e garantia de troca para aba `copilot` antes de disparar `startVoiceRecording()`.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:50 UTC-3] Ajuste de layout e alinhamento dos cards de planos (`fix` · `billing`)

- **O quê:** Corrigidos a quebra de linha nos títulos/badges ("Psiquia Pro" e "Oferta de Fundador"), o desalinhamento vertical entre preços/divisórias e a largura apertada dos 3 cards de planos em `/planos` e na landing page.
- **Quando:** 14/12/2026 às 20:50 (UTC-3).
- **Como:**
  - `src/components/billing/billing-panel.tsx` _(alterado)_ — container ampliado de `max-w-5xl` para `max-w-6xl` para dar respiro aos 3 cards lado a lado.
  - `src/components/billing/pricing-section.tsx` _(alterado)_ — `whitespace-nowrap` nos títulos e badges, substituição do selo redundante "Oferta de Fundador" por "Essencial", alturas mínimas sincronizadas no cabeçalho (`lg:min-h-[88px]`) e bloco de preço (`lg:min-h-[104px]`) com linha superior ("Grátis para sempre") no plano Gratuito para alinhar todos os preços e linhas divisórias na mesma linha base, identidade visual índigo no Psiquia Ultra e rodapés padronizados para alinhar os botões CTA.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:50 UTC-3] Ajuste de layout e alinhamento dos cards de planos (`fix` · `billing`)

- **O quê:** Corrigidos a quebra de linha nos títulos/badges ("Psiquia Pro" e "Oferta de Fundador"), o desalinhamento vertical entre preços/divisórias e a largura apertada dos 3 cards de planos em `/planos` e na landing page.
- **Quando:** 14/12/2026 às 20:50 (UTC-3).
- **Como:**
  - `src/components/billing/billing-panel.tsx` _(alterado)_ — container ampliado de `max-w-5xl` para `max-w-6xl` para dar respiro aos 3 cards lado a lado.
  - `src/components/billing/pricing-section.tsx` _(alterado)_ — `whitespace-nowrap` nos títulos e badges, substituição do selo redundante "Oferta de Fundador" por "Essencial", alturas mínimas sincronizadas no cabeçalho (`lg:min-h-[88px]`) e bloco de preço (`lg:min-h-[104px]`) com linha superior ("Grátis para sempre") no plano Gratuito para alinhar todos os preços e linhas divisórias na mesma linha base, identidade visual índigo no Psiquia Ultra e rodapés padronizados para alinhar os botões CTA.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:29 UTC-3] Exibição correta do selo Psiquia Ultra no Painel, Perfil e Cobrança (`fix` · `billing`)

- **O quê:** Corrigida a exibição do badge **Psiquia Pro** para usuários com assinatura **Psiquia Ultra** no `/painel`, `/perfil` e `/planos`, pois `billing.isPro` é verdadeiro para ambos os planos pagos (`PRO` e `ULTRA`) e a interface não verificava `isUltra` antes.
- **Quando:** 14/12/2026 às 20:29 (UTC-3).
- **Como:**
  - `src/components/ui/badge.tsx` _(alterado)_ — adicionada a variante `ultraSoft` (índigo compatível com modo claro e escuro).
  - `src/components/dashboard/dashboard-workspace.tsx` _(alterado)_ — verificação de `billing.isUltra` antes de `billing.isPro` para exibir o badge **Psiquia Ultra** com ícone `Zap`, além de mensagens de confirmação de checkout neutras.
  - `src/actions/profile.ts` e `src/components/profile/profile-hub-client.tsx` _(alterados)_ — adicionado `isUltra` ao `ProfileHubDTO` para exibir **Psiquia Ultra** no cartão de Plano e Cobrança.
  - `src/components/billing/billing-panel.tsx` _(alterado)_ — ícone `Zap`, destaque índigo (`ultraSoft`) e texto de renovação/cancelamento diferenciando Ultra de Pro.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:10 UTC-3] Separação de usuários Pro e Ultra no Analytics Admin (`feat` · `admin`)

- **O quê:** Diferenciados assinantes **Psiquia Pro** e **Psiquia Ultra** (pagos mensais, anuais e cortesia) no motor de analytics e nos gráficos/KPIs do `/admin`, evitando que usuários Ultra sejam agrupados como Pro.
- **Quando:** 14/12/2026 às 20:10 (UTC-3).
- **Como:**
  - `src/lib/analytics-utils.ts` _(alterado)_ — uso de `resolveActivePlan` para separar contadores `proUsers` / `paidProUsers` / `compedProUsers` e `ultraUsers` / `paidUltraUsers` / `compedUltraUsers`, adição de `ultraUsers` em `PlatformGrowthPoint`, `costPerUltraUserBrlCents` nos KPIs e fatias dedicadas (`ULTRA_MONTHLY`, `ULTRA_YEARLY`, `ULTRA_COMPED`) em `planBreakdown`.
  - `src/components/admin/admin-hub-client.tsx` _(alterado)_ — adicionada a série **Usuários Ultra** (`#6366F1`) no gráfico de crescimento mensal, atualizada a descrição do gráfico **Distribuição de Planos** e ajustados os cards de KPI (`MRR Estimado`, `Custo IA por Usuário Ultra` e `Total de Usuários`) para exibir Pro e Ultra separadamente.
  - `src/lib/__tests__/admin-analytics.test.ts` _(alterado)_ — adicionado teste unitário cobrindo separação de Pro e Ultra (pagos e cortesia) em KPIs, série de crescimento, MRR e `planBreakdown`.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:09 UTC-3] Reconhecimento de voz no Copiloto IA para agendamentos rápidos (`feat` · `copilot`)

- **O quê:** Adicionado agendamento por voz no Assistente Virtual (Psiquia Ultra) usando gravação via `MediaRecorder` e processamento multimodal inline no Gemini (`@google/genai` Interactions API), com botão rápido de voz no `/painel` e confirmação segura em 1 toque.
- **Quando:** 14/12/2026 às 20:09 (UTC-3).
- **Como:**
  - `next.config.ts` _(alterado)_ — `Permissions-Policy` atualizado de `microphone=()` para `microphone=(self)`.
  - `src/lib/voice-utils.ts` _(criado)_ — normalização de MIME types (`webm`/`mp4`/`m4a`/`ogg`/`aac`/`wav`/`mpeg`), seleção de codec por navegador, cálculo de bytes base64, limites (45s / 1,5 MB), formatação `MM:SS` e mensagens de erro de microfone em PT-BR.
  - `src/lib/assistant-copilot.ts` _(alterado)_ — adicionado `copilotVoiceRequestSchema` e suporte retrocompatível ao campo opcional `transcript` em `rawCopilotResponseSchema` e `CopilotReplyDTO`.
  - `src/lib/ai-pricing.ts` _(alterado)_ — adicionada a chave `COPILOT_VOICE` ("Copiloto IA (Voz)") para telemetria separada de custos/uso.
  - `src/actions/assistant.ts` _(alterado)_ — extraído helper compartilhado `executeCopilotTurn`, adicionada lista compacta de pacientes cadastrados (sem CPF/notas clínicas, preservando LGPD/CFP) e criada a Server Action `askAssistantCopilotWithAudioAction` (`store: false`, áudio inline + transcrição e ação estruturada na mesma chamada).
  - `src/hooks/use-voice-recorder.ts` _(criado)_ — hook cliente com `MediaRecorder`, nível de áudio ao vivo (`AnalyserNode`), limite automático de 45s e encerramento garantido das trilhas do microfone ao cancelar, enviar ou fechar o drawer.
  - `src/components/layout/assistant-context.tsx` _(alterado)_ — adicionados `autoStartVoice`, `openWithVoice()` e `consumeAutoStartVoice()`.
  - `src/components/dashboard/virtual-assistant-drawer.tsx` _(alterado)_ — botão de microfone no compositor, barra de gravação com timer/nível de áudio/cancelar/enviar, bolha otimista atualizada com a transcrição (`discreet-blur`) e auto-start vindo do Painel.
  - `src/components/dashboard/dashboard-workspace.tsx` _(alterado)_ — adicionado atalho rápido **Voz** ao lado de **Assistente Virtual** na barra de ações do `/painel`.
  - `src/lib/__tests__/voice-utils.test.ts` _(criado)_ e `src/lib/__tests__/assistant-copilot.test.ts` _(alterado)_ — 7 novos testes cobrindo validação de áudio, MIME types, erros de microfone e `transcript`.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (184/184 testes passando, 0 falhas).
- **Retomada:** Realizar teste manual no navegador (Desktop e Safari/iOS PWA) validando permissão de microfone, agendamento por voz com paciente cadastrado, bloqueio de conflito e Modo Discreto (`Alt+D`).

### [2026-12-14 17:22 UTC-3] Skill automática `generate-changelog` e inicialização do `CHANGELOG.md` (`skill` · `agents`)

- **O quê:** Criada a skill `generate-changelog` para registrar automaticamente (sem perguntar) todas as alterações relevantes do projeto em `CHANGELOG.md`, facilitando retomadas rápidas de contexto em sessões futuras.
- **Quando:** 14/12/2026 às 17:22 (UTC-3).
- **Como:**
  - Definido formato padronizado com **Índice Rápido** + blocos **O quê / Quando / Como / Resultado / Retomada** em ordem cronológica reversa (UTC-3).
  - `.agents/skills/generate-changelog/SKILL.md` _(criado)_ — instruções de disparo automático, critérios de inclusão/exclusão, fluxo de retomada e checklist de verificação.
  - `.agents/skills/generate-changelog/assets/entry.template.md` _(criado)_ — template reutilizável para entradas do changelog.
  - `GEMINI.md` _(alterado)_ — skill adicionada à tabela `## Skills` e regra de disparo automático + leitura na retomada adicionada em `## Verification`.
  - `CHANGELOG.md` _(criado)_ — inicializado na raiz do projeto com esta primeira entrada validada.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm test` OK (177/177 testes passando, 0 falhas).
- **Retomada:** Nas próximas tarefas implementadas ou modificadas, a skill será acionada automaticamente ao final da verificação para pré-pender novas entradas no topo de `CHANGELOG.md`.
