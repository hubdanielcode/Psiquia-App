# Documento Oficial de User Stories & Critérios de Aceite — QA

| Campo | Valor |
| :--- | :--- |
| **Produto** | Psiquia — Plataforma Clínica e Vitrine de Psicólogos Verificados |
| **Versão do Documento** | 1.0 |
| **Data** | 15/12/2026 |
| **Ambiente de Testes (QA)** | https://psiquia-app-git-develop-daniel-lorenzos-projects.vercel.app (Branch `develop` · Banco isolado `Psiquia-Dev`) |
| **Fuso Horário Oficial** | Brasília (`UTC-3`) — formato de data `DD/MM/AA` |
| **Moeda** | Real Brasileiro (`BRL` — `R$ 0,00`) |
| **Idioma da Interface** | Português do Brasil (`PT-BR`) |

---

## 1. Matriz de Perfis e Permissões

| Perfil / Plano | Acesso Principal | Limites / Recursos-chave |
| :--- | :--- | :--- |
| **Visitante (Não autenticado)** | `/`, `/psicologos`, `/agendar/[slug]`, `/documentos/[token]`, `/validar`, páginas legais | Navegação pública, busca na vitrine e validação de documentos |
| **Paciente** | `/consultas`, `/perfil`, `/psicologos`, `/agendar/[slug]` | Histórico de consultas, documentos recebidos, avaliação pós-sessão; **não** acessa `/painel`, `/pacientes`, `/fiscal`, `/integracoes`, `/divulgacao`, `/admin` |
| **Psicólogo Free** | `/painel`, `/pacientes`, `/perfil`, `/planos`, `/divulgacao` | Até **25 agendamentos**, cadastro de pacientes, agenda flexível, vitrine (comissão **20%** na 1ª consulta de novos leads) |
| **Psicólogo Pro** | Tudo do Free + `/fiscal`, Prontuário, Documentos CFP | Agendamentos ilimitados, séries recorrentes, link público `/agendar/[slug]`, Prontuário criptografado (AES-256-GCM), Documentos CFP nº 06/2019 (PDF + QR/SHA-256), Recibos PDF, CSV Receita Saúde, Pix Copia e Cola |
| **Psicólogo Ultra** | Tudo do Pro + `/integracoes`, Copiloto IA | Copiloto IA (texto + voz), lembretes automáticos WhatsApp Cloud API, sync bidirecional Google Calendar & Meet, comissão reduzida de **15%** na Vitrine |
| **Admin** | Tudo do Ultra + `/admin` (`Role = Admin` ou `ADMIN_EMAILS`) | Acesso completo à área profissional mesmo sem CRP (isolado por `userId`), moderação de CRP/Identidade, gestão de usuários/roles/cortesias e comissões |

---

## 2. Épicos e User Stories

---

### Épico 1 — Autenticação, Cadastro e Segurança de Conta

#### `US-01` — Cadastro de Paciente com E-mail e Senha
- **História:** Como visitante, quero criar uma conta de Paciente com nome, CPF, telefone, e-mail e senha, para agendar consultas e acompanhar meus atendimentos.
- **Rota:** `/entrar?modo=cadastro`
- **Perfil:** Visitante → Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** o formulário na aba "Criar conta" com tipo **Paciente** selecionado, **quando** preencho nome completo, CPF válido (Módulo 11), WhatsApp, e-mail válido e senha forte + confirmação, **então** a conta é criada e o sistema solicita confirmação de e-mail.
  - [ ] **Dado** um CPF inválido (ex.: `111.111.111-11`), **quando** tento enviar, **então** o formulário bloqueia e exibe mensagem clara em PT-BR.
  - [ ] **Dado** um e-mail não confirmado, **quando** tento fazer login, **então** o sistema bloqueia o acesso e exibe o botão **"Reenviar e-mail de confirmação"**.
  - [ ] **Dado** o link recebido por e-mail (`/verificar-email?token=...`), **quando** acesso o link válido, **então** o e-mail é confirmado e consigo fazer login normalmente.

