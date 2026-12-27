# Changelog — psiquia

Registro cronológico (mais recente no topo) das alterações do projeto para retomada rápida de contexto.

## Índice Rápido

| Data/Hora        | Tipo       | Escopo                  | Resumo                                                                                                                                                                                                                 | Status    |
| :--------------- | :--------- | :---------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------- |
| 26/12/2026 22:26 | `feat`     | `ui,landing`            | Criação do FAQ (Perguntas Frequentes) com filtro por público (Psicólogos e Pacientes): página `/faq`, seção `#faq` na landing page, link no rodapé (`LegalFooter`) e teste unitário                                   | Concluído |
| 26/12/2026 21:40 | `feat`     | `billing`               | Reajuste de +R$ 10 nas mensalidades (Pro R$ 49,90/R$ 69,90; Ultra R$ 79,90/R$ 99,90) com proporção anual de 20% OFF (R$ 670,80 e R$ 958,80) e desativação automática da Oferta de Fundador (10 vagas)          | Concluído |
| 26/12/2026 20:30 | `fix`      | `pwa`                   | Nome do aplicativo PWA no manifesto (`manifest.ts`) simplificado para `"Psiquia"` em vez do título longo, deixando a instalação no Desktop e no celular limpa                                                          | Concluído |
| 26/12/2026 20:20 | `fix`      | `auth`                  | Habilitado vínculo automático de conta Google (`allowDangerousEmailAccountLinking: true` + trava `profile.email_verified === true`), permitindo entrar com Google ou e-mail/senha na mesma conta                         | Concluído |
| 26/12/2026 20:15 | `fix`      | `dashboard,admin`       | Removido o prefixo `Dr(a).` da saudação do `/painel` para contas Admin (`Olá, <nome>`), mantendo `Dr(a).` apenas para profissionais                                                                                   | Concluído |
| 26/12/2026 17:12 | `docs`     | `legal,billing`         | Explicitação da Oferta de Fundador (10 primeiros assinantes, apenas 1ª mensalidade do plano mensal) na tabela de `/termos`, na Home (`/`) com contagem real de vagas e em `/planos`                                   | Concluído |
| 26/12/2026 16:50 | `feat`     | `billing`               | Oferta de Fundador limitada estritamente aos 10 primeiros assinantes e apenas na 1ª mensalidade (cupom `once` + trava atômica `pg_advisory_xact_lock` no Pix/Cartão; anual e renovações no valor padrão)                | Concluído |
| 26/12/2026 16:40 | `feat`     | `integrations,auth`     | Cron `google-sync` ampliado para 3x/dia e 100 contas em lotes de 5 (`maxDuration=300`), botão "Sincronizar agora" desabilitado quando pausado e `emailVerified` gravado no login Google para download seguro de PDFs de pacientes | Concluído |
| 26/12/2026 02:46 | `fix`      | `directory,legal`       | Revisão do texto de aceite da Vitrine (`DirectoryProfileFormCard`): remoção de "registro anterior válido", destaque para cadastro prévio de pacientes, responsabilidade por reembolso e unificação da regra de 80 dias | Concluído |
| 25/12/2026 21:40 | `chore`    | `deps`                  | Atualização de dependências (>= 14 dias): `postcss` (`8.5.35`) e `nodemailer` (`10.6.6`) aprovados e commitados; `next@16.5.1` e `zod@4.6.7` revertidos por breaking changes no `typecheck`; `prisma@7.10.1` e `next-auth@5.0.0-beta.32` mantidos | Concluído |
| 25/12/2026 21:20 | `feat`     | `directory,legal`       | Novo termo e aceite obrigatório na entrada da Vitrine (Pix-only, comissão não reembolsável, MED, 80 dias) com auditoria de `commissionTermsVersion` no servidor e trava para novas consultas pagas até aceite | Concluído |
| 25/12/2026 20:55 | `feat`     | `auth,billing,lgpd`     | Exclusão de conta self-service em `/perfil` com trava de pendências financeiras (Stripe + banco), bloqueio de 80 dias após último Pix da Vitrine com opção de cancelar assinatura e sair da Vitrine, inclusão de `ClinicalDocument` em `/api/export/account`, `PixPlanPayment` com `userId` `SetNull` e atualização de Termos/Privacidade | Concluído |
| 25/12/2026 20:35 | `feat`     | `billing,legal`         | Vitrine somente por Pix (`allowed_payment_method_types: ["pix"]`), tratamento de MED (`charge.dispute.created`/`closed`) com reversão proporcional da parte do psicólogo, alerta admin em falha e atualização de termos/reembolso | Concluído |
| 25/12/2026 17:22 | `test`     | `schedule`              | Ajuste do mock de erro em `tests/schedule-23p01-conflict.test.ts` para o formato real `P2039` (`originalCode: "23P01"`) observado no `Psiquia-Dev`                                                                      | Concluído |
| 25/12/2026 17:15 | `fix`      | `google-calendar`       | Aviso explícito em PT-BR no sync do Google Calendar com quantidade e data/hora (UTC-3) dos eventos ignorados por conflito de horário + validação real da constraint `23P01` em `Psiquia-Dev`                           | Concluído |
| 25/12/2026 16:55 | `fix`      | `schedule,db`           | Tratamento explícito de Postgres `23P01` (`appointments_no_overlapping_active_slots`) em criação, série, remarcação, reativação, agendamento público e sync Google; versionamento `prod-sync-and-rls.sql` e regra de RLS para tabelas futuras | Concluído |
| 25/12/2026 02:55 | `docs`     | `legal`                 | Explicitação nos Termos de Uso (`/termos`) e no aceite da Vitrine do critério de registro anterior válido para isenção de comissão, além da atualização de `LEGAL_LAST_UPDATED` para `25/12/26`                       | Concluído |
| 25/12/2026 02:30 | `fix`      | `auth`                  | Sanitização de títulos e símbolos em nomes vindos do Google OAuth sem bloquear o login (`sanitizeOAuthPersonName`) e remoção completa de títulos na saudação do `/painel` (`formatGreetingFirstName`)                  | Concluído |
| 25/12/2026 02:04 | `fix` | `crp` | Nome do cadastro precisa estar contido no nome do CRP e do RG/CNH; títulos bloqueados no nome completo; saudação "Olá, Dr(a)." | Concluído |
| 25/12/2026 02:00 | `fix` | `ui` | Cursor permanece no lugar ao editar o meio de campos com máscara, como o nome no perfil | Concluído |
| 25/12/2026 01:40 | `fix` | `ui` | Saudação mantém o nome após "Dr."/"Dra." e Assistente Virtual identificado como recurso Ultra | Concluído |
| 25/12/2026 00:00 | `fix` | `legal` | Aceite da Vitrine: "com o Psiquia" trocado por "com a plataforma" | Concluído |
| 24/12/2026 23:20 | `feat` | `legal` | Política de reembolso de consultas com comissão na página de reembolso, nos termos (incluindo nova seção para pacientes e regra explícita para psicólogos, também no aceite da Vitrine) e no aviso antes do pagamento | Concluído |
| 24/12/2026 22:13 | `fix`      | `legal`                 | Ajuste das páginas legais para fornecedor pessoa física (sem CNPJ), com `NEXT_PUBLIC_LEGAL_CPF`, remoção de razão social/CNPJ fictícios e exibição condicional de CPF ou CNPJ                                           | Concluído |
| 24/12/2026 21:55 | `feat`     | `billing`               | Suporte ao secret opcional `STRIPE_CONNECT_WEBHOOK_SECRET` em `/api/stripe/webhook` para receber `account.updated` de contas Express conectadas                                                                          | Concluído |
| 24/12/2026 21:25 | `chore`    | `auth`                  | QA-22: atualização de `next-auth` (`5.0.0-beta.25` → `5.0.0-beta.32`, `--save-exact --ignore-scripts`) e revisão de login Google/senha, sessão JWT, middleware, cookies e `@auth/prisma-adapter@2.11.3`                | Concluído |
| 24/12/2026 20:52 | `fix` | `theme` | Melhora o contraste no tema escuro: placeholders de `input` e `textarea`, hovers claros (`hover:bg-*`, inclusive com opacidade), foco no menu do usuário e cabeçalho da tabela de usuários do Admin (`bg-[#F8FAFD]`) | Concluído |
| 24/12/2026 14:49 | `feat`     | `email`                 | Envio de e-mail transacional pelo Gmail, com Resend como alternativa                                                                                                                                                   | Concluído |
| 24/12/2026 01:36 | `style`    | `admin`                 | Ampliação da tabela de usuários em `/admin`, remoção do scroll horizontal, scroll vertical com cabeçalho fixo e itens mantidos em linha                                                                                | Concluído |
| 24/12/2026 01:15 | `fix`      | `build`                 | Inclusão de `npx prisma generate` antes de `next build` no script `build` do `package.json` para gerar o cliente Prisma no deploy                                                                                      | Concluído |
| 23/12/2026 22:36 | `chore`    | `db`                    | Baseline do Prisma Migrate no `Psiquia-Dev` com a migration `init`                                                                                                                                                     | Concluído |
| 23/12/2026 22:00 | `fix`      | `git`                   | Correção e sincronização do histórico remoto de develop                                                                                                                                                                | Concluído |
| 23/12/2026 20:19 | `refactor` | `architecture`          | Reorganização de estrutura e de `src/lib`, testes em `tests/`, Prisma em `src/prisma/` e documentação em português                                                                                                     | Concluído |
| 23/12/2026 03:10 | `refactor` | `fase-6`                | Fase 6 (Clareza e Modularização Final): extração de `stripe/webhook/route.ts` (546 → 57), decomposição de `dashboard-workspace`, `auth-form`, `admin-crp-queue-client` e `profile-hub-client` + guia `how-it-works.md` | Concluído |
| 23/12/2026 02:41 | `chore`    | `fase-5`                | Conclusão da Fase 5 (Governança e CI): GitHub Actions (`.github/workflows/ci.yml`), testes de fronteira arquitetural e RLS, e remoção de `vitest.config.js`/`vitest.setup.ts`                                          | Concluído |
| 23/12/2026 02:32 | `refactor` | `fase-4`                | Conclusão da Fase 4: decomposição dos 5 componentes grandes (`appointment-dialog`, `virtual-assistant-drawer`, `patients-workspace`, `marketing-dashboard-client` e `admin-hub-client`) + `next build` verde           | Concluído |
| 23/12/2026 02:15 | `refactor` | `fase-3-final`          | Conclusão da Fase 3 (Monólito Modular): extração de `auth.ts`, `assistant.ts`, `integrations.ts`, `patient-portal.ts`, `profile.ts` e `document-verification.ts` para `src/modules/` + `next build` verde              | Concluído |
| 23/12/2026 02:02 | `refactor` | `billing`               | Extração modular de `billing.ts` (666 → 188 linhas) e `connect.ts` (195 → 112 linhas) para `src/modules/billing/` + `next build` verde                                                                                 | Concluído |
| 23/12/2026 01:55 | `refactor` | `directory`             | Extração modular de `directory.ts` (996 → 205 linhas) para `src/modules/directory/` preservando elegibilidade da Vitrine, comissão e persistência do CRP antes da IA                                                   | Concluído |
| 23/12/2026 01:45 | `refactor` | `admin`                 | Extração modular de `admin.ts` (1.023 → 324 linhas) e `admin-crp.ts` (540 → 166 linhas) para `src/modules/admin/`, mantendo fail-closed de administrador                                                               | Concluído |
| 23/12/2026 01:35 | `refactor` | `booking,clinical`      | Extração modular de `booking.ts` (877 → 266 linhas) e `clinical-documents.ts` (774 → 232 linhas) para `src/modules/` sem alterar regras de segurança                                                                   | Concluído |
| 23/12/2026 01:30 | `refactor` | `patients,appointments` | Extração completa de `patients.ts` (754 → 285 linhas) e `appointments.ts` (1.140 → 344 linhas) para `src/modules/`, unificando vínculo paciente↔agenda                                                                 | Concluído |
| 23/12/2026 01:25 | `refactor` | `architecture`          | Fundação do Monólito Modular (`AI_CONTEXT/`, `docs/adr/`, `src/shared/`, `src/modules/`), RLS 21/21, zero imports cross-action e `getAppBaseUrl` desacoplado de `stripe.ts`                                            | Concluído |
| 22/12/2026 15:52 | `feat`     | `billing`               | QA-20: upgrade Pro → Ultra no cartão via Checkout avulso fixo (R$ 30/R$ 288) com troca sem pro rata no webhook, auto-estorno e reembolso/disputa restritos ao upgrade                                                  | Concluído |
| 22/12/2026 03:52 | `fix`      | `billing`               | Envia `branding_settings: { display_name: "Psiquia" }` em todas as criações de Stripe Checkout Session (cartão, Pix avulso, upgrade e consulta)                                                                        | Concluído |
| 22/12/2026 02:57 | `fix`      | `billing`               | QA-19c: tratamento de contestação (`charge.dispute.created`) de assinatura no cartão (Pro, upgrade, cascata segura e histórico por CRP)                                                                                | Concluído |
| 22/12/2026 02:34 | `feat`     | `billing`               | QA-19: pagamentos apenas por cartão e Pix (sem boleto), planos avulsos via Pix, avisos de vencimento e reembolso de 7 dias com aprovação no Admin                                                                      | Concluído |
| 21/12/2026 22:02 | `fix`      | `stripe`                | QA-14b: recuperação de `payment_intent` via `sessions.retrieve` para estorno automático e fail-closed (500) quando ausente                                                                                             | Concluído |
| 21/12/2026 20:48 | `feat`     | `crp`                   | Flag `CRP_AI1_ENABLED` permitindo desativar temporariamente a IA 1 (Gemini), envio direto sem IA e confirmação manual obrigatória dos documentos no servidor                                                           | Concluído |
| 21/12/2026 20:31 | `feat`     | `crp`                   | Flag `CRP_AI2_ENABLED` permitindo desativar temporariamente a IA 2 (Claude) mantendo IA 1 (Gemini) e conferência manual no CFP obrigatórias                                                                            | Concluído |
| 21/12/2026 20:16 | `feat`     | `crp`                   | Validação sequencial de CRP e RG/CNH por duas IAs (Gemini + Claude) e conferência manual obrigatória no CFP antes da aprovação                                                                                         | Concluído |
| 21/12/2026 16:36 | `fix`      | `pix`                   | QA-13: validação de formato de chaves Pix e confirmação inline antes de salvar em `/fiscal`                                                                                                                            | Concluído |
| 21/12/2026 16:13 | `fix`      | `tests`                 | Isolamento central dos testes contra leitura de `.env` e chamadas reais à API do Gemini                                                                                                                                | Concluído |
| 21/12/2026 03:50 | `fix`      | `vitrine`               | QA-12: a Vitrine mostra a comissão do plano atual, registra o aceite e não promete mais taxa zero no link direto                                                                                                       | Concluído |
| 21/12/2026 03:05 | `fix`      | `documents`             | QA-11: um documento com erro não esconde mais os outros documentos do paciente                                                                                                                                         | Concluído |
| 21/12/2026 02:45 | `fix`      | `crp`                   | QA-10: psicólogo com CRP recusado consegue reenviar os documentos                                                                                                                                                      | Concluído |
| 21/12/2026 01:51 | `fix`      | `billing`               | Admin acessa recursos de plano sem precisar de assinatura                                                                                                                                                              | Concluído |
| 21/12/2026 01:23 | `fix`      | `google-calendar`       | QA-09: Google Calendar e Meet passam a exigir o plano Ultra                                                                                                                                                            | Concluído |
| 20/12/2026 22:41 | `fix`      | `stripe`                | QA-08b: releitura da assinatura na Stripe e registro persistente de eventos já processados                                                                                                                             | Concluído |
| 20/12/2026 21:18 | `fix`      | `stripe`                | QA-08: eventos de assinatura repetidos ou atrasados não sobrescrevem o estado mais recente da assinatura                                                                                                               | Concluído |
| 20/12/2026 20:41 | `fix`      | `appointments`          | QA-07c: bloqueio de exclusão, edição e alteração de status em agendamentos com reserva de pagamento online ativa                                                                                                       | Concluído |
| 20/12/2026 17:16 | `fix`      | `stripe`                | QA-07: validação de sessão e titularidade em `checkout.session.expired` e preservação da comissão e do agendamento em `charge.refunded`                                                                                | Concluído |
| 20/12/2026 16:36 | `fix`      | `build`                 | QA-18: desabilitação do ESLint durante `next build` em `next.config.ts`, mantendo `npm run typecheck` ativo e lint real como limitação conhecida                                                                       | Concluído |
| 20/12/2026 16:28 | `fix`      | `db`                    | QA-17: constraint opcional de exclusão de horários em `src/prisma/rls-lockdown.sql` com `tsrange` em UTC, comandos simples e consulta de verificação                                                                   | Concluído |
| 20/12/2026 16:17 | `fix`      | `auth`                  | QA-16: simplificação da condição de tipo de conta inicial no formulário de cadastro para checagem única de `/agendar/`                                                                                                 | Concluído |
| 20/12/2026 15:54 | `fix`      | `auth`                  | QA-15: confirmação de novo cookie de sessão e validação do retorno de `signIn` antes de responder sucesso no login por credenciais                                                                                     | Concluído |
| 20/12/2026 15:37 | `style`    | `auth`                  | Ajuste complementar de alinhamento dos rótulos do seletor de tipo de conta no formulário de cadastro                                                                                                                   | Concluído |
| 20/12/2026 15:29 | `style`    | `auth`                  | Ajuste de alinhamento dos rótulos do seletor de tipo de conta no formulário de cadastro                                                                                                                                | Concluído |
| 20/12/2026 03:31 | `feat`     | `auth`                  | Remoção dos subtítulos descritivos dos cartões de tipo de conta no formulário de cadastro                                                                                                                              | Concluído |
| 20/12/2026 03:27 | `feat`     | `auth`                  | Divisão do cadastro de psicólogo em duas etapas no formulário de autenticação                                                                                                                                          | Concluído |
| 20/12/2026 03:02 | `fix`      | `booking`               | QA-06: liberação de holds expirados sob lock, confirmação tardia depende da vaga e sem `payment_intent` preserva hold e responde 500                                                                                   | Concluído |
| 20/12/2026 02:01 | `fix`      | `billing`               | QA-05: propagação de erro HTTP 500 e idempotência no estorno automático do webhook Stripe quando o hold já expirou                                                                                                     | Concluído |
| 20/12/2026 01:27 | `fix`      | `booking`               | QA-04: apuração da comissão da Vitrine no servidor, exigência de aceite e Stripe Connect ativo e `directoryListedAt` imutável                                                                                          | Concluído |
| 19/12/2026 23:02 | `fix`      | `appointments`          | QA-03: limite do plano gratuito em séries recorrentes restrito exclusivamente a contas Free                                                                                                                            | Concluído |
| 19/12/2026 22:54 | `fix`      | `auth`                  | QA-02: ativação de psicólogo exige Carteira CRP e RG/CNH, grava `SUBMITTED` e restringe painel e PDFs a CRP `VERIFIED`                                                                                                 | Concluído |
| 19/12/2026 22:28 | `fix`      | `auth`                  | QA-01: cadastro público passa a aceitar exclusivamente os perfis `PATIENT` e `PROFESSIONAL` com validação no servidor                                                                                                  | Concluído |
| 19/12/2026 22:18 | `chore`    | `config`                | Restaura ambiente de testes (`npm run test` operacional em UTF-8 sem BOM) e atualiza testes de proteção do repositório                                                                                                 | Concluído |
| 16/12/2026 01:35 | `fix`      | `build-vitrine`         | Desbloqueia `next build` na Vercel (exportações `"use server"`/`route.ts`) para publicar a correção da Vitrine e aceita fallback `professionalRegistry`                                                                | Concluído |
| 16/12/2026 00:12 | `fix`      | `vitrine-qa`            | Corrige filtro da Vitrine (`/psicologos`), cria conta QA sem CRP verificado e reescreve `docs/QA-USER-STORIES.md`                                                                                                      | Concluído |
| 15/12/2026 23:20 | `fix`      | `qa`                    | Corrige 19 achados de QA: executáveis maliciosos removidos, segurança, PWA, CRONs e validação de CRP por IA                                                                                                            | Concluído |
| 15/12/2026 16:51 | `feat`     | `infra`                 | Zera banco de Produção e ativa Modo Manutenção (`MAINTENANCE_MODE=true`) só em Produção mantendo `develop` no ar                                                                                                       | Concluído |
| 15/12/2026 16:33 | `infra`    | `qa`                    | Provisiona banco isolado `Psiquia-Dev` (Supabase `sa-east-1`, 18 tabelas + RLS) e configura `Preview` na Vercel                                                                                                        | Concluído |
| 15/12/2026 16:18 | `feat`     | `admin`                 | Libera acesso total ao `/admin`, APIs admin e link no header imediatamente ao atribuir a role `Admin` no site                                                                                                          | Concluído |
| 15/12/2026 16:08 | `docs`     | `qa`                    | Cria ambiente de desenvolvimento (`develop` + guia `docs/DEV-ENVIRONMENT.md`) e documento oficial de User Stories (`docs/QA-USER-STORIES.md`)                                                                          | Concluído |
| 15/12/2026 15:35 | `fix`      | `billing`               | Aplica taxa de 15% na indicação para Ultra/Admin e substitui termo interno "Fiscal" nas mensagens de documentos                                                                                                        | Concluído |
| 15/12/2026 15:14 | `fix`      | `docs-pdf`              | Usa fallback de `User.cpf` para profissional e paciente nos PDFs e exige CRP + CPFs ao emitir documentos CFP                                                                                                           | Concluído |
| 15/12/2026 14:44 | `fix`      | `admin`                 | Libera Minha Agenda, Modo Discreto e downloads de PDF/APIs para Admin e usa apenas primeiro nome nas mensagens                                                                                                         | Concluído |
| 15/12/2026 03:45 | `feat`     | `admin`                 | Adiciona coluna `Role` entre `Usuário` e `Plano` e centraliza o traço/conteúdo da coluna `CRP / Vitrine` no `/admin`                                                                                                   | Concluído |
| 15/12/2026 02:10 | `feat`     | `admin`                 | Cria perfil/tag `Admin` com acesso completo Psiquia Ultra e recursos de psicólogo sem CRP, isolado por conta                                                                                                           | Concluído |
| 15/12/2026 01:53 | `feat`     | `auth`                  | Exige foto/PDF do CRP e da Carteira de Identidade (RG/CNH) no cadastro de psicólogos com revisão no `/admin`                                                                                                           | Concluído |
| 15/12/2026 01:41 | `feat`     | `admin`                 | Lista automaticamente na Moderação CRP todos os psicólogos com CRP do cadastro e permite aprovação direta via CFP                                                                                                      | Concluído |
| 15/12/2026 01:27 | `test`     | `qa`                    | Adiciona testes unitários para Modo Discreto, CPF obrigatório no agendamento público, CRP e documentos                                                                                                                 | Concluído |
| 15/12/2026 01:10 | `fix`      | `admin`                 | Salva documento CRP antes da pré-análise IA, revalida `/admin` e garante exibição na fila Moderação CRP                                                                                                                | Concluído |
| 15/12/2026 01:05 | `fix`      | `privacy`               | Expande Modo Discreto para todos os dados sensíveis e corrige WhatsApp, tags, conversão de paciente e CPF público                                                                                                      | Concluído |
| 14/12/2026 23:04 | `feat`     | `patients`              | Permite redimensionamento horizontal arrastando a borda esquerda do painel de Sessões/Prontuário/Documentos                                                                                                            | Concluído |
| 14/12/2026 23:03 | `fix`      | `patients`              | Garante vínculo e contagem de sessões retroativas ao sincronizar, cadastrar, editar ou abrir histórico                                                                                                                 | Concluído |
| 14/12/2026 22:57 | `fix`      | `app`                   | Corrige 9 itens de UX/bugs: header, landing, especialidades, datepicker Windows, cadastro, pacientes e documentos                                                                                                      | Concluído |
| 14/12/2026 21:14 | `style`    | `billing`               | Padroniza bulletpoints (`Check`) do Psiquia Ultra no mesmo verde-água (`#0D9488`) dos demais planos                                                                                                                    | Concluído |
| 14/12/2026 21:06 | `style`    | `billing`               | Troca dos tons roxos (`indigo`) do card Psiquia Ultra para o azul oficial da marca (`#005EFF`)                                                                                                                         | Concluído |
| 14/12/2026 20:55 | `fix`      | `navbar`                | Mantém links de âncora na landing page (`/`) com scroll suave até a seção correspondente                                                                                                                               | Concluído |
| 14/12/2026 20:51 | `fix`      | `copilot`               | Endurecimento do gravador de voz pós code review (cancelamento, throttle 75ms, `onerror` e deps estáveis)                                                                                                              | Concluído |
| 14/12/2026 20:50 | `fix`      | `billing`               | Alinhamento, proporção e hierarquia visual da grade de 3 planos                                                                                                                                                        | Concluído |
| 14/12/2026 20:29 | `fix`      | `billing`               | Exibição correta do selo Psiquia Ultra no Painel, Perfil e Cobrança                                                                                                                                                    | Concluído |
| 14/12/2026 20:10 | `feat`     | `admin`                 | Separação de assinantes Pro e Ultra nos gráficos e KPIs do Painel Admin                                                                                                                                                | Concluído |
| 14/12/2026 20:09 | `feat`     | `copilot`               | Reconhecimento de voz no Copiloto IA para agendamento por voz em 1 toque                                                                                                                                               | Concluído |
| 14/12/2026 17:22 | `skill`    | `agents`                | Criação da skill automática `generate-changelog` e registro no `GEMINI.md`                                                                                                                                             | Concluído |

