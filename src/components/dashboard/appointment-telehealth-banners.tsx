"use client";

import * as React from "react";
import { ExternalLink, Loader2, MessageCircle, PhoneCall, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildWhatsAppUrl, normalizeBrazilWhatsAppPhone } from "@/modules/assistant/domain/assistant-utils";
import { masks } from "@/shared/validation/masks";
import {
  buildGoogleMeetHostUrl,
  buildGoogleMeetInviteUrl,
  buildWhatsAppCallInviteUrl,
  normalizeWhatsAppCallLink,
  type WhatsAppVideoSettingsDTO,
} from "@/modules/integrations/domain/whatsapp-video";
import type { AppointmentDTO } from "@/actions/appointments";
import { cn } from "@/lib/utils/cn";

interface TelehealthBannerCardProps {
  tone: "purple" | "green";
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  meta?: React.ReactNode;
  actions: React.ReactNode;
}

const TELEHEALTH_CARD_STYLES = {
  purple: {
    container: "border-[#005EFF]/25 bg-[#EBF3FF]/75",
    title: "text-[#005EFF]",
  },
  green: {
    container: "border-green-200 bg-green-50/75",
    title: "text-green-800",
  },
} as const;

function TelehealthBannerCard({ tone, icon, title, subtitle, meta, actions }: TelehealthBannerCardProps) {
  const styles = TELEHEALTH_CARD_STYLES[tone];
  return (
    <div
      className={cn("flex min-h-18 w-full min-w-0 flex-wrap items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5", styles.container)}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <span className="shrink-0">{icon}</span>
        <div className="min-w-0 flex-1">
          <p className={cn("truncate text-xs font-semibold leading-4", styles.title)}>{title}</p>
          <p className="mt-0.5 truncate text-[11px] leading-4 text-[#51607A]">{subtitle}</p>
          {meta}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">{actions}</div>
    </div>
  );
}

interface AppointmentTelehealthBannersProps {
  appointment: AppointmentDTO;
  liveMeetLink: string | null;
  whatsappCallLink: string;
  whatsappVideoSettings?: WhatsAppVideoSettingsDTO;
  phone: string;
  name: string;
  whatsappNeutralCopy: boolean;
  googleCalendarConnected: boolean;
  googleCalendarEmail: string | null;
  isGeneratingMeet: boolean;
  onGenerateMeetLink: () => void;
}

