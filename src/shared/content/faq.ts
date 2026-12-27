import {
  BILLING_PLANS,
  FREE_APPOINTMENT_LIMIT,
  PRO_MARKETPLACE_COMMISSION_PERCENT,
  ULTRA_MARKETPLACE_COMMISSION_PERCENT,
} from "@/modules/billing/domain/billing";

export type FaqAudience = "psychologist" | "patient";

export interface FaqItem {
  id: string;
  audience: FaqAudience;
  question: string;
  answer: string;
}

export const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: "crp-verification",
    audience: "psychologist",
    question: "Como funciona a verificação do CRP e por que ela é obrigatória?",
    answer: [
      "Ao se cadastrar como psicólogo, você informa seu CRP, seu CPF e envia a Carteira do CRP junto com um documento de identificação (RG ou CNH).",
      "Fazemos uma pré-análise automática por inteligência artificial, seguida de validação pela moderação.",
      "Esse processo garante segurança ética para os pacientes e dá credibilidade real ao seu perfil profissional.",
    ].join("\n\n"),
  },
  {
    id: "plans-and-pricing",
    audience: "psychologist",
    question: "Quais são os planos e valores? Preciso de cartão de crédito para começar?",
    answer: [
      "**Não precisa de cartão de crédito para começar.**",
      `O plano **${BILLING_PLANS.FREE.name}** inclui até ${FREE_APPOINTMENT_LIMIT} agendamentos, grade flexível das 06h às 22h, cadastro de pacientes, pacotes de sessões e Modo Discreto (Alt+D).`,
      `O **${BILLING_PLANS.PRO.name}** inclui agendamentos ilimitados, séries recorrentes, prontuário criptografado, documentos CFP em PDF, recibos, exportação CSV para o Receita Saúde, link público, Pix Copia e Cola e participação na Vitrine. Custa ${BILLING_PLANS.PRO.monthly.regularPriceLabel}/mês ou ${BILLING_PLANS.PRO.yearly.regularPriceLabel}/ano (${BILLING_PLANS.PRO.yearly.regularMonthlyEquivalentLabel}).`,
      `O **${BILLING_PLANS.ULTRA.name}** inclui tudo do Pro mais Copiloto IA por texto e voz, insights proativos, lembretes automáticos no WhatsApp, Google Calendar e Google Meet automáticos e comissão reduzida de ${ULTRA_MARKETPLACE_COMMISSION_PERCENT}% na Vitrine. Custa ${BILLING_PLANS.ULTRA.monthly.regularPriceLabel}/mês ou ${BILLING_PLANS.ULTRA.yearly.regularPriceLabel}/ano (${BILLING_PLANS.ULTRA.yearly.regularMonthlyEquivalentLabel}).`,
    ].join("\n\n"),
  },
  {
    id: "vitrine-commission",
    audience: "psychologist",
    question: "Como funciona a Vitrine de Psicólogos e a comissão sobre novos pacientes?",
    answer: [
      "Para aparecer na Vitrine em /psicologos, é necessário ter uma assinatura ativa do **Psiquia Pro** ou **Psiquia Ultra**, com aceite dos termos e conta Stripe Connect ativa.",
      `Enquanto seu perfil estiver na Vitrine, a comissão incide sobre a primeira consulta paga de cada paciente novo, seja pela Vitrine ou pelo seu link público (/agendar/seu-nome). A taxa é de ${PRO_MARKETPLACE_COMMISSION_PERCENT}% no Pro e ${ULTRA_MARKETPLACE_COMMISSION_PERCENT}% no Ultra.`,
      "**Só fica isento da comissão na primeira consulta o paciente que já estava cadastrado na sua lista de Pacientes antes de você entrar na Vitrine.**",
      "A partir da segunda sessão do mesmo paciente, não há cobrança de comissão.",
    ].join("\n\n"),
  },
  {
    id: "clinical-records-security",
    audience: "psychologist",
    question: "Como o Prontuário Simplificado protege o sigilo dos meus pacientes?",
    answer: [
      "Todas as evoluções do Prontuário Simplificado são criptografadas no servidor com padrão **AES-256-GCM**, usando chaves vinculadas ao profissional e ao paciente.",
      "O armazenamento segue as diretrizes da LGPD e o sigilo profissional da Psicologia.",
      "Você também conta com o **Modo Discreto (Alt+D)**, que borra nomes de pacientes e valores em reais na tela com um atalho.",
    ].join("\n\n"),
  },
  {
    id: "cfp-documents-and-fiscal",
    audience: "psychologist",
    question: "O Psiquia emite Documentos Psicológicos (CFP) e ajuda no Receita Saúde?",
    answer: [
      "Sim. Nos planos Pro e Ultra, você gera declarações, atestados e laudos seguindo a Resolução CFP nº 06/2019.",
      "Cada documento é emitido em PDF com QR Code e código SHA-256, podendo ser validado publicamente em /validar.",
      "Na área /fiscal, você também emite recibos em PDF com um clique e exporta a planilha CSV estruturada para lançar no Receita Saúde.",
    ].join("\n\n"),
  },
  {
    id: "ultra-automations",
    audience: "psychologist",
    question: "O que o Psiquia Ultra oferece além do Pro?",
    answer: [
      "O Psiquia Ultra inclui todos os recursos do Pro e adiciona automações completas para a rotina do consultório.",
      "Você libera o **Copiloto IA** por texto e voz com alertas de evasão e horários vagos, além de lembretes automáticos via WhatsApp com atualização de status na agenda e opção de texto neutro.",
      `O plano também inclui sincronização nos dois sentidos com Google Calendar, criação automática de links do Google Meet e comissão reduzida de ${ULTRA_MARKETPLACE_COMMISSION_PERCENT}% na Vitrine.`,
    ].join("\n\n"),
  },
  {
    id: "cancellation-and-lgpd",
    audience: "psychologist",
    question: "Posso cancelar quando quiser e exportar todos os meus dados?",
    answer: [
      "Sim. Assinaturas recorrentes no cartão podem ser canceladas a qualquer momento pelo Portal do Cliente Stripe, sem fidelidade.",
      "Se preferir, você também pode pagar de forma avulsa via Pix, sem renovação automática.",
      "Em qualquer plano, é possível baixar um backup completo dos seus dados em JSON ou CSV com um clique.",
    ].join("\n\n"),
  },
  {
    id: "patient-free",
    audience: "patient",
    question: "O Psiquia cobra alguma taxa dos pacientes?",
    answer: [
      "**Não. Para pacientes, o Psiquia é 100% gratuito.**",
      "Você busca psicólogos verificados em /psicologos, agenda horários, acompanha suas sessões em /consultas e baixa documentos psicológicos sem pagar nenhuma taxa de plataforma.",
    ].join("\n\n"),
  },
  {
    id: "patient-crp-trust",
    audience: "patient",
    question: "Como sei que o psicólogo encontrado no Psiquia é realmente habilitado?",
    answer: [
      "Todos os profissionais listados em /psicologos passam pela verificação obrigatória de documento de identidade e registro ativo no Conselho Regional de Psicologia (CRP).",
      "Somente após essa aprovação o perfil público do psicólogo fica visível para receber agendamentos na plataforma.",
    ].join("\n\n"),
  },
  {
    id: "patient-booking-and-refund",
    audience: "patient",
    question: "Como funcionam o agendamento, a teleconsulta e os reembolsos?",
    answer: [
      "Você escolhe o profissional em /psicologos e seleciona um horário livre no fuso de Brasília.",
      "Depois da confirmação, você acompanha tudo em /consultas, incluindo o link da sala de vídeo para o atendimento online.",
      "Caso precise cancelar ou solicitar reembolso, todas as regras transparentes ficam disponíveis em /reembolso.",
    ].join("\n\n"),
  },
] as const;
