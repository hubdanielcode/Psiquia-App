# Plano de Implementação — Sugestões da Conversa com Psicólogos

Baseado no feedback real da conversa no WhatsApp com **Cassiano Sacramento** e **Maiana Andrade**, este plano organiza tudo o que surgiu em **5 frentes priorizadas** — da correção urgente de login no celular até a maior oportunidade de negócio validada por eles: **captação de pacientes com modelo de comissão por resultado (`%`) integrada à agenda**.

---

## Resumo dos Insights da Conversa

| Origem na conversa                                                                                                                                                                        | Dor / Sugestão                                                                                                                                                                                 | Oportunidade no App                                                                                                                                                               |
| :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Maiana:** _"Meu celular não quis fazer login"_                                                                                                                                          | Bloqueio no login mobile (muito provável WebView interno do WhatsApp bloqueando Google OAuth `403: disallowed_useragent`, ou ajuste de sessão/UI mobile).                                      | **P0:** Detectar WebView na `/auth` com aviso para abrir no navegador + fallback destacado para E-mail/Senha e revisão do fluxo mobile.                                           |
| **Você:** _"O nome já está em uso... até eu trocar tudo, não pode sair pro mercado"_                                                                                                      | Risco jurídico de agenda impedindo divulgação e monetização.                                                                                                                                   | **P1:** Centralizar identidade da agenda em `src/lib/brand.ts` para permitir rebrand completo em minutos.                                                                         |
| **Cassiano & Maiana:** _"A gente merece o plus vitalício"_ / _"Garotos propaganda"_                                                                                                       | Ativação manual de plano pago para beta testers e embaixadores sem depender do Stripe.                                                                                                         | **P1:** Suporte nativo a `LIFETIME_GRANT` / códigos de convite Pro no modelo `Subscription`.                                                                                      |
| **Cassiano & Maiana:** _"Você assumir a parte do marketing... pegaria uma %"_, _"Perdi 3 mil em agência sem retorno"_, _"Só pego paciente no boca a boca"_, _"Já pega bastante formados"_ | **Maior dor validada:** psicólogos (especialmente recém-formados) não querem pagar mensalidade cara de agência sem garantia; **pagariam uma `%` por paciente novo vinculado pela plataforma**. | **P2 (Core Growth):** Diretório Público de Psicólogos (`/psicologos`) + Atribuição de Leads com Comissão por Resultado + Ferramentas de Divulgação/IA (dentro das regras do CFP). |
| **Você:** _"Criar um APK... download pra mobile e windows/mac"_                                                                                                                           | Distribuição como aplicativo instalável.                                                                                                                                                       | **P3:** Aproveitar a base PWA já pronta para instalação nativa (Windows/Mac/iOS/Android) + empacotamento Android APK/AAB via **TWA (Bubblewrap)**.                                |

---

## Fase 0 — Correção Urgente de Login Mobile (P0)

Antes de mandar o link para mais psicólogos (como sua psicóloga ou amigos do grupo), precisamos garantir que ninguém trave ao abrir o link pelo WhatsApp.

### O que implementar

1. **Detecção de navegador interno (WebView) em `/auth`:**
   - Criar helper client-side (`isInAppBrowser()`) que detecta User-Agents do WhatsApp, Instagram, Facebook e TikTok.
   - Quando detectado, exibir um banner claro no topo de `/auth`: _"Você abriu pelo WhatsApp. Para entrar com o Google, toque nos 3 pontinhos e escolha 'Abrir no navegador' — ou entre com e-mail e senha abaixo."_ + botão de **Copiar link**.
2. **Auditoria de OAuth e Cookies no Mobile:**
   - Validar em `src/auth.config.ts` e nas variáveis de produção da Vercel (`AUTH_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST=true` e URI de callback no Google Cloud Console).
   - Garantir que erros do Auth.js (`?error=OAuthAccountNotLinked`, `AccessDenied`, `Configuration`) exibam mensagens amigáveis em PT-BR no formulário de login em vez de falhas silenciosas.

---

## Fase 1 — Preparação para Lançamento & Beta Testers (P1)

Desbloqueia o lançamento comercial (rebrand rápido) e a entrega do **Pro Vitalício** para Maiana, Cassiano e próximos testadores.

### 1.1 Centralização de agenda (`src/lib/brand.ts`)

- Criar `src/lib/brand.ts` contendo `APP_NAME`, `APP_PRO_NAME`, `APP_DOMAIN`, `SUPPORT_EMAIL`, `LEGAL_ENTITY`, `DEFAULT_DESCRIPTION`.
- Substituir strings fixas de `"psiquia"` nos componentes de UI, metadados SEO, recibos PDF, e-mails do Resend, `manifest.webmanifest` e páginas legais (`/termos`, `/privacidade`, `/reembolso`, `/dpa`).
- **Resultado:** quando você definir o novo nome disponível no INPI, a troca inteira leva poucos minutos sem risco de esquecer o nome antigo em algum recibo ou e-mail.

### 1.2 Plano Pro Vitalício & Códigos de Convite (`Subscription`)

