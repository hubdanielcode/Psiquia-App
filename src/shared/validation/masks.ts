import type { BillingInterval, PlanTier, SubscriptionStatus } from "@/modules/billing/domain/billing";
import type { RecurrenceFrequency, SlotDurationMinutes } from "@/modules/clinical/domain/clinic-utils";
import type { WhatsAppTemplateKey } from "@/modules/assistant/domain/assistant-utils";
import { regex } from "@/shared/validation/regex";

const PT_BR_NAME_EXCEPTIONS = new Set(["da", "de", "do", "das", "dos", "e"]);

function titleCasePtBR(value: string): string {
  return value.replace(/(?<!\p{L})(\p{L}+)(?!\p{L})/gu, (word, _g1, offset: number) => {
    const lower = word.toLowerCase();
    if (offset > 0 && PT_BR_NAME_EXCEPTIONS.has(lower)) {
      return lower;
    }
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  });
}

function capitalizeSentences(value: string): string {
  return value.replace(/(^\s*\p{L}|[.!?]\s*\p{L})/gu, (match) => match.toUpperCase());
}

const masks = {
  /* - Autenticação - */

  name: (value: string) =>
    titleCasePtBR(
      value
        .replace(regex.emojiChars, "")
        .replace(/[^\p{L}\p{M} '.-]/gu, "")
        .replace(/^[\s'.-]+/, "")
        .replace(/\s{2,}/g, " ")
        .replace(/\.{2,}/g, ".")
        .replace(/-{2,}/g, "-")
        .replace(/'{2,}/g, "'")
        .replace(/(\p{L})\1{2,}/giu, "$1$1")
        .slice(0, 120),
    ),

  email: (value: string) => {
    const cleaned = value
      .replace(/[^a-zA-Z0-9._%+\-@]/g, "")
      .replace(/\.{2,}/g, ".")
      .toLowerCase();

    const firstAt = cleaned.indexOf("@");
    if (firstAt === -1) return cleaned.slice(0, 120);

    const local = cleaned.slice(0, firstAt);
    const domain = cleaned.slice(firstAt + 1).replace(/@/g, "");
    return `${local}@${domain}`.slice(0, 120);
  },

  /* - Paciente - */

  phoneNumber: (value: string) => {
    let digits = value.replace(/\D/g, "");
    if (digits.startsWith("00")) {
      digits = digits.slice(2);
    }
    if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
      digits = digits.slice(2);
    }
    digits = digits.slice(0, 11);

    if (digits.length > 10) {
      return digits.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{5})(\d{1,4})$/, "$1-$2");
    }

    return digits.replace(/(\d{2})(\d)/, "($1) $2").replace(/(\d{4})(\d{1,4})$/, "$1-$2");
  },

  cpf: (value: string) =>
    value
      .replace(/\D/g, "")
      .slice(0, 11)
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d)/, "$1.$2")
      .replace(/(\d{3})(\d{1,2})$/, "$1-$2"),

  packageCredits: (value: string) => value.replace(/\D/g, "").slice(0, 3),

  patientNotes: (value: string) =>
    capitalizeSentences(
      value
        .replace(regex.emojiChars, "")
        .replace(/\s{2,}/g, " ")
        .slice(0, 500),
    ),

  /* - Agenda & Atendimento - */

  sessionPrice: (value: string) => {
    const digits = value.replace(/\D/g, "").replace(/^0+/, "").slice(0, 6);
    if (!digits) return "";

    const cents = Number(digits);
    const reais = Math.floor(cents / 100);
    const remCents = cents % 100;
    const reaisFormatted = String(reais).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return `${reaisFormatted},${String(remCents).padStart(2, "0")}`;
  },

  appointmentNotes: (value: string) =>
    capitalizeSentences(
      value
        .replace(regex.emojiChars, "")
        .replace(/\s{2,}/g, " ")
        .slice(0, 300),
    ),

  blockTitle: (value: string) =>
    capitalizeSentences(
      value
        .replace(regex.emojiChars, "")
        .replace(/\s{2,}/g, " ")
        .slice(0, 60),
    ),

  clinicalNoteTitle: (value: string) =>
    capitalizeSentences(
      value
        .replace(regex.emojiChars, "")
        .replace(/\s{2,}/g, " ")
        .slice(0, 120),
    ),

  dateDDMMYY: (value: string) =>
    value
      .replace(/\D/g, "")
      .slice(0, 6)
      .replace(/(\d{2})(\d)/, "$1/$2")
      .replace(/(\d{2})(\d)/, "$1/$2"),

  dateBR: (value: string) =>
    value
      .replace(/\D/g, "")
      .slice(0, 8)
      .replace(/(\d{2})(\d)/, "$1/$2")
      .replace(/(\d{2})(\d)/, "$1/$2"),

  time: (value: string) =>
    value
      .replace(/\D/g, "")
      .slice(0, 4)
      .replace(/(\d{2})(\d)/, "$1:$2"),

  recurrenceCount: (value: string) => value.replace(/\D/g, "").slice(0, 2),

  recurrenceFrequency: (value: RecurrenceFrequency) => {
    const recurrenceLabel = {
      WEEKLY: "Semanal (7 dias)",
      BIWEEKLY: "Quinzenal (14 dias)",
      MONTHLY: "Mensal (30 dias)",
    } as Record<RecurrenceFrequency, "Semanal (7 dias)" | "Quinzenal (14 dias)" | "Mensal (30 dias)">;

    return recurrenceLabel[value];
  },

  slotDuration: (value: SlotDurationMinutes) => {
    const slotDurationLabel = {
      30: "30 min",
      45: "45 min",
      50: "50 min",
      60: "60 min",
    } as Record<SlotDurationMinutes, "30 min" | "45 min" | "50 min" | "60 min">;

    return slotDurationLabel[value];
  },

  paymentStatus: (value: "paid" | "pending") => {
    const paymentStatusLabel = {
      paid: "Pago",
      pending: "Cobrar",
    } as Record<"paid" | "pending", "Pago" | "Cobrar">;

    return paymentStatusLabel[value];
  },

  whatsappTemplate: (value: WhatsAppTemplateKey) => {
    const whatsappTemplateLabel = {
      confirm: "Confirmação",
      payment: "Cobrança",
      reschedule: "Reagendamento",
    } as Record<WhatsAppTemplateKey, "Confirmação" | "Cobrança" | "Reagendamento">;

    return whatsappTemplateLabel[value];
  },

  /* - Fiscal & Agendamento Público - */

  bookingSlug: (value: string) =>
    value
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[\s_]+/g, "-")
      .replace(/[^a-z0-9-]/g, "")
      .replace(/-{2,}/g, "-")
      .replace(/^-+/, "")
      .slice(0, 50),

  clinicName: (value: string) =>
    capitalizeSentences(
      value
        .replace(regex.emojiChars, "")
        .replace(/[^\p{L}\p{M}0-9\s'&./-]/gu, "")
        .replace(/^[\s'&./-]+/, "")
        .replace(/\s{2,}/g, " ")
        .slice(0, 120),
    ),

  professionalTitle: (value: string) =>
    titleCasePtBR(
      value
        .replace(regex.emojiChars, "")
        .replace(/[^\p{L}\p{M}\s/&.,-]/gu, "")
        .replace(/^[\s/&.,-]+/, "")
        .replace(/\s{2,}/g, " ")
        .replace(/(\p{L})\1{2,}/giu, "$1$1")
        .slice(0, 100),
    ),

  professionalRegistry: (value: string) =>
    value
      .toUpperCase()
      .replace(/[^A-ZÀ-Ÿ0-9\s/-]/g, "")
      .replace(/\s{2,}/g, " ")
      .replace(/^\s+/, "")
      .slice(0, 30),

  bookingDescription: (value: string) =>
    capitalizeSentences(
      value
        .replace(regex.emojiChars, "")
        .replace(/\s{2,}/g, " ")
        .slice(0, 400),
    ),

  /* - Assinatura & Planos - */

  planTier: (value: PlanTier) => {
    const planTierLabel = {
      FREE: "Gratuito",
      PRO: "Psiquia Pro",
    } as Record<PlanTier, "Gratuito" | "Psiquia Pro">;

    return planTierLabel[value];
  },

  billingInterval: (value: BillingInterval) => {
    const billingIntervalLabel = {
      monthly: "Mensal",
      yearly: "Anual",
    } as Record<BillingInterval, "Mensal" | "Anual">;

    return billingIntervalLabel[value];
  },

  subscriptionStatus: (value: SubscriptionStatus) => {
    const subscriptionStatusLabel = {
      INACTIVE: "Plano Gratuito",
      TRIALING: "Período de teste",
      ACTIVE: "Ativo",
      PAST_DUE: "Pagamento pendente",
      CANCELED: "Cancelado",
      UNPAID: "Não pago",
      INCOMPLETE: "Checkout incompleto",
    } as Record<
      SubscriptionStatus,
      "Plano Gratuito" | "Período de teste" | "Ativo" | "Pagamento pendente" | "Cancelado" | "Não pago" | "Checkout incompleto"
    >;

    return subscriptionStatusLabel[value];
  },
};

export { masks };
