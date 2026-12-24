"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calendar, CalendarClock, Download, ExternalLink, FileText, Loader2, MessageSquare, Search, Star, Video } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { PatientPortalAppointmentDTO, PatientPortalDocumentDTO } from "@/actions/patient-portal";
import { upsertAppointmentReviewAction } from "@/actions/reviews";
import { CLINICAL_DOCUMENT_TYPE_META } from "@/modules/clinical/domain/clinical-documents";
import { formatDateDDMMYY, formatHourUTC3 } from "@/shared/datetime/date-utils";
import { formatConfirmationStatusLabel, normalizeConfirmationStatus } from "@/modules/appointments/domain/confirmation-status";
import { canReviewAppointment, REVIEW_MAX_COMMENT_LENGTH, type AppointmentReviewDTO } from "@/modules/reviews/domain/reviews";

interface PatientPortalClientProps {
  userName: string;
  canAccessProfessional?: boolean;
  appointments: PatientPortalAppointmentDTO[];
  documents: PatientPortalDocumentDTO[];
}

export function PatientPortalClient({
  userName,
  canAccessProfessional = false,
  appointments,
  documents,
}: PatientPortalClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState<"appointments" | "documents">("appointments");
  const [reviewsByAppointment, setReviewsByAppointment] = React.useState<Record<string, AppointmentReviewDTO>>(() => {
    const initial: Record<string, AppointmentReviewDTO> = {};
    for (const appt of appointments) {
      if (appt.existingReview) {
        initial[appt.id] = appt.existingReview;
      }
    }
    return initial;
  });
  const [reviewTarget, setReviewTarget] = React.useState<PatientPortalAppointmentDTO | null>(null);
  const [reviewRating, setReviewRating] = React.useState<number>(5);
  const [reviewComment, setReviewComment] = React.useState<string>("");
  const [reviewSessionOccurred, setReviewSessionOccurred] = React.useState<boolean>(true);
  const [savingReview, setSavingReview] = React.useState(false);

  const now = new Date();
  const nowMs = now.getTime();
  const upcoming = appointments.filter((a) => new Date(a.date).getTime() >= nowMs);
  const past = appointments.filter((a) => new Date(a.date).getTime() < nowMs);

  const openReviewModal = (appt: PatientPortalAppointmentDTO) => {
    const saved = reviewsByAppointment[appt.id] ?? appt.existingReview;
    setReviewTarget(appt);
    setReviewRating(saved ? saved.rating : 5);
    setReviewComment(saved?.comment ?? "");
    setReviewSessionOccurred(saved ? saved.sessionOccurred : true);
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewTarget) return;
    setSavingReview(true);
    try {
      const res = await upsertAppointmentReviewAction({
        appointmentId: reviewTarget.id,
        rating: reviewRating,
        comment: reviewComment.trim() || null,
        sessionOccurred: reviewSessionOccurred,
      });
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      setReviewsByAppointment((prev) => ({
        ...prev,
        [reviewTarget.id]: res.data!,
      }));
      toast.success(res.message);
      setReviewTarget(null);
      router.refresh();
    } catch {
      toast.error("Não foi possível salvar sua avaliação agora.");
    } finally {
      setSavingReview(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <Badge
            variant="purpleSoft"
            className="mb-2 font-medium"
          >
            Área do Paciente
          </Badge>
          <h1 className="text-2xl font-semibold tracking-tight text-[#1E1B29] sm:text-3xl">Minhas Consultas</h1>
          <p className="mt-1 text-sm text-[#5B566E]">
            Olá, <strong className="font-semibold text-[#1E1B29]">{userName}</strong>. Acompanhe suas consultas e documentos psicológicos emitidos
            pelo Psiquia.
          </p>
        </div>

        <Button
          asChild
          className="h-10 gap-2 rounded-xl px-5 font-semibold shadow-sm"
        >
          <Link href="/psicologos">
            <Search className="h-4 w-4" />
            Encontrar Psicólogo
          </Link>
        </Button>
      </div>

      {!canAccessProfessional && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#005EFF]/20 bg-[#EBF3FF]/50 px-4 py-3">
          <p className="text-xs text-[#0F1D3A]">
            <strong className="font-semibold">É psicólogo(a)?</strong> Informe seu CRP e CPF para ativar sua agenda clínica e sair do modo paciente.
          </p>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="h-8 rounded-xl border-[#005EFF]/35 bg-white text-xs font-semibold text-[#005EFF] hover:bg-[#EBF3FF]"
          >
            <Link href="/ativar-psicologo">Ativar conta de psicólogo</Link>
          </Button>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "appointments" | "documents")}
        className="w-full"
      >
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger
            value="appointments"
            className="gap-1.5 text-xs"
          >
            <Calendar className="h-3.5 w-3.5" />
            Consultas ({appointments.length})
          </TabsTrigger>
          <TabsTrigger
            value="documents"
            className="gap-1.5 text-xs"
          >
            <FileText className="h-3.5 w-3.5" />
            Meus Documentos ({documents.length})
          </TabsTrigger>
        </TabsList>
      </Tabs>

      {activeTab === "documents" ? (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[#005EFF]">
            Laudos, Atestados, Encaminhamentos e Declarações ({documents.length})
          </h2>

          {documents.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E4E2EE] bg-white p-8 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#005EFF]/10 text-[#005EFF]">
                <FileText className="h-5 w-5" />
              </div>
              <h3 className="mt-3 text-base font-semibold text-[#1E1B29]">Nenhum documento disponível ainda</h3>
              <p className="mt-1 text-sm text-[#5B566E]">
                Quando seu psicólogo enviar um laudo, atestado, encaminhamento ou declaração para você, ele aparecerá automaticamente aqui para
                download em PDF.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {documents.map((doc) => {
                const meta = CLINICAL_DOCUMENT_TYPE_META[doc.documentType];
                return (
                  <div
                    key={doc.id}
                    className="flex flex-col gap-3 rounded-2xl border border-[#E4E2EE] bg-white p-5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="purpleSoft"
                          className="text-[11px] font-medium"
                        >
                          {meta.shortLabel}
                        </Badge>
                        <span className="font-mono text-[11px] text-[#5B566E]">{doc.documentCode}</span>
                      </div>
                      <p className="text-base font-semibold text-[#1E1B29]">{doc.title}</p>
                      <p className="text-xs text-[#5B566E]">
                        {doc.professionalName}
                        {doc.professionalRegistry ? ` • ${doc.professionalRegistry}` : ""}
                      </p>
                      <p className="text-xs text-[#5B566E] tabular-nums">
                        Atendimento: {formatDateDDMMYY(new Date(doc.sessionDate))} • Emitido em {formatDateDDMMYY(new Date(doc.issuedAt))}
                      </p>
                    </div>

                    <Button
                      asChild
                      size="sm"
                      className="h-9 shrink-0 gap-1.5 rounded-xl bg-[#005EFF] px-4 text-xs font-semibold text-white hover:bg-[#004BCE]"
                    >
                      <a
                        href={`/api/patient/documents/${doc.id}/pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Baixar PDF
                      </a>
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#005EFF]">Próximas sessões ({upcoming.length})</h2>

            {upcoming.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#E4E2EE] bg-white p-8 text-center">
                <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#005EFF]/10 text-[#005EFF]">
                  <Calendar className="h-5 w-5" />
                </div>
                <h3 className="mt-3 text-base font-semibold text-[#1E1B29]">Nenhuma sessão futura agendada</h3>
                <p className="mt-1 text-sm text-[#5B566E]">
                  Quando você marcar uma consulta pelo link de um psicólogo, ela aparecerá automaticamente aqui.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {upcoming.map((appt) => {
                  const dateObj = new Date(appt.date);
                  const status = normalizeConfirmationStatus(appt.confirmationStatus);
                  const rawCallLink = appt.meetLink || appt.whatsappCallLink;
                  const callLink = rawCallLink && /^https:\/\//i.test(rawCallLink.trim()) ? rawCallLink.trim() : null;

                  return (
                    <div
                      key={appt.id}
                      className="flex flex-col gap-3 rounded-2xl border border-[#E4E2EE] bg-white p-5 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-base font-semibold text-[#1E1B29]">{appt.professionalName}</p>
                          {appt.professionalRegistry && (
                            <Badge
                              variant="purpleSoft"
                              className="text-[11px] font-medium"
                            >
                              {appt.professionalRegistry}
                            </Badge>
                          )}
                        </div>
                        <p className="flex items-center gap-2 text-xs text-[#5B566E] tabular-nums">
                          <CalendarClock className="h-3.5 w-3.5 text-[#005EFF]" />
                          <span>
                            {formatDateDDMMYY(dateObj)} às {formatHourUTC3(dateObj)} • {appt.durationMinutes} min
                          </span>
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Badge
                          variant="secondary"
                          className="bg-[#F6F5FA] text-xs font-medium text-[#5B566E]"
                        >
                          {formatConfirmationStatusLabel(status)}
                        </Badge>
                        {callLink && (
                          <Button
                            asChild
                            size="sm"
                            className="h-8 gap-1.5 rounded-lg bg-[#005EFF] text-xs text-white hover:bg-[#004BCE]"
                          >
                            <a
                              href={callLink}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Video className="h-3.5 w-3.5" />
                              Entrar na sala
                            </a>
                          </Button>
                        )}
                        {appt.bookingSlug && (
                          <Button
                            asChild
                            size="sm"
                            variant="outline"
                            className="h-8 gap-1 rounded-lg border-[#E4E2EE] text-xs"
                          >
                            <Link href={`/agendar/${appt.bookingSlug}`}>
                              Agendar novamente
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {past.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#51607A]">Histórico anterior ({past.length})</h2>
              <div className="space-y-2.5">
                {past.map((appt) => {
                  const dateObj = new Date(appt.date);
                  const eligibility = canReviewAppointment(dateObj, appt.durationMinutes, now);
                  const savedReview = reviewsByAppointment[appt.id] ?? appt.existingReview;

                  return (
                    <div
                      key={appt.id}
                      className="rounded-xl border border-[#DFE6F2] bg-white px-4 py-3.5 text-sm shadow-(--shadow-sm)"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#0F1D3A]">{appt.professionalName}</p>
                          <p className="text-xs text-[#51607A] tabular-nums">
                            {formatDateDDMMYY(dateObj)} às {formatHourUTC3(dateObj)} • {appt.durationMinutes} min
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          {eligibility.allowed && (
                            <Button
                              type="button"
                              size="sm"
                              variant={savedReview ? "outline" : "default"}
                              onClick={() => openReviewModal(appt)}
                              className="h-8 gap-1.5 rounded-lg text-xs"
                            >
                              <Star className={`h-3.5 w-3.5 ${savedReview ? "fill-amber-400 text-amber-500" : ""}`} />
                              {savedReview ? "Editar avaliação" : "Avaliar psicólogo"}
                            </Button>
                          )}
                          {appt.bookingSlug && (
                            <Button
                              asChild
                              size="sm"
                              variant="ghost"
                              className="h-8 text-xs text-[#005EFF]"
                            >
                              <Link href={`/agendar/${appt.bookingSlug}`}>Agendar nova sessão</Link>
                            </Button>
                          )}
                        </div>
                      </div>

                      {savedReview && (
                        <div className="mt-3 rounded-lg border border-[#DFE6F2] bg-[#F5F8FD] px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <div
                              className="inline-flex items-center gap-0.5"
                              aria-label={`Nota ${savedReview.rating} de 5 estrelas`}
                            >
                              {[1, 2, 3, 4, 5].map((n) => (
                                <Star
                                  key={n}
                                  className={`h-3.5 w-3.5 ${n <= savedReview.rating ? "fill-amber-400 text-amber-500" : "text-[#CBD5E1]"}`}
                                />
                              ))}
                              <span className="ml-1.5 text-xs font-semibold text-[#0F1D3A] tabular-nums">{savedReview.rating}/5</span>
                            </div>
                            <Badge
                              variant={savedReview.sessionOccurred ? "teal" : "secondary"}
                              className="text-[10px]"
                            >
                              {savedReview.sessionOccurred ? "Consulta realizada" : "Consulta não aconteceu"}
                            </Badge>
                          </div>
                          {savedReview.comment && (
                            <p className="mt-1.5 text-xs leading-relaxed text-[#51607A]">&ldquo;{savedReview.comment}&rdquo;</p>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          )}
        </>
      )}

      {/* Verified Patient Review Dialog (0-5 stars + comment) */}
      <Dialog
        open={Boolean(reviewTarget)}
        onOpenChange={(open) => {
          if (!open && !savingReview) setReviewTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-[#001B5E]">Avaliar atendimento</DialogTitle>
            <DialogDescription>
              {reviewTarget
                ? `Compartilhe sua experiência com ${reviewTarget.professionalName} na sessão de ${formatDateDDMMYY(new Date(reviewTarget.date))}.`
                : "Avalie sua consulta."}
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={handleSubmitReview}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-[#0F1D3A]">A consulta aconteceu?</Label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setReviewSessionOccurred(true)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                    reviewSessionOccurred
                      ? "border-[#0D9488] bg-[#ECFDFB] text-[#0F766E] ring-1 ring-[#0D9488]"
                      : "border-[#DFE6F2] bg-white text-[#51607A] hover:border-[#C2D1E8]"
                  }`}
                >
                  Sim, aconteceu
                </button>
                <button
                  type="button"
                  onClick={() => setReviewSessionOccurred(false)}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all cursor-pointer ${
                    !reviewSessionOccurred
                      ? "border-[#005EFF] bg-[#EBF3FF] text-[#004AD4] ring-1 ring-[#005EFF]"
                      : "border-[#DFE6F2] bg-white text-[#51607A] hover:border-[#C2D1E8]"
                  }`}
                >
                  Não aconteceu
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-[#0F1D3A]">Nota (0 a 5 estrelas)</Label>
                <span className="text-xs font-bold text-[#001B5E] tabular-nums">{reviewRating} de 5</span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setReviewRating(0)}
                  aria-pressed={reviewRating === 0}
                  className={`h-9 rounded-lg border px-2.5 text-xs font-semibold transition-colors cursor-pointer ${
                    reviewRating === 0
                      ? "border-[#005EFF] bg-[#EBF3FF] text-[#004AD4]"
                      : "border-[#DFE6F2] bg-white text-[#51607A] hover:bg-[#F5F8FD]"
                  }`}
                >
                  0 ★
                </button>

                <div
                  className="flex items-center gap-1"
                  role="radiogroup"
                  aria-label="Selecionar nota em estrelas"
                >
                  {[1, 2, 3, 4, 5].map((starValue) => {
                    const active = starValue <= reviewRating;
                    return (
                      <button
                        key={starValue}
                        type="button"
                        role="radio"
                        aria-checked={reviewRating === starValue}
                        aria-label={`${starValue} ${starValue === 1 ? "estrela" : "estrelas"}`}
                        onClick={() => setReviewRating(starValue)}
                        className="rounded-lg p-1.5 transition-transform hover:scale-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005EFF]/35 cursor-pointer"
                      >
                        <Star
                          className={`h-6 w-6 transition-colors ${active ? "fill-amber-400 text-amber-500" : "text-[#CBD5E1] hover:text-amber-300"}`}
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="review-comment"
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#0F1D3A]"
                >
                  <MessageSquare className="h-3.5 w-3.5 text-[#005EFF]" />
                  Comentário (opcional)
                </Label>
                <span className="text-[11px] text-[#51607A] tabular-nums">
                  {reviewComment.length}/{REVIEW_MAX_COMMENT_LENGTH}
                </span>
              </div>
              <textarea
                id="review-comment"
                rows={4}
                maxLength={REVIEW_MAX_COMMENT_LENGTH}
                value={reviewComment}
                onChange={(e) => setReviewComment(e.target.value)}
                placeholder="Conte como foi o acolhimento, a pontualidade ou o atendimento..."
                className="w-full resize-none rounded-xl border border-[#D2DCEC] bg-white px-3 py-2.5 text-sm text-[#0F1D3A] placeholder:text-[#51607A]/60 focus:border-[#005EFF] focus:outline-none focus:ring-2 focus:ring-[#005EFF]/20"
              />
              <p className="text-[11px] text-[#51607A]">
                Seu nome aparecerá de forma abreviada (ex.: primeiro nome e inicial) para preservar sua privacidade.
              </p>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={savingReview}
                onClick={() => setReviewTarget(null)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={savingReview}
              >
                {savingReview && <Loader2 className="h-4 w-4 animate-spin" />}
                Salvar avaliação
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