#### `US-02` — Cadastro de Psicólogo com CRP e Documentos Obrigatórios
- **História:** Como psicólogo(a), quero me cadastrar informando meu CRP, CPF e anexando foto/PDF da Carteira do CRP e da Carteira de Identidade (RG/CNH), para liberar minha agenda profissional e passar pela verificação oficial.
- **Rota:** `/entrar?modo=cadastro`
- **Perfil:** Visitante → Psicólogo
- **Critérios de Aceite:**
  - [ ] **Dado** o tipo **Psicólogo** selecionado, **quando** tento enviar sem CRP válido ou sem os dois anexos (Carteira do CRP + RG/CNH), **então** o formulário impede o envio e indica o campo obrigatório.
  - [ ] **Dado** arquivos maiores que 2 MB ou fora dos formatos `JPG/PNG/WebP/PDF`, **quando** tento anexar, **então** o sistema rejeita com mensagem amigável.
  - [ ] **Dado** cadastro concluído com sucesso, **então** o perfil entra automaticamente na aba **Moderação CRP → Pendentes** do `/admin` com ambos os documentos disponíveis para revisão.

#### `US-03` — Login com Google e Ativação de Psicólogo
- **História:** Como usuário, quero entrar com minha conta Google e, se desejar, ativar meu perfil profissional depois, para acessar a plataforma com praticidade.
- **Rotas:** `/entrar`, `/ativar-psicologo`
- **Perfil:** Visitante / Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** o botão "Continuar com Google", **quando** autentico pelo OAuth, **então** sou redirecionado para `/painel` (se profissional/admin) ou `/consultas` (se paciente).
  - [ ] **Dado** um paciente logado que acessa `/ativar-psicologo`, **quando** envia CRP válido e documentos, **então** o perfil passa a ter acesso profissional.
  - [ ] **Dado** um usuário não autenticado tentando acessar `/painel`, `/pacientes`, `/fiscal`, `/integracoes` ou `/admin`, **então** é redirecionado para `/entrar`.

#### `US-04` — Recuperação de Senha
- **História:** Como usuário que esqueceu a senha, quero solicitar um link de redefinição por e-mail, para recuperar o acesso com segurança.
- **Rota:** `/recuperar-senha`
- **Perfil:** Visitante
- **Critérios de Aceite:**
  - [ ] **Dado** um e-mail informado (existente ou não), **quando** solicito redefinição, **então** o sistema retorna mensagem genérica (sem vazar se a conta existe) e envia o link válido por 1 hora para contas válidas.
  - [ ] **Dado** um token válido, **quando** defino nova senha e confirmo, **então** consigo entrar com a nova senha e o token não pode ser reutilizado.

---

### Épico 2 — Agenda Clínica e Agendamentos (`/painel`)

#### `US-05` — Criar, Editar, Remarcar e Excluir Agendamento
- **História:** Como psicólogo(a), quero criar, editar, remarcar e excluir sessões na minha agenda em horário de Brasília (UTC-3), para manter minha rotina organizada.
- **Rota:** `/painel`
- **Perfil:** Psicólogo Free / Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** que estou no `/painel`, **quando** clico em **Novo Agendamento** (ou em um horário livre da grade), preencho paciente, data (`DD/MM/AA`), horário, duração, valor (R$) e observações e salvo, **então** a sessão aparece imediatamente na grade semanal e na visualização em tabela.
  - [ ] **Dado** que recarrego a página (`F5`), **então** o agendamento persiste exatamente na mesma data e hora (UTC-3), sem deslocamento de fuso.
  - [ ] **Dado** um agendamento existente, **quando** altero data/horário, marco como **Pago** ou excluo, **então** os KPIs financeiros e a grade atualizam corretamente.
  - [ ] **Dado** um horário já ocupado ou bloqueado, **quando** tento agendar no mesmo horário, **então** o sistema bloqueia o conflito.

#### `US-06` — Configuração de Expediente, Durações e Bloqueios
- **História:** Como psicólogo(a), quero personalizar meu horário de atendimento (`06:00`–`22:00`), duração padrão (`30`/`45`/`50`/`60` min), dias ativos e bloqueios (ex.: almoço semanal ou feriado), para que a grade e o link público respeitem minha disponibilidade real.
- **Rota:** `/painel` (modal **Horários**)
- **Perfil:** Psicólogo Free / Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** que configuro expediente `09:00`–`18:00`, duração `50 min` e desativo domingo, **quando** salvo, **então** a grade semanal e o `/agendar/[slug]` refletem imediatamente esses horários.
  - [ ] **Dado** um bloqueio recorrente (ex.: segunda a sexta `12:00`–`13:00` "Almoço") ou de data específica (feriado), **então** esses horários aparecem bloqueados na grade e não podem ser reservados.

