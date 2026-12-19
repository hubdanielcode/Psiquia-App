# Documento Oficial de User Stories & Critérios de Aceite — QA

| Campo | Valor |
| :--- | :--- |
| **Produto** | Psiquia — Plataforma Clínica e Vitrine de Psicólogos Verificados |
| **Versão do Documento** | 2.0 |
| **Data** | 16/12/2026 |
| **Ambiente Oficial de Testes (QA)** | https://psiquia-app-git-develop-daniel-lorenzos-projects.vercel.app (Branch `develop` · Banco isolado `Psiquia-Dev`) |
| **Ambiente de Produção (`main`)** | Em **Modo Manutenção** (`MAINTENANCE_MODE=true`) exclusivo para Produção — **não afeta o ambiente de QA (`develop`)** |
| **Fuso Horário Oficial** | Brasília (`UTC-3`) — formato de data `DD/MM/AA` |
| **Moeda** | Real Brasileiro (`BRL` — `R$ 0,00`) |
| **Idioma da Interface** | Português do Brasil (`PT-BR`) |

---

## 1. Contas Prontas para Testes no Ambiente de QA (`Psiquia-Dev`)

Todas as contas abaixo já estão pré-cadastradas no banco isolado de QA (`Psiquia-Dev`) com e-mail confirmado e senha padrão:

> **Senha padrão QA:** `PsiquiaQA!2026`

| E-mail | Perfil (`Role`) | Plano | CRP / Status | Estado Inicial & Uso Principal no QA |
| :--- | :--- | :--- | :--- | :--- |
| `admin.qa@psiquia.test` | **Admin** | Acesso total (Ultra) | `06/100001` (`VERIFIED`) | Testar `/admin`, Moderação de CRP, alteração de Roles, cortesias, Vitrine e acesso completo à agenda própria |
| `psico.pro@psiquia.test` | **Psicólogo** | **Pro** (Ativo) | `06/300003` (`VERIFIED`) | Na **Vitrine** (`/psicologos`) com slug `dra-marina-qa`; testar séries, prontuário, documentos CFP, recibos e taxa **20%** |
| `psico.ultra@psiquia.test` | **Psicólogo** | **Ultra** (Ativo) | `06/400004` (`VERIFIED`) | Na **Vitrine** (`/psicologos`) com slug `dra-clara-qa`; testar Copiloto IA, voz, Google Calendar/Meet, WhatsApp e taxa **15%** |
| `psico.free@psiquia.test` | **Psicólogo** | **Gratuito** | `06/200002` (`VERIFIED`) | Fora da Vitrine; testar trava de 25 agendamentos (inclusive via série), bloqueios Pro/Ultra e fluxo de upgrade |
| `psico.pendente@psiquia.test` | **Psicólogo** | **Gratuito** | `06/500005` (**`SUBMITTED` — Não Verificado**) | **Conta dedicada para testar bloqueio de CRP pendente (`/crp-em-analise`), bloqueio do `/agendar/[slug]` e fila de Moderação CRP no `/admin`** |
| `paciente.qa@psiquia.test` | **Paciente** | Gratuito | — (`CPF 56789012303`) | Testar `/consultas`, Vitrine `/psicologos`, autoagendamento `/agendar/...`, acesso a documentos e avaliação pós-sessão |

> **Dica para o QA sobre `psico.pendente@psiquia.test`:** se você aprovar ou recusar essa conta durante o teste no `/admin`, ela sairá do estado `SUBMITTED`. Para fazê-la voltar para `SUBMITTED` sem precisar recriar usuário, acesse com ela em **Meu Perfil → Reenviar documento do CRP** (quando disponível) ou crie um novo psicólogo em `/entrar?modo=cadastro`.

---

## 2. Matriz de Perfis, Planos e Regras de Acesso

| Perfil / Estado | Acesso Principal | Regras e Limites-chave |
| :--- | :--- | :--- |
| **Visitante (Não autenticado)** | `/`, `/psicologos`, `/agendar/[slug]`, `/documentos/[token]`, `/validar`, `/planos`, páginas legais | Navegação pública, busca na Vitrine e validação de documentos; bloqueado em rotas privadas |
| **Paciente** | `/consultas`, `/perfil`, `/psicologos`, `/agendar/[slug]` | Histórico de consultas, documentos recebidos e avaliações pós-sessão; redirecionado para `/consultas` ao tentar abrir rotas clínicas |
| **Psicólogo (`SUBMITTED` / `REJECTED`)** | `/crp-em-analise`, `/perfil`, `/consultas` | **Workspace clínico bloqueado (Opção A):** não acessa `/painel`, `/pacientes`, `/fiscal`, `/integracoes`, `/divulgacao` nem `/planos`, e `/agendar/[slug]` permanece indisponível até aprovação (`VERIFIED`) |
| **Psicólogo Free (`VERIFIED`)** | `/painel`, `/pacientes`, `/perfil`, `/planos`, `/divulgacao` | Até **25 agendamentos** (validado sob lock transacional), cadastro de pacientes, agenda flexível e exportação LGPD |
| **Psicólogo Pro (`VERIFIED`)** | Tudo do Free + `/fiscal`, Prontuário, Documentos CFP, `/agendar/[slug]`, Vitrine (`/psicologos`) | Agendamentos ilimitados, séries recorrentes, link público `/agendar/[slug]`, Prontuário criptografado (AES-256-GCM), Documentos CFP nº 06/2019 (PDF + QR/SHA-256), Recibos PDF, CSV Receita Saúde, Pix Copia e Cola e Vitrine (**20%** na 1ª sessão) |
| **Psicólogo Ultra (`VERIFIED`)** | Tudo do Pro + `/integracoes`, Copiloto IA | Copiloto IA (texto + voz), lembretes automáticos WhatsApp Cloud API, sync bidirecional Google Calendar & Meet, destaque na Vitrine e comissão reduzida de **15%** |
| **Admin (`Role = ADMIN` ou `ADMIN_EMAILS`)** | Tudo do Ultra + `/admin` | Acesso completo à área profissional mesmo sem CRP (isolado por `userId`), moderação de CRP/Identidade, gestão de usuários/roles/cortesias, Vitrine e comissões |