export function AppointmentTelehealthBanners({
  appointment,
  liveMeetLink,
  whatsappCallLink,
  whatsappVideoSettings,
  phone,
  name,
  whatsappNeutralCopy,
  googleCalendarConnected,
  googleCalendarEmail,
  isGeneratingMeet,
  onGenerateMeetLink,
}: AppointmentTelehealthBannersProps) {
  const activeMeetLink = liveMeetLink ?? appointment.meetLink;
  const effectiveCallLink =
    normalizeWhatsAppCallLink(whatsappCallLink) ??
    normalizeWhatsAppCallLink(appointment.whatsappCallLink) ??
    (whatsappVideoSettings?.enabled ? normalizeWhatsAppCallLink(whatsappVideoSettings.defaultCallLink) : null);
  const effectivePhoneRaw = phone.trim() || appointment.phone || "";
  const hasValidPhone = Boolean(normalizeBrazilWhatsAppPhone(effectivePhoneRaw));
  const patientDisplayName = name.trim() || appointment.name;
  const firstName = patientDisplayName.split(/\s+/)[0] || appointment.name;
  const directMessage = whatsappNeutralCopy
    ? `Olá ${firstName}, tudo bem? Já estou disponível para nossa chamada de vídeo.`
    : `Olá ${firstName}, tudo bem? Já estou pronto(a) para iniciarmos nossa sessão por chamada de vídeo no WhatsApp!`;
  const whatsappLaunchHref = effectiveCallLink ?? buildWhatsAppUrl(effectivePhoneRaw || null, directMessage);

  return (
    <div className="space-y-2.5">
      <TelehealthBannerCard
        tone="purple"
        icon={<Video className="h-4 w-4 text-[#005EFF]" />}
        title="Sala de teleatendimento Google Meet"
        subtitle={
          activeMeetLink
            ? activeMeetLink
            : googleCalendarConnected
              ? "Gere a sala desta consulta no Google Meet em 1 clique"
              : "Abra uma sala instantânea ou conecte o Google Calendar"
        }
        meta={
          activeMeetLink && googleCalendarEmail ? (
            <p className="mt-0.5 truncate text-[10px] leading-3.5 font-semibold text-[#005EFF]/80">
              Organizador: <span className="font-normal text-[#51607A]">{googleCalendarEmail}</span>
            </p>
          ) : null
        }
        actions={
          activeMeetLink ? (
            <>
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1 border-[#005EFF]/25 bg-white px-2.5 text-xs text-[#005EFF] hover:bg-[#EBF3FF]"
              >
                <a
                  href={buildGoogleMeetInviteUrl({
                    meetLink: activeMeetLink,
                    phone: effectivePhoneRaw || null,
                    patientName: patientDisplayName,
                    date: appointment.date,
                    neutralCopy: whatsappNeutralCopy,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Enviar link
                </a>
              </Button>
              <Button
                asChild
                size="sm"
                className="h-8 shrink-0 gap-1 bg-[#005EFF] px-2.5 text-xs font-semibold text-white hover:bg-[#004AD4]"
              >
                <a
                  href={buildGoogleMeetHostUrl(activeMeetLink, googleCalendarEmail)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Entrar
                </a>
              </Button>
            </>
          ) : (
            <>
              {googleCalendarConnected && (
                <Button
                  type="button"
                  size="sm"
                  disabled={isGeneratingMeet}
                  onClick={onGenerateMeetLink}
                  className="h-8 shrink-0 gap-1.5 bg-[#005EFF] px-2.5 text-xs font-semibold text-white hover:bg-[#004AD4]"
                >
                  {isGeneratingMeet ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Video className="h-3.5 w-3.5" />}
                  Gerar sala Meet
                </Button>
              )}
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1 border-[#005EFF]/25 bg-white px-2.5 text-xs text-[#005EFF] hover:bg-[#EBF3FF]"
              >
                <a
                  href={buildGoogleMeetHostUrl("https://meet.google.com/new", googleCalendarEmail)}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Abrir Meet
                </a>
              </Button>
            </>
          )
        }
      />

      <TelehealthBannerCard
        tone="green"
        icon={<PhoneCall className="h-4 w-4 text-green-600" />}
        title="Chamada de vídeo WhatsApp"
        subtitle={
          effectiveCallLink
            ? effectiveCallLink
            : hasValidPhone
              ? `WhatsApp: ${masks.phoneNumber(effectivePhoneRaw)}`
              : "Abre o WhatsApp para iniciar a chamada de vídeo"
        }
        actions={
          <>
            {effectiveCallLink && (
              <Button
                asChild
                size="sm"
                variant="outline"
                className="h-8 shrink-0 gap-1 border-green-200 bg-white px-2.5 text-xs text-green-700 hover:bg-green-50"
              >
                <a
                  href={buildWhatsAppCallInviteUrl({
                    whatsappCallLink: effectiveCallLink,
                    phone: effectivePhoneRaw || null,
                    patientName: patientDisplayName,
                    date: appointment.date,
                    neutralCopy: whatsappNeutralCopy,
                  })}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  Enviar link
                </a>
              </Button>
            )}
            <Button
              asChild
              size="sm"
              className="h-8 shrink-0 gap-1 bg-green-600 px-2.5 text-xs font-semibold text-white hover:bg-green-700"
            >
              <a
                href={whatsappLaunchHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                {effectiveCallLink ? "Entrar" : "Iniciar"}
              </a>
            </Button>
          </>
        }
      />
    </div>
  );
}