---

## Histórico de Alterações

### [2026-12-26 22:26 UTC-3] FAQ (Perguntas Frequentes) na landing page, `/faq` e rodapé (`feat` · `ui,landing`)

- **O quê:** Adicionada seção e página de Perguntas Frequentes cobrindo dúvidas de psicólogos (CRP, planos, Vitrine, prontuário AES-256-GCM, documentos CFP, Receita Saúde, Ultra, cancelamento) e de pacientes (gratuidade, verificação de CRP, agendamento e reembolso).
- **Quando:** 26/12/2026 às 22:26 (UTC-3) · branch `main`.
- **Como:**
  - `src/shared/content/faq.ts` _(criado)_ — base de perguntas e respostas integrada a `BILLING_PLANS` e constantes de domínio.
  - `src/components/faq/faq-section.tsx` _(criado)_ — acordeão acessível com filtro por público (`Todas`, `Para psicólogos`, `Para pacientes`).
  - `src/app/(main)/faq/page.tsx` _(criado)_ — página dedicada `/faq` com metadata SEO e CTAs.
  - `src/app/(main)/page.tsx` e `src/components/layout/legal-footer.tsx` _(alterados)_ — seção `#faq` na home e link `Perguntas frequentes` no rodapé.
  - `tests/faq.test.ts` _(criado)_ — validação de conteúdo, valores dinâmicos e renderização SSR.
- **Resultado:** `Concluído` — `npm run typecheck` (exit 0) e `npm run test` (`480` aprovados, `0` falhas, `1` ignorado).

### [2026-12-26 21:40 UTC-3] Reajuste de planos, proporção anual e desativação automática da Oferta de Fundador (`feat` · `billing`)

- **O quê:** Reajuste de R$ 10 nas mensalidades (Pro `R$ 49,90` fundador / `R$ 69,90` padrão; Ultra `R$ 79,90` fundador / `R$ 99,90` padrão), recalculo proporcional dos planos anuais mantendo 20% OFF e fail-closed na UI quando as 10 vagas de fundador se esgotam.
- **Quando:** 26/12/2026 às 21:40 (UTC-3).
- **Como:**
  - `src/modules/billing/domain/billing.ts` _(alterado)_ — `BILLING_PLANS` atualizado para Pro (`R$ 49,90` / `R$ 69,90` mensal; `R$ 478,80` / `R$ 670,80` anual) e Ultra (`R$ 79,90` / `R$ 99,90` mensal; `R$ 766,80` / `R$ 958,80` anual).
  - `src/components/billing/pricing-section.tsx` _(alterado)_ — default `founderEligible = false` (fail-closed) e ocultação automática da oferta ao atingir `founderOfferRemaining <= 0`, com texto explícito sobre as 10 primeiras assinaturas.
  - `src/app/(main)/termos/page.tsx` _(alterado)_ — explicitação da desativação automática após as 10 primeiras assinaturas na tabela de planos.
  - `tests/billing.test.ts`, `tests/founder-offer.test.ts`, `tests/admin-analytics.test.ts` _(alterados)_ — atualizadas as asserções de valores e MRR.
- **Resultado:** `Concluído` — `npm run typecheck` (exit 0) e `npm run test` (`478` aprovados, `0` falhas, `1` ignorado).
- **Retomada:** Atualizar os Price IDs e o cupom de Fundador no painel do Stripe em produção (`STRIPE_PRO_MONTHLY_PRICE_ID`, `STRIPE_PRO_YEARLY_PRICE_ID`, `STRIPE_ULTRA_MONTHLY_PRICE_ID`, `STRIPE_ULTRA_YEARLY_PRICE_ID`, `STRIPE_FOUNDER_COUPON_ID`) para refletirem os novos valores.

### [2026-12-26 20:30 UTC-3] Nome curto do PWA no manifesto (`fix` · `pwa`)

- **O quê:** Alterado o campo `name` do manifesto PWA para `"Psiquia"`, evitando que a instalação no Desktop exiba o título longo `"Psiquia — Cuidado Psicológico & Agenda Clínica"`.
- **Quando:** 26/12/2026 às 20:30 (UTC-3) · branch `develop`.
- **Como:**
  - `src/app/manifest.ts` _(alterado)_ — `name` atualizado de `"Psiquia — Cuidado Psicológico & Agenda Clínica"` para `"Psiquia"`.
- **Resultado:** `Concluído` — `npm run typecheck` (exit 0) e `npm run test` (`478` aprovados, `0` falhas, `1` ignorado).

### [2026-12-26 20:20 UTC-3] Vínculo seguro de conta Google com e-mail/senha (`fix` · `auth`)

- **O quê:** Habilitado vínculo automático entre conta existente (e-mail/senha) e login Google quando o Google confirma `email_verified === true`.
- **Quando:** 26/12/2026 às 20:20 (UTC-3) · branch `develop`.
- **Como:**
  - `src/auth.config.ts` _(alterado)_ — `allowDangerousEmailAccountLinking: true` no provider Google.
  - `src/auth.ts` _(alterado)_ — `callbacks.signIn` exige `profile?.email_verified === true` para logins Google.
- **Resultado:** `Concluído` — `npm run typecheck` e `npm run test` executados após as alterações.

### [2026-12-26 20:15 UTC-3] Saudação sem `Dr(a).` para contas Admin (`fix` · `dashboard,admin`)

- **O quê:** Removido o prefixo `Dr(a).` da saudação principal do `/painel` quando a conta é Admin (`isAdmin`), exibindo apenas `Olá, <nome>`.
- **Quando:** 26/12/2026 às 20:15 (UTC-3) · branch `develop`.
- **Como:**
  - `src/app/(main)/painel/page.tsx` _(alterado)_ — passa `isAdmin={access.isAdmin}` para `<DashboardWorkspace />`.
  - `src/components/dashboard/dashboard-workspace.tsx` _(alterado)_ — omite `"Dr(a). "` na saudação quando `isAdmin` é `true`.
- **Resultado:** `Concluído` — `npm run typecheck` e `npm run test` executados após a alteração.

### [2026-12-26 17:12 UTC-3] Oferta de Fundador explícita em `/termos`, `/` e `/planos` (`docs` · `legal,billing`)

- **O quê:** Atualizada a tabela de planos em `/termos` para exibir os valores padrão e explicitar a regra da Oferta de Fundador, reforçado o texto em `PricingSection` (`/planos` e Home) e conectada a Home (`/`) ao status real de vagas (`computeFounderOfferStatus`).
- **Quando:** 26/12/2026 às 17:12 (UTC-3) · branch `develop`.
- **Como:**
  - `src/app/(main)/termos/page.tsx` _(alterado)_ — atualizados os valores da tabela de planos para padrão (`R$ 59,90`/`R$ 574,80` e `R$ 89,90`/`R$ 862,80`) com explicitação da 1ª mensalidade para os 10 primeiros.
  - `src/components/billing/pricing-section.tsx` _(alterado)_ — texto explícito de que o desconto vale apenas na 1ª mensalidade do plano mensal para os 10 primeiros assinantes.
  - `src/app/(main)/page.tsx` _(alterado)_ — passa `founderEligible` e `founderOfferRemaining` reais para `<PricingSection />`.
- **Resultado:** `Concluído` — `npm run typecheck` e `npm run test` executados após as alterações.

### [2026-12-26 16:50 UTC-3] Oferta de Fundador restrita aos 10 primeiros na 1ª mensalidade (`feat` · `billing`)

- **O quê:** Restringido o desconto de Fundador para valer exclusivamente para os **10 primeiros assinantes** no plano **mensal** e **apenas na 1ª mensalidade** (renovações seguintes e planos anuais seguem o valor padrão).
- **Quando:** 26/12/2026 às 16:50 (UTC-3) · branch `develop`.
- **Como:**
  - `src/modules/billing/domain/billing.ts` _(alterado)_ — `FOUNDER_MAX_SUBSCRIBERS = 10`, `founderOfferRemaining`/`founderEligible` em `BillingSummaryDTO` e `getPixPlanPriceCents` com desconto só no mensal elegível.
  - `src/modules/billing/application/founder-offer.application.ts` _(criado)_ — apuração de vagas restantes (DB + `STRIPE_FOUNDER_COUPON_ID`) e `lockAndCheckFounderEligibility` com `pg_advisory_xact_lock`.
  - `src/modules/billing/application/billing-checkout.application.ts` e `billing-summary.application.ts` _(alterados)_ — aplicação do cupom `once` no cartão e preço fundador no Pix só na 1ª compra dentro das 10 vagas.
  - `src/components/billing/pricing-section.tsx` e `billing-panel.tsx` _(alterados)_ — badge `Fundador (1º mês)`, preço padrão a partir do 2º mês e anual no valor padrão (`R$ 574,80` / `R$ 862,80`).
  - `src/shared/config/env.server.ts`, `env.ts` e `stripe.ts` _(alterados)_ — suporte opcional a `STRIPE_FOUNDER_COUPON_ID`.
  - `tests/founder-offer.test.ts` _(criado)_ — testes unitários para limite de 10 assinantes, mensal apenas e 1ª cobrança apenas.
- **Resultado:** `Concluído` — `npm run typecheck` e `npm run test` executados após as alterações.

### [2026-12-26 16:40 UTC-3] Escala do Google Sync, botão pausado e PDF para pacientes Google (`feat` · `integrations,auth`)

- **O quê:** Aumentada a capacidade do cron do Google Calendar para 3x/dia (100 contas), desabilitado o botão "Sincronizar agora" quando a sincronização estiver pausada e habilitado o `emailVerified` automático no login Google verificado para liberar PDFs de pacientes.
- **Quando:** 26/12/2026 às 16:40 (UTC-3) · branch `develop`.
- **Como:**
  - `vercel.json` _(alterado)_ — cron `/api/cron/google-sync` ajustado para `0 11,17,23 * * *` (08h, 14h e 20h BRT).
  - `src/app/api/cron/google-sync/route.ts` _(alterado)_ — `maxDuration = 300`, `take: 100` e processamento em lotes de 5 via `Promise.allSettled` preservando isolamento por conta.
  - `src/components/integrations/integrations-workspace.tsx` _(alterado)_ — desabilitado "Sincronizar agora" quando `!googleSyncEnabled || !overview.googleCalendar.syncEnabled`, com aviso inline.
  - `src/auth.ts` _(alterado)_ — `events.signIn` grava `emailVerified` quando `account.provider === "google"` e `profile.email_verified === true`.
- **Resultado:** `Concluído` — `npm run typecheck` e `npm run test` executados após as alterações.

### [2026-12-26 02:46 UTC-3] Revisão do texto de aceite da Vitrine (`fix` · `directory,legal`)

- **O quê:** Atualizado o texto informativo e a lista de ciência na configuração da Vitrine para deixar as regras de isenção de comissão, responsabilidade por reembolsos e exclusão de conta mais claras e destacadas.
- **Quando:** 26/12/2026 às 02:46 (UTC-3) · branch `develop`.
- **Como:**
  - `src/components/marketing/directory-profile-form-card.tsx` e `src/app/(main)/termos/page.tsx` _(alterados)_ — alinhado o resumo inicial ("Como funciona a Vitrine") e os Termos de Uso (`/termos`) com a regra de cadastro prévio, removido o termo "registro anterior válido", trocado "no Psiquia" por "na plataforma", destacado o aviso "Cadastrar depois não isenta. Cadastre seus pacientes, de preferência com CPF, ANTES de entrar na Vitrine." nas cores da marca (`#005EFF` / `#EBF3FF`), incluído que a plataforma não se responsabiliza por reembolsos salvo erro do sistema, e unificados os itens de cancelamento/saída da Vitrine e prazo de 80 dias para exclusão.
- **Resultado:** `Concluído` — `npm run typecheck` OK, `npm run test` OK (`476` passaram, `1` skipped, `0` falhas).

### [2026-12-25 17:22 UTC-3] Ajuste do mock `P2039` (`23P01`) nos testes de conflito (`test` · `schedule`)

- **O quê:** Atualizado o erro simulado em `tests/schedule-23p01-conflict.test.ts` para reproduzir exatamente o formato real observado no `Psiquia-Dev` (`PrismaClientKnownRequestError` com `code: "P2039"` e `meta.driverAdapterError.cause.originalCode: "23P01"`). Confirmado que o schema não armazena fuso horário por psicólogo (sistema padronizado em UTC-3).
- **Quando:** 25/12/2026 às 17:22 (UTC-3) · branch `develop`.
- **Como:**
  - `tests/schedule-23p01-conflict.test.ts` _(alterado)_ — atualizado `makePrismaPg23P01Error()` para `P2039` e mensagem real do Postgres.
- **Resultado:** `Concluído` — `npm run typecheck` OK, `npm run test` OK (`455` passaram, `1` skipped, `0` falhas), `npm run build` OK.

### [2026-12-25 17:15 UTC-3] Aviso de conflitos no Google Sync e validação real da constraint `23P01` (`fix` · `google-calendar`)

- **O quê:** Adicionado aviso explícito em PT-BR na sincronização manual do Google Calendar informando quantos eventos foram ignorados por conflito de horário e suas respectivas datas/horas em UTC-3 (`DD/MM/AA às HH:MM`), além da validação real de concorrência contra a constraint `appointments_no_overlapping_active_slots` no banco `Psiquia-Dev`.
- **Quando:** 25/12/2026 às 17:15 (UTC-3) · branch `develop`.
- **Como:**
  - `src/modules/integrations/application/google-calendar-sync.application.ts` _(alterado)_ — `GoogleTwoWaySyncSummary` passa a registrar `conflictSkipped` (`dateFormatted`, `timeLabel`, `title`) em conflitos locais ou `23P01`.
  - `src/modules/integrations/application/google-calendar.application.ts` _(alterado)_ — `syncGoogleCalendarNowForUser` inclui o aviso detalhado em PT-BR quando `conflictSkipped` não está vazio.
  - `src/components/integrations/integrations-workspace.tsx` _(alterado)_ — exibe `toast.warning` quando há eventos ignorados por conflito.
  - `tests/schedule-23p01-conflict.test.ts` _(alterado)_ — novo teste TDD cobrindo o aviso do Google Sync em UTC-3.
- **Resultado:** `Concluído` — `npm run typecheck` OK, `npm run test` OK (`455` passaram, `1` skipped, `0` falhas), `npm run build` OK. Concorrência real no `Psiquia-Dev` confirmou `fulfilled: 1, rejected: 1` (`P2039` / `23P01`) com limpeza dos dados de teste.

### [2026-12-25 16:55 UTC-3] Tratamento de `23P01` (horário ocupado), versionamento SQL e regra de RLS (`fix` · `schedule,db`)

- **O quê:** Confirmada ausência de uso do client Supabase (apenas Prisma via `@prisma/adapter-pg` com role privilegiada), tratado o erro Postgres `23P01` (`appointments_no_overlapping_active_slots`) em todos os fluxos de agendamento, versionado o script aplicado em Produção (`src/prisma/prod-sync-and-rls.sql`) e documentada a regra de RLS obrigatório para tabelas futuras.
- **Quando:** 25/12/2026 às 16:55 (UTC-3) · branch `develop`.
- **Como:**
  - `src/modules/appointments/application/appointments-mutations.application.ts` _(alterado)_ — captura de `isScheduleConflictDatabaseError` em `createAppointmentForUser`, `createAppointmentSeriesForUser` (rollback atômico via `$transaction`, sem gravação parcial) e `updateAppointmentForUser`.
  - `src/modules/integrations/application/whatsapp-automation.application.ts` _(alterado)_ — captura de `isScheduleConflictDatabaseError` em `updateAppointmentConfirmationStatusForUser` (reativação de consulta `CANCELLED`).
  - `src/modules/booking/application/public-booking.application.ts` _(alterado)_ — captura de `isScheduleConflictDatabaseError` em `createPublicBookingForUser`.
  - `src/modules/integrations/application/google-calendar-sync.application.ts` _(alterado)_ — captura de `isScheduleConflictDatabaseError` por evento em `syncGoogleCalendarTwoWay` (`skippedCount += 1` sem abortar o sync).
  - `src/prisma/prod-sync-and-rls.sql` _(criado)_ — versionamento do script aplicado em Produção para alinhamento com `schema.prisma` e `rls-lockdown.sql`.
  - `src/prisma/schema.prisma` e `src/prisma/rls-lockdown.sql` _(alterados)_ — documentada a obrigatoriedade de `ENABLE ROW LEVEL SECURITY` e `REVOKE ALL ... FROM anon, authenticated` para toda tabela nova.
  - `tests/schedule-23p01-conflict.test.ts` _(criado)_ — 5 testes TDD cobrindo `23P01` encapsulado em `P2010` / `@prisma/adapter-pg`.
- **Resultado:** `Concluído` — `npm run typecheck` OK, `npm run test` OK, `npm run build` OK (`prisma generate && next build`).

### [2026-12-25 02:55 UTC-3] Critério de isenção de comissão explícito nos Termos e na Vitrine (`docs` · `legal`)

- **O quê:** Deixado explícito nos Termos de Uso e no termo de aceite da Vitrine o que configura registro anterior válido para isentar comissão (paciente ou consulta cadastrado antes da entrada na Vitrine, ou consulta já paga pela plataforma), reforçando que cadastrar depois não isenta.
- **Quando:** 25/12/2026 às 02:55 (UTC-3) · branch `develop`.
- **Como:**
  - `src/app/(main)/termos/page.tsx` _(alterado)_ — incluído parágrafo explícito sobre registro anterior válido na seção 03 (`Vitrine de Psicólogos e Comissão de Intermediação`).
  - `src/components/marketing/directory-profile-form-card.tsx` _(alterado)_ — exibido o texto antes da caixa de aceite da Vitrine e atualizada a confirmação do checkbox para registrar que o profissional já cadastrou seus pacientes atuais ou aceita a comissão sobre eles.
  - `src/shared/content/legal.ts` _(alterado)_ — `LEGAL_LAST_UPDATED` atualizado de `24/12/26` para `25/12/26`.
- **Resultado:** `Concluído` — `npm run typecheck` OK e `npm run test` OK.

### [2026-12-25 02:30 UTC-3] Sanitização de nome no Google OAuth e saudação sem títulos (`fix` · `auth`)

- **O quê:** Aplicada a regra de remoção de títulos profissionais/acadêmicos e símbolos aos nomes recebidos via Google OAuth no `createUser` do `PrismaAdapter` (sem impedir o login) e unificada a extração do primeiro nome na saudação `"Olá, Dr(a). <nome>"` do `/painel`.
- **Quando:** 25/12/2026 às 02:30 (UTC-3) · branch `develop`.
- **Como:**
  - `src/shared/validation/masks-and-regex.ts` _(alterado)_ — adicionados `stripPersonNameTitles`, `sanitizeOAuthPersonName` e `formatGreetingFirstName`.
  - `src/auth.ts` _(alterado)_ — sobrescrito `createUser` no `PrismaAdapter` para sanitizar `user.name` com `sanitizeOAuthPersonName` sem bloquear a criação da conta.
  - `src/components/dashboard/dashboard-workspace.tsx` _(alterado)_ — substituído o regex inline da saudação por `formatGreetingFirstName(userName)`.
  - `tests/person-name-rules.test.ts` _(alterado)_ — adicionados testes unitários para `sanitizeOAuthPersonName` e `formatGreetingFirstName`.
- **Resultado:** `Concluído` — `npm run typecheck` OK, `npm run test` OK (`449` passaram, `1` skipped, `0` falhas), `npm run build` OK. Verificado também `npm audit fix --omit=dev --dry-run`: todas as 10 vulnerabilidades `high` dependem de upgrades major (`zod@4`, `next@16`, `prisma@8`) ou não têm correção disponível (`nodemailer`), mantidas sem `--force`.