---

## 3. Épicos e User Stories

---

### Épico 1 — Autenticação, Cadastro, Pré-análise IA e Bloqueio de CRP

#### `US-01` — Cadastro de Paciente com E-mail e Senha
- **História:** Como visitante, quero criar uma conta de Paciente com nome, CPF, telefone, e-mail e senha, para agendar consultas e acompanhar meus atendimentos.
- **Rota:** `/entrar?modo=cadastro`
- **Perfil:** Visitante → Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** o formulário na aba "Criar conta" com tipo **Paciente** selecionado, **quando** preencho nome completo, CPF válido (Módulo 11), WhatsApp, e-mail válido e senha forte + confirmação, **então** a conta é criada e solicita confirmação de e-mail.
  - [ ] **Dado** um CPF inválido (ex.: `111.111.111-11`), **quando** tento enviar, **então** o formulário bloqueia e exibe mensagem clara em PT-BR.
  - [ ] **Dado** um e-mail não confirmado, **quando** tento fazer login, **então** o sistema bloqueia e exibe o botão **"Reenviar e-mail de confirmação"**.
  - [ ] **Dado** o link `/verificar-email?token=...` válido, **quando** acesso o link, **então** o e-mail é confirmado e o login funciona normalmente.

#### `US-02` — Cadastro de Psicólogo com CRP, RG/CNH e Pré-análise por IA (Gemini)
- **História:** Como psicólogo(a), quero me cadastrar informando CRP, CPF e anexando Carteira do CRP e RG/CNH para passar pela pré-análise automática de IA e revisão do administrador.
- **Rota:** `/entrar?modo=cadastro`
- **Perfil:** Visitante → Psicólogo (`SUBMITTED`)
- **Critérios de Aceite:**
  - [ ] **Dado** o tipo **Psicólogo** selecionado, **quando** tento enviar sem CRP válido ou sem ambos os anexos (Carteira do CRP + RG/CNH), **então** o formulário impede o envio e destaca o campo obrigatório.
  - [ ] **Dado** arquivos acima de `2 MB` ou fora de `JPG/PNG/WebP/PDF` (ou arquivos corrompidos/SVG disfarçados), **quando** tento anexar, **então** a validação de MIME/magic-bytes rejeita o arquivo com mensagem amigável.
  - [ ] **Dado** envio válido, **então** os dados e documentos são gravados no banco **antes** da pré-análise IA, entram em `/admin` → **Moderação CRP → Pendentes**, e a IA Gemini multimodal classifica o documento (`IA: Compatível`, `IA: Divergência detectada`, `IA: Documento ilegível` ou motivo real de falha/limite, sem perder o anexo mesmo em timeout/rate limit).

#### `US-03` — Bloqueio do Workspace até CRP Verificado (`/crp-em-analise` — Opção A)
- **História:** Como psicólogo(a) recém-cadastrado(a) com CRP ainda pendente (`SUBMITTED`) ou recusado (`REJECTED`), quero visualizar uma tela explicativa clara em vez de entrar em um painel onde todas as ações falhariam, e ter minha agenda pública pausada até a aprovação.
- **Rotas:** `/crp-em-analise`, `/painel`, `/pacientes`, `/fiscal`, `/integracoes`, `/divulgacao`, `/planos`, `/agendar/[slug]`
- **Perfil:** Psicólogo `SUBMITTED` ou `REJECTED` (ex.: `psico.pendente@psiquia.test`)
- **Critérios de Aceite:**
  - [ ] **Dado** login com `psico.pendente@psiquia.test` (CRP `SUBMITTED`), **quando** tento acessar `/painel`, `/pacientes`, `/fiscal`, `/integracoes`, `/divulgacao` ou `/planos`, **então** sou redirecionado para `/crp-em-analise` exibindo *"Seu CRP está em análise"*, meu número de registro e orientações claras.
  - [ ] **Dado** uma conta com CRP `REJECTED`, **quando** tento acessar o workspace profissional, **então** sou redirecionado para `/crp-em-analise?estado=rejeitado` com instrução e botão **"Reenviar documento"** apontando para `/perfil#crp`.
  - [ ] **Dado** um psicólogo com CRP `SUBMITTED` ou `REJECTED` que possua `bookingSlug` salvo, **quando** um visitante abre `/agendar/[slug]`, **então** a página pública **não aceita agendamentos** (retorna 404/indisponível).
  - [ ] **Dado** o Header enquanto meu CRP está `SUBMITTED`/`REJECTED`, **então** os atalhos clínicos (**Abrir Agenda**, **Pacientes**, **Modo Discreto**) não ficam liberados para operação, mantendo acesso a **Meu Perfil** e **Minhas Consultas**.
  - [ ] **Dado** um Admin aprovando meu CRP no `/admin`, **quando** acesso `/crp-em-analise` ou `/painel` novamente, **então** sou redirecionado automaticamente para `/painel` com acesso pleno.