- Estender `Subscription` em `prisma/schema.prisma` (ou usar `interval: "lifetime"` + campo `grantSource: "STRIPE" | "LIFETIME_BETA" | "INVITE_CODE"`).
- Atualizar `src/lib/billing.ts` para reconhecer `LIFETIME_BETA` como `isPro: true` sem exibir botão de cancelamento do Stripe e mostrando selo **"Pro Vitalício (Embaixador)"** em `/billing`.
- Adicionar um script CLI simples (ou tabela `PromoCode` resgatável em `/billing`) para você ativar o Pro Vitalício pelo e-mail do usuário em 1 comando.

---

## Fase 2 — Motor de Captação de Pacientes & "Marketing por %" (P2 — Principal Diferencial)

> [!IMPORTANT]
> **Atenção às regras do CFP (Conselho Federal de Psicologia):** o Código de Ética proíbe publicidade sensacionalista, promessa de cura, leilão de preços ou autopromoção antiética. O modelo abaixo foi desenhado para ser **100% compatível com o CFP** (exibição obrigatória do CRP, perfil informativo/educativo e comissão tratada como taxa de intermediação/tecnologia da plataforma).

A arquitetura atual já tem **metade do caminho pronto**: `ClinicScheduleConfig` (com CRP, valor da sessão e descrição), `/agendar/[slug]` (agendamento público em UTC-3) e integração com Stripe. Vamos evoluir isso em **3 etapas enxutas**:

```mermaid
flowchart LR
    A["Paciente busca ajuda<br/>(Google / Instagram / Rádio)"] --> B["Diretório Público<br/>/psicologos"]
    B --> C["Perfil + Agenda Pública<br/>/agendar/slug?src=marketplace"]
    C --> D["Agendamento criado<br/>source = MARKETPLACE"]
    D --> E["Sessão realizada e paga"]
    E --> F["Comissão % registrada<br/>(zero custo fixo ao psi)"]
```

### Etapa 2A — Diretório Público de Psicólogos (`/psicologos`)

Permite que o aplicativo **vincule novos pacientes aos profissionais** usando a própria agenda que você já construiu.

- **Schema (`prisma/schema.prisma`):** adicionar campos opcionais em `ClinicScheduleConfig`:
  - `directoryListed: Boolean @default(false)` (opt-in do profissional)
  - `commissionOptIn: Boolean @default(false)` (aceite do modelo de `%` por paciente captado)
  - `specialties: String[]` (ex.: Ansiedade, Depressão, TDAH, Casal, Luto, Carreira)
  - `approach: String?` (ex.: TCC, Psicanálise, Gestalt, Sistêmica)
  - `modality: String @default("ONLINE")` (`ONLINE` | `PRESENCIAL` | `AMBOS`)
  - `city: String?`, `state: String?` (ex.: Ipirá - BA, Salvador - BA)
  - `avatarUrl: String?`
  - `acceptingNewPatients: Boolean @default(true)`
- **Nova página pública `/psicologos`:**
  - Busca e filtros por **Especialidade**, **Abordagem**, **Modalidade (Online/Presencial)**, **Cidade/UF** e **Faixa de valor**.
  - Exibe nome, foto, **CRP validado**, especialidades, valor da sessão e próximo horário livre — clicando em _"Agendar sessão"_, vai direto para `/agendar/[slug]?src=marketplace`.
- **SEO Local Automático:**
  - `generateMetadata` dinâmico + JSON-LD (`Person` / `MedicalBusiness`) em cada perfil público para ranquear no Google (ex.: _"psicólogo online ansiedade"_, _"psicólogo em Ipirá"_).

### Etapa 2B — Atribuição de Leads & Modelo de Comissão (`%` só se der resultado)

Resolve diretamente o trauma do Cassiano (_"perdi 3 mil em agência e não voltou nada"_): o psicólogo **não paga nada adiantado** — paga apenas uma `%` sobre a **primeira sessão confirmada/paga** de um paciente novo trazido pela plataforma (ou taxa por lead qualificado).

- **Schema (`prisma/schema.prisma`):**
  - Adicionar `acquisitionSource: String @default("MANUAL")` (`MANUAL` | `DIRECT_LINK` | `MARKETPLACE` | `REFERRAL`) em `Patient` e `Appointment`.
  - Criar modelo `AcquisitionLead`:
    - `id`, `userId` (profissional), `patientId`, `appointmentId`
    - `source` (`MARKETPLACE` | `PAID_CAMPAIGN` | `REFERRAL`)
    - `sessionPriceCents`, `commissionPercent` (ex.: `20` ou `25`% na 1ª sessão), `commissionCents`
    - `status`: `BOOKED` → `COMPLETED` → `INVOICED` → `PAID` (ou `NO_SHOW_WAIVED` se o paciente faltar — reforçando risco zero para o psicólogo!)
- **Painel de Captação (`/marketing` ou aba em `/fiscal`):**
  - Profissional ativa/desativa o perfil no diretório, configura especialidades/cidade e acompanha:
    - Visualizações do perfil público
    - Pacientes novos captados pela plataforma
    - Receita gerada vs. comissão devida (transparência total)