#### `US-07` — Séries Recorrentes de Agendamentos
- **História:** Como psicólogo(a) Pro/Ultra, quero agendar sessões recorrentes (semanal, quinzenal ou mensal), para não precisar lançar cada sessão manualmente.
- **Rota:** `/painel`
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** um usuário Pro/Ultra criando agendamento com recorrência semanal de 4 ocorrências, **quando** salvo, **então** todas as 4 sessões são criadas nas datas corretas (UTC-3).
  - [ ] **Dado** um usuário Free, **quando** tenta usar recorrência, **então** o recurso exibe bloqueio/convite de upgrade para Pro.

#### `US-08` — Limite de 25 Agendamentos no Plano Gratuito
- **História:** Como psicólogo(a) no plano Gratuito, quero visualizar meu consumo de agendamentos e ser orientado ao atingir o limite, para decidir quando fazer upgrade.
- **Rotas:** `/painel`, `/planos`
- **Perfil:** Psicólogo Free
- **Critérios de Aceite:**
  - [ ] **Dado** uma conta Free com 25 agendamentos cadastrados, **quando** tento criar o 26º agendamento, **então** o sistema bloqueia a criação e direciona para `/planos`.

#### `US-09` — Modo Discreto (`Alt+D`) e Tema Claro/Escuro
- **História:** Como psicólogo(a) ou Admin, quero ativar o Modo Discreto com 1 clique ou pelo atalho `Alt+D`, para ocultar nomes de pacientes e valores em R$ ao compartilhar tela ou atender próximo a outras pessoas.
- **Rotas:** `/painel`, `/pacientes`, `/fiscal`, `/divulgacao`, `/integracoes`, `/perfil`
- **Perfil:** Psicólogo Free / Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** que estou logado como Psicólogo ou Admin, **então** o botão **Modo Discreto** aparece visível no cabeçalho.
  - [ ] **Dado** que clico em **Modo Discreto** ou pressiono `Alt+D`, **então** nomes de pacientes, CPFs, chaves Pix, valores em R$ e dados sensíveis ficam borrados em todas as telas; ao pressionar novamente, voltam ao normal.
  - [ ] **Dado** o botão de alternância de tema (Lua/Sol), **então** a interface alterna entre modo claro e escuro preservando contraste e legibilidade.

---

### Épico 3 — Pacientes, Pacotes, Prontuário e Documentos CFP (`/pacientes`)

#### `US-10` — Cadastro de Pacientes, Pacotes e Histórico
- **História:** Como psicólogo(a), quero cadastrar pacientes com CPF, WhatsApp, e-mail, valor padrão de sessão e pacotes de sessões, para preencher agendamentos automaticamente e controlar créditos.
- **Rota:** `/pacientes`
- **Perfil:** Psicólogo Free / Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** um novo paciente com CPF válido, WhatsApp e valor padrão `R$ 200,00`, **quando** salvo e crio um agendamento selecionando esse paciente, **então** telefone e valor são preenchidos automaticamente.
  - [ ] **Dado** um paciente com pacote de 4 créditos, **quando** registro/vinculo sessões, **então** o histórico cronológico lista todas as sessões e o saldo de créditos é exibido corretamente.
  - [ ] **Dado** o painel lateral de Sessões/Prontuário/Documentos, **quando** arrasto a borda esquerda no desktop, **então** o painel redimensiona horizontalmente sem quebrar o layout.
  - [ ] **Dado** o botão de WhatsApp rápido na ficha do paciente, **quando** clico, **então** abre o `wa.me` com saudação usando **apenas o primeiro nome** do paciente.

#### `US-11` — Prontuário Simplificado Criptografado (AES-256-GCM)
- **História:** Como psicólogo(a) Pro/Ultra, quero registrar evoluções clínicas criptografadas por paciente, para manter o prontuário seguro conforme normas do CFP e LGPD.
- **Rota:** `/pacientes` (aba **Prontuário**)
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** um usuário Pro/Ultra, **quando** crio, edito ou excluo uma nota clínica, **então** ela é salva criptografada no banco (`encryptedContent`, `iv`, `authTag`) e exibida descriptografada apenas para o profissional dono da conta.
  - [ ] **Dado** um outro profissional ou Admin diferente, **então** nunca consegue ler notas clínicas de outra conta (isolamento estrito por `userId`).