#### `US-04` — Login com Google e Ativação de Psicólogo
- **História:** Como usuário, quero entrar com minha conta Google e, se desejar, ativar meu perfil profissional depois em `/ativar-psicologo`.
- **Rotas:** `/entrar`, `/ativar-psicologo`
- **Perfil:** Visitante / Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** o botão **"Continuar com Google"**, **quando** autentico pelo OAuth, **então** sou redirecionado para `/painel` (profissional aprovado ou admin), `/crp-em-analise` (profissional pendente/recusado) ou `/consultas` (paciente).
  - [ ] **Dado** um paciente logado em `/ativar-psicologo`, **quando** envia CRP válido e documentos, **então** passa para análise de CRP (`SUBMITTED`) até aprovação.
  - [ ] **Dado** usuário não autenticado tentando acessar qualquer rota privada (`/painel`, `/pacientes`, `/fiscal`, `/integracoes`, `/divulgacao`, `/perfil`, `/admin`, `/crp-em-analise`), **então** é redirecionado para `/entrar`.

#### `US-05` — Recuperação de Senha
- **História:** Como usuário que esqueceu a senha, quero solicitar redefinição por e-mail para recuperar o acesso com segurança.
- **Rotas:** `/recuperar-senha`, `/redefinir-senha`
- **Perfil:** Visitante
- **Critérios de Aceite:**
  - [ ] **Dado** um e-mail informado (existente ou não), **quando** solicito redefinição, **então** o sistema retorna mensagem genérica (sem vazar existência da conta) e gera token de uso único válido por 1 hora.
  - [ ] **Dado** token válido, **quando** defino nova senha e confirmo, **então** consigo fazer login com a nova senha e o mesmo token não pode ser reutilizado.

---

### Épico 2 — Agenda Clínica, Agendamentos e UX (`/painel`)

#### `US-06` — Criar, Editar, Remarcar e Excluir Agendamento (UTC-3)
- **História:** Como psicólogo(a), quero criar, editar, remarcar e excluir sessões na minha agenda em horário de Brasília (UTC-3), para manter minha rotina organizada.
- **Rota:** `/painel`
- **Perfil:** Psicólogo Verificado / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** que estou no `/painel`, **quando** crio agendamento via **Novo Agendamento** ou clicando na grade com paciente, data (`DD/MM/AA`), horário, duração, valor (R$) e observações, **então** a sessão aparece imediatamente na grade semanal e na tabela.
  - [ ] **Dado** que recarrego a página (`F5`), **então** o agendamento persiste exatamente na mesma data e hora (UTC-3), sem deslocamento de fuso.
  - [ ] **Dado** agendamento existente, **quando** altero data/horário, marco como **Pago** ou excluo, **então** os KPIs financeiros e a grade atualizam corretamente.
  - [ ] **Dado** horário já ocupado ou bloqueado, **quando** tento agendar no mesmo horário, **então** o sistema bloqueia o conflito (advisory lock transacional).

#### `US-07` — Configuração de Expediente, Durações e Bloqueios
- **História:** Como psicólogo(a), quero personalizar expediente (`06:00`–`22:00`), duração padrão (`30`/`45`/`50`/`60` min), dias ativos e bloqueios (ex.: almoço semanal ou feriado).
- **Rota:** `/painel` (modal **Horários**)
- **Perfil:** Psicólogo Verificado / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** expediente `09:00`–`18:00`, duração `50 min` e domingo desativado, **quando** salvo, **então** a grade semanal e o `/agendar/[slug]` refletem imediatamente esses horários.
  - [ ] **Dado** bloqueio recorrente (ex.: `12:00`–`13:00` Almoço) ou de data específica (feriado), **então** esses horários aparecem bloqueados na grade e indisponíveis para agendamento.

#### `US-08` — Séries Recorrentes e Limite Transacional de 25 Agendamentos (Plano Gratuito)
- **História:** Como psicólogo(a) Pro/Ultra, quero agendar séries recorrentes; como psicólogo Free, o limite de 25 sessões deve ser respeitado tanto em agendamentos avulsos quanto em séries.
- **Rotas:** `/painel`, `/planos`
- **Perfil:** Psicólogo Free / Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** usuário Pro/Ultra/Admin criando recorrência semanal/quinzenal/mensal (ex.: 4 ocorrências), **quando** salvo, **então** todas as ocorrências são criadas em UTC-3.
  - [ ] **Dado** conta Free com 23 agendamentos tentando criar o 26º agendamento (ou uma série de 4 ocorrências que ultrapassaria 25 no total), **quando** salvo, **então** a transação bloqueia **toda a operação** sob lock e orienta upgrade em `/planos` (sem gravar sessões parciais).

#### `US-09` — Modo Discreto (`Alt+D`) e Tema Claro/Escuro
- **História:** Como psicólogo(a) ou Admin, quero ativar o Modo Discreto pelo botão no topo ou atalho `Alt+D`, para ocultar nomes, CPFs, chaves Pix e valores em R$.
- **Rotas:** Todas as páginas autenticadas
- **Perfil:** Psicólogo Verificado / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** login como Psicólogo verificado ou Admin, **então** o botão **Modo Discreto** aparece visível no Header.
  - [ ] **Dado** clique ou `Alt+D`, **então** dados sensíveis ficam borrados em `/painel`, `/pacientes`, `/fiscal`, `/divulgacao`, `/integracoes` e `/perfil`; pressionando novamente, voltam ao normal.
  - [ ] **Dado** o botão de tema (Lua/Sol), **então** alterna entre claro e escuro preservando contraste sem cores quebradas em hover/focus.

