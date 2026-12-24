import { z } from "zod";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";

export const CLINICAL_DOCUMENT_TYPES = ["DECLARATION", "CERTIFICATE", "REFERRAL", "REPORT"] as const;
export type ClinicalDocumentType = (typeof CLINICAL_DOCUMENT_TYPES)[number];

export const CLINICAL_DOCUMENT_STATUSES = ["ISSUED", "SENT", "REVOKED"] as const;
export type ClinicalDocumentStatus = (typeof CLINICAL_DOCUMENT_STATUSES)[number];

export const CLINICAL_DOCUMENT_CHANNELS = ["WHATSAPP_LINK", "WHATSAPP_CLOUD", "EMAIL", "PORTAL_VIEW"] as const;
export type ClinicalDocumentChannel = (typeof CLINICAL_DOCUMENT_CHANNELS)[number];

export const DOCUMENT_SHARE_TTL_DAYS = 30;

export const CLINICAL_DOCUMENT_TYPE_META: Record<
  ClinicalDocumentType,
  {
    label: string;
    shortLabel: string;
    pdfHeading: string;
    cfpReference: string;
    description: string;
  }
> = {
  DECLARATION: {
    label: "Declaração de Comparecimento",
    shortLabel: "Declaração",
    pdfHeading: "DECLARAÇÃO DE COMPARECIMENTO",
    cfpReference: "Resolução CFP nº 06/2019 — Art. 9º",
    description: "Comprova comparecimento ao atendimento psicológico em data e horário específicos (trabalho ou escola), sem expor diagnóstico.",
  },
  CERTIFICATE: {
    label: "Atestado Psicológico",
    shortLabel: "Atestado",
    pdfHeading: "ATESTADO PSICOLÓGICO",
    cfpReference: "Resolução CFP nº 06/2019 — Art. 10",
    description: "Certifica situação ou estado psicológico para finalidade específica (afastamento, justificativa ou aptidão).",
  },
  REFERRAL: {
    label: "Encaminhamento Psicológico",
    shortLabel: "Encaminhamento",
    pdfHeading: "ENCAMINHAMENTO PSICOLÓGICO",
    cfpReference: "Resolução CFP nº 06/2019 — Art. 11",
    description: "Encaminha o paciente para avaliação ou acompanhamento conjunto com outro profissional de saúde.",
  },
  REPORT: {
    label: "Laudo Psicológico",
    shortLabel: "Laudo",
    pdfHeading: "LAUDO PSICOLÓGICO",
    cfpReference: "Resolução CFP nº 06/2019 — Art. 13",
    description: "Resultado de processo de avaliação psicológica com demanda, procedimentos, análise e conclusão.",
  },
};

export const CLINICAL_DOCUMENT_STATUS_LABELS: Record<ClinicalDocumentStatus, string> = {
  ISSUED: "Emitido",
  SENT: "Enviado",
  REVOKED: "Revogado",
};

export interface ClinicalDocumentPayload {
  /** Purpose of the document (required for CERTIFICATE, optional for DECLARATION). */
  purpose: string | null;
  /** Main body text (CFP-compliant declaration, certificate body, or referral summary). */
  body: string;
  /** Session start time (HH:MM) for DECLARATION. */
  startTime: string | null;
  /** Session end time (HH:MM) for DECLARATION. */
  endTime: string | null;
  /** Modality label ("Online" | "Presencial") for DECLARATION. */
  modality: "Online" | "Presencial" | null;
  /** Target specialist/professional for REFERRAL (e.g. "Médico(a) Psiquiatra"). */
  recipientSpecialty: string | null;
  /** Optional days off for CERTIFICATE. */
  daysOff: number | null;
  /** Optional CID-10/11 code (only when patient explicitly authorizes). */
  cidCode: string | null;
  /** Optional companion name (for DECLARATION when someone accompanied the patient). */
  companionName: string | null;
  /** Assessment procedures, methods, and instruments (required for REPORT — CFP Art. 13). */
  evaluationProcedure?: string | null;
  /** Conclusion and recommendations (required for REPORT — CFP Art. 13). */
  conclusion?: string | null;
}

const timeHHMMSchema = z
  .string()
  .trim()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Informe o horário no formato HH:MM (ex.: 14:00).")
  .optional()
  .nullable()
  .transform((v) => (v && v.length > 0 ? v : null));

const optionalShortText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .optional()
    .nullable()
    .transform((v) => (v && v.length > 0 ? v : null));