#### `US-12` — Emissão de Documentos Psicológicos (CFP nº 06/2019) e Validação Obrigatória
- **História:** Como psicólogo(a) Pro/Ultra, quero emitir Declaração de Comparecimento, Atestado, Encaminhamento e Laudo Psicológico em PDF com QR Code e hash SHA-256, garantindo que contenham meu CRP, meu CPF e o CPF do paciente.
- **Rotas:** `/pacientes` (aba **Documentos**), `/api/documents/[documentId]/pdf`
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** que falta CRP/Registro Profissional ou CPF do profissional, **quando** tento emitir um documento, **então** o sistema bloqueia e orienta preencher em **Meu Perfil → Recibos e Agenda Online**.
  - [ ] **Dado** que falta CPF do paciente (nem em `Pacientes` nem na conta do usuário), **quando** tento emitir, **então** o sistema bloqueia e orienta cadastrar na aba **Pacientes**.
  - [ ] **Dado** CRP e CPFs preenchidos, **quando** emito e baixo o PDF, **então** o PDF exibe: cabeçalho CFP nº 06/2019, CRP e CPF do profissional no topo e no bloco de assinatura, CPF do paciente na identificação, QR Code e código `DOC-XXXXXXXX` + hash SHA-256.
  - [ ] **Dado** uma conta **Admin** com CRP e CPFs preenchidos, **quando** baixa o PDF, **então** o download funciona sem erro `403`.

#### `US-13` — Compartilhamento Seguro e Validação Pública de Autenticidade
- **História:** Como paciente ou instituição (escola/empresa), quero acessar um documento via link seguro com os 4 últimos dígitos do CPF e validar sua autenticidade pelo QR Code ou código `DOC-XXXXXXXX`, para garantir que o PDF não foi adulterado.
- **Rotas:** `/documentos/[token]`, `/validar`, `/validar/[code]`
- **Perfil:** Público / Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** um link `/documentos/[token]` ativo, **quando** informo os 4 últimos dígitos corretos do CPF do paciente, **então** o documento é liberado para visualização/download.
  - [ ] **Dado** 4 dígitos incorretos, **então** o acesso é negado (e sofre rate limit após tentativas excessivas).
  - [ ] **Dado** a página `/validar/[code]`, **quando** informo o código `DOC-XXXXXXXX`, **então** exibe status (`Válido` ou `Revogado`), profissional emissor, CRP e data, **sem expor nome ou CPF do paciente**.
  - [ ] **Dado** o upload do PDF original na verificação de integridade, **então** o hash SHA-256 confirma 100% de autenticidade; qualquer byte alterado no PDF acusa divergência.
  - [ ] **Dado** um documento revogado pelo profissional, **então** `/documentos/[token]` bloqueia o acesso e `/validar/[code]` mostra status **Revogado**.

---

### Épico 4 — Assistente Virtual, Copiloto IA e Cobranças WhatsApp/Pix

#### `US-14` — Lembretes, Reagendamento e Cobrança Pix via WhatsApp (1º Nome)
- **História:** Como psicólogo(a), quero enviar confirmações, reagendamentos e cobranças com Pix Copia e Cola em 1 clique pelo WhatsApp usando apenas o primeiro nome do paciente, para tornar a comunicação mais pessoal e reduzir faltas.
- **Rota:** `/painel` (drawer **Assistente Virtual**)
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** um paciente chamado `"Maria Clara Silva"`, **quando** gero mensagem de confirmação, reagendamento ou cobrança, **então** o texto começa com `"Olá Maria, tudo bem?"` (sem sobrenome).
  - [ ] **Dado** uma chave Pix configurada em **Meu Perfil → Recibos e Agenda Online**, **quando** gero cobrança de sessão com valor, **então** a mensagem inclui a chave Pix e o código EMVCo **Pix Copia e Cola** válido.
  - [ ] **Dado** o modo **Linguagem Neutra CFP** ativado, **então** as mensagens usam `"compromisso"` em vez de `"sessão"` / `"terapia"`.