#### `US-10` — Skeletons de Carregamento nas Telas Clínicas e Admin
- **História:** Como usuário, quero ver estados de carregamento (skeletons) suaves ao navegar entre rotas pesadas, evitando sensação de travamento.
- **Rotas:** `/painel`, `/pacientes`, `/fiscal`, `/admin`
- **Perfil:** Psicólogo Verificado / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** navegação entre `/painel`, `/pacientes`, `/fiscal` e `/admin`, **então** o `loading.tsx` da rota renderiza esqueletos proporcionais enquanto os dados do servidor carregam.

---

### Épico 3 — Pacientes, Pacotes, Prontuário Criptografado e Documentos CFP (`/pacientes`)

#### `US-11` — Cadastro de Pacientes, Pacotes, Histórico, Painel Redimensionável e WhatsApp (1º Nome)
- **História:** Como psicólogo(a), quero gerenciar pacientes com CPF, WhatsApp, valor padrão e pacotes, redimensionar o painel de detalhes no desktop e abrir WhatsApp usando apenas o primeiro nome.
- **Rota:** `/pacientes`
- **Perfil:** Psicólogo Verificado / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** novo paciente com CPF válido, WhatsApp e valor padrão `R$ 200,00`, **quando** crio agendamento selecionando esse paciente, **então** telefone e valor preenchem automaticamente.
  - [ ] **Dado** paciente com pacote de créditos, **então** histórico cronológico e saldo atualizam corretamente.
  - [ ] **Dado** painel lateral de Sessões/Prontuário/Documentos no desktop, **quando** arrasto a borda esquerda, **então** ele redimensiona suavemente sem quebrar o layout.
  - [ ] **Dado** clique no WhatsApp rápido da ficha do paciente (ex.: `"Maria Clara Silva"`), **então** abre `wa.me` saudando apenas pelo **primeiro nome** (`"Olá Maria"`).

#### `US-12` — Prontuário Simplificado Criptografado (AES-256-GCM) com Isolamento de Falhas
- **História:** Como psicólogo(a) Pro/Ultra, quero registrar evoluções clínicas criptografadas por paciente, garantindo que eventual falha de descriptografia em uma nota antiga não derrube todo o prontuário.
- **Rota:** `/pacientes` (aba **Prontuário**)
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** usuário Pro/Ultra/Admin, **quando** crio, edito ou excluo uma evolução, **então** é salva cifrada (AES-256-GCM com AAD `userId:patientId`) e exibida apenas para o profissional dono.
  - [ ] **Dado** uma nota com chave rotacionada/inválida no histórico do paciente, **quando** abro o prontuário, **então** as demais notas carregam normalmente e a nota afetada exibe o placeholder explícito (*"Não foi possível abrir esta evolução..."*) com contagem no aviso, sem quebrar a tela nem vazar ciphertext.

#### `US-13` — Emissão de Documentos Psicológicos (CFP nº 06/2019) e Fallbacks de CPF
- **História:** Como psicólogo(a) Pro/Ultra, quero emitir Declaração de Comparecimento, Atestado, Encaminhamento e Laudo em PDF com QR Code e SHA-256, contendo obrigatoriamente meu CRP, meu CPF e o CPF do paciente.
- **Rotas:** `/pacientes` (aba **Documentos**), `/api/documents/[documentId]/pdf`
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** falta de CRP ou CPF do profissional, **quando** tento emitir documento, **então** o sistema bloqueia e orienta preencher em **Meu Perfil → Recibos e Agenda Online** (sem jargão interno `"Fiscal"`).
  - [ ] **Dado** falta de CPF do paciente (nem na ficha nem em `User.cpf`), **quando** tento emitir, **então** o sistema bloqueia e orienta preencher na ficha do paciente.
  - [ ] **Dado** CPF preenchido apenas no cadastro inicial da conta (`User.cpf`), **quando** emito e baixo o PDF, **então** o fallback preenche automaticamente o CPF no documento (nunca exibe `"Não informado"`).
  - [ ] **Dado** conta **Admin**, **quando** baixa o PDF emitido na própria conta, **então** o download conclui com `200 OK`.

#### `US-14` — Compartilhamento Seguro e Validação Pública de Autenticidade
- **História:** Como paciente ou instituição, quero acessar documento via link seguro com os 4 últimos dígitos do CPF e validar integridade via QR Code / código `DOC-XXXXXXXX` / hash SHA-256.
- **Rotas:** `/documentos/[token]`, `/validar`, `/validar/[code]`
- **Perfil:** Público / Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** `/documentos/[token]` ativo, **quando** informo os 4 últimos dígitos corretos do CPF do paciente, **então** libera visualização/download; após erros repetidos, aplica rate limit.
  - [ ] **Dado** `/validar/[code]`, **então** exibe status (`Válido` ou `Revogado`), emissor, CRP e data, **sem expor nome ou CPF do paciente**.
  - [ ] **Dado** upload do PDF na verificação SHA-256, **então** confirma integridade 100% ou acusa adulteração se 1 byte mudar.