export const createClinicalDocumentSchema = z
  .object({
    patientId: z.string().uuid("Paciente inválido."),
    appointmentId: z.string().uuid("Agendamento inválido.").optional().nullable(),
    documentType: z.enum(CLINICAL_DOCUMENT_TYPES, {
      errorMap: () => ({ message: "Selecione um tipo de documento válido." }),
    }),
    title: z
      .string()
      .trim()
      .min(3, "Informe um título para o documento.")
      .max(120, "O título deve ter no máximo 120 caracteres."),
    sessionDateIso: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Informe uma data válida (AAAA-MM-DD)."),
    purpose: optionalShortText(200, "A finalidade deve ter no máximo 200 caracteres."),
    body: z
      .string()
      .trim()
      .min(10, "Escreva o conteúdo do documento (mínimo 10 caracteres).")
      .max(8000, "O conteúdo deve ter no máximo 8.000 caracteres."),
    startTime: timeHHMMSchema,
    endTime: timeHHMMSchema,
    modality: z.enum(["Online", "Presencial"]).optional().nullable(),
    recipientSpecialty: optionalShortText(140, "A especialidade de destino deve ter no máximo 140 caracteres."),
    daysOff: z
      .union([z.coerce.number().int().min(1, "Mínimo 1 dia.").max(180, "Máximo 180 dias."), z.literal(""), z.null(), z.undefined()])
      .transform((v) => (typeof v === "number" && Number.isFinite(v) ? v : null)),
    cidCode: z
      .string()
      .trim()
      .max(20, "O código CID deve ter no máximo 20 caracteres.")
      .regex(/^[A-Za-z0-9.\-\s]*$/, "Use apenas letras, números, ponto ou hífen no código CID.")
      .optional()
      .nullable()
      .transform((v) => (v && v.length > 0 ? v.toUpperCase() : null)),
    companionName: optionalShortText(120, "O nome do acompanhante deve ter no máximo 120 caracteres."),
    evaluationProcedure: optionalShortText(3000, "O campo Procedimento deve ter no máximo 3.000 caracteres."),
    conclusion: optionalShortText(3000, "O campo Conclusão deve ter no máximo 3.000 caracteres."),
  })
  .superRefine((data, ctx) => {
    if (data.documentType === "DECLARATION") {
      if (!data.startTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["startTime"],
          message: "Informe o horário de início da sessão.",
        });
      }
      if (!data.endTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["endTime"],
          message: "Informe o horário de término da sessão.",
        });
      }
      if (data.startTime && data.endTime) {
        const [sh, sm] = data.startTime.split(":").map(Number);
        const [eh, em] = data.endTime.split(":").map(Number);
        if (eh * 60 + em <= sh * 60 + sm) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["endTime"],
            message: "O horário de término deve ser posterior ao horário de início.",
          });
        }
      }
    }

    if (data.documentType === "CERTIFICATE" && !data.purpose) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["purpose"],
        message: "Informe a finalidade do atestado psicológico (exigência da Resolução CFP nº 06/2019).",
      });
    }

    if (data.documentType === "REFERRAL" && !data.recipientSpecialty) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["recipientSpecialty"],
        message: "Informe o profissional ou especialidade de destino do encaminhamento.",
      });
    }

    if (data.documentType === "REPORT") {
      if (!data.purpose) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["purpose"],
          message: "Informe a descrição da demanda do laudo psicológico (CFP nº 06/2019 — Art. 13).",
        });
      }
      if (!data.evaluationProcedure || data.evaluationProcedure.length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["evaluationProcedure"],
          message: "Descreva os procedimentos e instrumentos utilizados na avaliação (mínimo 10 caracteres).",
        });
      }
      if (!data.conclusion || data.conclusion.length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["conclusion"],
          message: "Informe a conclusão do laudo psicológico (mínimo 10 caracteres).",
        });
      }
    }
  });

export type CreateClinicalDocumentInput = z.infer<typeof createClinicalDocumentSchema>;

export const sendClinicalDocumentSchema = z.object({
  documentId: z.string().uuid("Documento inválido."),
  channel: z.enum(["WHATSAPP_LINK", "WHATSAPP_CLOUD", "EMAIL"], {
    errorMap: () => ({ message: "Canal de envio inválido." }),
  }),
  existingShareToken: z.string().trim().min(20).max(128).optional().nullable(),
});

export type SendClinicalDocumentInput = z.infer<typeof sendClinicalDocumentSchema>;

/**
 * Builds the default editable CFP nº 06/2019 template body for each document type.
 */