#### `US-15` — Copiloto IA (Texto e Comando de Voz)
- **História:** Como psicólogo(a) Ultra, quero conversar por texto ou gravar áudio com o Copiloto IA para consultar minha agenda, agendar/remarcar/marcar pagamento e redigir mensagens de WhatsApp, economizando tempo entre sessões.
- **Rota:** `/painel` (drawer **Assistente Virtual → Copiloto IA**)
- **Perfil:** Psicólogo Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** um comando como `"Agende Maria amanhã às 15h"`, **quando** envio por texto ou áudio, **então** o Copiloto retorna uma `proposedAction` com botão **Confirmar** (nunca altera a agenda sem confirmação explícita).
  - [ ] **Dado** um pedido em horário bloqueado, ocupado ou dia fechado, **então** o Copiloto recusa a ação e sugere horários livres reais.
  - [ ] **Dado** um pedido de rascunho de WhatsApp (`whatsappDraft`), **então** o texto usa apenas o primeiro nome do paciente e respeita o Modo Neutro CFP quando ativo.
  - [ ] **Dado** um usuário Free ou Pro (não Ultra), **então** o Copiloto IA exibe bloqueio de upgrade para Ultra.

---

### Épico 5 — Recibos PDF, Receita Saúde e Link Público (`/fiscal` e `/agendar/[slug]`)

#### `US-16` — Configuração de Agenda Online, Dados Profissionais e Chave Pix
- **História:** Como psicólogo(a) Pro/Ultra, quero configurar meu link público `/agendar/[slug]`, meus dados de CRP/CPF e minha chave Pix em **Meu Perfil → Recibos e Agenda Online**, para receber autoagendamentos e emitir recibos corretos.
- **Rota:** `/fiscal` (acessível via **Meu Perfil → Recibos e Agenda Online**)
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** que salvo slug, CRP, CPF profissional e chave Pix, **quando** recarrego a página, **então** os dados persistem e o link `/agendar/[slug]` fica ativo.
  - [ ] **Dado** um slug já utilizado por outro profissional, **então** o sistema impede duplicidade e solicita outro slug.

#### `US-17` — Emissão de Recibo em PDF e Exportação CSV Receita Saúde
- **História:** Como psicólogo(a) Pro/Ultra, quero baixar recibos em PDF de sessões pagas e exportar o CSV mensal para o Receita Saúde, para cumprir minhas obrigações fiscais.
- **Rotas:** `/fiscal`, `/api/receipts/[appointmentId]`
- **Perfil:** Psicólogo Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** uma sessão marcada como **Paga** e com valor > `R$ 0,00`, **quando** clico em baixar Recibo PDF, **então** o arquivo PDF é baixado contendo nome/CRP/CPF do profissional, nome/CPF do paciente, data, duração e valor por extenso.
  - [ ] **Dado** o botão de exportar CSV Receita Saúde, **então** baixa arquivo UTF-8 com BOM, separador `;` e células protegidas contra CSV formula injection (`=`, `+`, `-`, `@`).

#### `US-18` — Autoagendamento Público (`/agendar/[slug]`)
- **História:** Como paciente, quero acessar o link público do meu psicólogo, escolher um horário livre e confirmar meu agendamento com nome, CPF e WhatsApp, sem precisar trocar várias mensagens.
- **Rota:** `/agendar/[slug]`
- **Perfil:** Visitante / Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** um link `/agendar/[slug]` ativo, **então** são exibidos apenas dias abertos e horários livres (excluindo ocupados e bloqueios) em UTC-3.
  - [ ] **Dado** preenchimento de nome, CPF válido (obrigatório) e WhatsApp válido, **quando** confirmo o agendamento, **então** a sessão aparece imediatamente no `/painel` do profissional e o horário deixa de ficar disponível.
  - [ ] **Dado** CPF vazio ou inválido, **então** o envio é bloqueado com mensagem clara.

---

### Épico 6 — Vitrine Pública, Divulgação e Marketplace (`/psicologos` e `/divulgacao`)

#### `US-19` — Busca e Filtros na Vitrine Pública de Psicólogos
- **História:** Como paciente, quero buscar psicólogos verificados filtrando por modalidade (online/presencial), estado (UF), cidade e especialidade, para encontrar um profissional adequado.
- **Rota:** `/psicologos`
- **Perfil:** Visitante / Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** a Vitrine pública, **então** são listados apenas profissionais reais do banco com `directoryListed = true` e perfil apto (nunca perfis fictícios com links quebrados).
  - [ ] **Dado** filtros por UF, cidade (insensível a acentos), modalidade ou especialidade, **então** a listagem filtra corretamente.

