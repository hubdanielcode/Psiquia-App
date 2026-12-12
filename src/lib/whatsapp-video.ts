import {
  buildWhatsAppUrl,
  normalizeBrazilWhatsAppPhone,
} from "./assistant-utils";
import { formatDateDDMMYY, formatHourUTC3 } from "./date-utils";

export interface WhatsAppVideoSettingsDTO {
  enabled: boolean;
  defaultCallLink: string | null;
}

/**
 * Validates and normalizes a WhatsApp Call Link (strictly `https://call.whatsapp.com/video/...`
 * or `https://call.whatsapp.com/voice/...`). Rejects non-HTTPS or foreign hosts.
 */
export function normalizeWhatsAppCallLink(
  raw: string | null | undefined
): string | null {
  const trimmed = (raw ?? "").trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.hostname.toLowerCase() !== "call.whatsapp.com") return null;
    if (!/^\/(video|voice)\/[A-Za-z0-9_-]{6,64}\/?$/.test(parsed.pathname)) {
      return null;
    }
    return `https://call.whatsapp.com${parsed.pathname.replace(/\/$/, "")}`;
  } catch {
    return null;
  }
}

export function isValidWhatsAppCallLink(
  raw: string | null | undefined
): boolean {
  return normalizeWhatsAppCallLink(raw) !== null;
}

/**
 * Resolves the best 1-click launch URL for a WhatsApp Video Call appointment:
 * - If a valid `https://call.whatsapp.com/video/...` link is attached (or clinic default), opens that room directly.
 * - Otherwise, opens the patient's direct WhatsApp chat (or WhatsApp contact picker if phone is omitted) with a ready message.
 */
export function buildWhatsAppVideoCallLaunchUrl(params: {
  whatsappCallLink?: string | null;
  defaultWhatsappCallLink?: string | null;
  videoCallsEnabled?: boolean;
  phone?: string | null;
  patientName: string;
  neutralCopy?: boolean;
  alwaysAllowDirectChat?: boolean;
}): { href: string; mode: "call_link" | "direct_chat" } | null {
  const explicitLink = normalizeWhatsAppCallLink(params.whatsappCallLink);
  if (explicitLink) {
    return { href: explicitLink, mode: "call_link" };
  }

  const fallbackLink = normalizeWhatsAppCallLink(params.defaultWhatsappCallLink);
  if (fallbackLink && (params.videoCallsEnabled || params.alwaysAllowDirectChat)) {
    return { href: fallbackLink, mode: "call_link" };
  }

  const normalizedPhone = normalizeBrazilWhatsAppPhone(params.phone);
  const allowDirect = Boolean(
    params.alwaysAllowDirectChat ||
      (params.videoCallsEnabled && normalizedPhone)
  );
  if (!allowDirect) return null;
  if (!normalizedPhone && !params.alwaysAllowDirectChat) return null;

  const firstName =
    params.patientName.trim().split(/\s+/)[0] || params.patientName;
  const text = params.neutralCopy
    ? `Olá ${firstName}, tudo bem? Já estou disponível para nossa chamada de vídeo.`
    : `Olá ${firstName}, tudo bem? Já estou pronto(a) para iniciarmos nossa sessão por chamada de vídeo no WhatsApp!`;

  return {
    href: buildWhatsAppUrl(normalizedPhone, text),
    mode: "direct_chat",
  };
}

/**
 * Builds a 1-click `wa.me` share link to send a Google Meet link directly to the patient via WhatsApp.
 */
export function buildGoogleMeetInviteUrl(params: {
  meetLink: string;
  phone?: string | null;
  patientName: string;
  date: Date | string;
  neutralCopy?: boolean;
}): string {
  const dateObj =
    params.date instanceof Date ? params.date : new Date(params.date);
  const firstName =
    params.patientName.trim().split(/\s+/)[0] || params.patientName;
  const dateStr = formatDateDDMMYY(dateObj);
  const hourStr = formatHourUTC3(dateObj);
  const eventLabel = params.neutralCopy ? "nosso compromisso" : "nossa sessão";

  const msg = [
    `Olá ${firstName}, tudo bem?`,
    `Segue o link do Google Meet para ${eventLabel} em ${dateStr} às ${hourStr}:`,
    params.meetLink,
  ].join("\n");

  return buildWhatsAppUrl(params.phone, msg);
}

/**
 * Appends `?authuser=<hostEmail>` to a Google Meet URL for the psychologist's own "Entrar" button,
 * ensuring Chrome opens the room using the organizer's Google account instead of defaulting to `authuser=0`.
 * Never use this URL when sharing with patients — share the clean `meetLink` instead.
 */
export function buildGoogleMeetHostUrl(
  meetLink: string,
  hostEmail?: string | null
): string {
  const trimmedEmail = hostEmail?.trim();
  if (!trimmedEmail) return meetLink;

  try {
    const parsed = new URL(meetLink);
    if (parsed.hostname.toLowerCase() !== "meet.google.com") {
      return meetLink;
    }
    parsed.searchParams.set("authuser", trimmedEmail);
    return parsed.toString();
  } catch {
    return meetLink;
  }
}

/**
 * Builds a 1-click `wa.me` share link to send a WhatsApp Call Link directly to the patient.
 */
export function buildWhatsAppCallInviteUrl(params: {
  whatsappCallLink: string;
  phone?: string | null;
  patientName: string;
  date: Date | string;
  neutralCopy?: boolean;
}): string {
  const dateObj =
    params.date instanceof Date ? params.date : new Date(params.date);
  const firstName =
    params.patientName.trim().split(/\s+/)[0] || params.patientName;
  const dateStr = formatDateDDMMYY(dateObj);
  const hourStr = formatHourUTC3(dateObj);
  const eventLabel = params.neutralCopy ? "nosso compromisso" : "nossa sessão";

  const msg = [
    `Olá ${firstName}, tudo bem?`,
    `Segue o link da chamada de vídeo no WhatsApp para ${eventLabel} em ${dateStr} às ${hourStr}:`,
    params.whatsappCallLink,
  ].join("\n");

  return buildWhatsAppUrl(params.phone, msg);
}
