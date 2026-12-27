import {
  BILLING_PLANS,
  FOUNDER_MAX_SUBSCRIBERS,
  FREE_APPOINTMENT_LIMIT,
  PRO_MARKETPLACE_COMMISSION_PERCENT,
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
} from "@/modules/billing/domain/billing";

export type FaqAudience = "psychologist" | "patient";

export interface FaqItem {
  id: string;
  audience: FaqAudience;
  question: string;
  highlight?: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: "crp-verification",
    audience: "psychologist",
    question: "Como funciona a verificação do CRP e por que ela é obrigatória?",
    answer:
      "Ao se cadastrar como psicólogo(a), você informa seu CRP, CPF e envia a Carteira do CRP e um documento de identificação (RG ou CNH). Fazemos uma pré-análise automática por IA seguida de validação pela moderação. Isso garante segurança ética para os pacientes e dá credibilidade real ao seu perfil na Vitrine.",
  },
  {
    id: "plans-and-pricing",
    audience: "psychologist",
    question: "Quais são os planos e valores? Preciso de cartão de crédito para começar?",
    highlight: "Não precisa de cartão de crédito para começar.",
    answer: [
      `O plano ${BILLING_PLANS.FREE.name} inclui até ${FREE_APPOINTMENT_LIMIT} agendamentos, grade flexível (06h–22h), cadastro de pacientes, pacotes de sessões e Modo Discreto (Alt+D).`,
      `O ${BILLING_PLANS.PRO.name} inclui agendamentos ilimitados, séries recorrentes, prontuário criptografado (AES-256-GCM), documentos CFP em PDF, recibos, CSV do Receita Saúde, link público, Pix Copia e Cola e participação na Vitrine (${PRO_MARKETPLACE_COMMISSION_PERCENT}% na 1ª sessão de novos pacientes) — custa ${BILLING_PLANS.PRO.monthly.regularPriceLabel}/mês ou ${BILLING_PLANS.PRO.yearly.regularPriceLabel}/ano (${BILLING_PLANS.PRO.yearly.regularMonthlyEquivalentLabel}).`,
      `O ${BILLING_PLANS.ULTRA.name} inclui tudo do Pro mais Copiloto IA (texto e voz), insights proativos, lembretes automáticos no WhatsApp, Google Calendar e Google Meet automáticos e comissão reduzida de ${ULTRA_MARKETPLACE_COMMISSION_PERCENT}% na Vitrine — custa ${BILLING_PLANS.ULTRA.monthly.regularPriceLabel}/mês ou ${BILLING_PLANS.ULTRA.yearly.regularPriceLabel}/ano (${BILLING_PLANS.ULTRA.yearly.regularMonthlyEquivalentLabel}).`,
      `Oferta de Fundador: nas ${FOUNDER_MAX_SUBSCRIBERS} primeiras assinaturas, a 1ª mensalidade sai por ${BILLING_PLANS.PRO.monthly.priceLabel} (Pro) ou ${BILLING_PLANS.ULTRA.monthly.priceLabel} (Ultra), sendo desabilitada automaticamente depois.`,
    ].join("\n\n"),
  },
  {
    id: "vitrine-commission",
    audience: "psychologist",
    question: "Como funciona a Vitrine de Psicólogos e a comissão sobre novos pacientes?",
    answer: `Para aparecer na Vitrine (/psicologos), é necessário ter uma assinatura ativa do Psiquia Pro ou Psiquia Ultra (com aceite dos termos e conta de recebimentos Stripe Connect ativa). Enquanto seu perfil estiver listado na Vitrine, a comissão incide sobre a 1ª consulta paga de cada paciente novo — tanto agendado pela Vitrine quanto pelo seu link público (/agendar/seu-nome) — sendo ${PRO_MARKETPLACE_COMMISSION_PERCENT}% no Pro e ${ULTRA_MARKETPLACE_COMMISSION_PERCENT}% no Ultra. Só fica isento da comissão na 1ª consulta o paciente que já estava cadastrado na sua lista de Pacientes antes de você entrar na Vitrine. A partir da 2ª sessão do mesmo paciente, não há cobrança de comissão.`,
  },
  {
    id: "clinical-records-security",
    audience: "psychologist",
    question: "Como o Prontuário Simplificado protege o sigilo dos meus pacientes?",
    answer:
      "Todas as evoluções do Prontuário Simplificado são criptografadas no servidor com AES-256-GCM e chaves vinculadas ao profissional e ao paciente, em conformidade com a LGPD. Você também conta com o Modo Discreto (atalho Alt+D), que borra nomes de pacientes e valores em R$ na tela sempre que necessário.",
  },
  {
    id: "cfp-documents-and-fiscal",
    audience: "psychologist",
    question: "O Psiquia emite Documentos Psicológicos (CFP) e ajuda no Receita Saúde?",
    answer:
      "Sim. Nos planos Pro e Ultra você gera declarações, atestados e laudos seguindo a Resolução CFP nº 06/2019 em PDF com QR Code e hash SHA-256 verificáveis publicamente em /validar. Na área Fiscal (/fiscal), você também emite Recibos em PDF em 1 clique e exporta o CSV estruturado para lançar no Receita Saúde.",
  },
  {
    id: "ultra-automations",
    audience: "psychologist",
    question: "O que o Psiquia Ultra oferece além do Pro?",
    answer: `O Psiquia Ultra inclui tudo do Pro mais: Copiloto IA (Gemini por texto e voz) com insights de evasão e horários vagos, lembretes automáticos via WhatsApp (Meta Cloud API) com atualização automática de status na agenda e opção de texto ultra-neutro (CFP), sincronização bidirecional com Google Calendar e Google Meet automático, além de comissão reduzida de ${ULTRA_MARKETPLACE_COMMISSION_PERCENT}% na Vitrine.`,
  },
  {
    id: "cancellation-and-lgpd",
    audience: "psychologist",
    question: "Posso cancelar quando quiser e exportar todos os meus dados?",
    answer:
      "Sim. Assinaturas recorrentes no cartão podem ser canceladas a qualquer momento pelo Portal do Cliente Stripe, sem fidelidade (ou você pode pagar avulso via Pix sem renovação automática). Em qualquer plano, você pode baixar um backup completo em JSON ou CSV em 1 clique.",
  },
  {
    id: "patient-free",
    audience: "patient",
    question: "O Psiquia cobra alguma taxa dos pacientes?",
    highlight: "Não. Para pacientes, o Psiquia é 100% gratuito.",
    answer:
      "Você busca psicólogos verificados, agenda horários, acompanha suas sessões em /consultas e baixa documentos psicológicos sem pagar nenhuma taxa de plataforma.",
  },
  {
    id: "patient-crp-trust",
    audience: "patient",
    question: "Como sei que o psicólogo encontrado no Psiquia é realmente habilitado?",
    answer:
      "Todos os profissionais listados na Vitrine (/psicologos) passam pela verificação obrigatória de documento de identificação e registro ativo no Conselho Regional de Psicologia (CRP) antes de poderem atender pela plataforma.",
  },
  {
    id: "patient-booking-and-refund",
    audience: "patient",
    question: "Como funcionam o agendamento, a teleconsulta e os reembolsos?",
    answer:
      "Você escolhe o profissional em /psicologos, seleciona um horário livre em Brasília (UTC-3) e acompanha tudo em /consultas, incluindo o link da sala de vídeo (Google Meet ou WhatsApp Vídeo). Caso precise cancelar ou solicitar reembolso, consulte as regras transparentes na nossa página /reembolso.",
  },
] as const;