### [2026-12-24 22:13 UTC-3] Páginas legais ajustadas para operador pessoa física (`fix` · `legal`)

- **O quê:** Ajustada a identificação do operador nas páginas legais (`/termos`, `/privacidade`, `/dpa`, `/reembolso`) para suportar fornecedor pessoa física (nome completo + CPF via `NEXT_PUBLIC_LEGAL_CPF`) sem exibir dados fictícios de empresa/CNPJ como reais.
- **Quando:** 24/12/2026 às 22:13 (UTC-3) · branch `develop`.
- **Como:**
  - `src/shared/content/legal.ts` _(alterado)_ — adicionada `NEXT_PUBLIC_LEGAL_CPF` em `LEGAL_OPERATOR`, removidos os fallbacks de empresa/CNPJ fictícios (`Psiquia Tecnologia Ltda.`, `[00.000.000/0001-00]`) em favor de placeholders explícitos para pessoa física e criado o helper `getLegalOperatorIdentity` (exibe `CNPJ` + `Sede` quando `NEXT_PUBLIC_LEGAL_CNPJ` está preenchido, ou `CPF` + `Localidade` caso contrário).
  - `src/components/legal/legal-document-shell.tsx` _(alterado)_ — rodapé de identificação do operador passa a usar `getLegalOperatorIdentity()`.
  - `.env.example` _(alterado)_ — adicionada a variável opcional `NEXT_PUBLIC_LEGAL_CPF=""`.
  - `tests/legal.test.ts` _(alterado)_ — validação da ausência de razão social/CNPJ fictícios por padrão e testes unitários para `getLegalOperatorIdentity` nos modos pessoa física (CPF) e pessoa jurídica (CNPJ).
- **Resultado:** `Concluído` — `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`445` passaram, `1` skipped, `0` falhas).

### [2026-12-24 21:55 UTC-3] Suporte a `STRIPE_CONNECT_WEBHOOK_SECRET` no webhook Stripe (`feat` · `billing`)

- **O quê:** A rota `/api/stripe/webhook` passou a aceitar também o secret opcional `STRIPE_CONNECT_WEBHOOK_SECRET` (mantendo `STRIPE_WEBHOOK_SECRET`), permitindo validar eventos de webhook do escopo **Connected accounts** (como `account.updated` das contas Express dos psicólogos) sem abrir mão da rejeição (`400`) para assinaturas inválidas ou payloads adulterados.
- **Quando:** 24/12/2026 às 21:55 (UTC-3) · branch `develop`.
- **Como:**
  - `src/app/api/stripe/webhook/route.ts` _(alterado)_ — validação sequencial contra `STRIPE_WEBHOOK_SECRET` e `STRIPE_CONNECT_WEBHOOK_SECRET` antes de responder `400`.
  - `src/shared/config/env.server.ts` e `src/shared/config/env.ts` _(alterados)_ — declaração opcional de `STRIPE_CONNECT_WEBHOOK_SECRET`.
  - `tests/stripe-webhook.test.ts` _(alterado)_ — cobertura para ambos os secrets e rejeição de assinatura inválida.
  - `.env.example` e `docs/DEV-ENVIRONMENT.md` _(alterados)_ — documentação da variável e da configuração de webhook Connect.
- **Resultado:** `npm run typecheck` OK e `npm test` OK.

### [2026-12-24 21:25 UTC-3] QA-22: atualização do `next-auth` para `5.0.0-beta.32` (`chore` · `auth`)

- **O quê:** Atualizado `next-auth` de `5.0.0-beta.25` para `5.0.0-beta.32` (`--save-exact --ignore-scripts`) e revisados os fluxos de login (Google e e-mail/senha), sessão JWT, middleware, cookies (`__Secure-authjs.*` / `__Host-authjs.*`) e `@auth/prisma-adapter@2.11.3` (`@auth/core@0.41.3`).
- **Quando:** 24/12/2026 às 21:25 (UTC-3) · branch `develop` (sem commit/push automático).
- **Como:**
  - `package.json` e `package-lock.json` _(alterados)_ — `next-auth` fixado em `5.0.0-beta.32` (mantido `overrides.next-auth.nodemailer`).
  - Revisão estática de `src/auth.ts`, `src/auth.config.ts`, `src/middleware.ts`, `src/actions/auth.ts`, `src/app/api/auth/[...nextauth]/route.ts`, `src/modules/authentication/infrastructure/auth-cookies.ts` e `src/modules/authentication/application/auth-signin.application.ts`.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm test` OK (`443` passaram, `1` skipped, `0` falhas) e `npm audit --omit=dev` reportou `11 vulnerabilities (1 moderate, 10 high)` — aguardando validação manual dos dois logins no Preview antes de prosseguir.

### [2026-12-24 20:52 UTC-3] Contraste de placeholders e hovers no tema escuro (`fix` · `theme`)

- **O quê:** Corrigido o baixo contraste de placeholders em `<input>`/`<textarea>`, estados `:hover` com fundo claro, foco no menu do usuário e cabeçalho da tabela de usuários em `/admin` (`bg-[#F8FAFD]`) no tema escuro (`html.dark`), sem alterar o tema claro.
- **Quando:** 24/12/2026 às 20:52 (UTC-3) · branch `develop`.
- **Como:**
  - `src/app/globals.css` _(alterado)_ — adicionada regra não-camada (`html.dark input::placeholder, html.dark textarea::placeholder`), overrides em `Hover surface overrides` para variantes claras `hover:bg-*`, overrides de `:focus` no menu do usuário (`#93C5FD` sobre `rgba(59, 130, 246, 0.22)` e vermelho claro/translúcido em "Sair da conta") e override de `.bg-[#F8FAFD]` para `var(--surface-2)` no cabeçalho da tabela do Admin.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`) e `npm test` OK (`443` passaram, `1` skipped, `0` falhas).

### [2026-12-24 14:49 UTC-3] Envio de e-mail transacional pelo Gmail (`feat` · `email`)

- **O quê:** Sem domínio verificado, o Resend só entrega para o dono da conta. Com o Gmail configurado, o envio passa a ser feito por ele.
- **Quando:** 24/12/2026 às 04:05 (UTC-3).
- **Como:**
  - `src/shared/notifications/gmail-transport.ts` _(criado)_ e `email.ts` _(alterado)_.
  - `package.json` e `package-lock.json` _(alterados)_ — `nodemailer`, tipos e `overrides`.
  - `tests/gmail-transport.test.ts` _(criado)_.
- **Resultado:** `Concluído` — typecheck OK, 443 testes passando, 1 pulado.

### [2026-12-24 01:36 UTC-3] Ajuste de layout e scroll vertical na tabela de usuários do Admin (`style` · `admin`)

- **O quê:** Reformulado o layout da tabela de usuários no `/admin` para ampliar a legibilidade da interface, eliminar a barra de rolagem horizontal, adicionar rolagem vertical com cabeçalho fixo e manter badges e botões de ação alinhados em linha sem quebrar em coluna.
- **Quando:** 24/12/2026 às 01:36 (UTC-3) · branch `develop`.
- **Como:**
  - `src/components/admin/admin-users-tab.tsx` _(alterado)_ — ampliados títulos, filtros e espaçamentos do card, aplicado container `max-h-[460px] overflow-x-hidden overflow-y-auto` com `TableHeader` fixo (`sticky top-0`), encurtados os rótulos dos botões de ação (`Plano`, `Publicar`/`Ocultar`) mantendo `title` completo no hover, e preservado o alinhamento horizontal (`whitespace-nowrap` / `flex-nowrap`) nas células.
- **Resultado:** `Concluído` — deploy de Preview na branch `develop` validado visualmente.

### [2026-12-24 01:15 UTC-3] Geração automática do Prisma Client no script de build (`fix` · `build`)

- **O quê:** Atualizado o script `build` no `package.json` para executar `npx prisma generate` antes de `next build`, corrigindo o erro `Module not found: Can't resolve '@/prisma/generated/prisma/client'` durante o build sem depender de override externo na Vercel.
- **Quando:** 24/12/2026 às 01:15 (UTC-3) · branch `develop`.
- **Como:**
  - `package.json` _(alterado)_ — script `"build"` atualizado de `"next build"` para `"npx prisma generate && next build"`.
- **Resultado:** `Concluído` — build da branch `develop` concluído com sucesso (`Ready`).

### [2026-12-23 22:36 UTC-3] Baseline do Prisma Migrate no banco de desenvolvimento (`chore` · `db`)

- **O quê:** O banco `Psiquia-Dev` tinha tabelas sem histórico de migrations. O schema foi alinhado e a migration inicial `init` foi registrada, sem reset.
- **Quando:** 23/12/2026 às 22:36 (UTC-3), branch `develop`.
- **Como:**
  - `.env` local ajustado para os poolers do `Psiquia-Dev` (antes apontava para o projeto de produção).
  - `npx prisma db push` para alinhar chaves estrangeiras, valores padrão e nomes de índices ao schema.
  - `src/prisma/migrations/init/migration.sql` _(criado)_ — SQL gerado com `migrate diff --from-empty`.
  - `src/prisma/migrations/migration_lock.toml` _(criado)_ — provider `postgresql`.
  - `npx prisma migrate resolve --applied init`.
- **Resultado:** `Concluído` — `migrate diff` vazio após o `db push`; `migrate dev` respondeu que o banco está em sincronia.
- **Retomada:** Fazer commit de `src/prisma/migrations`. Na produção, comparar com `migrate diff` antes de `migrate resolve --applied init`. O `db push` não reaplica RLS; conferir `src/prisma/rls-lockdown.sql` se necessário.

### [2026-12-23 22:00 UTC-3] Correção e sincronização do histórico remoto (ix · git)

- **O quê:** Correção da divergência entre o histórico local e o remoto da branch develop, após a identificação de alterações indevidas no histórico publicado.
- **Quando:** 23/12/2026 às 22:00 (UTC-3), branch develop.
- **Como:**
  - Comparação e análise das diferenças entre os históricos local e remoto.
  - Verificação da integridade dos arquivos locais afetados pelas divergências.
  - Atualização de origin/develop para o histórico local por meio de git push --force-with-lease.
  - Conferência das referências remotas e sincronização da branch local.
  - docs/CHANGELOG.md _(alterado)_ — registro desta intervenção.
- **Resultado:** Concluído — histórico local preservado, origin/develop sincronizada com

### [2026-12-23 20:19 UTC-3] Reorganização de estrutura e limpeza de `src/lib` (`refactor` · `architecture`)

- **O quê:** Código de domínio e de infraestrutura movido de `src/lib` para `src/modules/` e `src/shared/`, e testes movidos para `tests/` na raiz. Reorganizados também ícones, documentos de QA, Prisma, scripts e documentação.
- **Quando:** 23/12/2026 às 20:19 (UTC-3).
- **Como:**
  - `src/lib/` _(alterado)_ — ficam `utils/`, `validations/`, `index.ts`, `qr-code.ts` e `README.md`.
  - `tests/` _(movido)_ — antes `src/lib/__tests__/`.
  - `public/images/icons/` e `public/images/documentos/` _(movidos)_ — antes `public/icons/` e `scratch_qa/`; os documentos de QA são fictícios.
  - `src/app/(main)/activate-psychologist/` _(removido)_ — apenas redirecionava para `/ativar-psicologo`.
  - `src/prisma/` _(movido)_ — inclui o cliente gerado em `src/prisma/generated/prisma/`; `prisma.config.ts` atualizado.
  - `package.json` _(alterado)_ — removidos `db:push` e `db:generate`; usar `npx prisma generate` e `npx prisma migrate dev`.
  - ADRs 001–004, READMEs dos módulos e README da raiz _(alterados)_ — traduzidos para português; ADR-004 completado; instruções padronizadas em `npm run test`.
- **Resultado:** `npm run typecheck`, `npm run test` e `next build` ainda não verificados nesta versão do projeto.
- **Retomada:** Rodar `npm run typecheck`, `npm run test` e `npm run build`; separar `clinic-utils` e `assistant-utils` por responsabilidade; fazer o baseline do banco antes de `npx prisma migrate dev`.

### [2026-12-23 03:10 UTC-3] Fase 6 — Clareza e Modularização Final (`refactor` · `fase-6`)

- **O quê:** Reduzida a complexidade dos maiores arquivos restantes para facilitar leitura e manutenção: rota de webhook Stripe (`546 → 57` linhas) extraída para `src/modules/billing/`, mais 4 componentes grandes (`dashboard-workspace`, `auth-form`, `admin-crp-queue-client` e `profile-hub-client`) decompostos em hooks e subcomponentes, além da criação do guia didático `docs/architecture/how-it-works.md`.
- **Quando:** 23/12/2026 às 03:10 (UTC-3) · branch `refactor/modular-monolith`.
- **Como:**
  - `src/modules/billing/application/stripe-webhook.application.ts` _(criado)_ e `src/app/api/stripe/webhook/route.ts` _(alterado)_ — handlers de `checkout.session.*`, `account.updated`, `charge.*`, `customer.subscription.*` e `invoice.*` isolados no módulo `billing`.
  - `src/components/dashboard/` _(criados)_ — `use-dashboard-workspace.ts`, `dashboard-metrics-row.tsx` e `dashboard-upgrade-dialog.tsx`.
  - `src/components/auth/` _(criados)_ — `use-auth-form.ts`, `auth-google-section.tsx` e `auth-professional-docs-fields.tsx`.
  - `src/components/admin/` _(criados)_ — `admin-crp-ai-assessments.tsx` e `admin-crp-cfp-check-panel.tsx`.
  - `src/components/profile/` _(criados)_ — `profile-professional-card.tsx` e `profile-management-hub.tsx`.
  - `docs/architecture/how-it-works.md` _(criado)_ e `docs/architecture/refactoring-roadmap.md` _(alterado)_ — guia passo a passo em linguagem simples da arquitetura do Psiquia.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`422/422` passando) e `npx next build` OK (`EXIT=0`).
- **Retomada:** Projeto pronto para revisão e merge da branch `refactor/modular-monolith`.

### [2026-12-23 02:41 UTC-3] Conclusão da Fase 5 — Governança e CI (`chore` · `fase-5`)

- **O quê:** Encerrada a Fase 5 do roadmap de refatoração com pipeline de CI no GitHub Actions, testes automatizados de governança arquitetural/RLS e remoção da configuração legada do Vitest.
- **Quando:** 23/12/2026 às 02:41 (UTC-3) · branch `refactor/modular-monolith`.
- **Como:**
  - `.github/workflows/ci.yml` _(criado)_ — executa `npm ci`, `npx prisma generate`, `npm run typecheck`, `npm run test` e `npm run build` em `push` (`main`, `develop`, `refactor/**`) e `pull_request`.
  - `src/lib/__tests__/architecture-boundaries.test.ts` _(criado)_ — valida automaticamente ausência de imports cross-action em `src/actions/`, ausência de imports para `@/actions/` ou `@/components/` em `src/modules/` e `src/shared/`, e presença de `ENABLE ROW LEVEL SECURITY` em `src/prisma/rls-lockdown.sql` para todas as tabelas `@@map` do `src/prisma/schema.prisma`.
  - `vitest.config.js` e `vitest.setup.ts` _(removidos)_ — configuração legada não acionada por `npm run test`.
  - `AI_CONTEXT/rules/testing.md` e `docs/architecture/refactoring-roadmap.md` _(alterados)_ — atualizados para refletir a remoção do legado Vitest e a conclusão da Fase 5 (incluindo nota de baseline para adoção futura de `src/prisma/migrations/`).
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`422/422` passando) e `npx next build` OK (`EXIT=0`).
- **Retomada:** Todas as 5 fases do Monólito Modular concluídas; pronto para revisão de diff e merge da branch `refactor/modular-monolith`.

### [2026-12-23 02:32 UTC-3] Conclusão da Fase 4 — Decomposição de Componentes Grandes (`refactor` · `fase-4`)

- **O quê:** Decompostos os 5 componentes grandes de `src/components/` em hooks e subcomponentes coesos sem alterar fluxos de UX nem contratos de props: `appointment-dialog.tsx` (1.140 → 628), `virtual-assistant-drawer.tsx` (1.364 → 479), `patients-workspace.tsx` (1.267 → 392), `marketing-dashboard-client.tsx` (1.135 → 403) e `admin-hub-client.tsx` (1.345 → 221 linhas).
- **Quando:** 23/12/2026 às 02:32 (UTC-3) · branch `refactor/modular-monolith`.
- **Como:**
  - `src/components/dashboard/` _(criados)_ — `use-appointment-dialog.ts`, `appointment-telehealth-banners.tsx`, `assistant-upgrade-gate.tsx`, `assistant-copilot-tab.tsx`, `assistant-finance-tab.tsx` e `assistant-reminders-tab.tsx`.
  - `src/components/patients/` _(criados)_ — `patient-card.tsx`, `patient-form-dialog.tsx` e `patient-history-sheet.tsx`.
  - `src/components/marketing/` _(criados)_ — `crp-verification-card.tsx`, `stripe-connect-payout-card.tsx`, `directory-profile-form-card.tsx`, `share-links-card.tsx` e `vitrine-leads-ledger-card.tsx`.
  - `src/components/admin/` _(criados)_ — `admin-overview-tab.tsx`, `admin-tokens-tab.tsx`, `admin-users-tab.tsx` e `admin-ops-tab.tsx`.
  - `src/lib/__tests__/qa12-vitrine-commission-display-and-acceptance.test.ts` e `docs/architecture/refactoring-roadmap.md` _(alterados)_ — verificação estática do Admin atualizada para ler os novos arquivos de aba e Fase 4 marcada como concluída.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`419/419` passando) e `npx next build` OK (`EXIT=0`).
- **Retomada:** Fase 5 (Governança e CI: GitHub Actions para `typecheck`, `npm run test` e `build`).

### [2026-12-23 02:15 UTC-3] Conclusão da Fase 3 do Monólito Modular (`refactor` · `fase-3-final`)

- **O quê:** Extraídas as 6 fatias finais de `src/actions/` para `src/modules/` (`auth.ts` 850 → 511, `assistant.ts` 602 → 77, `integrations.ts` 531 → 251, `patient-portal.ts` 426 → 116, `profile.ts` 292 → 128 e `document-verification.ts` 250 → 107 linhas), encerrando a Fase 3 com todos os 19 arquivos de `src/actions/*.ts` convertidos em adaptadores finos `"use server"`.
- **Quando:** 23/12/2026 às 02:15 (UTC-3) · branch `refactor/modular-monolith`.
- **Como:**
  - `src/modules/authentication/application/` _(criados)_ — `auth-signin.application.ts`, `auth-signup.application.ts` e `auth-password-reset.application.ts`; `README.md` atualizado.
  - `src/modules/assistant/application/` _(criado)_ — `copilot.application.ts` (texto e voz no Gemini com minimização LGPD/CFP e sanitização de ações); `README.md` atualizado.
  - `src/modules/integrations/application/` _(criados)_ — `integrations-overview.application.ts`, `whatsapp-automation.application.ts` e `google-calendar.application.ts`; `README.md` atualizado.
  - `src/modules/patients/application/patient-portal.application.ts`, `src/modules/directory/application/profile-hub.application.ts` e `src/modules/clinical/application/document-verification.application.ts` _(criados)_ — extração de portal do paciente/ativação profissional, perfil e verificação pública de hash SHA-256; `README.md` dos 3 módulos atualizados.
  - `src/actions/` _(alterados)_ — `auth.ts`, `assistant.ts`, `integrations.ts`, `patient-portal.ts`, `profile.ts` e `document-verification.ts` mantidos como adaptadores finos (sessão, Zod, rate limit, cookies/headers, `revalidatePath` e tradução de erros).
  - `src/lib/__tests__/qa-remediation.test.ts`, `src/lib/__tests__/test-gemini-isolation.test.ts` e `docs/architecture/refactoring-roadmap.md` _(alterados)_ — testes estáticos apontados para os novos módulos e Fase 3 marcada como concluída.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`419/419` passando), `npx next build` OK (`EXIT=0`), `0` imports cross-action e `0` violações de dependência em `src/modules/` e `src/shared/`.
- **Retomada:** Fase 4 (decomposição gradual de componentes grandes: `admin-hub-client.tsx`, `virtual-assistant-drawer.tsx`, `patients-workspace.tsx`, `marketing-dashboard-client.tsx` e `appointment-dialog.tsx`) ou Fase 5 (GitHub Actions CI).

### [2026-12-23 02:02 UTC-3] Extração modular de `billing` e `connect` (`refactor` · `billing`)

- **O quê:** Extraídas as regras de negócio e chamadas Stripe/Prisma de `src/actions/billing.ts` (666 → 188 linhas) e `src/actions/connect.ts` (195 → 112 linhas) para `src/modules/billing/application/`, removendo a exportação pública de `getBillingSummaryForUserId` do arquivo `"use server"`.
- **Quando:** 23/12/2026 às 02:02 (UTC-3) · branch `refactor/modular-monolith`.
- **Como:**
  - `src/modules/billing/application/` _(criados)_ — `billing-summary.application.ts`, `billing-checkout.application.ts` e `stripe-connect.application.ts`; `README.md` atualizado.
  - `src/actions/billing.ts` e `src/actions/connect.ts` _(alterados)_ — convertidos em adaptadores finos (sessão, Zod, delegação, `revalidatePath` e tradução de erros).
  - `src/lib/__tests__/qa20-card-upgrade-checkout.test.ts` e `src/lib/__tests__/admin-plan-access.test.ts` _(alterados)_ — apontados para `billing-checkout.application.ts` e `billing-summary.application.ts`.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`419/419` passando) e `npx next build` OK (`EXIT=0`).
- **Retomada:** Próximas fatias restantes em `src/actions/`: `auth.ts` (850), `assistant.ts` (602), `integrations.ts` (531), `patient-portal.ts` (426), `profile.ts` (292) e `document-verification.ts` (250).

### [2026-12-23 01:55 UTC-3] Extração modular de `directory` (`refactor` · `directory`)

- **O quê:** Extraídas as regras e operações Prisma de `src/actions/directory.ts` (996 linhas) para `src/modules/directory/`, mantendo a Action como adaptador fino com contratos idênticos (DTOs reexportados).
- **Quando:** 23/12/2026 às 01:55 (UTC-3) · branch `refactor/modular-monolith`.
- **Como:**
  - `src/modules/directory/application/` _(criados)_ — `directory-search.application.ts` (busca pública, nunca seleciona `crpDocumentData`), `marketing-dashboard.application.ts`, `directory-profile.application.ts` (aceite de comissão, Stripe Connect e elegibilidade) e `crp-submission.application.ts` (persiste antes da IA dupla, limite de 25 s); `README.md` atualizado.
  - `src/actions/directory.ts` _(alterado)_ — sessão, rate limit, Zod, delegação e `revalidatePath`.
  - `src/lib/__tests__/directory-utils.test.ts`, `privacy-and-qa-fixes.test.ts` e `qa-remediation.test.ts` _(alterados)_ — testes estáticos apontados para os novos módulos.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`419/419` passando) e `0` imports cross-action.