#### `US-20` — Gestão da Vitrine, Comissão Dinâmica (20% vs 15% Ultra) e Stripe Connect
- **História:** Como psicólogo(a), quero ativar minha presença na Vitrine, configurar especialidades/abordagem/valor e visualizar minha taxa de indicação correta conforme meu plano, para atrair novos pacientes.
- **Rota:** `/divulgacao`
- **Perfil:** Psicólogo Free / Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** um psicólogo no plano **Free** ou **Pro**, **então** o texto da indicação exibe **20% só na 1ª consulta**.
  - [ ] **Dado** um psicólogo no plano **Ultra** ou conta **Admin**, **então** o texto e o cálculo de indicação exibem automaticamente **15% só na 1ª consulta**.
  - [ ] **Dado** pacientes próprios vindos do link pessoal do psicólogo (fora da Vitrine), **então** a taxa é **zero**.

---

### Épico 7 — Portal do Paciente (`/consultas`)

#### `US-21` — Acompanhamento de Consultas, Documentos e Avaliações
- **História:** Como paciente autenticado, quero visualizar minhas consultas futuras e passadas, baixar documentos emitidos para mim e avaliar sessões concluídas, para centralizar meu acompanhamento.
- **Rota:** `/consultas`
- **Perfil:** Paciente
- **Critérios de Aceite:**
  - [ ] **Dado** um paciente logado em `/consultas`, **então** visualiza suas próprias consultas e documentos com status `SENT` (nunca dados de outros pacientes).
  - [ ] **Dado** uma sessão já encerrada, **quando** envio uma avaliação (nota `0` a `5` + comentário opcional), **então** a avaliação é salva e contabilizada na média do profissional.
  - [ ] **Dado** uma sessão futura ou em andamento, **então** o botão de avaliar permanece bloqueado até o término da sessão.

---

### Épico 8 — Planos, Assinaturas e Cobrança (`/planos`)

#### `US-22` — Upgrade para Pro / Ultra e Portal de Cobrança Stripe
- **História:** Como psicólogo(a), quero comparar os planos Gratuito, Pro e Ultra, assinar mensal ou anualmente via Stripe Checkout e gerenciar minha assinatura no Portal do Cliente.
- **Rota:** `/planos`
- **Perfil:** Psicólogo Free / Pro / Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** a tela `/planos`, **então** exibe claramente o plano atual, o medidor de uso (no Free) e os valores mensais/anuais do Pro e Ultra.
  - [ ] **Dado** clique em assinar Pro ou Ultra (Stripe Test Mode no QA), **quando** concluo o pagamento no Checkout e o webhook `/api/stripe/webhook` é processado, **então** o plano é ativado automaticamente e os recursos são liberados sem precisar relogar.
  - [ ] **Dado** um assinante Stripe ativo, **quando** clico em **Gerenciar assinatura**, **então** sou redirecionado para o Stripe Customer Billing Portal.

---

### Épico 9 — Integrações Ultra (`/integracoes`)

#### `US-23` — Sincronização Bidirecional Google Calendar & Google Meet
- **História:** Como psicólogo(a) Ultra, quero conectar minha conta Google Calendar para sincronizar minha agenda nos dois sentidos e gerar links do Google Meet automaticamente em sessões online.
- **Rota:** `/integracoes`
- **Perfil:** Psicólogo Ultra / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** um usuário Ultra/Admin, **quando** clico em conectar Google Calendar e autorizo o OAuth, **então** os tokens são salvos criptografados (AES-256-GCM) e o status muda para Conectado.
  - [ ] **Dado** a opção de Meet automático ativa, **quando** crio um agendamento, **então** o evento é criado no Google Calendar com link do Google Meet anexado.
  - [ ] **Dado** um usuário Free/Pro, **então** a integração exibe bloqueio de plano Ultra.

