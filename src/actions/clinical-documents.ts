"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { requireProfessionalActionContext } from "@/lib/professional-access.server";
import { isProSubscription } from "@/lib/billing";
import { decryptClinicalText, encryptClinicalText } from "@/lib/clinical-crypto";
import { buildUTC3Date } from "@/lib/date-utils";
import { getAppBaseUrl } from "@/lib/stripe";
import { resolvePatientCpfWithUserFallback } from "@/lib/clinical-documents-pdf.server";
import { getFriendlyErrorMessage } from "@/lib/friendly-errors";
import { logSafeError } from "@/lib/log-safe-error";
import { buildWhatsAppUrl, normalizeBrazilWhatsAppPhone } from "@/lib/assistant-utils";
import { sendClinicalDocumentEmail } from "@/lib/email";
import { isWhatsAppCloudConfigured, sendWhatsAppDocumentMessage } from "@/lib/whatsapp-cloud";
import { formatCrpRegistryLabel } from "@/lib/crp-validation";
import {
  buildClinicalDocumentWhatsAppMessage,
  CLINICAL_DOCUMENT_TYPE_META,
  createClinicalDocumentSchema,
  sendClinicalDocumentSchema,
  type ClinicalDocumentChannel,
  type ClinicalDocumentPayload,
  type ClinicalDocumentStatus,
  type ClinicalDocumentType,
  type CreateClinicalDocumentInput,
  type SendClinicalDocumentInput,
} from "@/lib/clinical-documents";
import {
  computeDocumentShareExpiry,
  generateDocumentCode,
  generateDocumentShareToken,
  hashDocumentShareToken,
} from "@/lib/clinical-documents-security";
import type { ActionResult } from "@/actions/auth";

export interface ClinicalDocumentDeliveryLogDTO {
  id: string;
  channel: ClinicalDocumentChannel;
  recipient: string;
  status: string;
  created_at: string;
}

export interface ClinicalDocumentDTO {
  id: string;
  patientId: string;
  appointmentId: string | null;
  documentType: ClinicalDocumentType;
  documentCode: string;
  status: ClinicalDocumentStatus;
  title: string;
  sessionDate: string;
  issuedAt: string;
  sentAt: string | null;
  revokedAt: string | null;
  shareExpiresAt: string | null;
  payload: ClinicalDocumentPayload | null;
  /**
   * `true` when the stored payload could not be decrypted or parsed with the current key.
   * The document stays listed with its non-sensitive metadata so the rest of the list remains usable.
   */
  decryptionFailed?: boolean;
  deliveryLogs: ClinicalDocumentDeliveryLogDTO[];
}

export interface CreatedClinicalDocumentResult {
  document: ClinicalDocumentDTO;
  shareUrl: string;
  whatsappCloudConfigured: boolean;
}

export interface SendClinicalDocumentResult {
  channel: "WHATSAPP_LINK" | "WHATSAPP_CLOUD" | "EMAIL";
  whatsappUrl?: string;
  shareUrl: string;
  sentAt: string;
}

async function requireProUserId(): Promise<{ ok: true; userId: string } | { ok: false; message: string }> {
  const profCheck = await requireProfessionalActionContext();
  if (!profCheck.ok) {
    return profCheck;
  }

  if (!profCheck.isAdmin) {
    const sub = await prisma.subscription.findUnique({ where: { userId: profCheck.userId } });
    if (!isProSubscription(sub)) {
      return {
        ok: false,
        message: "A emissão e envio de Documentos Psicológicos é exclusiva do Psiquia Pro.",
      };
    }
  }

  return { ok: true, userId: profCheck.userId };
}

function parseIsoDateToUTC3Noon(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return buildUTC3Date(y, m - 1, d, 12, 0);
}

function documentAad(userId: string, patientId: string): string {
  return `clinical-doc:${userId}:${patientId}`;
}