- **Retomada:** Próximas fatias: `auth.ts` (850), `billing.ts` (666), `assistant.ts` (602) e `integrations.ts` (531). Rodar `next build` antes de mexer em `auth` e `billing`.

### [2026-12-23 01:45 UTC-3] Extração modular de `admin` e `admin-crp` (`refactor` · `admin`)

- **O quê:** Extraídas as regras e operações Prisma de `src/actions/admin.ts` (1.023 → 324 linhas) e `src/actions/admin-crp.ts` (540 → 166 linhas) para `src/modules/admin/`, mantendo as Actions como adaptadores finos fail-closed (`requireAdminSessionContext`) com contratos idênticos.
- **Quando:** 23/12/2026 às 01:45 (UTC-3) · branch `refactor/modular-monolith`.
- **Como:**
  - `src/modules/admin/application/` _(criados)_ — `crp-moderation.application.ts` (conferência CFP, reanálise de IA dupla com timeout de 25 s, aprovação/rejeição com guards no servidor), `admin-dashboard.application.ts` (agregação do Hub e DTOs), `admin-users.application.ts` (override de assinatura, troca de papel, revogação de sessões) e `admin-marketplace.application.ts` (Vitrine, status de lead, reembolsos); `README.md` atualizado.
  - `src/actions/admin.ts` e `src/actions/admin-crp.ts` _(alterados)_ — adaptadores finos; DTOs reexportados para não quebrar consumidores.
  - `src/lib/crp-validation.ts` _(alterado)_ — novo tipo `CfpManualCheckParsed` (`z.output`) usado pelo módulo.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`419/419` passando) e `0` imports cross-action. O ajuste de tipo final foi apenas em nível de tipos (sem alteração de runtime).
- **Retomada:** Próximas fatias: `directory.ts` (996), `auth.ts` (850), `billing.ts` (666), `assistant.ts` (602) e `integrations.ts` (531).

### [2026-12-23 01:35 UTC-3] Extração modular de `booking` e `clinical-documents` (`refactor` · `booking`, `clinical`)

- **O quê:** Extraídas as regras de negócio e operações Prisma de `src/actions/booking.ts` (877 → 266 linhas) e `src/actions/clinical-documents.ts` (774 → 232 linhas) para `src/modules/booking/` e `src/modules/clinical/`, mantendo ambas as Actions como adaptadores finos com contratos e garantias de segurança idênticos.
- **Quando:** 23/12/2026 às 01:35 (UTC-3) · branch `refactor/modular-monolith`.
- **Como:**
  - `src/modules/booking/` _(criados)_ — `application/booking-profile.application.ts` e `application/public-booking.application.ts` (preservando `isBookingPagePublishable`, `pg_advisory_xact_lock`, holds de pagamento, cálculo de comissão no servidor e rollback Stripe Checkout); `README.md` atualizado.
  - `src/modules/clinical/` _(criados)_ — `application/clinical-document-helpers.server.ts` e `application/clinical-documents.application.ts` (preservando AAD `clinical-doc:<userId>:<patientId>`, descriptografia isolada por linha e persistência de token antes do envio externo); `README.md` atualizado.
  - `src/actions/booking.ts` e `src/actions/clinical-documents.ts` _(alterados)_ — convertidos em adaptadores finos (sessão, validação Zod, rate limit, delegação, `revalidatePath` e tratamento de erro).
  - `src/lib/__tests__/privacy-and-qa-fixes.test.ts`, `src/lib/__tests__/qa-remediation.test.ts` e `docs/architecture/refactoring-roadmap.md` _(alterados)_ — testes estáticos apontados para os novos módulos e roadmap atualizado.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`419/419` passando, `EXIT=0`) e `0` imports cross-action.
- **Retomada:** Próximas fatias recomendadas: `admin.ts` / `admin-crp.ts`, `directory.ts` e `billing.ts` / `connect.ts`.

### [2026-12-23 01:30 UTC-3] Extração modular de `patients` e `appointments` (`refactor` · `patients`, `appointments`)

- **O quê:** Extraídas as regras de negócio e operações Prisma de `src/actions/patients.ts` (754 → 285 linhas) e `src/actions/appointments.ts` (1.140 → 344 linhas) para `src/modules/patients/` e `src/modules/appointments/`, mantendo ambas as Actions como adaptadores finos com contratos idênticos. Unificada a lógica duplicada de vínculo paciente↔agenda (`resolveOrCreatePatientIdInTx`) e reutilizada a regra pura `resolveLeadStatusOnAppointmentDelete`.
- **Quando:** 23/12/2026 às 01:30 (UTC-3) · branch `refactor/modular-monolith`.
- **Como:**
  - `src/modules/patients/` _(criados)_ — `domain/patient-mappers.ts`, `application/patient-linking.application.ts` e `application/patients.application.ts`; `README.md` atualizado.
  - `src/modules/appointments/` _(criados)_ — `application/appointments-helpers.server.ts`, `application/appointments-queries.application.ts` e `application/appointments-mutations.application.ts`; `README.md` atualizado.
  - `src/actions/patients.ts` e `src/actions/appointments.ts` _(alterados)_ — convertidos em adaptadores finos (autenticação, validação Zod, delegação, `revalidatePath` e tradução de erros).
  - `src/lib/__tests__/qa-remediation.test.ts` e `docs/architecture/refactoring-roadmap.md` _(alterados)_ — checagem estática de BUG-03 apontada para `appointments-helpers.server.ts` / `appointments-mutations.application.ts` e roadmap atualizado.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`419/419` passando, `EXIT=0`) e `0` imports cross-action.
- **Retomada:** Próximas fatias recomendadas: `booking.ts`, `clinical-documents.ts` e `admin.ts`, seguidos de `billing`/`connect`, `directory`, `integrations`, `assistant` e `authentication`.

### [2026-12-23 01:25 UTC-3] Fundação do Monólito Modular e desacoplamento das Actions (`refactor` · `architecture`)

- **O quê:** Executada a primeira grande onda de refatoração incremental do Psiquia conforme o plano em `CONTEXT_ai.odt`, corrigindo a lacuna de RLS para 21/21 tabelas, criando a documentação arquitetural (`AI_CONTEXT/`, `docs/adr/`, `docs/architecture/`), introduzindo `src/shared/` e `src/modules/`, eliminando todos os imports cross-action e desacoplando `getAppBaseUrl` e mappers duplicados sem alterar comportamento funcional.
- **Quando:** 23/12/2026 às 01:25 (UTC-3) · branch `refactor/modular-monolith`.
- **Como:**
  - `src/prisma/rls-lockdown.sql` _(alterado)_ — adicionadas `public.pix_plan_payments` e `public.plan_refund_records` (21/21 modelos com `ENABLE ROW LEVEL SECURITY` e `REVOKE ALL`).
  - `AI_CONTEXT/` e `docs/adr/001..003` + `docs/architecture/refactoring-roadmap.md` _(criados)_ — estrutura oficial de instruções, fronteiras, regras de dependência, skills, workflows e ADRs (incluindo decisão formal por `node:test`).
  - `src/shared/` _(criado)_ — `contracts/` (`ActionResult`, `AppointmentDTO`/`serializeAppointment`, `BookingAndFiscalProfileDTO`, `AdminCrpSubmissionDTO`), `config/app-url.ts` (`getAppBaseUrl`), `auth/access-context.server.ts`, `database/`, `errors/`, `schedule/` (`mapScheduleConfigRow`, `mapBlockedSlotRow`, `loadUserScheduleGuard`) e `billing/` (`formatReceiptNumber`, `checkUserProAccess`).
  - `src/modules/` _(criado)_ — casos de uso extraídos em `schedule`, `tax`, `reviews`, `clinical` (notes com AES-256-GCM/AAD intactos) e `admin` (fila CRP), helper puro `patients/domain/patient-name.ts` e `README.md` de fronteira em todos os 13 domínios.
  - `src/actions/*.ts` (19 arquivos), `src/lib/stripe.ts`, `src/lib/google-calendar-sync.ts`, `src/lib/clinical-documents-pdf.server.ts`, `src/app/api/receipts/[appointmentId]/route.ts`, `src/app/robots.ts`, `src/app/sitemap.ts` _(alterados)_ — zero imports cross-action restantes, adapters finos nas actions extraídas, reuso único de `mapScheduleConfigRow`/`mapBlockedSlotRow`, `serializeAppointment`, `formatReceiptNumber` e `getAppBaseUrl`.
  - `src/lib/__tests__/shared-foundation.test.ts` _(criado)_ e `src/lib/__tests__/qa-remediation.test.ts` _(alterado)_ — 7 novos testes unitários dos helpers compartilhados e atualização do caminho do módulo inspecionado na checagem estática de descriptografia por linha.
- **Resultado:** `npm run typecheck` OK (`EXIT=0`), `npm run test` OK (`419/419` passando, `EXIT=0`) e `npx next build` OK (`EXIT=0`).
- **Retomada:** Próximas fatias recomendadas em `docs/architecture/refactoring-roadmap.md`: extrair casos de uso completos de `patients`, `appointments`, `booking`, `clinical-documents`, `billing`/`connect`, `directory`, `integrations`, `assistant` e `authentication`; depois decompor os componentes React maiores (`admin-hub-client.tsx`, `virtual-assistant-drawer.tsx`, `patients-workspace.tsx`, etc.) e adicionar CI no GitHub Actions.

### [2026-12-22 15:52 UTC-3] QA-20: upgrade Pro → Ultra no cartão via Checkout avulso com diferença fixa (`feat` · `billing`)

- **O quê:** Implementado o upgrade Pro → Ultra no cartão pelo próprio app via Stripe Checkout avulso (`mode: "payment"`, `allowed_payment_method_types: ["card"]`, `branding_settings: { display_name: "Psiquia" }`) cobrando a diferença fixa (`R$ 30,00` mensal / `R$ 288,00` anual), com troca da assinatura para Ultra sem pro rata e sem mudar o vencimento somente após confirmação do pagamento, auto-estorno em clique duplicado ou falha permanente na troca, e reembolso/contestação usando exclusivamente o pagamento real do upgrade.
- **Quando:** 22/12/2026 às 15:52 (UTC-3) · branch `develop`.
- **Como:**
  - `src/prisma/schema.prisma` _(alterado)_ — adicionadas 4 colunas opcionais em `Subscription` (`cardUpgradePaymentIntentId` único, `cardUpgradeAmountCents`, `cardUpgradePaidAt`, `cardUpgradeForSubscriptionId`).
  - `src/lib/card-upgrade.server.ts` _(criado)_ — `fulfillCardUpgradeCheckoutSession` com lock transacional, idempotência por `processedStripeEvent` e `PaymentIntent`, troca na Stripe com `proration_behavior: "none"` e `billing_cycle_anchor: { type: "unchanged" }`, e estorno automático idempotente em duplicidade ou falha permanente (4xx/assinatura inativa/preço ausente).
  - `src/actions/billing.ts` e `src/components/billing/pricing-section.tsx` _(alterados)_ — criação da Checkout Session `kind: "card_plan_upgrade"` (cartão, valor fixo, `display_name: "Psiquia"`) para assinantes Pro no cartão e rótulo do botão exibindo o valor fixo.
  - `src/app/api/stripe/webhook/route.ts` _(alterado)_ — roteamento de `checkout.session.completed` (`kind === "card_plan_upgrade"`, somente `payment_status === "paid"`) para `fulfillCardUpgradeCheckoutSession`.
  - `src/lib/plan-refunds.server.ts` _(alterado)_ — elegibilidade, solicitação e aprovação de `UPGRADE_ONLY` no cartão exigem upgrade pago dentro de 7 dias com valor real pago (ocultando o botão em Ultra direto e nunca estornando a mensalidade no lugar); `FULL` estorna também o `PaymentIntent` do upgrade; `handleCardSubscriptionDisputeCreated` trata disputas do upgrade avulso e da assinatura principal em qualquer ordem sem estornar valor em disputa.
  - `src/lib/__tests__/qa20-card-upgrade-checkout.test.ts` _(criado)_ e `src/lib/__tests__/qa19b-plan-refunds.test.ts` _(alterado)_ — 5 novos testes cobrindo checkout, troca sem pro rata, clique duplicado, falha permanente com auto-estorno, Ultra direto sem botão de upgrade e disputas em qualquer ordem.
- **Resultado:** `npm run typecheck` OK (0 erros) e `npm run test` OK (`412/412` passando, 0 falhas).
- **Retomada:** Aplicar o SQL aditivo em `public.subscriptions` no Supabase (`Psiquia-Dev`), desligar _Customers can switch plans_ no Portal da Stripe e validar no Preview após aprovação.

### [2026-12-22 03:52 UTC-3] Exibir `Psiquia` no topo de todas as Stripe Checkout Sessions (`fix` · `billing`)

- **O quê:** Adicionado `branding_settings: { display_name: "Psiquia" }` (confirmado em `SessionCreateParams.BrandingSettings` no SDK `stripe@^23.2.0`) em todas as chamadas `stripe.checkout.sessions.create` (assinatura no cartão, Pix avulso, upgrade e consulta da Vitrine) para evitar exibir o nome antigo da conta sandbox no checkout.
- **Quando:** 22/12/2026 às 03:52 (UTC-3) · branch `develop`.
- **Como:**
  - `src/actions/billing.ts` e `src/lib/stripe-connect.server.ts` _(alterados)_ — incluído `branding_settings: { display_name: "Psiquia" }` nas 3 criações de Checkout Session.
  - `src/lib/__tests__/qa19-pix-and-card-only.test.ts` _(alterado)_ — adicionada asserção para `branding_settings: { display_name: "Psiquia" }`.
- **Resultado:** `npm run typecheck` OK (0 erros) e `npm run test` OK (`407/407` passando, 0 falhas).

### [2026-12-22 02:57 UTC-3] QA-19c: tratamento de contestação (`charge.dispute.created`) de assinatura no cartão (`fix` · `billing`)

- **O quê:** Adicionado tratamento completo para contestações (chargebacks) de assinaturas no cartão via `charge.dispute.created`, resolvendo a assinatura pela API Stripe `2025-03-31.basil`+ (`stripe.invoicePayments.list` → `invoice.parent.subscription_details.subscription`) sem afetar disputas da Vitrine ou do Pix.
- **Quando:** 22/12/2026 às 02:57 (UTC-3) · branch `develop`.
- **Como:**
  - `src/lib/plan-refunds.server.ts` e `src/app/api/stripe/webhook/route.ts` _(alterados)_ — implementado `handleCardSubscriptionDisputeCreated`: quando apenas a fatura de upgrade (`billing_reason === "subscription_update"`) é contestada, não cancela a assinatura e volta ao preço do Pro com `proration_behavior: "none"`; quando o Pro/plano principal é contestado, cancela imediatamente apenas a assinatura contestada, volta ao `FREE` (`CANCELED`), grava `DISPUTED` por CRP em `plan_refund_records`, nunca estorna valor já disputado e estorna automaticamente apenas eventual fatura paga de upgrade não disputada (com dupla checagem local + `stripe.disputes.list` + tratamento de `charge_disputed`); eventos repetidos são idempotentes e nunca cancelam uma assinatura nova criada depois.
  - `src/lib/__tests__/qa19c-card-dispute.test.ts` _(criado)_ — 4 novos testes cobrindo disputa de Pro, disputa só do upgrade, ambas em qualquer ordem, idempotência, proteção de assinatura nova e preservação de disputas da Vitrine.
- **Resultado:** `npm run typecheck` OK (0 erros) e `npm run test` OK (`407/407` passando, 0 falhas).

### [2026-12-22 02:34 UTC-3] QA-19: pagamentos por cartão e Pix (sem boleto), planos avulsos via Pix e reembolso de 7 dias no Admin (`feat` · `billing`)

- **O quê:** Restritos os checkouts da Vitrine e dos planos para aceitar exclusivamente cartão e Pix (nunca boleto), implementado pagamento avulso via Pix por 1 mês ou 1 ano de calendário em Brasília (sem renovação automática nem antecipada, com trava contra cobrança dupla, upgrade Pro → Ultra por diferença fixa e estorno automático de duplicidades), avisos de vencimento (banner 7 dias + e-mail único 5 dias antes no cron diário) e fluxo de reembolso de 7 dias com aprovação idempotente no `/admin` (Pix e Cartão) e histórico por CRP sobrevivendo à exclusão da conta.
- **Quando:** 22/12/2026 às 02:34 (UTC-3) · branch `develop`.
- **Como:**
  - `src/prisma/schema.prisma` _(alterado)_ — adicionados `billingSource` e `expirationNoticeSentFor` em `Subscription`, e as tabelas `PixPlanPayment` (`pix_plan_payments`) e `PlanRefundRecord` (`plan_refund_records`, com `userId ON DELETE SET NULL`).
  - `src/lib/stripe-connect.server.ts`, `src/actions/billing.ts`, `src/lib/billing.ts`, `src/lib/stripe.ts` e `src/lib/pix-billing.server.ts` _(alterados/criado)_ — `allowed_payment_method_types` (`["card", "pix"]` + QR Code 30 min na Vitrine; `["card"]` recorrente ou `["pix"]` avulso nos planos), cálculo de calendário UTC-3 (`addCalendarBillingPeriodUTC3`), upgrade Pro → Ultra (`R$ 30,00` mensal / `R$ 288,00` anual) mantendo vencimento, estorno automático de duplicidades/upgrade após vencimento e estorno em cascata do upgrade quando o Pro Pix é estornado ou disputado (sem estornar valor já disputado).
  - `src/app/api/stripe/webhook/route.ts` _(alterado)_ — tratamento de `checkout.session.async_payment_succeeded` (incluindo auto-refund QA-14b), `checkout.session.async_payment_failed`, `charge.refunded` (somente estorno total) e `charge.dispute.created` (MED).
  - `src/lib/plan-refunds.server.ts`, `src/actions/admin.ts`, `src/components/admin/admin-refund-queue-client.tsx`, `src/components/admin/admin-hub-client.tsx` e `src/components/billing/billing-panel.tsx` _(criados/alterados)_ — botão **Solicitar reembolso** em `/planos` (2 opções fixas, sem reembolso parcial), registro por CRP (região + número) e item com alerta **`Reembolso repetido`** sem negação automática, e aprovação idempotente no `/admin` executando o estorno via API da Stripe no Pix e no Cartão (`proration_behavior: "none"` no retorno ao Pro; cancelamento + estorno das faturas no total).
  - `src/lib/email.ts`, `src/lib/stripe-reconcile.ts`, `src/components/billing/pricing-section.tsx` e `src/components/dashboard/dashboard-workspace.tsx` _(alterados)_ — banner de vencimento (7 dias), e-mail único 5 dias antes no cron diário `/api/cron/stripe-reconcile` e expiração automática de planos Pix vencidos.
  - `src/app/(main)/termos/page.tsx`, `src/app/(main)/reembolso/page.tsx`, `src/app/(main)/privacidade/page.tsx` e `src/lib/legal.ts` _(alterados)_ — atualização completa dos textos legais (cartão vs. Pix, reembolso de 7 dias e retenção do histórico por CRP).
  - `src/lib/__tests__/qa19-pix-and-card-only.test.ts`, `src/lib/__tests__/qa19b-plan-refunds.test.ts` e `src/lib/__tests__/qa07-webhook-expired-and-refund.test.ts` _(criados/alterado)_ — 11 novos testes cobrindo todo o fluxo sem chamadas reais à Stripe ou e-mail.
- **Resultado:** `npm run typecheck` OK (0 erros) e `npm run test` OK (`403/403` passando, 0 falhas).

### [2026-12-21 22:02 UTC-3] QA-14b: estorno automático recuperando `payment_intent` na Stripe e fail-closed em `missing`/`slot_taken` (`fix` · `stripe`)

- **O quê:** Corrigida a brecha em que `checkout.session.completed` pago sem `payment_intent` podia responder `200` sem estornar quando o hold já havia sido apagado (`missing`) ou falhar sem consultar a Stripe em `slot_taken`.
- **Quando:** 21/12/2026 às 22:02 (UTC-3) · branch `develop`.
- **Como:**
  - `src/app/api/stripe/webhook/route.ts` _(alterado)_ — adicionada consulta `stripe.checkout.sessions.retrieve(session.id)` quando `payment_intent` vem nulo em `missing` ou `slot_taken`, executando o estorno automático com `refund_application_fee: true`, `reverse_transfer: true` e `idempotencyKey` existente, removendo o hold/cancelando o lead em `slot_taken` após o estorno e respondendo `500` com `console.error` saneado (sem PII nem IDs) se a consulta falhar ou continuar sem `payment_intent`.
  - `src/lib/__tests__/qa14b-webhook-missing-payment-intent.test.ts` _(criado)_ e `src/lib/__tests__/qa06-expired-hold.test.ts` _(alterado)_ — 10 novos testes cobrindo `missing` e `slot_taken` (recuperação + estorno único, retorno nulo → 500, falha → 500, retentativa após falha → estorno, e reenvio idempotente sem duplicar estorno) e atualização do teste de regressão QA-14b.
- **Resultado:** `npm run typecheck` OK (0 erros) e `npm run test` OK (`392/392` passando, 0 falhas).

### [2026-12-21 20:48 UTC-3] Flag `CRP_AI1_ENABLED` e conferência manual obrigatória dos documentos no servidor (`feat` · `crp`)

- **O quê:** Adicionada a variável de servidor `CRP_AI1_ENABLED` (`"false"` desliga temporariamente a IA 1 sem remover o código; ausente ou qualquer outro valor mantém o fluxo normal). Com IA 1 e IA 2 desligadas, nenhum documento é enviado a IAs, o envio entra direto na fila do Admin marcado como `"Sem análise de IA"` e a aprovação exige no servidor confirmação manual dos documentos (`cfpDocumentsChecked`), CFP ativo e nome conferido.
- **Quando:** 21/12/2026 às 20:48 (UTC-3) · branch `develop`.
- **Como:**
  - `src/prisma/schema.prisma` _(alterado)_ — adicionada coluna aditiva `cfpDocumentsChecked` (`Boolean?`) em `ClinicScheduleConfig`.
  - `src/lib/gemini-env.ts` e `src/lib/env.server.ts` _(alterados)_ — adicionada `isCrpAi1Enabled()` (só `"false"` desativa) e tipagem em `ServerEnv`.
  - `src/lib/crp-validation.ts`, `src/lib/crp-ai-check.ts`, `src/actions/auth.ts`, `src/actions/patient-portal.ts`, `src/actions/directory.ts`, `src/actions/admin-crp.ts` e `src/components/admin/admin-crp-queue-client.tsx` _(alterados)_ — suporte a `"NO_AI"` (`"Sem análise de IA"`), pulo total de chamadas às IAs quando ambas desligadas, checkbox e validação no servidor de `cfpDocumentsChecked` com registro de quem/quando conferiu, e limpeza no reenvio.
  - `src/lib/legal.ts` e `src/app/(main)/privacidade/page.tsx` _(alterados)_ — textos legais ajustados para não prometer análise por IA quando desabilitada.
  - `src/lib/__tests__/qa-crp-ai1-toggle.test.ts` _(criado)_ — 4 testes cobrindo `CRP_AI1_ENABLED`, bloqueio sem confirmação manual dos documentos e restauração da obrigatoriedade com flags ausentes.