#### `US-24` — Lembretes Automáticos WhatsApp Cloud API e Confirmação via Webhook
- **História:** Como psicólogo(a) Ultra, quero ativar lembretes automáticos via WhatsApp Cloud API (`12h`/`24h`/`48h` antes) e receber respostas (`1 - Confirmar`, `2 - Cancelar`, `3 - Reagendar`), para atualizar o status da agenda automaticamente.
- **Rotas:** `/integracoes`, `/api/cron/whatsapp-reminders`, `/api/webhooks/whatsapp`
- **Perfil:** Psicólogo Ultra / Admin / Sistema
- **Critérios de Aceite:**
  - [ ] **Dado** lembretes ativados, **quando** o job `/api/cron/whatsapp-reminders` roda com `Authorization: Bearer <CRON_SECRET>`, **então** dispara lembretes usando apenas o primeiro nome do paciente e grava log em `whatsapp_reminder_logs`.
  - [ ] **Dado** uma requisição sem `CRON_SECRET` válido ou webhook sem assinatura `HMAC-SHA256` válida, **então** a API retorna `401`/`403` (fail-closed).
  - [ ] **Dado** resposta `"1"`, `"2"` ou `"3"` do paciente no webhook, **então** `confirmationStatus` atualiza automaticamente para `CONFIRMED`, `CANCELLED` ou `RESCHEDULE_REQUESTED`.

---

### Épico 10 — Painel Administrativo (`/admin`)

#### `US-25` — Controle de Acesso e Navegação da Interface Admin
- **História:** Como administrador (via `Role = Admin` ou `ADMIN_EMAILS`), quero acessar tanto o `/admin` quanto **Minha Agenda**, **Pacientes** e **Modo Discreto** pelo topo/dropdown, para operar a plataforma e testar recursos completos sem precisar cadastrar CRP.
- **Rotas:** `/admin`, Header global
- **Perfil:** Admin (`Role = Admin` ou `ADMIN_EMAILS`)
- **Critérios de Aceite:**
  - [ ] **Dado** login com conta que tenha `Role = Admin` ou e-mail em `ADMIN_EMAILS`, **então** o cabeçalho exibe **Modo Discreto**, botão **Abrir Agenda** / **Assistente** e o dropdown exibe **Minha Agenda**, **Pacientes**, **Meu Perfil** e **Painel Admin** (com acesso total a `/admin`).
  - [ ] **Dado** um usuário comum (Paciente ou Psicólogo) tentando acessar `/admin`, **então** o acesso é negado/redirecionado.

#### `US-26` — Tabela de Usuários, Coluna `Role` e Concessão de Cortesias
- **História:** Como administrador, quero filtrar usuários, visualizar sua `Role` (`Admin`, `Psicólogo`, `Paciente`) em coluna dedicada, alterar perfis, conceder/revogar cortesias Pro ou Ultra e revogar sessões ativas.
- **Rota:** `/admin` (aba **Usuários & Assinaturas**)
- **Perfil:** Admin
- **Critérios de Aceite:**
  - [ ] **Dado** a tabela de usuários, **então** a coluna **Role** aparece entre **Usuário** e **Plano**, exibindo `Admin`, `Psicólogo` ou `Paciente`, e na coluna **CRP / Vitrine** o traço `—` (para Admin/Paciente) aparece centralizado.
  - [ ] **Dado** clique no selo da coluna **Role**, **quando** altero o perfil (ex.: Paciente ↔ Psicólogo ↔ Admin) e salvo, **então** a alteração persiste e aplica as regras do novo perfil.
  - [ ] **Dado** clique em **Conceder Plano** / **Gerenciar Plano**, **quando** concedo cortesia Pro ou Ultra (30/90/365 dias) ou revogo, **então** o selo e o acesso do usuário atualizam imediatamente.

#### `US-27` — Moderação de CRP e Carteira de Identidade
- **História:** Como administrador, quero revisar os CRPs pendentes visualizando os anexos de CRP e RG/CNH e aprovar ou recusar após checagem no CFP, para garantir que apenas psicólogos legítimos entrem na Vitrine.
- **Rota:** `/admin` (aba **Moderação CRP**)
- **Perfil:** Admin
- **Critérios de Aceite:**
  - [ ] **Dado** um psicólogo com CRP submetido, **quando** clico em **Ver CRP** e **Ver Identidade**, **então** os documentos abrem de forma autenticada (bloqueados para não-admins).
  - [ ] **Dado** aprovação (`VERIFIED`), **então** o status muda para verificado e o psicólogo fica apto a publicar na Vitrine.
  - [ ] **Dado** recusa (`REJECTED`) com motivo, **então** o motivo é exibido ao psicólogo para reenvio.