function decryptDocumentPayload(
  row: { encryptedPayload: string; iv: string; authTag: string },
  userId: string,
  patientId: string,
): ClinicalDocumentPayload {
  const raw = decryptClinicalText(
    {
      encryptedContent: row.encryptedPayload,
      iv: row.iv,
      authTag: row.authTag,
    },
    documentAad(userId, patientId),
  );
  return JSON.parse(raw) as ClinicalDocumentPayload;
}

function resolveProfessionalDisplay(
  user: { name: string | null; email: string | null } | null,
  config: { clinicName: string | null; crpCode: string | null; professionalRegistry: string | null } | null,
): { name: string; registry: string | null } {
  const name = config?.clinicName?.trim() || user?.name?.trim() || user?.email?.trim() || "Psicólogo(a)";
  const registry = config?.crpCode
    ? formatCrpRegistryLabel(config.crpCode)
    : config?.professionalRegistry?.trim() || null;
  return { name, registry };
}

/**
 * Lists all psychological documents issued for an owned patient (decrypted server-side).
 */
export async function listClinicalDocumentsForPatientAction(
  patientId: string,
): Promise<ActionResult<{ documents: ClinicalDocumentDTO[]; whatsappCloudConfigured: boolean }>> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  try {
    const patient = await prisma.patient.findFirst({
      where: { id: patientId, userId: authCheck.userId },
      select: { id: true },
    });
    if (!patient) {
      return { success: false, message: "Paciente não encontrado." };
    }

    const rows = await prisma.clinicalDocument.findMany({
      where: { userId: authCheck.userId, patientId },
      include: {
        deliveryLogs: {
          orderBy: { created_at: "desc" },
          take: 10,
        },
      },
      orderBy: [{ issuedAt: "desc" }, { created_at: "desc" }],
    });

    let undecryptableCount = 0;
    const documents: ClinicalDocumentDTO[] = rows.map((row) => {
      let payload: ClinicalDocumentPayload | null = null;
      let decryptionFailed = false;
      try {
        payload = decryptDocumentPayload(row, authCheck.userId, patientId);
      } catch (error) {
        decryptionFailed = true;
        undecryptableCount += 1;
        logSafeError("listClinicalDocumentsForPatientAction.decryptRow", error);
      }

      return {
        id: row.id,
        patientId: row.patientId,
        appointmentId: row.appointmentId,
        documentType: row.documentType as ClinicalDocumentType,
        documentCode: row.documentCode,
        status: row.status as ClinicalDocumentStatus,
        title: row.title,
        sessionDate: row.sessionDate.toISOString(),
        issuedAt: row.issuedAt.toISOString(),
        sentAt: row.sentAt?.toISOString() ?? null,
        revokedAt: row.revokedAt?.toISOString() ?? null,
        shareExpiresAt: row.shareExpiresAt?.toISOString() ?? null,
        payload,
        ...(decryptionFailed ? { decryptionFailed: true } : {}),
        deliveryLogs: row.deliveryLogs.map((log) => ({
          id: log.id,
          channel: log.channel as ClinicalDocumentChannel,
          recipient: log.recipient,
          status: log.status,
          created_at: log.created_at.toISOString(),
        })),
      };
    });

    return {
      success: true,
      message:
        undecryptableCount > 0
          ? `Documentos carregados com ${undecryptableCount} documento(s) que não pôde(ram) ser aberto(s).`
          : "Documentos carregados.",
      data: {
        documents,
        whatsappCloudConfigured: isWhatsAppCloudConfigured(),
      },
    };
  } catch (error) {
    logSafeError("listClinicalDocumentsForPatientAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível carregar os documentos agora."),
    };
  }
}

/**
 * Encrypts and stores a new CFP nº 06/2019 psychological document and generates a 30-day public share link.
 */