- **Resultado:** `npm run typecheck` OK (0 erros) e `npm run test` OK (`382/382` passando, 0 falhas). **Validado no Preview (`develop` · `5f77bbf`):** todos os 4 cenários passaram (envio direto para a fila marcado `"Sem análise de IA"`, abertura dos dois documentos pelo Admin, bloqueio de aprovação sem os 3 itens confirmados, recusa + reenvio limpando a conferência anterior + aprovação com os 3 itens confirmados).

### [2026-12-21 20:31 UTC-3] Flag `CRP_AI2_ENABLED` para desativação temporária da IA 2 (Claude) (`feat` · `crp`)

- **O quê:** Adicionada a variável de servidor `CRP_AI2_ENABLED` (`"false"` desativa temporariamente a IA 2 sem removê-la; ausente ou qualquer outro valor mantém as duas IAs obrigatórias), garantindo exibição explícita `"IA 2 desativada"` na tela do Admin e mantendo IA 1 + conferência manual no CFP obrigatórias no servidor.
- **Quando:** 21/12/2026 às 20:31 (UTC-3) · branch `develop`.
- **Como:**
  - `src/lib/anthropic-env.ts` e `src/lib/env.server.ts` _(alterados)_ — adicionada `isCrpAi2Enabled()` (desativa apenas quando `CRP_AI2_ENABLED="false"`) e tipagem em `ServerEnv`.
  - `src/lib/crp-validation.ts`, `src/lib/crp-ai-check.ts`, `src/actions/auth.ts`, `src/actions/patient-portal.ts`, `src/actions/directory.ts`, `src/actions/admin-crp.ts` e `src/components/admin/admin-crp-queue-client.tsx` _(alterados)_ — suporte ao status `"DISABLED"` (`"IA 2 desativada"`) e consensos `"AI1_ONLY_OK"`/`"AI1_ONLY_ALERT"`, sem chamar a IA 2 quando desativada, mantendo falha de IA 1 na aba de falha e bloqueio de aprovação sem CFP ativo no servidor.
  - `src/lib/legal.ts`, `src/app/(main)/privacidade/page.tsx` e `src/app/(main)/dpa/page.tsx` _(alterados)_ — textos legais ajustados para indicar que a IA 2 (Anthropic Claude) atua quando habilitada.
  - `src/lib/__tests__/qa-crp-ai2-toggle.test.ts` _(criado)_ — 4 testes cobrindo a flag `CRP_AI2_ENABLED`, ausência de chamada à IA 2, bloqueio em falha da IA 1 e obrigatoriedade da conferência manual no CFP.
- **Resultado:** `npm run typecheck` OK (0 erros) e `npm run test` OK (`378/378` passando, 0 falhas). **Observação:** ainda não testado no Preview.

### [2026-12-21 20:16 UTC-3] Validação sequencial de CRP por duas IAs (Gemini + Claude) e conferência manual no CFP (`feat` · `crp`)

- **O quê:** Implementado o fluxo obrigatório **IA 1 (Gemini: formato, dados, nomes e legitimidade aparente) → IA 2 (Claude: sinais de falsificação/alteração) → Conferência manual no Cadastro Nacional do CFP → Decisão final do Admin**, com bloqueio no servidor, reexecução de falhas e atualização da Política de Privacidade/DPA.
- **Quando:** 21/12/2026 às 20:16 (UTC-3) · branch `develop`.
- **Como:**
  - `src/prisma/schema.prisma` _(alterado)_ — adicionadas colunas aditivas de IA 1/IA 2/consenso e auditoria da conferência manual no CFP (`cfpCheckStatus`, `cfpNameMatches`, `cfpCheckedAt`, `cfpCheckedByUserId`).
  - `src/lib/anthropic-env.ts` _(criado)_, `src/lib/env.server.ts`, `test-setup.cjs`, `src/lib/ai-pricing.ts` e `src/lib/crp-ai-check.ts` _(alterados)_ — pipeline sequencial Gemini → Claude (`claude-haiku-5-5` via `fetch` nativo) lendo CRP e RG/CNH, tipagem de `ANTHROPIC_API_KEY`/`ANTHROPIC_CRP_MODEL`, isolamento central bloqueando `.env` e chamadas reais em testes e tabela de preços Claude marcada como estimativa não confirmada.
  - `src/lib/crp-validation.ts` _(alterado)_ — mapa de regiões do CRP, avaliação de adulteração da IA 2 com aviso explícito de que "nenhum sinal encontrado" não significa autêntico, consenso e guardas de servidor para aprovação/recusa.
  - `src/actions/auth.ts`, `src/actions/patient-portal.ts`, `src/actions/directory.ts` _(alterados)_ — execução sequencial das duas IAs (limite de 25 s) e limpeza da conferência anterior no reenvio.
  - `src/actions/admin-crp.ts`, `src/actions/admin.ts` e `src/components/admin/admin-crp-queue-client.tsx` _(alterados)_ — aba separada para falhas de IA com botão de reexecução, registro de conferência no CFP (quem e quando), bloqueio de aprovação sem 2 IAs + CFP ativo + nome conferido, `ANTHROPIC_API_KEY` na Saúde do Sistema e bloqueio de troca de CRP em conta já `VERIFIED`.
  - `src/lib/legal.ts`, `src/app/(main)/privacidade/page.tsx` e `src/app/(main)/dpa/page.tsx` _(alterados)_ — inclusão da Anthropic PBC e transparência LGPD sobre a dupla pré-análise de CRP/RG, sem afirmar prazos de retenção/treino além dos termos vigentes dos provedores.
  - `src/lib/__tests__/qa-crp-dual-ai-and-cfp.test.ts` _(criado)_ e ajustes em `crp-validation.test.ts`, `legal.test.ts`, `privacy-and-qa-fixes.test.ts`, `qa10-crp-resubmission.test.ts` — 10 testes novos cobrindo o código real da IA 1 e da IA 2 com bordas simuladas (sucesso, sinais/divergência, malformada, erro HTTP, sem chave, timeout), bloqueios no servidor, auditoria CFP, reenvio e isolamento contra chamadas reais.
- **Resultado:** `Concluído` — `npm run typecheck` OK (0 erros) e `npm run test` OK (`374/374` passando, 0 falhas). **Observação:** a tela do Admin e as chamadas reais às IAs (Gemini + Claude) ainda **não foram testadas no Preview** (dependem da execução do SQL aditivo no `Psiquia-Dev` e da configuração de `ANTHROPIC_API_KEY` na Vercel).

### [2026-12-21 16:36 UTC-3] QA-13: validação de formato de chaves Pix e confirmação inline em `/fiscal` (`fix` · `pix`)

- **O quê:** QA-13: validação de formato para todos os tipos de chave Pix (CNPJ numérico e alfanumérico Módulo 11, CPF, telefone, e-mail e chave aleatória) e etapa de confirmação inline antes de gravar nova chave ou alteração em `/fiscal`, mantendo `generatePixBrCode` inalterado.
- **Quando:** 21/12/2026 às 16:36 (UTC-3) · branch `develop`.
- **Como:**
  - `src/lib/pix-brcode.ts` _(alterado)_ — adicionadas `isValidCNPJ` (Módulo 11 com `ASCII - 48`, IN RFB nº 2.229/2024), `detectPixKeyType` e `getPixKeyConfirmationPreview`; endurecidas `isValidPixKey` e `normalizePixKey` para CNPJ numérico/alfanumérico (maiúsculas sem máscara), CPF (sem letras misturadas e mantendo recusa a dígitos repetidos), telefone (máscara aceita, celular brasileiro obrigatório para `+55` e E.164 para outros países), e-mail (ASCII estrito preservando `+`, `_` e `-`) e chave aleatória (recusa UUID zerado e usa regex completa de UUID em `normalizePixKey`).
  - `src/components/tax/tax-workspace.tsx` _(alterado)_ — validação client-side com erro inline em `#pix-key`, bloco inline de confirmação exibindo tipo detectado, chave normalizada, aviso de não verificação bancária e botões `"Confirmar"`/`"Corrigir"` apenas quando a chave é cadastrada ou alterada, e sincronização do campo `pixKey` com o valor normalizado salvo.
  - `src/lib/__tests__/qa13-pix-cnpj-validation.test.ts` e `src/lib/__tests__/qa13-fiscal-pix-confirmation.test.ts` _(criados)_ — 9 testes cobrindo validação de formato/normalização de todos os tipos de chave, fluxo de confirmação e salvamento em `updateBookingAndFiscalProfileAction` com banco simulado.
- **Resultado:** `Concluído` — `+9` testes novos (364 passando, 0 falhando); `npm run typecheck` com zero erros. Tela `/fiscal` conferida no Preview da `develop` (todos os cenários do QA-13 validados), com gravação confirmada na tabela `clinic_schedule_configs` do `Psiquia-Dev`.

### [2026-12-21 16:13 UTC-3] Isolamento central dos testes contra `.env` e chamadas reais ao Gemini (`fix` · `tests`)

- **O quê:** Bloqueio central para impedir que testes automatizados (incluindo subpastas) leiam chaves de IA do `.env` ou façam chamadas reais à API do Google Gemini, mantendo o comportamento normal do app fora dos testes.
- **Quando:** 21/12/2026 às 16:13 (UTC-3) · branch `develop`.
- **Como:**
  - `test-setup.cjs` _(alterado)_ — define `PSIQUIA_TEST_ENV=1` e remove `GEMINI_API_KEY` e `GOOGLE_API_KEY` do ambiente antes da execução dos testes.
  - `src/lib/gemini-env.ts` _(alterado)_ — adicionada `isTestRuntime()` detectando runners de teste (incluindo subpastas sem `test-setup.cjs`) e desabilitado o fallback de leitura do `.env` em disco em `getServerGeminiApiKey()` durante testes.
  - `src/lib/crp-ai-check.ts` e `src/actions/assistant.ts` _(alterados)_ — adicionada guarda com `isTestRuntime()` antes de instanciar `GoogleGenAI`, garantindo retorno controlado (`SKIPPED` no pré-check de CRP e recusa segura no Copiloto) sem tocar na rede.
  - `src/lib/__tests__/test-gemini-isolation.test.ts` _(criado)_ — 3 testes provando que `getServerGeminiApiKey()` ignora `.env` em disco durante testes, que `runCrpDocumentAiPreCheck()` não dispara `fetch` mesmo com chave em memória e que `test-setup.cjs` e `src/actions/assistant.ts` mantêm as guardas centrais.
- **Resultado:** `Concluído` — `+3` testes novos (358 passando, 0 falhando, contagem obtida com as alterações do QA-13 ainda não commitadas presentes; eliminados os erros de rede/timeout de IA e `aiUsageLog` em `QA-01` e `QA-02`); `npm run typecheck` com zero erros.

### [2026-12-21 03:50 UTC-3] QA-12: a Vitrine mostra a comissão do plano atual, registra o aceite e não promete mais taxa zero no link direto (`fix` · `vitrine`)

- **O quê:** QA-12: a Vitrine mostra a comissão do plano atual, registra o aceite e não promete mais taxa zero no link direto.
- **Quando:** 21/12/2026 às 03:50 (UTC-3) · branch `develop`.
- **Como:**
  - `src/prisma/schema.prisma` e `src/actions/directory.ts` _(alterados)_ — adicionados `commissionAcceptedPercent` e `commissionAcceptedAt` opcionais em `ClinicScheduleConfig`, gravados apenas em novos aceites sem inventar valores para aceites antigos. **Pré-requisito de deploy:** rodar antes no banco (Dev e Produção) o SQL aditivo `ALTER TABLE public.clinic_schedule_configs ADD COLUMN IF NOT EXISTS "commissionAcceptedPercent" INTEGER, ADD COLUMN IF NOT EXISTS "commissionAcceptedAt" TIMESTAMPTZ(6);`.
  - `src/lib/stripe-connect-utils.ts` e `src/actions/connect.ts` _(alterados)_ — adicionada `getMarketplacePayoutPercent` e atualizada a mensagem de verificação do Stripe Connect para informar 85% (Ultra/Admin) ou 80% (Pro).
  - `src/components/marketing/marketing-dashboard-client.tsx` e `src/components/profile/profile-hub-client.tsx` _(alterados)_ — substituição de textos fixos 80%/20% pelo percentual efetivo da conta, aviso no termo de aceite de que a taxa acompanha o plano ativo, remoção de menções a link direto gratuito/taxa zero (incluindo os selos "Gratuito") e exibição da taxa cobrada em cada linha da lista de pedidos.
  - `src/components/admin/admin-hub-client.tsx` _(alterado)_ — rótulos de comissão atualizados para `(15%–20%)`.
  - `src/app/(main)/termos/page.tsx` _(alterado)_ — inclusão da cláusula da Vitrine de Psicólogos e Comissão de Intermediação aprovada.
  - `src/lib/__tests__/qa12-vitrine-commission-display-and-acceptance.test.ts` _(criado)_ — 9 testes cobrindo Ultra/Admin/Pro em `syncStripeConnectStatusAction`, gravação e preservação de aceites antigos em `updateDirectoryProfileAction`, renderização de `/divulgacao`, Termos de Uso, Admin e Perfil.
- **Resultado:** `Concluído` — `+9` testes novos (352 passando, 0 falhando); `npm run typecheck` com zero erros.

### [2026-12-21 03:05 UTC-3] QA-11: um documento com erro não esconde mais os outros documentos do paciente (`fix` · `documents`)

- **O quê:** QA-11: um documento com erro não esconde mais os outros documentos do paciente.
- **Quando:** 21/12/2026 às 03:05 (UTC-3) · branch `develop`.
- **Como:**
  - `src/actions/clinical-documents.ts` _(alterado)_ — `ClinicalDocumentDTO` passou a aceitar `payload: ClinicalDocumentPayload | null` e `decryptionFailed?: boolean`; em `listClinicalDocumentsForPatientAction`, `decryptDocumentPayload` agora roda dentro de `try/catch` por documento com `logSafeError` (sem dados pessoais ou conteúdo) e preserva o carregamento dos documentos válidos.
  - `src/components/patients/patients-workspace.tsx` _(alterado)_ — documentos marcados com `decryptionFailed` exibem o aviso `"Não foi possível abrir este documento. Fale com o suporte."`, ocultam os botões de envio e PDF e mantêm a opção de revogar.
  - `src/lib/__tests__/qa11-clinical-documents-decryption.test.ts` _(criado)_ — 2 testes cobrindo documentos válidos misturados com documento corrompido e JSON inválido, ausência de dados sensíveis no log e bloqueio de acesso por outra conta.
- **Resultado:** `Concluído` — `+2` testes novos (343 passando, 0 falhando); `npm run typecheck` com zero erros.

### [2026-12-21 02:45 UTC-3] QA-10: psicólogo com CRP recusado consegue reenviar os documentos (`fix` · `crp`)

- **O quê:** QA-10: psicólogo com CRP recusado consegue reenviar os documentos.
- **Quando:** 21/12/2026 às 02:45 (UTC-3) · branch `develop`.
- **Como:**
  - `src/lib/professional-access.ts` e `src/lib/professional-access.server.ts` _(alterados)_ — adicionadas `canSubmitCrpVerification` e `requireCrpSubmissionActionContext` liberando apenas `ADMIN`, `VERIFIED` e `REJECTED` para o envio de CRP, mantendo `PATIENT`, `UNSUBMITTED`, `SUBMITTED` e o restante do painel bloqueados.
  - `src/lib/crp-validation.ts` e `src/actions/directory.ts` _(alterados)_ — suporte ao reenvio de RG/CNH (`identityDocumentDataUrl`/`Name`), exigência no servidor de ao menos um arquivo novo quando `REJECTED`, retorno para `SUBMITTED` com pré-análise de IA e revalidação de `/crp-em-analise`.
  - `src/app/(main)/crp-em-analise/page.tsx` e `src/components/psychologists/crp-resubmission-form.tsx` _(alterado/criado)_ — formulário de reenvio com motivo da recusa e uploads de CRP e RG/CNH em `/crp-em-analise?estado=rejeitado`, além do contato de suporte (`LEGAL_OPERATOR.supportEmail`) durante `SUBMITTED`.
  - `src/actions/patient-portal.ts`, `src/actions/profile.ts` e `src/components/profile/profile-hub-client.tsx` _(alterados)_ — ajuste das mensagens de recusa e remoção do loop entre `/perfil` e `/ativar-psicologo`.
  - `src/lib/__tests__/qa10-crp-resubmission.test.ts` _(criado)_ — 5 testes cobrindo reenvio de CRP e RG/CNH, exigência de arquivo novo, bloqueio de `PATIENT`/`UNSUBMITTED`/`SUBMITTED`, pré-análise IA, fila do admin e bloqueio do painel.
- **Resultado:** `Concluído` — `+5` testes novos (341 passando, 0 falhando); `npm run typecheck` com zero erros.

### [2026-12-21 01:51 UTC-3] Acesso completo de Admin a recursos de plano sem assinatura (`fix` · `billing`)

- **O quê:** Contas Admin (por cargo `ADMIN` ou listadas em `ADMIN_EMAILS`) passam a ter acesso a todas as features dependentes de plano sem precisar de assinatura, corrigindo o bloqueio remanescente no Google Calendar, Google Meet e cron de sincronização.
- **Quando:** 21/12/2026 às 01:51 (UTC-3) · branch `develop`.
- **Como:**
  - `src/lib/billing.ts` _(alterado)_ — adicionadas `resolveEffectivePlan`, `hasProAccess` e `hasUltraAccess` centralizando a regra de que Admin tem plano efetivo `ULTRA` e não-admins seguem estritamente `resolveActivePlan`.
  - `src/lib/google-calendar-sync.ts` _(alterado)_ — `pushAppointmentToGoogleCalendar` e `syncGoogleCalendarTwoWay` passaram a consultar `role`/`email` do usuário e validar via `hasUltraAccess(subscription, user)`.
  - `src/app/api/cron/google-sync/route.ts` _(alterado)_ — inclusão dos e-mails de `ADMIN_EMAILS` no filtro de contas elegíveis e uso de `hasUltraAccess`.
  - `src/lib/__tests__/admin-plan-access.test.ts` _(criado)_ — 4 testes cobrindo Admin por cargo e por e-mail sem assinatura em todas as features de plano e mantendo não-admins sem o plano bloqueados.
- **Resultado:** `Concluído` — `+4` testes novos (336 passando, 0 falhando); `npm run typecheck` com zero erros.

### [2026-12-21 01:23 UTC-3] QA-09: bloqueio de Google Calendar e Meet após downgrade (`fix` · `google-calendar`)

- **O quê:** QA-09 — Google Calendar e Meet passam a exigir o plano Ultra.
- **Quando:** 21/12/2026 às 01:23 (UTC-3) · branch `develop`.
- **Como:**
  - `src/lib/google-calendar.ts` _(alterado)_ — adicionada a mensagem padrão de bloqueio com orientação para upgrade em Planos (`GOOGLE_CALENDAR_ULTRA_REQUIRED_MESSAGE`).
  - `src/actions/integrations.ts` e `src/actions/appointments.ts` _(alterados)_ — checagem de plano Ultra em `updateGoogleCalendarSettingsAction`, `syncGoogleCalendarNowAction` e `generateAppointmentMeetLinkAction`, além da remoção do evento no Google ao cancelar consulta em `updateAppointmentConfirmationStatusAction`.
  - `src/lib/google-calendar-sync.ts` e `src/app/api/webhooks/whatsapp/route.ts` _(alterados)_ — liberação de `deleteAppointmentFromGoogleCalendar` sem plano Ultra quando a sincronização estiver ativa (`syncEnabled: true`) e remoção do evento quando o paciente cancela via webhook do WhatsApp.
  - `src/app/api/cron/google-sync/route.ts` _(alterado)_ — filtro no banco seguindo `resolveActivePlan` (incluindo janela de 24h e `currentPeriodEnd` nulo) e contagem resumida em log saneado único para todas as contas inelegíveis com `syncEnabled: true`.
  - `src/app/(main)/painel/page.tsx` e `src/components/integrations/integrations-workspace.tsx` _(alterados)_ — alinhamento da exibição de conexão ativa no painel ao plano Ultra e atualização da mensagem de aviso `pro_required`.
  - `src/lib/__tests__/qa09-google-calendar-downgrade.test.ts` _(criado)_ — 12 testes automatizados cobrindo Ultra ativo, downgrade (Pro, Free, cancelada, vencida >24h), cancelamento/exclusão com e sem `syncEnabled`, falha do Google, fila e contagem do cron e isolamento entre contas.
- **Resultado:** `Concluído` — `+12` testes novos (332 passando, 0 falhando); `npm run typecheck` com zero erros.

### [2026-12-20 22:41 UTC-3] QA-08b: releitura da assinatura na Stripe e registro de eventos processados (`fix` · `stripe`)

- **O quê:** QA-08b — Releitura da assinatura na Stripe nos fluxos de assinatura, seleção da assinatura ativa mais recente e registro persistente de eventos já processados.
- **Quando:** 20/12/2026 às 22:41 (UTC-3) · branch `develop`.
- **Como:**
  - `src/prisma/schema.prisma` _(alterado)_ — adicionado o modelo `ProcessedStripeEvent` e removidas as colunas `lastStripeEventId` e `lastStripeEventCreated` de `Subscription`.
  - `src/prisma/rls-lockdown.sql` _(alterado)_ — adicionados `ENABLE ROW LEVEL SECURITY` e `REVOKE ALL` para `public.processed_stripe_events`.
  - `src/lib/stripe.ts` _(alterado)_ — leitura da Stripe dentro de `pg_advisory_xact_lock` (com `timeout: 4000` e `maxRetries: 0`), verificação prévia de `eventId`, seleção da assinatura ativa criada por último via `subscriptions.list` (`limit: 100`) e retenção de 31 dias em lotes de até 100 registros.
  - `src/app/api/stripe/webhook/route.ts`, `src/actions/billing.ts` e `src/lib/stripe-reconcile.ts` _(alterados)_ — delegação da leitura da assinatura para `syncSubscriptionFromStripe` e remoção de registros expirados após eventos de assinatura no webhook.
  - `src/lib/__tests__/qa08-subscription-webhook-ordering.test.ts` e `src/lib/__tests__/integration/qa08-subscription-ordering.integration.test.ts` _(alterados/criado)_ — testes unitários atualizados (`320` passando) e teste de integração condicional (`RUN_DB_INTEGRATION=1`) contra `Psiquia-Dev` com retenção de 31 dias.
