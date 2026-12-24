"use server";

import { headers } from "next/headers";
import {
  normalizeDocumentCode,
  normalizeSha256Hex,
} from "@/modules/clinical/infrastructure/document-security";
import {
  checkDistributedRateLimit,
  formatRateLimitMessage,
  getClientIpFromHeaders,
} from "@/shared/security/rate-limit";
import { logSafeError } from "@/shared/observability/log-safe-error";
import type { ActionResult } from "@/shared/contracts/action-result";
import {
  lookupPublicDocumentVerificationByCode,
  verifyClinicalDocumentPdfHashByCode,
  type PublicDocumentVerificationDTO,
} from "@/modules/clinical/application/document-verification.application";

export type { PublicDocumentVerificationDTO };

/**
 * Looks up a clinical document's public authenticity metadata by its `DOC-XXXXXXXX` code.
 * Rate-limited by IP and strictly free of patient PII.
 */
export async function lookupPublicDocumentVerificationAction(
  rawCode: string
): Promise<ActionResult<PublicDocumentVerificationDTO>> {
  const normalizedCode = normalizeDocumentCode(rawCode);
  if (!normalizedCode) {
    return {
      success: false,
      message: "Código inválido. Informe um código no formato DOC-XXXXXXXX.",
    };
  }

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(`doc-verify-lookup:${ip}`, {
    limit: 30,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(rate.retryAfterSeconds),
    };
  }

  try {
    return await lookupPublicDocumentVerificationByCode(normalizedCode);
  } catch (error) {
    logSafeError("lookupPublicDocumentVerificationAction", error);
    return {
      success: false,
      message: "Não foi possível verificar este documento agora. Tente novamente em instantes.",
    };
  }
}

/**
 * Verifies a client-computed SHA-256 hash of a PDF file against the canonical PDF bytes.
 */
export async function verifyClinicalDocumentPdfHashAction(input: {
  documentCode: string;
  pdfSha256: string;
}): Promise<ActionResult<{ matched: boolean; status: "VALID" | "REVOKED" }>> {
  const normalizedCode = normalizeDocumentCode(input.documentCode);
  if (!normalizedCode) {
    return {
      success: false,
      message: "Código de documento inválido.",
    };
  }

  const normalizedHash = normalizeSha256Hex(input.pdfSha256);
  if (!normalizedHash) {
    return {
      success: false,
      message: "Hash SHA-256 inválido. Selecione um arquivo PDF válido.",
    };
  }

  const reqHeaders = await headers();
  const ip = getClientIpFromHeaders(reqHeaders);
  const rate = await checkDistributedRateLimit(`doc-verify-hash:${ip}`, {
    limit: 20,
    windowMs: 15 * 60_000,
  });
  if (!rate.allowed) {
    return {
      success: false,
      message: formatRateLimitMessage(rate.retryAfterSeconds),
    };
  }

  try {
    return await verifyClinicalDocumentPdfHashByCode(normalizedCode, normalizedHash);
  } catch (error) {
    logSafeError("verifyClinicalDocumentPdfHashAction", error);
    return {
      success: false,
      message: "Não foi possível validar o arquivo PDF agora. Tente novamente em instantes.",
    };
  }
}