export async function createClinicalDocumentAction(
  input: CreateClinicalDocumentInput,
): Promise<ActionResult<CreatedClinicalDocumentResult>> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  const parsed = createClinicalDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Verifique os campos do documento.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const data = parsed.data;

  try {
    const [patient, clinician] = await Promise.all([
      prisma.patient.findFirst({
        where: { id: data.patientId, userId: authCheck.userId },
        select: { id: true, cpf: true, email: true },
      }),
      prisma.user.findUnique({
        where: { id: authCheck.userId },
        select: {
          cpf: true,
          scheduleConfig: {
            select: {
              crpCode: true,
              professionalRegistry: true,
              professionalCpf: true,
            },
          },
        },
      }),
    ]);
    if (!patient) {
      return { success: false, message: "Paciente não encontrado." };
    }

    const profRegistry =
      clinician?.scheduleConfig?.crpCode?.trim() ||
      clinician?.scheduleConfig?.professionalRegistry?.trim() ||
      null;
    const profCpf =
      clinician?.scheduleConfig?.professionalCpf?.trim() ||
      clinician?.cpf?.trim() ||
      null;

    if (!profRegistry) {
      return {
        success: false,
        message:
          "Cadastre seu CRP / Registro Profissional em Meu Perfil → Recibos e Agenda Online antes de emitir documentos psicológicos oficiais (CFP nº 06/2019).",
      };
    }

    if (!profCpf) {
      return {
        success: false,
        message:
          "Cadastre seu CPF em Meu Perfil → Recibos e Agenda Online antes de emitir documentos psicológicos oficiais.",
      };
    }

    const resolvedPatientCpf = await resolvePatientCpfWithUserFallback(patient);
    if (!resolvedPatientCpf) {
      return {
        success: false,
        message:
          "Cadastre o CPF do paciente na aba Pacientes antes de emitir um documento psicológico oficial.",
      };
    }

    if (!patient.cpf && resolvedPatientCpf) {
      await prisma.patient
        .update({
          where: { id: patient.id },
          data: { cpf: resolvedPatientCpf },
        })
        .catch(() => null);
    }

    if (data.appointmentId) {
      const appointment = await prisma.appointment.findFirst({
        where: {
          id: data.appointmentId,
          userId: authCheck.userId,
          patientId: patient.id,
        },
        select: { id: true },
      });
      if (!appointment) {
        return { success: false, message: "Sessão vinculada não encontrada para este paciente." };
      }
    }

    const payload: ClinicalDocumentPayload = {
      purpose: data.purpose ?? null,
      body: data.body,
      startTime: data.startTime ?? null,
      endTime: data.endTime ?? null,
      modality: data.modality ?? null,
      recipientSpecialty: data.recipientSpecialty ?? null,
      daysOff: data.daysOff ?? null,
      cidCode: data.cidCode ?? null,
      companionName: data.companionName ?? null,
      evaluationProcedure: data.evaluationProcedure ?? null,
      conclusion: data.conclusion ?? null,
    };

    const encrypted = encryptClinicalText(
      JSON.stringify(payload),
      documentAad(authCheck.userId, data.patientId),
    );
    const { token, tokenHash } = generateDocumentShareToken();
    const shareExpiresAt = computeDocumentShareExpiry();
    const documentCode = generateDocumentCode();
    const sessionDate = parseIsoDateToUTC3Noon(data.sessionDateIso);
    const shareUrl = `${getAppBaseUrl()}/documentos/${token}`;

    const created = await prisma.clinicalDocument.create({
      data: {
        userId: authCheck.userId,
        patientId: data.patientId,
        appointmentId: data.appointmentId ?? null,
        documentType: data.documentType,
        documentCode,
        status: "ISSUED",
        title: data.title,
        sessionDate,
        encryptedPayload: encrypted.encryptedContent,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        shareTokenHash: tokenHash,
        shareExpiresAt,
      },
    });

    revalidatePath("/pacientes");
    revalidatePath("/painel");

    return {
      success: true,
      message: `${CLINICAL_DOCUMENT_TYPE_META[data.documentType].label} emitido com sucesso!`,
      data: {
        document: {
          id: created.id,
          patientId: created.patientId,
          appointmentId: created.appointmentId,
          documentType: created.documentType as ClinicalDocumentType,
          documentCode: created.documentCode,
          status: created.status as ClinicalDocumentStatus,
          title: created.title,
          sessionDate: created.sessionDate.toISOString(),
          issuedAt: created.issuedAt.toISOString(),
          sentAt: null,
          revokedAt: null,
          shareExpiresAt: created.shareExpiresAt?.toISOString() ?? null,
          payload,
          deliveryLogs: [],
        },
        shareUrl,
        whatsappCloudConfigured: isWhatsAppCloudConfigured(),
      },
    };
  } catch (error) {
    logSafeError("createClinicalDocumentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível emitir o documento agora."),
    };
  }
}