---

### Épico 4 — Assistente Virtual, Copiloto IA e Cobranças WhatsApp/Pix

#### `US-15` — Lembretes, Reagendamento e Cobrança Pix Copia e Cola via WhatsApp
- **História:** Como psicólogo(a), quero gerar lembretes e cobranças Pix Copia e Cola pelo WhatsApp usando apenas o primeiro nome do paciente e respeitando o Modo Neutro CFP.
- **Rota:** `/painel` (drawer **Assistente Virtual**)
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** paciente `"Maria Clara Silva"`, **então** a mensagem inicia com `"Olá Maria..."` (sem sobrenome).
  - [ ] **Dado** chave Pix salva, **então** a cobrança gera código EMVCo **Pix Copia e Cola** válido.
  - [ ] **Dado** **Texto neutro CFP** ativo, **então** substitui termos como `"sessão"`/`"terapia"` por `"compromisso"`.

#### `US-16` — Copiloto IA (Texto e Comando de Voz)
- **História:** Como psicólogo(a) Ultra, quero interagir por texto ou áudio com o Copiloto IA para consultar agenda, propor ações e redigir mensagens.
- **Rota:** `/painel` (drawer **Assistente Virtual → Copiloto IA**)
- **Perfil:** Psicólogo Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** pedido como `"Agende Maria amanhã às 15h"` por texto ou voz, **então** retorna `proposedAction` exigindo clique em **Confirmar** antes de alterar a agenda.
  - [ ] **Dado** horário ocupado ou bloqueado, **então** o Copiloto recusa e sugere horários livres reais.
  - [ ] **Dado** usuário Free ou Pro, **então** exibe convite de upgrade para Ultra.

---

### Épico 5 — Recibos PDF, Receita Saúde e Link Público (`/fiscal` e `/agendar/[slug]`)

#### `US-17` — Configuração de Agenda Online, CRP/CPF e Chave Pix
- **História:** Como psicólogo(a) Pro/Ultra, quero configurar meu link `/agendar/[slug]`, CRP, CPF profissional e chave Pix em **Meu Perfil → Recibos e Agenda Online**.
- **Rota:** `/fiscal`
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** dados salvos e slug único, **quando** recarrego a página, **então** tudo persiste e `/agendar/[slug]` ativa imediatamente (se CRP estiver verificado).
  - [ ] **Dado** slug já usado por outro profissional, **então** bloqueia duplicidade.

#### `US-18` — Emissão de Recibo PDF (WinAnsi) e Exportação CSV Receita Saúde
- **História:** Como psicólogo(a) Pro/Ultra, quero baixar recibos PDF com acentuação e travessões legíveis e exportar CSV mensal para o Receita Saúde protegido contra injeção de fórmulas.
- **Rotas:** `/fiscal`, `/api/receipts/[appointmentId]`
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** sessão paga com valor > `R$ 0,00`, **quando** baixo o Recibo PDF, **então** acentos PT-BR (ex.: `Júlia`, `Conceição`, `José`, `Ação`) e travessões (`—`/`–` → `-`) renderizam legíveis junto com CRP, CPFs e valor por extenso.
  - [ ] **Dado** exportação CSV Receita Saúde, **então** gera UTF-8 com BOM, separador `;` e escapa células iniciadas com `=`, `+`, `-`, `@`, `\t`, `\r` (anti CSV formula injection).

#### `US-19` — Autoagendamento Público (`/agendar/[slug]`)
- **História:** Como paciente, quero agendar pelo link público do psicólogo escolhendo horário disponível em UTC-3 e informando nome, CPF válido e WhatsApp.
- **Rota:** `/agendar/[slug]`
- **Perfil:** Visitante / Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** link de profissional **Pro/Ultra/Admin com CRP verificado**, **então** exibe apenas dias e horários livres (excluindo ocupados, holds ativos e bloqueios) em UTC-3.
  - [ ] **Dado** profissional com CRP **`SUBMITTED` ou `REJECTED`**, **então** `/agendar/[slug]` **não** exibe horários nem aceita novos agendamentos.
  - [ ] **Dado** envio com CPF válido e WhatsApp, **então** cria a sessão na agenda do psicólogo e remove o horário da lista pública imediatamente.

---

### Épico 6 — Vitrine Pública e Divulgação (`/psicologos` e `/divulgacao`)

#### `US-20` — Busca e Filtros na Vitrine Pública de Psicólogos
- **História:** Como paciente, quero encontrar na Vitrine todos os psicólogos habilitados e marcados para exibição (`directoryListed = true`), filtrando por modalidade, UF, cidade, especialidade e busca textual.
- **Rota:** `/psicologos`
- **Perfil:** Visitante / Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** psicólogos Pro/Ultra com CRP `VERIFIED`, `bookingEnabled = true`, `acceptingNewPatients = true` e `directoryListed = true` (como `Dra. Marina Pro QA` e `Dra. Clara Ultra QA`, **mesmo quando verificados sem blob de documento anexado no banco**), **quando** abro `/psicologos`, **então** todos eles aparecem listados com cartão completo e link real `/agendar/[slug]`.
  - [ ] **Dado** psicólogo com CRP `SUBMITTED`/`REJECTED` ou no plano Free sem agendamento público, **então** nunca aparece na Vitrine.
  - [ ] **Dado** filtros por busca textual (ex.: nome/abordagem), especialidade (`Ansiedade`, `Estresse e Burnout`, etc.), modalidade (`Online`, `Presencial`) ou UF/Cidade, **então** a filtragem responde instantaneamente sem quebrar acentuação.