export function buildDefaultClinicalDocumentTemplate(params: {
  documentType: ClinicalDocumentType;
  patientName: string;
  sessionDateLabel: string;
  startTime?: string | null;
  endTime?: string | null;
  modality?: "Online" | "Presencial" | null;
  recipientSpecialty?: string | null;
}): { title: string; purpose: string; body: string; evaluationProcedure?: string; conclusion?: string } {
  const start = params.startTime || "14:00";
  const end = params.endTime || "14:50";
  const modalityLabel = params.modality === "Presencial" ? "presencial" : "online (telepsicologia)";

  if (params.documentType === "DECLARATION") {
    return {
      title: `Declaração de Comparecimento — ${params.sessionDateLabel}`,
      purpose: "Para fins de comprovação de comparecimento",
      body: `Declaro, para os devidos fins, que ${params.patientName} compareceu ao atendimento psicológico (${modalityLabel}) no dia ${params.sessionDateLabel}, no período das ${start} às ${end}.`,
    };
  }

  if (params.documentType === "CERTIFICATE") {
    return {
      title: `Atestado Psicológico — ${params.sessionDateLabel}`,
      purpose: "Para fins de justificativa junto à instituição/empregador",
      body: `Atesto, para os devidos fins, que ${params.patientName} encontra-se em acompanhamento psicológico sob meus cuidados profissionais, apresentando no momento condição psicológica que recomenda repouso e afastamento temporário de suas atividades habituais.`,
    };
  }

  if (params.documentType === "REPORT") {
    return {
      title: `Laudo Psicológico — ${params.sessionDateLabel}`,
      purpose: `Avaliação psicológica solicitada para compreensão do funcionamento emocional e cognitivo de ${params.patientName}.`,
      evaluationProcedure:
        "Foram realizadas entrevistas clínicas de anamnese, observação comportamental e aplicação de instrumentos psicológicos validados pelo SATEPSI ao longo de ___ sessões de avaliação.",
      body: `Durante o processo de avaliação psicológica, ${params.patientName} demonstrou colaboração nas sessões propostas. Os dados coletados nas entrevistas clínicas e nos instrumentos aplicados indicam aspectos relevantes do funcionamento emocional, adaptativo e relacional que fundamentam a análise técnica deste laudo.`,
      conclusion: `Diante dos resultados obtidos na avaliação psicológica, conclui-se pela indicação de continuidade do acompanhamento psicoterapêutico e, se pertinente, articulação com equipe multidisciplinar. Ressalta-se que este documento tem caráter sigiloso e não deve ser utilizado para fins diversos da demanda solicitada.`,
    };
  }

  const target = params.recipientSpecialty?.trim() || "Médico(a) Psiquiatra";
  return {
    title: `Encaminhamento Psicológico — ${target}`,
    purpose: `Encaminhamento para avaliação em ${target}`,
    body: `Prezado(a) colega,\n\nEncaminho ${params.patientName}, em acompanhamento psicológico regular, para avaliação especializada e conduta conjunta em ${target}.\n\nPermaneço à disposição para discussão do caso e alinhamento terapêutico.`,
  };
}

/**
 * Builds a privacy-aware WhatsApp message carrying only the secure link (never exposing clinical text).
 */
export function buildClinicalDocumentWhatsAppMessage(params: {
  patientName: string;
  documentType: ClinicalDocumentType;
  documentCode: string;
  shareUrl: string;
  professionalName: string;
  issuedAt: Date;
  neutralCopy?: boolean;
}): string {
  const firstName = params.patientName.trim().split(/\s+/)[0] || "Olá";
  const dateLabel = formatDateDDMMYY(params.issuedAt);

  if (params.neutralCopy) {
    return [
      `Olá, ${firstName}!`,
      `Um novo documento (${params.documentCode}, emitido em ${dateLabel}) foi disponibilizado para você por ${params.professionalName}.`,
      `Acesse com segurança pelo link: ${params.shareUrl}`,
    ].join("\n\n");
  }

  const typeLabel = CLINICAL_DOCUMENT_TYPE_META[params.documentType].label;
  return [
    `Olá, ${firstName}!`,
    `Segue o link seguro para acessar e baixar sua ${typeLabel} (${params.documentCode}), emitida em ${dateLabel} por ${params.professionalName}:`,
    params.shareUrl,
    `Por segurança, caso seu CPF esteja cadastrado, informe os 4 últimos dígitos para liberar o download do PDF.`,
  ].join("\n\n");
}
