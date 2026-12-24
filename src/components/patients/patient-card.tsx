"use client";

import * as React from "react";
import { CalendarClock, FileLock2, FileText, History, Mail, MessageCircle, Package, Pencil, Phone, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import type { PatientDTO } from "@/actions/patients";
import { buildWhatsAppUrl, extractFirstName, formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { formatCPF } from "@/modules/clinical/domain/clinic-utils";

interface PatientCardProps {
  patient: PatientDTO;
  busyPackage: boolean;
  onEdit: (patient: PatientDTO) => void;
  onDelete: (patient: PatientDTO) => void;
  onOpenHistory: (patient: PatientDTO, tab: "sessions" | "notes" | "documents") => void;
  onAddPackage: (patient: PatientDTO, count: number) => void;
}

export function PatientCard({
  patient: p,
  busyPackage,
  onEdit,
  onDelete,
  onOpenHistory,
  onAddPackage,
}: PatientCardProps) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-5 shadow-[0_1px_2px_rgba(0,27,94,0.04)] transition-all hover:border-[#005EFF]/30 hover:shadow-md">
      <div className="space-y-3.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h3 className="discreet-blur truncate text-[15px] font-semibold text-[#0F1D3A]">{p.name}</h3>
            <div className="discreet-blur mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#51607A]">
              {p.phone && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Phone className="h-3 w-3 text-[#005EFF]/80" />
                  {p.phone}
                </span>
              )}
              {p.cpf && <span className="tabular-nums">CPF: {formatCPF(p.cpf)}</span>}
              {p.email && (
                <span className="inline-flex items-center gap-1 truncate">
                  <Mail className="h-3 w-3 text-[#005EFF]/80" />
                  {p.email}
                </span>
              )}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {typeof p.defaultPriceCents === "number" && p.defaultPriceCents > 0 && (
              <Badge
                variant="purpleSoft"
                className="discreet-blur mr-1 shrink-0 font-semibold tabular-nums"
              >
                {formatBRL(p.defaultPriceCents)}
              </Badge>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onEdit(p)}
              aria-label={`Editar ${p.name}`}
              className="h-8 w-8 rounded-lg text-[#51607A] hover:bg-[#005EFF]/10 hover:text-[#005EFF]"
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Excluir ${p.name}`}
                  className="h-8 w-8 rounded-lg text-[#51607A]/75 hover:bg-red-50 hover:text-[#C62828]"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Remover cadastro de {p.name}?</AlertDialogTitle>
                  <AlertDialogDescription>
                    Os agendamentos já registrados na agenda serão mantidos, apenas o perfil do paciente será removido.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancelar</AlertDialogCancel>
                  <AlertDialogAction onClick={() => onDelete(p)}>Remover paciente</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant={p.packageCredits > 0 ? "purpleSoft" : "secondary"}
            className="gap-1 font-medium"
          >
            <Package className="h-3 w-3" />
            Pacote: {p.packageCredits}
            {p.packageTotal > 0 ? `/${p.packageTotal}` : ""} {p.packageCredits === 1 ? "crédito" : "créditos"}
          </Badge>
          <Badge
            variant="secondary"
            className="gap-1 bg-[#F5F8FD] font-medium text-[#51607A]"
          >
            <CalendarClock className="h-3 w-3 text-[#005EFF]/75" />
            {p.appointmentCount} {p.appointmentCount === 1 ? "sessão" : "sessões"}
          </Badge>
          {p.unpaidCount > 0 && (
            <Badge
              variant="outline"
              className="border-amber-200 bg-amber-50 text-[11px] font-medium text-amber-800"
            >
              {p.unpaidCount} pendente{p.unpaidCount > 1 ? "s" : ""}
            </Badge>
          )}
        </div>

        {p.notes && <p className="discreet-blur line-clamp-2 text-xs text-[#51607A]">{p.notes}</p>}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-1.5 border-t border-[#DFE6F2] pt-3.5">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onOpenHistory(p, "sessions")}
          className="h-8 rounded-lg border-[#DFE6F2] bg-white px-2.5 text-xs font-medium text-[#0F1D3A] hover:border-[#005EFF]/35 hover:bg-[#F5F8FD]"
        >
          <History className="h-3.5 w-3.5 text-[#005EFF]" />
          Histórico
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onOpenHistory(p, "notes")}
          className="h-8 rounded-lg border-[#DFE6F2] bg-white px-2.5 text-xs font-medium text-[#0F1D3A] hover:border-[#005EFF]/35 hover:bg-[#F5F8FD]"
        >
          <FileLock2 className="h-3.5 w-3.5 text-[#005EFF]" />
          Prontuário
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onOpenHistory(p, "documents")}
          className="h-8 rounded-lg border-[#DFE6F2] bg-white px-2.5 text-xs font-medium text-[#0F1D3A] hover:border-[#005EFF]/35 hover:bg-[#F5F8FD]"
        >
          <FileText className="h-3.5 w-3.5 text-[#005EFF]" />
          Documentos
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={busyPackage}
          onClick={() => onAddPackage(p, 4)}
          className="h-8 rounded-lg border-[#DFE6F2] bg-white px-2.5 text-xs font-medium text-[#0F1D3A] hover:border-[#005EFF]/35 hover:bg-[#F5F8FD]"
        >
          <Package className="h-3.5 w-3.5 text-[#005EFF]" />
          {busyPackage ? "..." : "+4 Pacote"}
        </Button>
        {p.phone && (
          <Button
            asChild
            variant="outline"
            size="sm"
            className="ml-auto h-8 rounded-lg border-emerald-200 bg-emerald-50/40 px-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-50"
          >
            <a
              href={buildWhatsAppUrl(p.phone, `Olá ${extractFirstName(p.name)}, tudo bem?`)}
              target="_blank"
              rel="noopener noreferrer"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </a>
          </Button>
        )}
      </div>
    </div>
  );
}