- **Resultado:** `Concluído` — `+12` testes unitários novos sobre `3d6398c` (320 passando, 0 falhando) e 1 teste de integração condicional; `npm run typecheck` com zero erros.

### [2026-12-20 21:18 UTC-3] QA-08: ordenação e idempotência na sincronização de assinaturas Stripe (`fix` · `stripe`)

- **O quê:** QA-08 — Eventos de assinatura repetidos ou atrasados não sobrescrevem o estado mais recente da assinatura.
- **Quando:** 20/12/2026 às 21:18 (UTC-3) · branch `develop`.
- **Como:**
  - `src/prisma/schema.prisma` _(alterado)_ — adicionadas as colunas opcionais `lastStripeEventId` e `lastStripeEventCreated` em `Subscription`.
  - `src/lib/stripe.ts` _(alterado)_ — adicionada guarda de idempotência e ordenação em `syncSubscriptionFromStripe` dentro de `$transaction` com `pg_advisory_xact_lock` por usuário e logs `console.warn` saneados.
  - `src/app/api/stripe/webhook/route.ts` _(alterado)_ — repassados `event.id`, `event.type` e `event.created` em `checkout.session.completed`, `customer.subscription.*`, `invoice.paid` e `invoice.payment_failed`.
  - `src/actions/billing.ts` _(alterado)_ — repassada referência temporal da sessão em `syncCheckoutSessionAction` sem alterar `lastStripeEventId`.
  - `src/lib/stripe-reconcile.ts` _(alterado)_ — repassada referência temporal de leitura em `reconcileStripeSubscriptions` consultando a guarda sem alterar `lastStripeEventCreated` nem `lastStripeEventId`.
  - `src/lib/__tests__/qa08-subscription-webhook-ordering.test.ts` _(criado)_ — 11 testes automatizados cobrindo deduplicação, ordenação, cancelamento no mesmo segundo, troca de assinatura, `invoice.paid`, `syncCheckoutSessionAction` e cron de reconciliação.
- **Resultado:** `Concluído` — `+11` testes novos (308 passando, 0 falhando); `npm run typecheck` com zero erros.

### [2026-12-20 20:41 UTC-3] QA-07c: bloqueio de alterações em reservas de pagamento online ativas (`fix` · `appointments`)

- **O quê:** QA-07c — Um agendamento aguardando pagamento online não pode ser excluído, editado nem ter o status alterado enquanto a reserva estiver ativa.
- **Quando:** 20/12/2026 às 20:41 (UTC-3) · branch `develop`.
- **Como:**
  - `src/lib/payment-holds.ts` _(alterado)_ — adicionados o helper `isActivePaymentHold` e a mensagem padrão `ACTIVE_PAYMENT_HOLD_BLOCK_MESSAGE`.
  - `src/actions/appointments.ts` _(alterado)_ — aplicada a guarda `isActivePaymentHold` em `updateAppointmentAction`, `toggleAppointmentPaidAction` e `deleteAppointmentAction` (incluindo verificação de todos os alvos em `scope === "future"`).
  - `src/actions/integrations.ts` _(alterado)_ — aplicada a guarda `isActivePaymentHold` em `updateAppointmentConfirmationStatusAction`.
  - `src/lib/__tests__/qa07c-awaiting-payment-hold-guard.test.ts` _(criado)_ — 11 testes automatizados cobrindo bloqueio em hold ativo e preservação do comportamento atual em hold expirado, agendamento `CONFIRMED` pago e outra conta.
- **Resultado:** `Concluído` — `+11` testes novos (297 passando, 0 falhando); `npm run typecheck` com zero erros.

### [2026-12-20 17:16 UTC-3] QA-07: validação de sessões expiradas e preservação de comissão em reembolsos (`fix` · `stripe`)

- **O quê:** QA-07 — O tratamento de `checkout.session.expired` exige correspondência de sessão e titularidade antes de liberar o hold e cancelar o lead, e eventos de reembolso (`charge.refunded`) não alteram o status de comissão nem o agendamento.
- **Quando:** 20/12/2026 às 17:16 (UTC-3) · branch `develop`.
- **Como:**
  - `src/app/api/stripe/webhook/route.ts` _(alterado)_ — em `checkout.session.expired`, validação de `appointmentId`, `professionalUserId` e `stripeCheckoutSessionId === session.id` dentro de `$transaction` com atualização do `AcquisitionLead` antes da remoção do `Appointment`, respondendo 200 com `console.warn` saneado em divergências; em `charge.refunded`, resposta 200 sem alterar `AcquisitionLead` nem `Appointment`.
  - `src/lib/__tests__/qa07-webhook-expired-and-refund.test.ts` _(criado)_ — 8 testes automatizados cobrindo validação de sessão, titularidade e metadata em `checkout.session.expired`, e preservação de `AcquisitionLead` e `Appointment` em `charge.refunded` (parcial, total único, parciais acumulados e `amount` ausente ou zero).
- **Resultado:** `Concluído` — `+8` testes novos (286 passando, 0 falhando); `npm run typecheck` com zero erros.

### [2026-12-20 16:36 UTC-3] QA-18: desabilitação do ESLint durante o build do Next.js (`fix` · `build`)

- **O quê:** QA-18 — A etapa de ESLint deixa de ser executada durante `next build` via configuração em `next.config.ts`. A execução de lint real permanece como limitação conhecida fora do build, enquanto `npm run typecheck` continua ativo.
- **Quando:** 20/12/2026 às 16:36 (UTC-3) · branch `develop`.
- **Como:**
  - `next.config.ts` _(alterado)_ — adicionada a opção `eslint: { ignoreDuringBuilds: true }` em `nextConfig`, sem alterar `package.json` nem o lockfile.
  - `src/lib/__tests__/qa18-vercel-build-eslint.test.ts` _(criado)_ — teste de caracterização da Fase A passa a verde verificando `package.json` em UTF-8 sem BOM e a configuração de ESLint em `next.config.ts`.
- **Resultado:** `Concluído` — `+0` testes novos (o teste do QA-18 já existia como vermelho e passou a verde); `npm run typecheck` com zero erros.

### [2026-12-20 16:28 UTC-3] QA-17: constraint opcional de exclusão de horários em UTC (`fix` · `db`)

- **O quê:** QA-17 — A definição opcional da constraint de exclusão de horários em `src/prisma/rls-lockdown.sql` passa a usar uma definição compatível com o Postgres, é reexecutável sem bloco `DO $$` e traz consulta de verificação somente leitura.
- **Quando:** 20/12/2026 às 16:28 (UTC-3) · branch `develop`.
- **Como:**
  - `src/prisma/rls-lockdown.sql` _(alterado)_ — atualizada a seção opcional da constraint `appointments_no_overlapping_active_slots` para `CREATE EXTENSION IF NOT EXISTS btree_gist`, `DROP CONSTRAINT IF EXISTS` e `ADD CONSTRAINT` com `tsrange` sobre `date AT TIME ZONE 'UTC'`, além de comentários sobre caráter opcional, impacto de reexecução e consulta somente leitura em `pg_constraint`.
  - `src/lib/__tests__/qa17-rls-lockdown-constraint.test.ts` _(criado)_ — teste de caracterização da Fase A passa a verde verificando a estrutura da constraint opcional e a consulta de verificação em `src/prisma/rls-lockdown.sql`.
- **Resultado:** `Concluído` — `+0` testes novos (o teste do QA-17 já existia como vermelho e passou a verde); `npm run typecheck` com zero erros.

### [2026-12-20 16:17 UTC-3] QA-16: simplificação da condição de tipo de conta inicial no cadastro (`fix` · `auth`)

- **O quê:** QA-16 — A definição do tipo de conta inicial no formulário de cadastro passa a avaliar o prefixo `/agendar/` em uma única checagem direta, preservando o comportamento esperado para fluxos de agendamento e cadastro padrão.
- **Quando:** 20/12/2026 às 16:17 (UTC-3) · branch `develop`.
- **Como:**
  - `src/components/auth/auth-form.tsx` _(alterado)_ — removida a condição duplicada na inicialização de `accountType`, mantendo `nextPath.startsWith("/agendar/") ? "PATIENT" : "PROFESSIONAL"`.
  - `src/lib/__tests__/qa16-auth-form-account-type.test.ts` _(criado)_ — teste de caracterização da Fase A passa a verde verificando a ausência da condição duplicada em `AuthForm`.
- **Resultado:** `Concluído` — `+0` testes novos (o teste do QA-16 já existia como vermelho e passou a verde); `npm run typecheck` com zero erros.

### [2026-12-20 15:54 UTC-3] QA-15: confirmação de novo cookie de sessão no login por credenciais (`fix` · `auth`)

- **O quê:** QA-15 — O login por credenciais passa a confirmar sucesso apenas quando uma nova sessão é efetivamente criada e, caso contrário, responde com mensagem genérica.
- **Quando:** 20/12/2026 às 15:54 (UTC-3) · branch `develop`.
- **Como:**
  - `src/actions/auth.ts` _(alterado)_ — adicionados `readSessionCookieValue` e `isSignInErrorReturn` em `signInWithCredentialsAction` para ler o cookie de sessão antes e depois de `signIn("credentials", { ..., redirect: false })`, validar o retorno e falhar fechado com mensagem genérica e log sem dados sensíveis quando não há novo cookie de sessão.
  - `src/lib/__tests__/qa15-signin-session-verification.test.ts` _(criado)_ — adicionados 6 novos testes cobrindo gravação de novo cookie de sessão, cookie ausente ou inalterado, retorno com indicação de erro, tratamento de `AuthError`/`CredentialsSignin` sem vazamento de segredos e preservação de verificação de e-mail e rate limit.
- **Resultado:** `Concluído` — `+6` testes novos; `npm run typecheck` (0 erros).

### [2026-12-20 15:37 UTC-3] Ajuste complementar de alinhamento nos rótulos de tipo de conta (`style` · `auth`)

- **O quê:** Ajuste complementar de alinhamento dos rótulos do seletor de tipo de conta no formulário de cadastro.
- **Quando:** 20/12/2026 às 15:37 (UTC-3) · branch `develop` · commit `081c4d7`.
- **Como:**
  - `src/components/auth/auth-form.tsx` _(alterado)_ — refinado o alinhamento visual dos rótulos `"Sou Paciente"` e `"Sou Psicólogo(a)"` nos botões do seletor de tipo de conta.
- **Resultado:** `Concluído` — ajuste visual em `src/components/auth/auth-form.tsx` (sem novos testes).

### [2026-12-20 15:29 UTC-3] Ajuste de alinhamento nos rótulos de tipo de conta (`style` · `auth`)

- **O quê:** Ajuste de alinhamento dos rótulos do seletor de tipo de conta no formulário de cadastro.
- **Quando:** 20/12/2026 às 15:29 (UTC-3) · branch `develop` · commit `8229002`.
- **Como:**
  - `src/components/auth/auth-form.tsx` _(alterado)_ — ajustado o alinhamento visual dos rótulos `"Sou Paciente"` e `"Sou Psicólogo(a)"` nos botões do seletor de tipo de conta.
- **Resultado:** `Concluído` — ajuste visual em `src/components/auth/auth-form.tsx` (sem novos testes).

### [2026-12-20 03:31 UTC-3] Remoção dos subtítulos nos cartões de tipo de conta (`feat` · `auth`)

- **O quê:** Simplificado o seletor de tipo de conta no cadastro removendo os subtítulos descritivos abaixo dos rótulos principais.
- **Quando:** 20/12/2026 às 03:31 (UTC-3) · branch `develop` · commit `bf95053`.
- **Como:**
  - `src/components/auth/auth-form.tsx` _(alterado)_ — removidos os subtítulos dos cartões `"Sou Paciente"` e `"Sou Psicólogo(a)"` e padronizada a formatação do componente.
- **Resultado:** `Concluído` — ajuste de interface em `src/components/auth/auth-form.tsx` (sem novos testes).

### [2026-12-20 03:27 UTC-3] Cadastro de psicólogo dividido em duas etapas (`feat` · `auth`)

- **O quê:** O formulário de cadastro de psicólogo passa a ser apresentado em duas etapas sequenciais, separando os dados iniciais da conta dos dados profissionais e envio de documentos.
- **Quando:** 20/12/2026 às 03:27 (UTC-3) · branch `develop` · commit `e7fc91f`.
- **Como:**
  - `src/components/auth/auth-form.tsx` _(alterado)_ — reestruturado o fluxo de cadastro de psicólogo em duas etapas com navegação de avançar/voltar e validação por etapa antes do envio.
- **Resultado:** `Concluído` — alteração de fluxo de interface em `src/components/auth/auth-form.tsx` (sem novos testes).

### [2026-12-20 03:02 UTC-3] QA-06: liberação transacional de holds expirados e proteção de horário no webhook (`fix` · `booking`)

- **O quê:** QA-06 — Reservas temporárias `AWAITING_PAYMENT` expiradas passam a ser liberadas de forma transacional sob lock de agenda antes de novas criações ou remarcações, mantendo o banco coerente com ou sem exclusion constraint; pagamentos tardios no webhook passam a validar a disponibilidade do horário sob o mesmo lock, confirmando quando livre, acionando estorno automático idempotente quando já ocupado ou preservando o hold e respondendo HTTP `500` quando não há `payment_intent` reembolsável.
- **Quando:** 20/12/2026 às 03:02 (UTC-3) · branch `develop`.
- **Como:**
  - `src/lib/payment-holds.ts` _(criado)_ — adicionados `isExpiredPaymentHold` e `releaseExpiredPaymentHoldsInTx` para remover holds `AWAITING_PAYMENT` vencidos e cancelar leads `PENDING_PAYMENT` vinculados sob `pg_advisory_xact_lock`.
  - `src/actions/booking.ts` e `src/actions/appointments.ts` _(alterados)_ — `createPublicBookingAction`, `createAppointmentAction`, `createAppointmentSeriesAction` e `updateAppointmentAction` passam a liberar holds vencidos sob lock antes de gravar ou mover agendamentos, mantendo a janela de 30 minutos inalterada.
  - `src/app/api/stripe/webhook/route.ts` _(alterado)_ — confirmação de checkout de marketplace passa a adquirir `pg_advisory_xact_lock`, reler o agendamento após o lock e verificar disponibilidade do horário antes de confirmar, acionando estorno automático idempotente caso o horário já tenha sido ocupado ou preservando o hold e respondendo `500` com log saneado quando não houver `payment_intent`.
  - `src/lib/friendly-errors.ts` _(alterado)_ — adicionado tratamento amigável para erros de conflito de horário do banco (`SQLSTATE 23P01`, direto ou encapsulado pelo Prisma) sem expor códigos internos.
  - `src/lib/__tests__/qa06-expired-hold.test.ts` _(criado)_ e `src/lib/__tests__/qa05-stripe-autorefund.test.ts` _(alterado)_ — adicionados 16 novos testes cobrindo liberação de holds vencidos, confirmação tardia (horário livre, ocupado e sem `payment_intent`), `already_paid` (manual e reentrega), concorrência sob lock, reentrega idempotente e tratamento de `23P01`.
- **Resultado:** `Concluído` — `+16` testes novos; `npm run typecheck` (0 erros) e `npm run test` OK (`269/269` testes passando, 0 falhas).

### [2026-12-20 02:01 UTC-3] QA-05: propagação de erro e idempotência no estorno automático do webhook Stripe (`fix` · `billing`)

- **O quê:** QA-05 — O estorno automático do webhook do Stripe para pagamentos recebidos após a expiração do hold passa a propagar falhas como HTTP `500` (com mensagem genérica e logs saneados) para permitir reenvio automático pela Stripe, preservando a idempotência do reembolso e sem marcar agendamentos como pagos ou confirmados.
- **Quando:** 20/12/2026 às 02:01 (UTC-3) · branch `develop`.
- **Como:**
  - `src/app/api/stripe/webhook/route.ts` _(alterado)_ — falhas em `stripe.refunds.create` no ramo de hold ausente sobem para o tratamento externo (`500` sem dados sensíveis), mantendo a `idempotencyKey` derivada da sessão, tratando `charge_already_refunded` de forma idempotente (`200`) e removendo identificadores da Stripe do log de aviso.
  - `src/lib/__tests__/qa05-stripe-autorefund.test.ts` _(criado)_ — adicionados 6 testes unitários executando a rota real com assinatura válida e inválida, falha transitória com retry, duplicidade de eventos, ausência de vazamento em resposta/logs e casos de contorno.
- **Resultado:** `Concluído` — `+6` testes novos; `npm run typecheck` (0 erros) e `npm run test` OK (`253/253` testes passando, 0 falhas).

### [2026-12-20 01:27 UTC-3] QA-04: apuração de comissão da Vitrine no servidor e regras de listagem (`fix` · `booking`)

- **O quê:** QA-04 — A comissão da Vitrine passa a ser apurada exclusivamente no servidor a partir do histórico do paciente com aquele psicólogo; a listagem na Vitrine passa a exigir aceite de comissão e Stripe Connect ativo para todos os perfis (inclusive Admin), com registro imutável da data da primeira listagem e proteção contra duas comissões simultâneas do mesmo paciente.
- **Quando:** 20/12/2026 às 01:27 (UTC-3) · branch `develop` · commit `4497a8c`.
- **Como:**
  - `src/prisma/schema.prisma` _(alterado)_ — adicionada a coluna `directoryListedAt` (`DateTime? @db.Timestamptz(6)`) em `ClinicScheduleConfig`, preenchida uma única vez na primeira listagem e preservada ao deslistar/relistar (exige migração SQL aditiva no banco).
  - `src/lib/vitrine-commission.ts` _(criado)_ — centralizadas as regras puras de elegibilidade da Vitrine, apuração do histórico do paciente com o psicólogo por critérios internos do servidor e proteção contra duas comissões simultâneas do mesmo paciente.
  - `src/lib/directory-utils.ts`, `src/actions/directory.ts` e `src/actions/admin.ts` _(alterados)_ — `updateDirectoryProfileAction`, `adminToggleDirectoryListingAction`, `getPublicDirectoryProfessionals` e `isPublicDirectoryEntryEligible` passam a exigir `commissionOptIn: true` e Stripe Connect ativo (`stripeConnectAccountId`, cobranças e repasses habilitados) sem exceção para Admin.
  - `src/actions/booking.ts` e `src/app/agendar/[slug]/page.tsx` _(alterados)_ — `createPublicBookingAction` apura a comissão estritamente no estado do banco sob `pg_advisory_xact_lock`, protege contra duas comissões simultâneas do mesmo paciente e preserva intacta a exigência de plano Pro, Ultra ou Admin para agendamentos públicos.
  - `src/lib/__tests__/qa04-vitrine-commission-evasion.test.ts` _(criado)_ e `src/lib/__tests__/directory-utils.test.ts` _(alterado)_ — adicionados 20 novos testes cobrindo as regras de listagem, histórico, concorrência e guarda de plano.
- **Resultado:** `Concluído` — `+20` testes novos; `npm run test` OK (`247/247` testes passando, 0 falhas).
- **Retomada:** Aplicar a migração aditiva de `directoryListedAt` em cada ambiente antes do deploy e atualizar os textos de interface que descrevem a comissão.

### [2026-12-19 23:02 UTC-3] QA-03: limite do plano gratuito em séries recorrentes restrito a contas Free (`fix` · `appointments`)

- **O quê:** QA-03 — O limite de capacidade do plano gratuito em `createAppointmentSeriesAction` vale exclusivamente para contas Free, mantendo o teto do plano gratuito protegido sob lock transacional enquanto contas Pro, Ultra e Admin criam séries recorrentes sem restrição de quantidade.
- **Quando:** 19/12/2026 às 23:02 (UTC-3) · branch `develop` · commit `c68a04d`.
- **Como:**
  - `src/actions/appointments.ts` _(alterado)_ — `createAppointmentSeriesAction` aplica a verificação de capacidade gratuita exclusivamente a contas Free sob lock transacional, sem limite de quantidade para Pro, Ultra e Admin.
  - `src/lib/__tests__/qa03-series-limit.test.ts` _(criado)_ — adicionados 3 novos testes validando séries recorrentes para Pro, Ultra e Admin, limites exatos do plano Free sob `pg_advisory_xact_lock` e assinaturas inativas/expiradas.
- **Resultado:** `Concluído` — `+3` testes novos; `npm run test` OK (`227/227` testes passando, 0 falhas).

### [2026-12-19 22:54 UTC-3] QA-02: validação de documentos na ativação de psicólogo e guarda de CRP verificado (`fix` · `auth`)

- **O quê:** QA-02 — A ativação de conta de psicólogo passa a exigir Carteira CRP e documento de identidade (RG/CNH) validados no servidor e grava o status como `SUBMITTED`; o acesso ao painel profissional e ao PDF de documentos clínicos passa a exigir CRP com status `VERIFIED`.
- **Quando:** 19/12/2026 às 22:54 (UTC-3) · branch `develop` · commit `dffdad3`.
- **Como:**
  - `src/actions/patient-portal.ts`, `src/lib/crp-validation.ts` e `src/components/psychologists/activate-psychologist-client.tsx` _(alterados)_ — `activateProfessionalAccountAction` valida Carteira CRP e RG/CNH no servidor, persiste o status `SUBMITTED` e a ativação se aplica apenas a contas elegíveis.
  - `src/lib/professional-access.ts`, `src/lib/professional-access.server.ts`, `src/app/(main)/ativar-psicologo/page.tsx` e `src/app/(main)/crp-em-analise/page.tsx` _(alterados)_ — `isCrpVerifiedForWorkspace` restringe a liberação do painel a contas `VERIFIED` e introduz o redirecionamento `CRP_UNSUBMITTED` para `/ativar-psicologo`.
  - `src/app/api/documents/[documentId]/pdf/route.ts`, `src/actions/auth.ts` e `src/actions/admin.ts` _(alterados)_ — guarda do PDF de documentos clínicos passa a respeitar o status do CRP e listagem administrativa mantém coerência de papel para contas pendentes.
  - `src/lib/__tests__/qa02-crp-bypass.test.ts` _(criado)_ e `src/lib/__tests__/auth-config.test.ts`, `src/lib/__tests__/qa-remediation.test.ts`, `src/lib/__tests__/qa01-role-escalation.test.ts` _(alterados)_ — adicionados 8 novos testes cobrindo validação de documentos, status de CRP, redirecionamentos e guarda do PDF.
