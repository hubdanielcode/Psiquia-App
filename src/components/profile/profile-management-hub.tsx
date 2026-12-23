"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowRight, Cookie, CreditCard, FileText, Megaphone, Plug } from "lucide-react";
import type { ProfileHubDTO } from "@/actions/profile";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

interface ProfileManagementHubProps {
  initialData: ProfileHubDTO;
  isProfessional: boolean;
  onOpenCookieSettings: () => void;
}

export function ProfileManagementHub({
  initialData,
  isProfessional,
  onOpenCookieSettings,
}: ProfileManagementHubProps) {
  const managementCards = [
    {
      href: "/fiscal",
      title: "Recibos e Agenda Online",
      description: "Configure seu link de agendamento, CPF profissional, chave Pix e emissão de recibos.",
      icon: FileText,
      iconBg: "bg-[#EBF3FF] text-[#005EFF]",
      status: initialData.bookingEnabled ? "Agenda ativa" : "Não ativada",
      statusPositive: initialData.bookingEnabled,
    },
    {
      href: "/divulgacao",
      title: "Divulgar meu consultório",
      description: "Ative sua presença na Vitrine de Psicólogos e compartilhe sua agenda online.",
      icon: Megaphone,
      iconBg: "bg-[#EBF3FF] text-[#005EFF]",
      status: initialData.directoryListed ? "Na Vitrine" : "Oculto",
      statusPositive: initialData.directoryListed,
    },
    {
      href: "/integracoes",
      title: "Integrações (WhatsApp & Meet)",
      description: "Conecte o Google Agenda/Meet e ative lembretes automáticos de confirmação no WhatsApp.",
      icon: Plug,
      iconBg: "bg-[#ECFDFB] text-[#0D9488]",
      status: initialData.googleCalendarConnected || initialData.whatsappRemindersEnabled ? "Conectado" : "Configurar",
      statusPositive: initialData.googleCalendarConnected || initialData.whatsappRemindersEnabled,
    },
    {
      href: "/planos",
      title: "Plano e Cobrança",
      description: "Acompanhe seu plano atual, limite de agendamentos, faturas e assinatura.",
      icon: CreditCard,
      iconBg: "bg-[#EBF0F8] text-[#0F1D3A]",
      status: initialData.isUltra ? "Psiquia Ultra" : initialData.isPro ? "Psiquia Pro" : "Plano Gratuito",
      statusPositive: initialData.isPro,
    },
  ];

  return (
    <div className="space-y-3">
      {isProfessional && (
        <>
          <div>
            <h2 className="text-lg font-bold text-[#0F1D3A]">Gerenciar consultório</h2>
            <p className="text-xs text-[#51607A]">Acesse rapidamente suas ferramentas de agenda, divulgação, integrações e assinatura.</p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {managementCards.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="group flex flex-col justify-between rounded-2xl border border-[#DFE6F2] bg-white p-5 shadow-xs transition-all hover:border-[#005EFF]/40 hover:shadow-[0_10px_28px_rgba(0,94,255,0.07)]"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${item.iconBg}`}>
                        <Icon className="h-5 w-5" />
                      </span>
                      <Badge
                        variant="outline"
                        className={`rounded-full text-[11px] font-medium ${
                          item.statusPositive ? "border-[#0D9488]/30 bg-[#ECFDFB] text-[#0F766E]" : "border-[#DFE6F2] bg-[#F5F8FD] text-[#51607A]"
                        }`}
                      >
                        {item.status}
                      </Badge>
                    </div>
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-[#0F1D3A] transition-colors group-hover:text-[#005EFF]">{item.title}</h3>
                      <p className="text-xs leading-relaxed text-[#51607A]">{item.description}</p>
                    </div>
                  </div>

                  <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#005EFF]">
                    Abrir
                    <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                  </div>
                </Link>
              );
            })}
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DFE6F2] bg-white p-4 shadow-xs">
        <div className="flex items-center gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EBF0F8] text-[#51607A]">
            <Cookie className="h-4 w-4" />
          </span>
          <div>
            <p className="text-sm font-semibold text-[#0F1D3A]">Privacidade e Cookies</p>
            <p className="text-xs text-[#51607A]">Revise ou altere suas preferências de cookies quando quiser.</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenCookieSettings}
          className="h-9 rounded-xl text-xs font-semibold"
        >
          Configurar cookies
        </Button>
      </div>
    </div>
  );
}