#### `US-21` — Painel de Divulgação, Comissão Dinâmica (20% vs 15%) e Stripe Connect
- **História:** Como psicólogo(a), quero publicar/pausar meu perfil na Vitrine em `/divulgacao`, visualizar minha taxa correta (**20%** no Pro/Free ou **15%** no Ultra/Admin) e gerenciar repasses Stripe Connect.
- **Rota:** `/divulgacao`
- **Perfil:** Psicólogo Verificado / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** conta **Free/Pro**, **então** exibe taxa de **20% só na 1ª consulta**.
  - [ ] **Dado** conta **Ultra** ou **Admin**, **então** exibe e calcula taxa reduzida de **15% só na 1ª consulta**.
  - [ ] **Dado** pacientes vindos de link direto (`?src=direct` / `?src=referral`), **então** a taxa é **zero**.

---

### Épico 7 — Portal do Paciente (`/consultas`)

#### `US-22` — Consultas, Documentos e Avaliações Pós-Sessão
- **História:** Como paciente autenticado, quero acompanhar minhas consultas, baixar documentos enviados a mim e avaliar sessões já encerradas.
- **Rota:** `/consultas`
- **Perfil:** Paciente (ex.: `paciente.qa@psiquia.test`)
- **Critérios de Aceite:**
  - [ ] **Dado** login como paciente, **então** visualiza apenas suas próprias consultas e documentos `SENT`.
  - [ ] **Dado** sessão encerrada, **quando** envio nota (`0` a `5`) e comentário opcional, **então** atualiza a avaliação média do profissional na Vitrine.
  - [ ] **Dado** sessão futura, **então** o botão de avaliar permanece bloqueado.

---

### Épico 8 — Planos, Assinaturas e Reconciliação Stripe (`/planos`)

#### `US-23` — Assinatura Pro/Ultra, Billing Portal e Cron `stripe-reconcile`
- **História:** Como psicólogo(a), quero assinar Pro ou Ultra (mensal/anual) via Stripe Checkout, gerenciar no Portal do Cliente e ter minha renovação garantida mesmo se um webhook falhar.
- **Rotas:** `/planos`, `/api/stripe/webhook`, `/api/cron/stripe-reconcile`
- **Perfil:** Psicólogo Verificado / Sistema
- **Critérios de Aceite:**
  - [ ] **Dado** tela `/planos`, **então** exibe plano atual, medidor do Free (se aplicável) e opções Pro/Ultra mensal e anual.
  - [ ] **Dado** conclusão no Checkout Stripe (Test Mode em QA), **então** webhook ativa o plano imediatamente.
  - [ ] **Dado** assinatura próxima ao fim do período (`<= 6h`) ou vencida por falha momentânea de webhook, **quando** `/api/cron/stripe-reconcile` executa autenticado com `CRON_SECRET`, **então** consulta a Stripe API e sincroniza `plan`, `status` e `currentPeriodEnd`.

---

### Épico 9 — Integrações Ultra (`/integracoes`)

#### `US-24` — Sincronização Bidirecional Google Calendar & Google Meet
- **História:** Como psicólogo(a) Ultra/Admin, quero conectar minha conta Google Calendar para sincronizar agendamentos nos dois sentidos e gerar Google Meet automático.
- **Rotas:** `/integracoes`, `/api/integrations/google/connect`, `/api/integrations/google/callback`, `/api/cron/google-sync`
- **Perfil:** Psicólogo Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** clique em **"Conectar Google Calendar & Meet"**, **quando** autorizo no Google OAuth, **então** redireciona para `/integracoes` com status **Conectado** (sem erro de state/cookie) e salva tokens em AES-256-GCM.
  - [ ] **Dado** agendamento criado com Meet ativo, **então** cria evento no Google Calendar com link do Meet.
  - [ ] **Dado** usuário Free/Pro, **então** recurso permanece bloqueado com convite para Ultra.

#### `US-25` — Lembretes Automáticos WhatsApp Cloud API, Webhook e Recuperação de Claims
- **História:** Como psicólogo(a) Ultra/Admin, quero ativar lembretes automáticos via WhatsApp Cloud API e atualizar status (`CONFIRMED`, `CANCELLED`, `RESCHEDULE_REQUESTED`) pelas respostas do paciente, sem travar horários em caso de queda de processo.
- **Rotas:** `/integracoes`, `/api/cron/whatsapp-reminders`, `/api/webhooks/whatsapp`
- **Perfil:** Psicólogo Ultra / Admin / Sistema
- **Critérios de Aceite:**
  - [ ] **Dado** execução autenticada de `/api/cron/whatsapp-reminders`, **então** libera primeiro qualquer claim `REMINDER_SENDING` abandonado há mais de 10 minutos de volta para `PENDING`, envia lembretes usando só o primeiro nome do paciente e grava log.
  - [ ] **Dado** requisição sem `CRON_SECRET` válido ou webhook sem assinatura `HMAC-SHA256`, **então** retorna `401`/`403`.
  - [ ] **Dado** resposta `"1"`, `"2"` ou `"3"` no webhook, **então** atualiza `confirmationStatus` automaticamente.

---

### Épico 10 — Painel Administrativo (`/admin`)