- **Resultado:** `Concluído` — `+8` testes novos; `npm run test` OK (`224/224` testes passando, 0 falhas).

### [2026-12-19 22:28 UTC-3] QA-01: restrição de perfis aceitos no cadastro público (`fix` · `auth`)

- **O quê:** QA-01 — O cadastro público passa a aceitar exclusivamente os perfis de paciente (`PATIENT`) e psicólogo (`PROFESSIONAL`), com validação centralizada no servidor e testes cobrindo variações de entrada.
- **Quando:** 19/12/2026 às 22:28 (UTC-3) · branch `develop` · commit `091e5a8`.
- **Como:**
  - `src/lib/professional-access.ts` e `src/actions/auth.ts` _(alterados)_ — introduzida `parsePublicSignUpRole` para validar no servidor que o cadastro público só persiste os papéis `PATIENT` ou `PROFESSIONAL`.
  - `src/components/auth/auth-form.tsx` _(alterado)_ — formulário público alinhado aos papéis permitidos.
  - `src/lib/__tests__/qa01-role-escalation.test.ts` _(criado)_ — adicionados 7 novos testes cobrindo variações de entrada, tipos inesperados e isolamento de perfil.
- **Resultado:** `Concluído` — `+7` testes novos; `npm run test` OK (`216/216` testes passando, 0 falhas).

### [2026-12-19 22:18 UTC-3] Restauração do ambiente de testes e atualização das guardas do repositório (`chore` · `config`)

- **O quê:** Ambiente de testes restaurado (`npm run test` volta a executar normalmente após padronização de codificação UTF-8 sem BOM) e testes de proteção do repositório atualizados.
- **Quando:** 19/12/2026 às 22:18 (UTC-3) · branch `develop` · commit `902894c`.
- **Como:**
  - `package.json`, `postcss.config.mjs`, `src/lib/auth-cookies.ts`, `src/lib/safe-compare.ts` e `src/lib/session-policy.ts` _(alterados)_ — arquivos padronizados em UTF-8 sem BOM para compatibilidade com o runner `tsx`.
  - `src/lib/__tests__/qa-remediation.test.ts` _(alterado)_ — testes de proteção do repositório atualizados para refletir a estrutura limpa atual.
- **Resultado:** `Concluído` — `0` testes novos; `npm run test` OK (`209/209` testes passando, 0 falhas).

### [2026-12-16 01:35 UTC-3] Desbloqueio do `next build` na Vercel e consistência na Vitrine (`fix` · `build-vitrine`)

- **O quê:** Corrigidos os dois erros de compilação que impediam o deploy na Vercel desde o commit `5986889` (mantendo `/psicologos` no deploy antigo `84d50d6` sem a correção da Vitrine) e alinhado o filtro Prisma da Vitrine ao helper `isPublicDirectoryEntryEligible`.
- **Quando:** 16/12/2026 às 01:35 (UTC-3).
- **Como:**
  - `src/lib/clinical-crypto.ts` e `src/actions/clinical-notes.ts` _(alterados)_ — movida a constante `CLINICAL_NOTE_UNDECRYPTABLE_PLACEHOLDER` para `src/lib/clinical-crypto.ts` (módulos `"use server"` só podem exportar funções `async`).
  - `src/lib/stripe-reconcile.ts` _(criado)_ e `src/app/api/cron/stripe-reconcile/route.ts` _(alterado)_ — extraída `reconcileStripeSubscriptions` do `route.ts` para `src/lib/stripe-reconcile.ts`, deixando o Route Handler apenas com `runtime`, `dynamic`, `GET` e `POST`.
  - `src/actions/directory.ts` _(alterado)_ — `getPublicDirectoryProfessionals` agora aceita `crpCode` ou `professionalRegistry` preenchidos no filtro Prisma (em paridade com `isPublicDirectoryEntryEligible`).
  - `src/lib/__tests__/qa-remediation.test.ts` _(alterado)_ — atualizados os testes de `CLINICAL_NOTE_UNDECRYPTABLE_PLACEHOLDER` e `stripe-reconcile` e adicionada guarda automática impedindo exportações inválidas em `"use server"` e `route.ts`.
- **Resultado:** `Concluído` — `pre-commit-check.ps1` (`tsc --noEmit` + `209/209` testes passando) e `npm run build` (`next build`) concluídos com saída `0`.
- **Retomada:** Fazer commit e `git push` para `develop` (e `main` após QA) para que a Vercel publique o novo build e os psicólogos listados apareçam imediatamente em `/psicologos`.

### [2026-12-16 00:12 UTC-3] Correção da Vitrine (`/psicologos`), conta QA sem CRP verificado e User Stories v2.0 (`fix` · `vitrine-qa`)

- **O quê:** Corrigido o bug que ocultava psicólogos verificados com `directoryListed = true` da Vitrine (`/psicologos`), adicionadas travas coerentes ao toggle Vitrine no `/admin`, criada conta QA sem CRP verificado no `Psiquia-Dev` e reescrito integralmente `docs/QA-USER-STORIES.md` (v2.0).
- **Quando:** 16/12/2026 às 00:12 (UTC-3) · branches `main` e `develop`.
- **Como:**
  - `src/lib/directory-utils.ts` _(alterado)_ — criado helper puro `isPublicDirectoryEntryEligible` validando elegibilidade de exibição na Vitrine (profissionais Pro/Ultra com CRP `VERIFIED` e link ativo, ou Admins com agenda ativa) sem exigir `crpDocumentData` binário após aprovação.
  - `src/actions/directory.ts` _(alterado)_ — removida exigência `crpDocumentData: { not: null }` em `getPublicDirectoryProfessionals`, corrigida composição `AND`/`OR` (busca `q` não sobrescreve filtro de elegibilidade), liberados Admins na Vitrine e aplicado `isPublicDirectoryEntryEligible`.
  - `src/actions/admin.ts` e `src/components/admin/admin-hub-client.tsx` _(alterados)_ — `adminToggleDirectoryListingAction` passou a validar CRP `VERIFIED`, plano Pro/Ultra (exceto Admin) e `/agendar/[slug]` antes de marcar `directoryListed = true`, e tabela exibe badge `Na Vitrine` também para Admins listados.
  - `src/lib/__tests__/directory-utils.test.ts` _(alterado)_ — adicionados testes unitários cobrindo `isPublicDirectoryEntryEligible` e guarda de regressão contra `crpDocumentData` em `getPublicDirectoryProfessionals`.
  - Banco `Psiquia-Dev` (`cwmgqjupqixzhggozzfb`) — criada conta `psico.pendente@psiquia.test` (`CRP 06/500005`, status `SUBMITTED` com anexos CRP/RG para revisão no `/admin`), ajustada modalidade (`AMBOS`) e especialidade (`Estresse e Burnout`) da `Dra. Clara Ultra QA` e desmarcada Vitrine na conta Free (`psico.free@psiquia.test`).
  - `docs/QA-USER-STORIES.md` _(alterado · v2.0)_ e `docs/DEV-ENVIRONMENT.md` _(alterado)_ — documento oficial reescrito com 33 User Stories (`US-01` a `US-33`), tabela das 6 contas QA prontas e novos critérios de `/crp-em-analise`, pré-análise IA, PWA v5, CRON `stripe-reconcile`, Vitrine e Modo Manutenção.
  - `vercel.json` _(alterado)_ — ajustadas expressões dos CRONs (`/api/cron/whatsapp-reminders` para `0 11 * * *` e `/api/cron/google-sync` para `0 12 * * *`, mantendo `/api/cron/stripe-reconcile` em `0 4 * * *`) para atender ao limite diário do plano Vercel Hobby e destravar o deploy automático.
- **Resultado:** `Concluído` — `npm run typecheck` OK e `npm run test` OK (`208/208` testes passando, 0 falhas).

### [2026-12-15 23:20 UTC-3] Remediação dos 19 achados de QA e correção da pré-análise de CRP por IA (`fix` · `qa`)

- **O quê:** Remediação completa da auditoria de QA (BUG-01 a BUG-19) — remoção de dois payloads executáveis maliciosos (`init` e `.vscode/eslint`), endurecimento de segurança/auth/rate-limit, correção da PWA, crons agendados na Vercel, e a correção que devolveu a pré-análise de CRP por IA ao ar.
- **Quando:** 15/12/2026 às 23:20 (UTC-3) · branch `develop`.
- **Como:**
  - `init` e `.vscode/eslint` _(removidos/reescritos)_ — carga remota ofuscada que alcançava RPC Ethereum e reexecutava `node -i`; `init` reduziu a 1.272 bytes limpos e `.vscode/eslint` (16 KB) foi deletado, com `.vscode/eslint-check.*` limitado a rodar `tsc --noEmit` local.
  - `src/lib/assistant-copilot.ts` — `gemini-4-argon` (404 "no longer available") fora da cadeia de failover; 503/429 passaram a ser reconhecidos como transitórios, inclusive quando o SDK aninha o status na mensagem.
  - `src/lib/crp-ai-check.ts` — orçamento total de 20 s (8 s por tentativa) e logs `[crp-ai-check]` de latência/status por modelo; garantido o envio do anexo como conteúdo multimodal (imagem e PDF).
  - `src/actions/auth.ts` / `src/actions/directory.ts` — o `Promise.race` do cadastro/reenvio passou de 8 s para 12 s, para o prazo da própria IA vencer e o card mostrar o motivo real.
  - `src/lib/professional-access{,.server}.ts` + `src/app/(main)/crp-em-analise/` — BUG-05 (opção A): workspace bloqueado até CRP `VERIFIED`, com tela de análise/recusa e guards que redirecionam explicando o motivo.
  - `src/actions/appointments.ts` (limite de sessões gratuitas sob advisory lock), `clinical-notes.ts` (decrypt por linha), `whatsapp-dispatcher.ts` (recuperação de claims travados), `rate-limit.ts`/`env.server.ts` (Upstash obrigatório em produção), `tax-utils.ts` (WinAnsi no PDF), entre outros.
  - `src/app/robots.ts`, `src/app/sitemap.ts`, `loading.tsx` em painel/pacientes/fiscal/admin, `eslint.config.mjs` e `vercel.json` com os três crons (`whatsapp-reminders`, `google-sync`, `stripe-reconcile`).
- **Resultado:** `Concluído` — `npx tsc --noEmit` OK e `npm run test` OK (`207/207` testes passando, 0 falhas).

### [2026-12-15 16:51 UTC-3] Limpeza do banco de Produção e Modo Manutenção exclusivo para Produção (`feat` · `infra`)

- **O quê:** Zerados todos os dados do banco Supabase de Produção (`Psiquia`, mantendo estrutura e RLS), criada a página `/manutencao` com rewrite controlado por `MAINTENANCE_MODE=true` em `next.config.ts`, e ativada `MAINTENANCE_MODE=true` exclusivamente no target `Production` da Vercel (mantendo `develop` 100% ativo para o QA).
- **Quando:** 15/12/2026 às 16:51 (UTC-3).
- **Como:**
  - `src/app/manutencao/page.tsx` _(criado)_ — tela de manutenção programada com identidade visual do Psiquia (`noindex, nofollow`).
  - `next.config.ts` _(alterado)_ — `rewrites().beforeFiles` redireciona internamente todas as rotas para `/manutencao` quando `MAINTENANCE_MODE=true`.
  - Vercel (`psiquia-app`) — adicionada variável `MAINTENANCE_MODE=true` apenas em `target=["production"]`; para reabrir Produção, basta alterar para `false` ou remover e fazer Redeploy.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0) e `npm run test` OK (`190/190` testes passando, 0 falhas).

### [2026-12-15 16:33 UTC-3] Provisionamento do banco isolado `Psiquia-Dev` e env vars de Preview na Vercel (`infra` · `qa`)

- **O quê:** Criado projeto Supabase dedicado **`Psiquia-Dev`** (`cwmgqjupqixzhggozzfb`, `sa-east-1`) com todas as 18 tabelas Prisma + RLS lockdown aplicados, e isoladas as variáveis `DATABASE_URL`, `DIRECT_URL`, `NEXT_PUBLIC_APP_URL` e `AUTH_URL` na Vercel para que `Preview` (`develop`) use exclusivamente o ambiente de QA sem tocar em Produção (`main`).
- **Quando:** 15/12/2026 às 16:33 (UTC-3) · branch `develop`.
- **Como:**
  - Supabase `Psiquia-Dev` (`cwmgqjupqixzhggozzfb`) — aplicadas migrations `init_psiquia_schema` e `apply_rls_lockdown` + role dedicada `psiquia_dev_app` (`BYPASSRLS`) validada via pooler `aws-1-sa-east-1.pooler.supabase.com` (`:6543` e `:5432`).
  - Vercel (`psiquia-app`) — `DATABASE_URL`, `DIRECT_URL`, `NEXT_PUBLIC_APP_URL` e `AUTH_URL` de Produção restritas a `target=["production"]`; novas variáveis criadas em `target=["preview"]` apontando para `Psiquia-Dev` e `https://psiquia-app-git-develop-daniel-lorenzos-projects.vercel.app`.
  - `docs/DEV-ENVIRONMENT.md` e `docs/QA-USER-STORIES.md` _(alterados)_ — documentada a URL oficial de QA e o banco isolado `Psiquia-Dev`.
- **Resultado:** `Concluído` — ambiente `develop` isolado e redeploy disparado na Vercel.

### [2026-12-15 16:18 UTC-3] Role `Admin` concede acesso completo ao `/admin` sem precisar editar `ADMIN_EMAILS` (`feat` · `admin`)

- **O quê:** Atribuir a tag/role **Admin** pela tabela de usuários no site agora concede acesso real e imediato ao Painel `/admin`, moderação de CRP/RG, exportação de leads e ao link **Painel Admin** no dropdown do cabeçalho (mantendo `ADMIN_EMAILS` como fallback de super-admin).
- **Quando:** 15/12/2026 às 16:18 (UTC-3) · branch `develop`.
- **Como:**
  - `src/lib/professional-access.server.ts` _(alterado)_ — criado helper centralizado `requireAdminSessionContext()` validando `User.role === "ADMIN"` ou `ADMIN_EMAILS`.
  - `src/app/(main)/layout.tsx`, `src/actions/admin.ts`, `src/actions/admin-crp.ts`, `src/app/api/admin/crp/[configId]/route.ts` e `src/app/api/admin/export/leads/route.ts` _(alterados)_ — migrados para validar admin via `isAdminAccount` / `requireAdminSessionContext` / `getCurrentUserAccessContext`.
  - `docs/QA-USER-STORIES.md` _(alterado)_ — atualizada a matriz de perfis e `US-25` refletindo o novo comportamento.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0) e `npm run test` OK (`190/190` testes passando, 0 falhas).

### [2026-12-15 16:08 UTC-3] Ambiente de Desenvolvimento (`develop`) e Documento Oficial de User Stories para QA (`docs` · `qa`)

- **O quê:** Criada a branch dedicada `develop` (Preview automático na Vercel isolado de `main`), documentado o setup de isolamento do ambiente de desenvolvimento/QA e criado o documento oficial com 30 User Stories (`US-01` a `US-30`), critérios de aceite e smoke test para envio ao QA.
- **Quando:** 15/12/2026 às 16:08 (UTC-3) · branch `develop`.
- **Como:**
  - `docs/DEV-ENVIRONMENT.md` _(criado)_ — fluxo `develop` → `main`, guia de isolamento de banco (`Psiquia-Dev` no Supabase) e Stripe Test Mode no target `Preview` da Vercel, execução local e contas de teste recomendadas.
  - `docs/QA-USER-STORIES.md` _(criado)_ — matriz de perfis/planos, 11 épicos com 30 User Stories em formato Dado/Quando/Então, checklist de Smoke Test pré-release e modelo de reporte de bugs para QA.
  - Branch `develop` criada e publicada em `origin/develop` para gerar deploy Preview contínuo na Vercel.
- **Resultado:** `Concluído` — branch `develop` publicada na origin e documentação pronta para envio ao QA.

### [2026-12-15 15:35 UTC-3] Comissão de 15% para Ultra/Admin e mensagens claras sem jargão "Fiscal" (`fix` · `billing`)

- **O quê:** Corrigida a taxa de indicação da Vitrine para refletir **15%** em contas **Ultra** e **Admin** (que possuem acesso Ultra), e melhoradas as mensagens de erro ao emitir documentos psicológicos para orientar o usuário pelo nome real do menu (**Meu Perfil → Recibos e Agenda Online**) em vez do termo interno `"Fiscal"`.
- **Quando:** 15/12/2026 às 15:35 (UTC-3).
- **Como:**
  - `src/actions/directory.ts`, `src/actions/billing.ts` e `src/actions/booking.ts` _(alterados)_ — aplicado `ULTRA_MARKETPLACE_COMMISSION_PERCENT` (`15%`) sempre que `isUltra` / `ownerIsAdmin` for verdadeiro, mantendo `20%` para planos Free/Pro.
  - `src/actions/clinical-documents.ts` _(alterado)_ — substituída a menção a `"Fiscal"` por `"Meu Perfil → Recibos e Agenda Online"` nas mensagens de CRP e CPF obrigatórios.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0) e `npm run test` OK (`190/190` testes passando, 0 falhas).

### [2026-12-15 15:14 UTC-3] Fallback de CPF nos PDFs e validação obrigatória de CRP/CPF na emissão de documentos (`fix` · `docs-pdf`)

- **O quê:** Corrigida a exibição de `"Não informado"` para CPF do profissional e do paciente em PDFs de documentos psicológicos e recibos (usando `User.cpf` como fallback automático), e adicionada validação obrigatória de CRP/Registro Profissional, CPF do profissional e CPF do paciente ao emitir documentos oficiais (CFP nº 06/2019).
- **Quando:** 15/12/2026 às 15:14 (UTC-3).
- **Como:**
  - `src/lib/clinical-documents-pdf.server.ts` _(alterado)_ — adicionados helpers `withProfessionalCpfFallback` (`ClinicScheduleConfig.professionalCpf` → `User.cpf`) e `resolvePatientCpfWithUserFallback` (`Patient.cpf` → `User.cpf` por e-mail).
  - `src/app/api/documents/[documentId]/pdf/route.ts`, `src/app/api/patient/documents/[documentId]/pdf/route.ts`, `src/app/api/public/documents/[token]/route.ts`, `src/app/documentos/[token]/page.tsx`, `src/actions/document-verification.ts` e `src/app/api/receipts/[appointmentId]/route.ts` _(alterados)_ — aplicados os mesmos fallbacks de CPF e CRP em todas as rotas de PDF, link público, recibos e validação SHA-256.
  - `src/actions/clinical-documents.ts` _(alterado)_ — `createClinicalDocumentAction` agora exige CRP/Registro Profissional, CPF do profissional e CPF do paciente (sincronizando `Patient.cpf` automaticamente a partir de `User.cpf` quando existir) antes de emitir novos documentos oficiais.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0) e `npm run test` OK (`190/190` testes passando, 0 falhas).

### [2026-12-15 14:44 UTC-3] Interface Admin (Minha Agenda + Modo Discreto), PDFs liberados e primeiro nome nas mensagens (`fix` · `admin`)

