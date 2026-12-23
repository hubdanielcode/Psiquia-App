"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Copy, ExternalLink, HeartHandshake, Instagram, Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

interface ShareLinksCardProps {
  bioLink: string | null;
  referralLink: string | null;
  whatsappReferralShareUrl: string | null;
  copiedKey: string | null;
  onCopy: (key: string, text: string, label: string) => void;
}

export function ShareLinksCard({
  bioLink,
  referralLink,
  whatsappReferralShareUrl,
  copiedKey,
  onCopy,
}: ShareLinksCardProps) {
  return (
    <Card className="rounded-2xl border-[#DFE6F2] shadow-xs lg:col-span-5">
      <CardHeader className="pb-4">
        <CardTitle className="text-lg font-bold text-[#0F1D3A]">Compartilhe sua agenda</CardTitle>
        <CardDescription className="text-[#51607A]">
          Envie seu link direto no Instagram ou WhatsApp. Pacientes com histórico anterior com você continuam sem
          comissão; enquanto seu perfil estiver na Vitrine, a taxa da 1ª sessão aplica-se a novos pacientes.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {bioLink && referralLink ? (
          <>
            <div className="space-y-3 rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/70 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EBF3FF] text-[#005EFF]">
                    <Instagram className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-[#0F1D3A]">Para Instagram e redes sociais</p>
                    <p className="text-xs text-[#51607A]">Ideal para colocar na bio ou no cartão de visitas</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onCopy("bio", bioLink, "Link para redes sociais")}
                  className="h-9 flex-1 gap-1.5 rounded-xl bg-white text-xs font-semibold"
                >
                  {copiedKey === "bio" ? <Check className="h-3.5 w-3.5 text-[#0D9488]" /> : <Copy className="h-3.5 w-3.5 text-[#005EFF]" />}
                  {copiedKey === "bio" ? "Link copiado" : "Copiar link"}
                </Button>
                <Button
                  asChild
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-9 gap-1.5 rounded-xl text-xs font-medium text-[#51607A] hover:text-[#0F1D3A]"
                >
                  <Link
                    href={bioLink}
                    target="_blank"
                  >
                    Visualizar
                    <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </Button>
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/70 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#ECFDFB] text-[#0D9488]">
                    <HeartHandshake className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-[#0F1D3A]">Para indicações de pacientes</p>
                    <p className="text-xs text-[#51607A]">Mensagem pronta para enviar no WhatsApp</p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {whatsappReferralShareUrl && (
                  <Button
                    asChild
                    type="button"
                    size="sm"
                    className="h-9 flex-1 gap-1.5 rounded-xl bg-[#0D9488] text-xs font-semibold text-white hover:bg-[#0F766E]"
                  >
                    <a
                      href={whatsappReferralShareUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                      Enviar no WhatsApp
                    </a>
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => onCopy("ref", referralLink, "Link de indicação")}
                  className="h-9 gap-1.5 rounded-xl bg-white text-xs font-semibold"
                >
                  {copiedKey === "ref" ? <Check className="h-3.5 w-3.5 text-[#0D9488]" /> : <Copy className="h-3.5 w-3.5 text-[#0D9488]" />}
                  {copiedKey === "ref" ? "Copiado" : "Copiar"}
                </Button>
              </div>
            </div>
          </>
        ) : (
          <div className="space-y-3 rounded-2xl border border-dashed border-[#D6D3E3] bg-[#F5F8FD]/50 p-6 text-center">
            <p className="text-sm font-semibold text-[#0F1D3A]">Sua agenda online ainda não está ativa</p>
            <p className="text-xs leading-relaxed text-[#51607A]">
              Ative seu link de agendamento para compartilhar seus horários no Instagram e no WhatsApp.
            </p>
            <Button
              asChild
              size="sm"
              variant="outline"
              className="rounded-xl border-[#005EFF]/30 text-[#005EFF] hover:bg-[#EBF3FF]"
            >
              <Link href="/fiscal">Criar meu link de agenda</Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