#### `US-26` — Acesso Admin via `Role = ADMIN` ou `ADMIN_EMAILS`
- **História:** Como administrador, quero acesso pleno ao `/admin` e às ferramentas clínicas da minha própria conta tanto por `Role = Admin` no banco quanto por `ADMIN_EMAILS`.
- **Rotas:** `/admin`, Header global
- **Perfil:** Admin (`admin.qa@psiquia.test`)
- **Critérios de Aceite:**
  - [ ] **Dado** conta com `Role = ADMIN` (ou listada em `ADMIN_EMAILS`), **então** o Header exibe **Modo Discreto**, **Abrir Agenda**/**Assistente**, e o dropdown mostra **Minha Agenda**, **Pacientes**, **Meu Perfil** e **Painel Admin**.
  - [ ] **Dado** usuário não-Admin tentando acessar `/admin`, `/api/admin/...` ou server actions admin, **então** o acesso é negado/redirecionado.

#### `US-27` — Tabela de Usuários, Coluna `Role`, Vitrine e Cortesias
- **História:** Como administrador, quero filtrar usuários, ver/editar `Role` (`Admin`, `Psicólogo`, `Paciente`), conceder cortesias Pro/Ultra e gerenciar presença na Vitrine com validações consistentes.
- **Rota:** `/admin` (aba **Usuários**)
- **Perfil:** Admin
- **Critérios de Aceite:**
  - [ ] **Dado** a tabela de usuários, **então** a coluna **Role** aparece entre **Usuário** e **Plano**, e a coluna **CRP / Vitrine** exibe badges alinhados ou `—` centralizado.
  - [ ] **Dado** alteração de `Role` via modal (ex.: Paciente ↔ Psicólogo ↔ Admin), **então** aplica imediatamente as permissões da nova role.
  - [ ] **Dado** clique em **"Publicar na Vitrine"** para um psicólogo elegível (`VERIFIED` + plano Pro/Ultra + link ativo), **então** ele aparece imediatamente em `/psicologos`.
  - [ ] **Dado** clique em **"Publicar na Vitrine"** para conta Free sem link público (ex.: `psico.free@psiquia.test`), **então** o Admin recebe mensagem clara informando que é necessário plano Pro/Ultra e agenda online ativada antes de publicar (sem marcar `Na Vitrine` indevidamente).

#### `US-28` — Moderação de CRP e Identidade + Veredito da IA
- **História:** Como administrador, quero revisar a fila de CRPs pendentes (`SUBMITTED`), visualizar documento do CRP e RG/CNH, conferir o resultado da pré-análise por IA e aprovar ou recusar com motivo.
- **Rota:** `/admin` (aba **Moderação CRP**)
- **Perfil:** Admin
- **Critérios de Aceite:**
  - [ ] **Dado** `psico.pendente@psiquia.test` na aba **Pendentes**, **quando** abro os anexos de **CRP** e **Identidade**, **então** abrem de forma autenticada somente para Admins.
  - [ ] **Dado** pré-análise por IA executada, **então** o card mostra o selo correspondente (`IA: Compatível`, `IA: Divergência detectada`, `IA: Documento ilegível`, `IA: Erro na leitura` ou `IA: Não analisado`) com resumo objetivo.
  - [ ] **Dado** decisão **Aprovar (`VERIFIED`)**, **então** o psicólogo é desbloqueado imediatamente de `/crp-em-analise` para `/painel`.
  - [ ] **Dado** decisão **Recusar (`REJECTED`)** com motivo obrigatório (>= 5 caracteres), **então** o perfil vai para `/crp-em-analise?estado=rejeitado` e remove qualquer visibilidade pública na Vitrine.

#### `US-29` — Comissões, Exportação CSV e Saúde do Sistema
- **História:** Como administrador, quero acompanhar MRR/ARR/custos de IA, liquidar comissões, exportar CSV seguro e checar variáveis de ambiente.
- **Rota:** `/admin` (abas **Visão Geral** e **Comissões & Saúde**)
- **Perfil:** Admin
- **Critérios de Aceite:**
  - [ ] **Dado** atualização de status de lead, **então** os totais financeiros atualizam imediatamente.
  - [ ] **Dado** clique em **Exportar CSV** em Comissões, **então** células maliciosas (`=`, `+`, `-`, `@`) são neutralizadas com proteção anti-formula injection.
  - [ ] **Dado** checklist de ambiente (incluindo Upstash, Gemini, Stripe, Resend, Google), **então** exibe apenas status configurado/ausente sem vazar segredos.

---

### Épico 11 — Privacidade, PWA, SEO e Operação

#### `US-30` — Exportação Completa LGPD (`/api/export/account`)
- **História:** Como psicólogo(a), quero baixar backup completo dos meus dados em JSON ou CSV protegido contra formula injection.
- **Rotas:** `/perfil`, `/api/export/account?format=json|csv`
- **Perfil:** Psicólogo Verificado / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** exportação JSON ou CSV, **então** contém apenas registros do `userId` autenticado, respeita rate limit e escapa valores perigosos no CSV.

#### `US-31` — Segurança de Cache do PWA (`sw.js` v5) e Instalação Mobile
- **História:** Como usuário que pode acessar de computador compartilhado, quero que páginas clínicas autenticadas nunca fiquem em cache local após o logout e que o app possa ser instalado via PWA.
- **Rotas:** `/sw.js`, `/manifest.webmanifest`, `/offline`
- **Perfil:** Todos
- **Critérios de Aceite:**
  - [ ] **Dado** navegação autenticada (`/painel`, `/pacientes`, `/consultas`), **então** o Service Worker `psiquia-pwa-v5` usa estratégia **network-only** (caindo em `/offline` apenas se offline, sem salvar HTML clínico em CacheStorage).
  - [ ] **Dado** clique em **Sair** no menu do usuário, **então** envia `"psiquia:clear-caches"` ao Service Worker e limpa `caches` no navegador antes do logout.
  - [ ] **Dado** `manifest.webmanifest`, **então** `start_url` é `/` e permite instalação válida em Chrome/Safari mobile.

#### `US-32` — SEO Técnico (`robots.txt` e `sitemap.xml`) e Páginas Legais
- **História:** Como visitante ou buscador, quero consultar páginas legais e ter apenas páginas públicas indexáveis.
- **Rotas:** `/robots.txt`, `/sitemap.xml`, `/termos`, `/privacidade`, `/reembolso`, `/dpa`
- **Perfil:** Público
- **Critérios de Aceite:**
  - [ ] **Dado** `/robots.txt`, **então** permite `/` e `/psicologos` e bloqueia indexação de `/painel`, `/pacientes`, `/consultas`, `/fiscal`, `/integracoes`, `/divulgacao`, `/perfil`, `/admin`, `/validar`, `/ativar-psicologo` e `/api/`.
  - [ ] **Dado** `/sitemap.xml`, **então** lista páginas institucionais/legais, `/psicologos` e somente links `/agendar/[slug]` de profissionais com `directoryListed = true`, `bookingEnabled = true` e `crpVerificationStatus = "VERIFIED"`.
  - [ ] **Dado** páginas legais (`/termos`, `/privacidade`, `/reembolso`, `/dpa`), **então** renderizam sem erros em desktop/mobile e claro/escuro.

#### `US-33` — Modo Manutenção Exclusivo de Produção
- **História:** Como responsável pelo lançamento, quero colocar o domínio de Produção em `/manutencao` enquanto o ambiente QA (`develop`) continua 100% utilizável.
- **Rota:** `/manutencao` (via `MAINTENANCE_MODE=true` em Produção)
- **Perfil:** Operação / QA
- **Critérios de Aceite:**
  - [ ] **Dado** `MAINTENANCE_MODE=true` configurado apenas em `Production`, **então** o link de Produção responde a tela de manutenção (`noindex, nofollow`), enquanto `https://psiquia-app-git-develop-daniel-lorenzos-projects.vercel.app` funciona normalmente para testes de QA.

---

## 4. Smoke Test Obrigatório Pré-Release (Checklist Rápido QA)

Antes de aprovar o merge `develop` → `main`, validar obrigatoriamente:

- [ ] **Vitrine (`/psicologos`):** `Dra. Marina Pro QA` e `Dra. Clara Ultra QA` aparecem na listagem pública e filtros por modalidade/especialidade/busca funcionam.
- [ ] **Bloqueio de CRP pendente:** Login com `psico.pendente@psiquia.test` redireciona `/painel` para `/crp-em-analise` e `/agendar/dr-rafael-pendente-qa` não aceita agendamento.
- [ ] **Moderação CRP (`/admin`):** `psico.pendente@psiquia.test` aparece em **Pendentes** com botões **Ver CRP** e **Ver Identidade** funcionando.
- [ ] **Auth:** Login com e-mail/senha + Login com Google funcionando em `develop`.
- [ ] **Agenda (`/painel`):** Criar, editar, remarcar e excluir agendamento + `F5` mantendo horário exato em UTC-3; trava de 25 sessões no `psico.free@psiquia.test` (inclusive em séries).
- [ ] **Pacientes & CFP (`/pacientes`):** Cadastrar paciente com CPF, verificar preenchimento automático na agenda e emitir/baixar **Declaração de Comparecimento PDF** com CRP + CPF do profissional + CPF do paciente.
- [ ] **Link & Recibo (`/fiscal` / `/documentos/[token]`):** Abrir `/documentos/[token]` com 4 últimos dígitos do CPF, validar em `/validar/[code]` e baixar **Recibo PDF** com acentos/travessões corretos.
- [ ] **WhatsApp & IA:** Confirmar uso **apenas do primeiro nome** no WhatsApp/Pix e testar Copiloto IA na conta `psico.ultra@psiquia.test`.
- [ ] **Modo Discreto (`Alt+D`) & Taxa:** Conferir **Modo Discreto** no Header, **20%** no Pro vs **15%** no Ultra/Admin em `/divulgacao`.
- [ ] **Integrações (`/integracoes`):** Conferir conexão **Google Calendar & Meet** sem erro de OAuth state.

---

## 5. Modelo Padrão para Reporte de Bugs (QA → Engenharia)

Ao abrir um bug, informe:
- **ID da User Story:** (ex.: `US-03`, `US-20`)
- **Ambiente:** `develop` Preview (`psiquia-app-git-develop-...`) + Navegador / Dispositivo (Desktop ou Mobile)
- **Conta / Perfil testado:** (ex.: `psico.pendente@psiquia.test` / `psico.pro@psiquia.test` / `admin.qa@psiquia.test`)
- **Passos para reproduzir:** 1, 2, 3...
- **Resultado esperado vs. Resultado obtido**
- **Evidência:** Print, vídeo curto ou texto exato da mensagem de erro