- **O quê:** Corrigida a propagação de privilégios `Admin` no layout/header (liberando **Minha Agenda**, **Pacientes** e **Modo Discreto** no topo/dropdown), corrigido o bloqueio 403 ao baixar PDFs de documentos e recibos (e rotas Google/WhatsApp) para contas Admin sem CRP, e padronizadas todas as mensagens de lembretes, avisos e cobranças para usarem apenas o primeiro nome do paciente.
- **Quando:** 15/12/2026 às 14:44 (UTC-3).
- **Como:**
  - `src/app/(main)/layout.tsx` e `src/components/layout/header.tsx` _(alterados)_ — propagado `isAdmin` para `canAccessProfessionalWorkspace` e usado `hasProfessionalAccess = canAccessProfessional || isAdmin` para exibir **Modo Discreto**, **Abrir Agenda**/**Assistente**, **Minha Agenda** e **Pacientes**.
  - `src/app/api/documents/[documentId]/pdf/route.ts`, `src/app/api/receipts/[appointmentId]/route.ts`, `src/app/api/integrations/google/connect/route.ts`, `src/app/api/integrations/google/callback/route.ts`, `src/app/api/cron/google-sync/route.ts` e `src/lib/whatsapp-dispatcher.ts` _(alterados)_ — passado `isAdmin` para `canAccessProfessionalWorkspace` e liberado o gate de assinatura Pro/Ultra para contas Admin.
  - `src/lib/assistant-utils.ts`, `src/components/patients/patients-workspace.tsx` e `src/actions/assistant.ts` _(alterados)_ — adicionado `extractFirstName` e aplicado em `buildWhatsAppMessage` (`confirm`, `reschedule`, `payment` com/sem Pix), no atalho WhatsApp de pacientes e na instrução `whatsappDraft` do Copiloto IA.
  - `src/lib/__tests__/assistant-utils.test.ts` e `src/lib/__tests__/dashboard-behaviors.test.ts` _(alterados)_ — atualizados e reforçados os testes validando o uso exclusivo do primeiro nome nas mensagens.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0) e `npm run test` OK (`190/190` testes passando, 0 falhas).

### [2026-12-15 03:45 UTC-3] Coluna `Role` dedicada e centralização de `CRP / Vitrine` na tabela do Admin (`feat` · `admin`)

- **O quê:** Adicionada a coluna **Role** entre **Usuário** e **Plano** na tabela de usuários do `/admin` exibindo o perfil (`Admin`, `Psicólogo` ou `Paciente`) com edição ao clicar, e centralizado o traço (`—`) e o conteúdo da coluna **CRP / Vitrine**.
- **Quando:** 15/12/2026 às 03:45 (UTC-3).
- **Como:**
  - `src/components/admin/admin-hub-client.tsx` _(alterado)_ — movido o botão/badge clicável de perfil (`Admin`, `Psicólogo`, `Paciente`) da célula **Usuário** para a nova coluna **Role** (entre **Usuário** e **Plano**), e aplicado `text-center` / `justify-center` no cabeçalho e nas células da coluna **CRP / Vitrine** para centralizar o traço `—` e os selos.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0) e `npm run test` OK (`190/190` testes passando, 0 falhas).

### [2026-12-15 02:10 UTC-3] Perfil e tag `Admin` com acesso completo Ultra sem CRP (`feat` · `admin`)

- **O quê:** Adicionado o papel/tag **`Admin`** (junto a `Paciente` e `Psicólogo`), liberando acesso total a todas as funcionalidades do plano **Psiquia Ultra** e à área profissional (agenda, pacientes, prontuário, documentos, fiscal, link público `/agendar/[slug]`, integrações e Vitrine) mesmo sem CRP cadastrado, mantendo isolamento estrito de dados por `userId` (admins não visualizam dados clínicos de outros psicólogos e o painel `/admin` permanece restrito a `ADMIN_EMAILS`).
- **Quando:** 15/12/2026 às 02:10 (UTC-3).
- **Onde:** `src/lib/professional-access.ts`, `src/lib/professional-access.server.ts`, `src/lib/admin-validations.ts`, `src/actions/admin.ts`, `src/actions/billing.ts`, `src/actions/appointments.ts`, `src/actions/assistant.ts`, `src/actions/booking.ts`, `src/actions/clinical-documents.ts`, `src/actions/clinical-notes.ts`, `src/actions/directory.ts`, `src/actions/integrations.ts`, `src/actions/profile.ts`, `src/actions/tax.ts`, `src/components/admin/admin-hub-client.tsx`, `src/components/profile/profile-hub-client.tsx`, `src/lib/__tests__/privacy-and-qa-fixes.test.ts`.
- **Por quê:** Permitir que administradores testem e utilizem todas as funcionalidades da plataforma (incluindo Ultra e Vitrine) sem precisar cadastrar CRP e sem quebrar o isolamento de dados clínicos de outros psicólogos.
- **Verificação:** `npm run typecheck` e `npm run test` (`190/190` testes passando).
- **Status:** Concluído.

### [2026-12-15 01:53 UTC-3] Anexo obrigatório de CRP e Carteira de Identidade no cadastro de psicólogos (`feat` · `auth`)

- **O quê:** Adicionado upload obrigatório da foto/PDF da **Carteira do CRP** e da **Carteira de Identidade (RG ou CNH)** no cadastro de psicólogos, com pré-análise automática por IA no cadastro e visualização segura de ambos os documentos na aba **Moderação CRP** em `/admin`.
- **Quando:** 15/12/2026 às 01:53 (UTC-3).
- **Como:**
  - `src/prisma/schema.prisma` e `next.config.ts` _(alterados)_ — adicionadas colunas `identityDocumentData`, `identityDocumentName` e `identityDocumentMimeType` em `ClinicScheduleConfig` (`npx prisma generate` executado) e ampliado `serverActions.bodySizeLimit` para `6mb`.
  - `src/components/auth/auth-form.tsx` e `src/actions/auth.ts` _(alterados)_ — adicionados 2 campos obrigatórios de upload (`JPG/PNG/WebP/PDF`, máx. 2 MB cada com validação de magic bytes), salvamento imediato dos anexos no banco e pré-análise por IA com timeout seguro de `8s` (`clearTimeout`) + `revalidatePath("/admin")`.
  - `src/app/api/admin/crp/[configId]/route.ts`, `src/actions/admin-crp.ts` e `src/components/admin/admin-crp-queue-client.tsx` _(alterados)_ — suporte a `?doc=identity` para visualizar a identidade, exibição dos botões **Ver CRP** e **Ver Identidade**, e ocultação do selo amarelo `IA: Não analisado` quando não há documento anexado.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (189/189 testes passando, 0 falhas).
- **Retomada:** Executar `npx prisma migrate dev` para aplicar as colunas `identityDocument*` (e `users.cpf`/`users.phone`) no banco PostgreSQL/Supabase.

### [2026-12-15 01:41 UTC-3] Moderação direta de CRPs informados no cadastro (`feat` · `admin`)

- **O quê:** Psicólogos que informaram o CRP no cadastro agora entram automaticamente na aba **Moderação CRP → Pendentes** em `/admin` e podem ser aprovados diretamente após conferência no CFP, sem precisarem reenviar foto/PDF.
- **Quando:** 15/12/2026 às 01:41 (UTC-3).
- **Como:**
  - `src/actions/admin-crp.ts` _(alterado)_ — `getAdminCrpQueueForCurrentUser` inclui qualquer registro com `crpCode != null`, expõe `hasCrpDocument`, e `reviewCrpVerificationAction` permite aprovar (`VERIFIED`) apenas com `crpCode` válido.
  - `src/components/admin/admin-crp-queue-client.tsx` _(alterado)_ — oculta o checkbox/botão de anexo quando `hasCrpDocument` é falso, exibindo o selo "CRP informado no cadastro (valide no CFP)" e exigindo apenas as 2 checagens no CFP.
  - `src/actions/auth.ts` _(alterado)_ — novos cadastros de psicólogo já criam `scheduleConfig` com `crpVerificationStatus: "SUBMITTED"` e `crpSubmittedAt`.
  - `src/lib/crp-validation.ts` e `src/lib/__tests__/crp-validation.test.ts` _(alterados)_ — `canPublishToDirectory` libera publicação na Vitrine para perfis `VERIFIED` mesmo sem arquivo anexado.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (189/189 testes passando, 0 falhas).

### [2026-12-15 01:27 UTC-3] Testes unitários de Modo Discreto, CPF obrigatório, CRP e documentos (`test` · `qa`)

- **O quê:** Adicionada suíte de regressão cobrindo regras de CPF obrigatório no agendamento público, cobertura CSS/UI do Modo Discreto, persistência de CRP antes da IA e resolução de link de documentos clínicos.
- **Quando:** 15/12/2026 às 01:27 (UTC-3).
- **Como:**
  - `src/lib/__tests__/privacy-and-qa-fixes.test.ts` _(criado)_ — 4 testes cobrindo `.discreet-blur`/`[data-privacy-blur="true"]`, campos sensíveis (fiscal, Pix, CRP, perfil, marketing, logs WhatsApp), ordem `upsert` antes da IA + `revalidatePath("/admin")` e `getAppBaseUrl()` + regex `/documentos/`.
  - `src/lib/__tests__/phase2.test.ts` _(alterado)_ — adicionadas rejeições explícitas para CPF ausente ou vazio em `publicBookingRequestSchema`.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (189/189 testes passando, 0 falhas).

### [2026-12-15 01:10 UTC-3] Garantia de chegada dos documentos CRP na fila de moderação (`/admin`) (`fix` · `admin`)

- **O quê:** Corrigido o fluxo de envio e listagem de documentos de CRP para que nenhuma solicitação se perca por timeout da IA ou falta de revalidação de `/admin`.
- **Quando:** 15/12/2026 às 01:10 (UTC-3).
- **Como:**
  - `src/actions/directory.ts` _(alterado)_ — `submitCrpVerificationAction` agora persiste `crpDocumentData` e `crpVerificationStatus: "SUBMITTED"` no banco **antes** da pré-análise por IA (que passa a rodar com limite de 8s em `Promise.race` e atualização não bloqueante) e chama `revalidatePath("/admin")`.
  - `src/actions/admin-crp.ts` _(alterado)_ — `getAdminCrpQueueForCurrentUser` inclui qualquer registro com `crpDocumentData` anexado (mesmo sem `crpCode` ou com status `UNSUBMITTED`), e `reviewCrpVerificationAction` também chama `revalidatePath("/admin")`.
  - `src/components/admin/admin-crp-queue-client.tsx` _(alterado)_ — sincronização de `initialItems` via `useEffect` e botão **Atualizar fila** (`router.refresh()`).
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

### [2026-12-15 01:05 UTC-3] Cobertura total do Modo Discreto + 4 ajustes de QA (`fix` · `privacy`)

- **O quê:** Garantida cobertura completa do **Modo Discreto** (`discreet-blur` + `[data-privacy-blur="true"]`) para todos os dados sensíveis (CPF, valores em R$, CRP, chave Pix, telefones, e-mails, nomes de pacientes, notas, documentos e logs WhatsApp) e corrigidos 4 itens dos prints de QA (feedback de falhas WhatsApp, todas as tags na landing, botão de converter agendamento em paciente e CPF obrigatório no agendamento público).
- **Quando:** 15/12/2026 às 01:05 (UTC-3).
- **Como:**
  - `src/app/globals.css` _(alterado)_ — incluído seletor `[data-privacy-blur="true"]` junto a `.discreet-blur` sob `html[data-discreet="true"]`.
  - `src/components/tax/tax-workspace.tsx`, `src/components/profile/profile-hub-client.tsx`, `src/components/marketing/marketing-dashboard-client.tsx`, `src/components/integrations/integrations-workspace.tsx`, `src/components/dashboard/appointment-dialog.tsx`, `src/components/patients/patients-workspace.tsx`, `src/components/patients/document-send-dialog.tsx` _(alterados)_ — aplicado `discreet-blur` em CRP, CPF profissional/paciente, chave/recebedor Pix, valores R$, e-mails, telefones, nomes, observações, códigos/títulos de documentos e histórico de lembretes WhatsApp.
  - `src/lib/whatsapp-dispatcher.ts`, `src/actions/integrations.ts`, `src/components/integrations/integrations-workspace.tsx` _(alterados)_ — adicionado `skippedMaxRetries`, feedback de erro/aviso honesto quando há falhas ou limite de 3 tentativas atingido, e `router.refresh()` para atualizar o histórico imediatamente.
  - `src/app/(main)/page.tsx` _(alterado)_ — `PATIENT_QUICK_FILTERS` agora exibe todas as especialidades de `DIRECTORY_SPECIALTIES`.
  - `src/actions/patients.ts` e `src/components/dashboard/appointment-dialog.tsx` _(alterados)_ — criada `convertAppointmentToPatientAction` e botão **Converter em paciente** no modal de agendamento.
  - `src/lib/validations.ts` e `src/components/booking/public-booking-client.tsx` _(alterados)_ — CPF e WhatsApp tornados obrigatórios no agendamento público (`/agendar/[slug]`).
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 23:04 UTC-3] Redimensionamento horizontal do painel do paciente (`feat` · `patients`)

- **O quê:** Adicionada alça lateral (`cursor-ew-resize`) na borda esquerda do painel lateral de **Sessões / Prontuário / Documentos** para permitir redimensionar a largura arrastando para o lado (com duplo clique para restaurar a largura padrão de `512px`).
- **Quando:** 14/12/2026 às 23:04 (UTC-3).
- **Como:**
  - `src/components/patients/patients-workspace.tsx` _(alterado)_ — removida trava `sm:max-w-lg`, adicionados estado `sheetWidth` (`380px` a `1120px`, respeitando `100vw` no mobile), handler `handleSheetResizeStart` via `pointermove`/`pointerup` e separador visual na borda esquerda.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 23:03 UTC-3] Vínculo e contagem de sessões retroativas em Pacientes (`fix` · `patients`)

- **O quê:** Corrigida a exibição de `0 sessões` para pacientes com consultas marcadas de maneira retroativa, garantindo vínculo automático em todas as operações de pacientes e agendamentos.
- **Quando:** 14/12/2026 às 23:03 (UTC-3).
- **Como:**
  - `src/actions/patients.ts` _(alterado)_ — removida seleção de colunas ainda não migradas (`users.cpf`/`users.phone`) em `syncUnlinkedAgendaPatients`, adicionada normalização de nome sem acentos (`NFD`) e criado `linkUnlinkedAppointmentsToPatient` chamado em `createPatientAction`, `updatePatientAction` e `getPatientHistoryAction` (recontando `appointmentCount` e `unpaidCount`).
  - `src/actions/appointments.ts` _(alterado)_ — normalização sem acentos em `resolveOrCreatePatientIdInTx` e vínculo automático preservado também em `updateAppointmentAction`.
  - `src/components/patients/patients-workspace.tsx` _(alterado)_ — atualiza o card do paciente na lista ao abrir o histórico com a contagem sincronizada.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 22:57 UTC-3] Pacote de 9 correções de UX, cadastro, agenda e documentos (`fix` · `app`)

- **O quê:** Resolvidos 9 itens pendentes de interface, validação e fluxo clínico: remoção da duplicação de **Minhas Consultas**, exibição completa das especialidades nos cards, landing page fixa no fluxo de etapas (sem listar psicólogos), calendário datepicker estilo Windows no agendamento, campos obrigatórios (nome completo, CPF e telefone) no cadastro, conversão automática de pacientes da agenda para **Pacientes Cadastrados**, remoção do placeholder de foto no card de paciente e correção da emissão/envio por WhatsApp e atualização automática da aba **Documentos**.
- **Quando:** 14/12/2026 às 22:57 (UTC-3).
- **Como:**
  - `src/components/layout/header.tsx` _(alterado)_ — removido link duplicado **Minhas Consultas** do `visibleNavLinks` e do dropdown do usuário, mantendo apenas o botão principal no header.
  - `src/app/(main)/page.tsx` e `src/components/landing/calendar-mockup.tsx` _(alterados)_ — removida busca/exibição de psicólogos na página inicial, exibindo sempre o passo a passo de agendamento na aba **Para Pacientes** e mantendo a grade semanal na aba **Para Psicólogos**.
  - `src/components/directory/directory-workspace.tsx` _(alterado)_ — removidos `.slice(0, 4)` e o badge `+N` para exibir todas as especialidades no card.
  - `src/components/ui/calendar-date-picker.tsx` _(criado)_, `src/components/dashboard/appointment-dialog.tsx` e `src/components/booking/public-booking-client.tsx` _(alterados)_ — criado datepicker estilo Windows 11 100% em UTC-3 (popover no modal do psicólogo e inline com dias livres na página pública do paciente).
  - `src/prisma/schema.prisma`, `src/lib/validations.ts`, `src/actions/auth.ts`, `src/components/auth/auth-form.tsx` _(alterados)_ — adicionados `cpf` e `phone` em `User` e tornados obrigatórios junto ao nome completo no cadastro de qualquer conta; cliente Prisma regerado via `npx prisma generate`.
  - `src/actions/patients.ts`, `src/actions/appointments.ts` e `src/components/patients/patients-workspace.tsx` _(alterados)_ — criada sincronização automática `syncUnlinkedAgendaPatients` (para agendamentos existentes sem `patientId`), auto-criação/vínculo em `createAppointmentAction` e `createAppointmentSeriesAction`, e removido o placeholder de avatar/foto do card de paciente cadastrado.
  - `src/actions/clinical-documents.ts`, `src/components/patients/document-send-dialog.tsx` e `src/components/patients/patients-workspace.tsx` _(alterados)_ — substituído `getPublicAppUrl()` por `getAppBaseUrl()` (calculado antes do `create` no banco), corrigida a regex `/documentos/` em `extractShareToken` e adicionado refetch automático da aba **Documentos** ao emitir ou alternar de aba.
  - `src/lib/__tests__/validations.test.ts` e `src/lib/__tests__/masks-and-regex.test.ts` _(alterados)_ — atualizados testes de `signUpSchema` cobrindo obrigatoriedade de CPF e telefone.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).
- **Retomada:** Executar `npx prisma migrate dev` no banco de dados alvo para aplicar as colunas `cpf` e `phone` na tabela `users`.

### [2026-12-14 21:14 UTC-3] Padronização dos bulletpoints do card Psiquia Ultra (`style` · `billing`)

- **O quê:** Alterada a cor dos ícones `Check` (bulletpoints) do card **Psiquia Ultra** para o mesmo verde-água (`bg-[#ECFDFB] text-[#0D9488]`) usado nos cards Gratuito e Psiquia Pro.
- **Quando:** 14/12/2026 às 21:14 (UTC-3).
- **Como:**
  - `src/components/billing/pricing-section.tsx` _(alterado)_ — trocado `bg-[#EBF3FF] text-[#005EFF]` por `bg-[#ECFDFB] text-[#0D9488]` nos itens da lista de recursos do Psiquia Ultra.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 21:06 UTC-3] Remoção dos tons roxos (`indigo`) no card Psiquia Ultra (`style` · `billing`)

- **O quê:** Substituídos os detalhes em `indigo` (que puxavam para roxo no modo escuro) no card do plano **Psiquia Ultra** pela paleta oficial azul do Psiquia (`#005EFF` / `#EBF3FF`).
- **Quando:** 14/12/2026 às 21:06 (UTC-3).
- **Como:**
  - `src/components/billing/pricing-section.tsx` _(alterado)_ — atualizados a borda gradiente (`from-[#005EFF] via-[#005EFF]/70 to-[#0D9488]`), o ícone `Zap` (`text-[#005EFF]`), a tag **Mais completo** (variante `default` azul), os bulletpoints `Check` (`bg-[#EBF3FF] text-[#005EFF]`) e o botão de gerenciamento do portal Stripe para o azul oficial.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:55 UTC-3] Navegação por âncora com scroll suave na navbar (`fix` · `navbar`)

- **O quê:** Removida a sobrescrita que redirecionava o link **Planos** da navbar para `/planos` quando o psicólogo estava logado, garantindo permanência na página principal (`/`) com rolagem suave até cada seção correspondente (`#para-pacientes`, `#para-psicologos`, `#planos`).
- **Quando:** 14/12/2026 às 20:55 (UTC-3).
- **Como:**
  - `src/components/layout/header.tsx` _(alterado)_ — mantido `NAV_LINKS` com `/#planos` também para psicólogos autenticados e adicionado `handleAnchorClick` para realizar `scrollIntoView({ behavior: "smooth", block: "start" })` e `history.replaceState` sem navegação de página quando já estiver em `/`.
  - `src/app/(main)/page.tsx` _(alterado)_ — adicionado `scroll-mt-16` nas seções `#para-pacientes`, `#para-psicologos`, `#planos` e `#como-funciona` para compensar a altura do header fixo.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:51 UTC-3] Endurecimento do gravador de voz pós code review (`fix` · `copilot`)

- **O quê:** Corrigidos 4 pontos levantados no code review do agendamento por voz para evitar vazamento de microfone, re-renderizações excessivas e travamento em erro de hardware.
- **Quando:** 14/12/2026 às 20:51 (UTC-3).
- **Como:**
  - `src/hooks/use-voice-recorder.ts` _(alterado)_ — checagem `cancelledRef.current` logo após `getUserMedia` (evita microfone aberto se o drawer fechar durante o prompt de permissão), handler `recorder.onerror` para desconexão de microfone/Bluetooth e throttle de `75ms` no medidor `audioLevel`.
  - `src/components/dashboard/virtual-assistant-drawer.tsx` _(alterado)_ — desestruturação de `status`, `startRecording` e `cancelRecording` nas dependências dos `useEffect` e garantia de troca para aba `copilot` antes de disparar `startVoiceRecording()`.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:50 UTC-3] Ajuste de layout e alinhamento dos cards de planos (`fix` · `billing`)

- **O quê:** Corrigidos a quebra de linha nos títulos/badges ("Psiquia Pro" e "Oferta de Fundador"), o desalinhamento vertical entre preços/divisórias e a largura apertada dos 3 cards de planos em `/planos` e na landing page.
- **Quando:** 14/12/2026 às 20:50 (UTC-3).
- **Como:**
  - `src/components/billing/billing-panel.tsx` _(alterado)_ — container ampliado de `max-w-5xl` para `max-w-6xl` para dar respiro aos 3 cards lado a lado.
  - `src/components/billing/pricing-section.tsx` _(alterado)_ — `whitespace-nowrap` nos títulos e badges, substituição do selo redundante "Oferta de Fundador" por "Essencial", alturas mínimas sincronizadas no cabeçalho (`lg:min-h-[88px]`) e bloco de preço (`lg:min-h-[104px]`) com linha superior ("Grátis para sempre") no plano Gratuito para alinhar todos os preços e linhas divisórias na mesma linha base, identidade visual índigo no Psiquia Ultra e rodapés padronizados para alinhar os botões CTA.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:29 UTC-3] Exibição correta do selo Psiquia Ultra no Painel, Perfil e Cobrança (`fix` · `billing`)

- **O quê:** Corrigida a exibição do badge **Psiquia Pro** para usuários com assinatura **Psiquia Ultra** no `/painel`, `/perfil` e `/planos`, pois `billing.isPro` é verdadeiro para ambos os planos pagos (`PRO` e `ULTRA`) e a interface não verificava `isUltra` antes.
- **Quando:** 14/12/2026 às 20:29 (UTC-3).
- **Como:**
  - `src/components/ui/badge.tsx` _(alterado)_ — adicionada a variante `ultraSoft` (índigo compatível com modo claro e escuro).
  - `src/components/dashboard/dashboard-workspace.tsx` _(alterado)_ — verificação de `billing.isUltra` antes de `billing.isPro` para exibir o badge **Psiquia Ultra** com ícone `Zap`, além de mensagens de confirmação de checkout neutras.
  - `src/actions/profile.ts` e `src/components/profile/profile-hub-client.tsx` _(alterados)_ — adicionado `isUltra` ao `ProfileHubDTO` para exibir **Psiquia Ultra** no cartão de Plano e Cobrança.
  - `src/components/billing/billing-panel.tsx` _(alterado)_ — ícone `Zap`, destaque índigo (`ultraSoft`) e texto de renovação/cancelamento diferenciando Ultra de Pro.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

### [2026-12-14 20:10 UTC-3] Separação de usuários Pro e Ultra no Analytics Admin (`feat` · `admin`)

- **O quê:** Diferenciados assinantes **Psiquia Pro** e **Psiquia Ultra** (pagos mensais, anuais e cortesia) no motor de analytics e nos gráficos/KPIs do `/admin`, evitando que usuários Ultra sejam agrupados como Pro.
- **Quando:** 14/12/2026 às 20:10 (UTC-3).
- **Como:**
  - `src/lib/analytics-utils.ts` _(alterado)_ — uso de `resolveActivePlan` para separar contadores `proUsers` / `paidProUsers` / `compedProUsers` e `ultraUsers` / `paidUltraUsers` / `compedUltraUsers`, adição de `ultraUsers` em `PlatformGrowthPoint`, `costPerUltraUserBrlCents` nos KPIs e fatias dedicadas (`ULTRA_MONTHLY`, `ULTRA_YEARLY`, `ULTRA_COMPED`) em `planBreakdown`.
  - `src/components/admin/admin-hub-client.tsx` _(alterado)_ — adicionada a série **Usuários Ultra** (`#6366F1`) no gráfico de crescimento mensal, atualizada a descrição do gráfico **Distribuição de Planos** e ajustados os cards de KPI (`MRR Estimado`, `Custo IA por Usuário Ultra` e `Total de Usuários`) para exibir Pro e Ultra separadamente.
  - `src/lib/__tests__/admin-analytics.test.ts` _(alterado)_ — adicionado teste unitário cobrindo separação de Pro e Ultra (pagos e cortesia) em KPIs, série de crescimento, MRR e `planBreakdown`.
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (185/185 testes passando, 0 falhas).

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
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (184/184 testes passando, 0 falhas).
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
- **Resultado:** `Concluído` — `npm run typecheck` OK (exit 0), `npm run test` OK (177/177 testes passando, 0 falhas).
- **Retomada:** Nas próximas tarefas implementadas ou modificadas, a skill será acionada automaticamente ao final da verificação para pré-pender novas entradas no topo de `CHANGELOG.md`.