#### `US-28` — Liquidação de Comissões e Saúde do Sistema
- **História:** Como administrador, quero acompanhar KPIs financeiros (MRR, ARR, custo de IA), liquidar comissões de leads da Vitrine, exportar CSV e verificar o status de variáveis/erros de integração.
- **Rota:** `/admin` (abas **Visão Geral** e **Comissões & Saúde**)
- **Perfil:** Admin
- **Critérios de Aceite:**
  - [ ] **Dado** um lead na aba Comissões, **quando** altero o status (ex.: Pendente → Pago), **então** os totalizadores atualizam imediatamente.
  - [ ] **Dado** o checklist de variáveis de ambiente, **então** exibe apenas status booleano (verde/amarelo) sem expor nenhum segredo.

---

### Épico 11 — Privacidade, Backup LGPD e PWA

#### `US-29` — Exportação Completa de Dados da Conta (Portabilidade LGPD)
- **História:** Como psicólogo(a), quero exportar todos os meus dados (pacientes, agendamentos, configurações) em JSON ou CSV com 1 clique, para ter backup e cumprir a LGPD.
- **Rotas:** `/perfil`, `/api/export/account?format=json|csv`
- **Perfil:** Psicólogo / Admin
- **Critérios de Aceite:**
  - [ ] **Dado** clique em exportar JSON ou CSV, **então** o download contém apenas registros pertencentes ao `userId` autenticado e respeita rate limit.

#### `US-30` — Páginas Legais e PWA Instalável
- **História:** Como usuário, quero consultar Termos de Uso, Política de Privacidade, Reembolso e DPA, além de poder instalar o Psiquia como aplicativo no celular.
- **Rotas:** `/termos`, `/privacidade`, `/reembolso`, `/dpa`, `/manifest.webmanifest`, `/offline`
- **Perfil:** Público
- **Critérios de Aceite:**
  - [ ] **Dado** acesso a cada página legal, **então** todas renderizam corretamente em desktop e mobile, em modo claro e escuro.
  - [ ] **Dado** acesso via Chrome/Safari mobile, **então** o `manifest.webmanifest` é válido e oferece instalação como PWA.

---

## 3. Smoke Test Obrigatório Pré-Release (Checklist Rápido QA)

Antes de aprovar o merge `develop` → `main`, validar obrigatoriamente:

- [ ] Login com e-mail/senha + Login com Google funcionando.
- [ ] Criar, editar, remarcar e excluir agendamento em `/painel` + recarregar (`F5`) e confirmar data/hora UTC-3.
- [ ] Cadastrar paciente com CPF e agendar com preenchimento automático.
- [ ] Emitir e baixar **Declaração de Comparecimento PDF** verificando CRP, CPF do profissional, CPF do paciente e assinatura no rodapé.
- [ ] Abrir `/documentos/[token]` com os 4 últimos dígitos do CPF + validar código em `/validar/[code]`.
- [ ] Baixar **Recibo PDF** de sessão paga em `/fiscal` (Meu Perfil → Recibos e Agenda Online).
- [ ] Testar mensagem WhatsApp (confirmação e cobrança Pix) confirmando uso **apenas do primeiro nome**.
- [ ] Verificar **Modo Discreto (`Alt+D`)** no Header (Psicólogo e Admin).
- [ ] Verificar `/divulgacao`: **20%** para Free/Pro e **15%** para Ultra/Admin.
- [ ] Verificar `/admin`: coluna **Role**, traço centralizado em **CRP / Vitrine**, moderação de CRP e concessão de cortesia.

---

## 4. Modelo Padrão para Reporte de Bugs (QA → Engenharia)

Ao abrir um bug, informe:
- **ID da User Story:** (ex.: `US-12`)
- **Ambiente:** (`develop` Preview / Local) + Navegador / Dispositivo (Desktop ou Mobile)
- **Perfil / Plano testado:** (ex.: Psicólogo Pro / Admin / Paciente)
- **Passos para reproduzir:** 1, 2, 3...
- **Resultado esperado vs. Resultado obtido**
- **Evidência:** Print ou vídeo curto + mensagem de erro (se houver)