- **Cobrança da Comissão:**
  - **V1 (Simples e rápida):** Faturamento mensal consolidado via Stripe Invoice / Pix apenas sobre sessões com status `COMPLETED` (sem travar o fluxo de pagamento atual do psicólogo).
  - **V2 (Escala automática):** **Stripe Connect Express** no `/agendar/[slug]` — o paciente paga a 1ª sessão online no ato da reserva e o Stripe já divide automaticamente (`application_fee_amount`) entre você e o psicólogo.

### Etapa 2C — Ferramentas de "Marketing na Própria Agenda" (Turbo no Boca a Boca)

Mesmo antes de ter tráfego alto no diretório, o app ajuda o psicólogo a converter melhor quem vem do Instagram, rádio (caso do Cassiano!) e indicações:

1. **Cartão Digital / Link da Bio (`/agendar/[slug]` turbinado):**
   - Visual limpo otimizado para link da bio do Instagram e compartilhamento no WhatsApp (com preview OG bonito contendo nome, CRP e botão de agendar).
   - **QR Code para impressão/redes** gerado direto no dashboard (ótimo para divulgar em entrevistas de rádio, cartões e stories).
2. **Modo "Divulgação CFP-Safe" no Assistente Virtual (Gemini):**
   - Reaproveitar `src/lib/assistant-copilot.ts` adicionando atalhos prontos:
     - _"Criar bio do Instagram com meu link de agendamento"_
     - _"Escrever texto ético (CFP) sobre [tema] para post/carrossel"_
     - _"Mensagem de WhatsApp para divulgar horários abertos da semana"_
3. **Link de Indicação ("Boca a Boca Digital"):**
   - Botão no cadastro do paciente / dashboard para copiar um link curto rastreável (`?src=referral`) fácil de encaminhar para amigos/familiares.

---

## Fase 3 — Distribuição Mobile (APK) e Desktop (Windows/Mac) (P3)

Você mencionou gerar APK para mobile e instalador para Windows/Mac. Como o app já é um **PWA** (`manifest.webmanifest` + `/sw.js`), você não precisa manter dois códigos separados:

1. **Instalação Imediata (Desktop Windows/Mac + iOS + Android):**
   - Adicionar um botão discreto **"Instalar App"** no header/menu usando o evento `beforeinstallprompt` (Chrome/Edge/Android) + modal curto com instrução para Safari iOS ("Compartilhar → Adicionar à Tela de Início").
2. **Android APK / Google Play (AAB) via TWA (Bubblewrap):**
   - Configurar `public/.well-known/assetlinks.json` (Digital Asset Links) no projeto Next.js.
   - Usar `@bubblewrap/cli` para empacotar a URL de produção em um **APK assinável** (para envio direto aos testadores) e **AAB** (para Play Store).
   - Qualquer atualização no Vercel reflete automaticamente dentro do APK sem precisar reenviar arquivo.

---

## Ordem Recomendada de Execução

| Ordem | Entrega                                                            | Esforço estimado | Impacto imediato                              |
| :---: | :----------------------------------------------------------------- | :--------------: | :-------------------------------------------- |
| **1** | **Fase 0:** Fix de login mobile / WebView do WhatsApp              |     Pequeno      | Destrava Maiana e novos testadores hoje       |
| **2** | **Fase 1.2:** Pro Vitalício para beta testers                      |     Pequeno      | Cumpre a promessa com Maiana & Cassiano       |
| **3** | **Fase 1.1:** Centralização de agenda (`brand.ts`)                 |     Pequeno      | Deixa o app pronto para o novo nome legal     |
| **4** | **Fase 2A + 2C:** Diretório `/psicologos` + Cartão/QR + Presets IA |      Médio       | Entrega o "vincular paciente ao profissional" |
| **5** | **Fase 2B:** Atribuição de leads e painel de comissão (`%`)        |      Médio       | Valida a monetização por performance          |
| **6** | **Fase 3:** Prompt PWA + Empacotamento APK (Bubblewrap)            |     Pequeno      | Entrega o download mobile e desktop           |

---

## Decisões para Alinhar Antes de Codar

1. **Sobre o bug da Maiana:** Você chegou a ver a imagem que ela mandou (`Deu isso`)? Se lembrar se era erro do Google (`403 disallowed_useragent`), erro de senha ou tela travada, já miramos exatamente nele na Fase 0.
2. **Sobre o modelo de comissão (`%`):** Você prefere começar com **comissão apenas sobre a 1ª sessão** de cada paciente novo trazido pela plataforma (modelo mais aceito por psicólogos e sem conflito ético com retenção) ou outra estrutura?
3. **Por onde quer começar agora?** Recomendo iniciarmos pela **Fase 0 (Login Mobile/WebView) + Fase 1.2 (Pro Vitalício)** para você já liberar o acesso da Maiana e do Cassiano enquanto define o novo nome da agenda.