/**
 * Regenerates the public share link for an active document (invalidating any previous link).
 */
export async function regenerateDocumentShareLinkAction(
  documentId: string,
): Promise<ActionResult<{ shareUrl: string; shareExpiresAt: string }>> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  try {
    const doc = await prisma.clinicalDocument.findFirst({
      where: { id: documentId, userId: authCheck.userId },
      select: { id: true, status: true },
    });
    if (!doc) {
      return { success: false, message: "Documento não encontrado." };
    }
    if (doc.status === "REVOKED") {
      return { success: false, message: "Este documento foi revogado e não pode ser compartilhado." };
    }

    const { token, tokenHash } = generateDocumentShareToken();
    const shareExpiresAt = computeDocumentShareExpiry();

    await prisma.clinicalDocument.update({
      where: { id: doc.id },
      data: { shareTokenHash: tokenHash, shareExpiresAt },
    });

    const shareUrl = `${getAppBaseUrl()}/documentos/${token}`;
    revalidatePath("/pacientes");

    return {
      success: true,
      message: "Novo link seguro gerado.",
      data: { shareUrl, shareExpiresAt: shareExpiresAt.toISOString() },
    };
  } catch (error) {
    logSafeError("regenerateDocumentShareLinkAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível gerar o link agora."),
    };
  }
}

/**
 * Sends a psychological document link to the patient via WhatsApp (Cloud API or 1-click wa.me) or Resend Email.
 * Regenerates a fresh 30-day token automatically so the link delivered is always valid.
 */
export async function sendClinicalDocumentAction(
  input: SendClinicalDocumentInput,
): Promise<ActionResult<SendClinicalDocumentResult>> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  const parsed = sendClinicalDocumentSchema.safeParse(input);
  if (!parsed.success) {
    return {
      success: false,
      message: parsed.error.issues[0]?.message ?? "Dados de envio inválidos.",
    };
  }

  try {
    const [doc, userRow, configRow] = await Promise.all([
      prisma.clinicalDocument.findFirst({
        where: { id: parsed.data.documentId, userId: authCheck.userId },
        include: {
          patient: {
            select: { name: true, phone: true, email: true, cpf: true },
          },
        },
      }),
      prisma.user.findUnique({
        where: { id: authCheck.userId },
        select: { name: true, email: true },
      }),
      prisma.clinicScheduleConfig.findUnique({
        where: { userId: authCheck.userId },
        select: {
          clinicName: true,
          crpCode: true,
          professionalRegistry: true,
          whatsappNeutralCopy: true,
        },
      }),
    ]);

    if (!doc) {
      return { success: false, message: "Documento não encontrado." };
    }
    if (doc.status === "REVOKED") {
      return { success: false, message: "Este documento foi revogado e não pode ser enviado." };
    }

    const existingToken = parsed.data.existingShareToken?.trim() || null;
    const canReuseExisting =
      Boolean(existingToken) &&
      Boolean(doc.shareTokenHash) &&
      hashDocumentShareToken(existingToken!) === doc.shareTokenHash &&
      (!doc.shareExpiresAt || doc.shareExpiresAt.getTime() > Date.now());

    const freshTokenPair = canReuseExisting ? null : generateDocumentShareToken();
    const activeToken = canReuseExisting ? existingToken! : freshTokenPair!.token;
    const tokenHash = canReuseExisting ? doc.shareTokenHash! : freshTokenPair!.tokenHash;
    const shareExpiresAt = canReuseExisting && doc.shareExpiresAt ? doc.shareExpiresAt : computeDocumentShareExpiry();
    const shareUrl = `${getAppBaseUrl()}/documentos/${activeToken}`;
    const prof = resolveProfessionalDisplay(userRow, configRow);
    const docType = doc.documentType as ClinicalDocumentType;

    if (parsed.data.channel === "EMAIL") {
      const email = doc.patient.email?.trim();
      if (!email) {
        return {
          success: false,
          message: "Cadastre um e-mail no perfil do paciente antes de enviar por e-mail.",
        };
      }

      // Persist share token BEFORE external delivery so the link is live immediately and revoked docs cannot be resurrected.
      const prePersist = await prisma.clinicalDocument.updateMany({
        where: { id: doc.id, userId: authCheck.userId, status: { not: "REVOKED" }, revokedAt: null },
        data: { shareTokenHash: tokenHash, shareExpiresAt },
      });
      if (prePersist.count !== 1) {
        return { success: false, message: "Este documento foi revogado e não pode ser enviado." };
      }

      const emailRes = await sendClinicalDocumentEmail({
        to: email,
        patientName: doc.patient.name,
        professionalName: prof.name,
        professionalRegistry: prof.registry,
        documentTypeLabel: CLINICAL_DOCUMENT_TYPE_META[docType].label,
        documentCode: doc.documentCode,
        shareUrl,
        requiresCpfCheck: Boolean(doc.patient.cpf && doc.patient.cpf.replace(/\D/g, "").length === 11),
      });

      if (!emailRes.sent) {
        await prisma.clinicalDocumentDeliveryLog.create({
          data: {
            userId: authCheck.userId,
            documentId: doc.id,
            channel: "EMAIL",
            recipient: email,
            status: "FAILED",
            errorMessage: emailRes.errorCode ?? "Falha ao enviar e-mail.",
          },
        });
        return {
          success: false,
          message:
            emailRes.errorCode === "EMAIL_NOT_CONFIGURED"
              ? "O envio automático por e-mail não está configurado neste ambiente."
              : "Não foi possível enviar o e-mail agora. Tente novamente ou use o WhatsApp.",
        };
      }

      const now = new Date();
      await prisma.$transaction([
        prisma.clinicalDocument.updateMany({
          where: { id: doc.id, userId: authCheck.userId, status: { not: "REVOKED" }, revokedAt: null },
          data: {
            status: "SENT",
            sentAt: now,
          },
        }),
        prisma.clinicalDocumentDeliveryLog.create({
          data: {
            userId: authCheck.userId,
            documentId: doc.id,
            channel: "EMAIL",
            recipient: email,
            status: "SENT",
            providerMessageId: emailRes.messageId ?? null,
          },
        }),
      ]);

      revalidatePath("/pacientes");
      return {
        success: true,
        message: `Documento enviado por e-mail para ${email}.`,
        data: { channel: "EMAIL", shareUrl, sentAt: now.toISOString() },
      };
    }

    // WhatsApp channels (WHATSAPP_CLOUD or WHATSAPP_LINK)
    const phoneE164 = normalizeBrazilWhatsAppPhone(doc.patient.phone);
    if (!phoneE164) {
      return {
        success: false,
        message: "Cadastre um WhatsApp válido no perfil do paciente antes de enviar.",
      };
    }

    const messageText = buildClinicalDocumentWhatsAppMessage({
      patientName: doc.patient.name,
      documentType: docType,
      documentCode: doc.documentCode,
      shareUrl,
      professionalName: prof.name,
      issuedAt: doc.issuedAt,
      neutralCopy: Boolean(configRow?.whatsappNeutralCopy),
    });

    if (parsed.data.channel === "WHATSAPP_CLOUD") {
      const prePersistWa = await prisma.clinicalDocument.updateMany({
        where: { id: doc.id, userId: authCheck.userId, status: { not: "REVOKED" }, revokedAt: null },
        data: { shareTokenHash: tokenHash, shareExpiresAt },
      });
      if (prePersistWa.count !== 1) {
        return { success: false, message: "Este documento foi revogado e não pode ser enviado." };
      }

      const waRes = await sendWhatsAppDocumentMessage({
        phoneE164,
        body: messageText,
      });

      if (!waRes.ok) {
        await prisma.clinicalDocumentDeliveryLog.create({
          data: {
            userId: authCheck.userId,
            documentId: doc.id,
            channel: "WHATSAPP_CLOUD",
            recipient: phoneE164,
            status: "FAILED",
            errorMessage: waRes.errorCode ?? "Falha no envio via WhatsApp Cloud.",
          },
        });
        return {
          success: false,
          message:
            waRes.errorCode === "WHATSAPP_NOT_CONFIGURED"
              ? "A API do WhatsApp Cloud não está configurada. Use o envio rápido pelo WhatsApp (wa.me)."
              : "Não foi possível enviar via WhatsApp Cloud agora. Tente pelo envio rápido (wa.me).",
        };
      }

      const now = new Date();
      await prisma.$transaction([
        prisma.clinicalDocument.updateMany({
          where: { id: doc.id, userId: authCheck.userId, status: { not: "REVOKED" }, revokedAt: null },
          data: {
            status: "SENT",
            sentAt: now,
          },
        }),
        prisma.clinicalDocumentDeliveryLog.create({
          data: {
            userId: authCheck.userId,
            documentId: doc.id,
            channel: "WHATSAPP_CLOUD",
            recipient: phoneE164,
            status: "SENT",
            providerMessageId: waRes.providerMessageId,
          },
        }),
      ]);

      revalidatePath("/pacientes");
      return {
        success: true,
        message: "Documento enviado automaticamente pelo WhatsApp!",
        data: { channel: "WHATSAPP_CLOUD", shareUrl, sentAt: now.toISOString() },
      };
    }

    // WHATSAPP_LINK (1-click wa.me)
    const whatsappUrl = buildWhatsAppUrl(phoneE164, messageText);
    if (!whatsappUrl) {
      return { success: false, message: "Número de WhatsApp inválido." };
    }

    const now = new Date();
    const updatedLink = await prisma.$transaction(async (tx) => {
      const res = await tx.clinicalDocument.updateMany({
        where: { id: doc.id, userId: authCheck.userId, status: { not: "REVOKED" }, revokedAt: null },
        data: {
          shareTokenHash: tokenHash,
          shareExpiresAt,
          status: "SENT",
          sentAt: now,
        },
      });
      if (res.count !== 1) return false;

      await tx.clinicalDocumentDeliveryLog.create({
        data: {
          userId: authCheck.userId,
          documentId: doc.id,
          channel: "WHATSAPP_LINK",
          recipient: phoneE164,
          status: "SENT",
        },
      });
      return true;
    });

    if (!updatedLink) {
      return { success: false, message: "Este documento foi revogado e não pode ser enviado." };
    }

    revalidatePath("/pacientes");
    return {
      success: true,
      message: "Mensagem pronta! Abrindo o WhatsApp...",
      data: {
        channel: "WHATSAPP_LINK",
        whatsappUrl,
        shareUrl,
        sentAt: now.toISOString(),
      },
    };
  } catch (error) {
    logSafeError("sendClinicalDocumentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível enviar o documento agora."),
    };
  }
}

/**
 * Revokes a psychological document and invalidates its public share link immediately.
 */
export async function revokeClinicalDocumentAction(documentId: string): Promise<ActionResult> {
  const authCheck = await requireProUserId();
  if (!authCheck.ok) {
    return { success: false, message: authCheck.message };
  }

  try {
    const doc = await prisma.clinicalDocument.findFirst({
      where: { id: documentId, userId: authCheck.userId },
      select: { id: true, status: true },
    });
    if (!doc) {
      return { success: false, message: "Documento não encontrado." };
    }

    await prisma.clinicalDocument.update({
      where: { id: doc.id },
      data: {
        status: "REVOKED",
        shareTokenHash: null,
        revokedAt: new Date(),
      },
    });

    revalidatePath("/pacientes");
    return {
      success: true,
      message: "Documento revogado. O link compartilhado foi desativado.",
    };
  } catch (error) {
    logSafeError("revokeClinicalDocumentAction", error);
    return {
      success: false,
      message: getFriendlyErrorMessage(error, "Não foi possível revogar o documento agora."),
    };
  }
}
