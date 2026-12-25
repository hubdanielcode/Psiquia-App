"use client";

import * as React from "react";
import Link from "next/link";
import { Calendar, CheckCircle2, Clock, Loader2, Lock, LogIn, Phone, ShieldCheck, Star, User, UserPlus } from "lucide-react";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";
import { formatRatingPTBR, type ProfessionalReviewsSummaryDTO } from "@/modules/reviews/domain/reviews";
import { getUserInitials } from "@/modules/directory/domain/profile-utils";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CalendarDatePicker } from "@/components/ui/calendar-date-picker";
import { BrandLogo } from "@/components/layout/brand-logo";
import { formatBRL } from "@/modules/assistant/domain/assistant-utils";
import { isValidCPF } from "@/modules/clinical/domain/clinic-utils";
import { isValidFullName, isValidPhoneBR } from "@/shared/validation/masks-and-regex";
import { masks } from "@/shared/validation/masks";
import { createPublicBookingAction, type PublicBookingConfirmationDTO, type PublicBookingPageDTO } from "@/actions/booking";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";

import type { AcquisitionSource } from "@/modules/directory/domain/directory-utils";

interface AuthenticatedBookingUser {
  name: string | null;
  email: string;
}

interface PublicBookingClientProps {
  data: PublicBookingPageDTO;
  reviewsSummary?: ProfessionalReviewsSummaryDTO;
  acquisitionSource?: AcquisitionSource;
  authenticatedUser: AuthenticatedBookingUser | null;
  srcParam?: string | null;
  paymentStatus?: "success" | "cancelled" | null;
}

export function PublicBookingClient({
  data,
  reviewsSummary = { averageRating: null, reviewCount: 0, reviews: [] },
  acquisitionSource = "DIRECT_LINK",
  authenticatedUser,
  srcParam = null,
  paymentStatus = null,
}: PublicBookingClientProps) {
  const [selectedDayIso, setSelectedDayIso] = React.useState<string>(data.availableDays[0]?.isoKey ?? "");
  const [selectedSlotMin, setSelectedSlotMin] = React.useState<number | null>(data.availableDays[0]?.slots[0]?.totalMinutes ?? null);
  const [phone, setPhone] = React.useState("");
  const [cpf, setCpf] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[] | undefined>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [confirmation, setConfirmation] = React.useState<PublicBookingConfirmationDTO | null>(null);

  const verifiedName = authenticatedUser?.name?.trim() ?? "";
  const hasValidRegisteredName = Boolean(authenticatedUser && isValidFullName(verifiedName));
  const isPaidMarketplaceFlow = acquisitionSource === "MARKETPLACE" && data.marketplaceOnlinePaymentEnabled;

  React.useEffect(() => {
    if (paymentStatus === "cancelled") {
      toast.info("Pagamento não concluído. Escolha um horário abaixo para tentar novamente.");
    }
  }, [paymentStatus]);
  const returnPath = srcParam ? `/agendar/${data.slug}?origem=${encodeURIComponent(srcParam)}` : `/agendar/${data.slug}`;
  const signInHref = `/entrar?modo=entrar&proximo=${encodeURIComponent(returnPath)}`;
  const signUpHref = `/entrar?modo=cadastro&proximo=${encodeURIComponent(returnPath)}`;

  const availableDateIsos = React.useMemo(
    () => new Set(data.availableDays.map((d) => d.isoKey)),
    [data.availableDays],
  );

  const selectedDay = React.useMemo(() => data.availableDays.find((d) => d.isoKey === selectedDayIso) ?? null, [data.availableDays, selectedDayIso]);

  const selectedSlot = React.useMemo(
    () => selectedDay?.slots.find((s) => s.totalMinutes === selectedSlotMin) ?? null,
    [selectedDay, selectedSlotMin],
  );

  const handleSelectDay = (isoKey: string) => {
    setSelectedDayIso(isoKey);
    const day = data.availableDays.find((d) => d.isoKey === isoKey);
    setSelectedSlotMin(day?.slots[0]?.totalMinutes ?? null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authenticatedUser) {
      toast.error("Entre ou crie sua conta gratuita para confirmar o agendamento.");
      return;
    }
    if (!hasValidRegisteredName) {
      toast.error("Complete seu nome e sobrenome no seu perfil antes de agendar.");
      return;
    }
    if (!selectedDay || !selectedSlot) {
      toast.error("Escolha uma data e horário disponíveis.");
      return;
    }

    const clientErrors: Record<string, string[]> = {};
    if (!isValidPhoneBR(phone)) {
      clientErrors.phone = ["Informe um WhatsApp válido com DDD (ex: (00) 90000-0000)."];
    }
    if (!cpf.trim() || !isValidCPF(cpf)) {
      clientErrors.cpf = ["Informe um CPF válido (11 dígitos)."];
    }
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setFieldErrors({});
    setFormError(null);
    setSubmitting(true);
    try {
      const res = await createPublicBookingAction({
        slug: data.slug,
        phone,
        cpf: cpf.trim() || null,
        dateFormatted: selectedDay.dateFormatted,
        hour: selectedSlot.hour,
        minute: selectedSlot.minute,
        notes: notes.trim() || null,
        source: acquisitionSource,
      });

      if (!res.success || !res.data) {
        setFieldErrors(res.fieldErrors ?? {});
        setFormError(res.message);
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      if (res.data.requiresPayment && res.data.checkoutUrl) {
        window.location.href = res.data.checkoutUrl;
        return;
      }
      setConfirmation(res.data);
    } catch (error) {
      const msg = getFriendlyErrorMessage(error, "Não foi possível concluir seu agendamento agora.");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F5F8FD] text-[#0F1D3A]">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        {/* Professional Header */}
        <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-4">
              {data.avatarUrl && (
                <div className="h-14 w-14 shrink-0 overflow-hidden rounded-full border border-[#DFE6F2] bg-[#EBF3FF] shadow-xs">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={data.avatarUrl}
                    alt={`Foto de ${data.displayName}`}
                    className="h-full w-full object-cover rounded-full"
                  />
                </div>
              )}
              <div>
                <Badge
                  variant="purpleSoft"
                  className="mb-2"
                >
                  Agendamento Online • Horário de Brasília
                </Badge>
                <h1 className="text-2xl font-extrabold tracking-tight text-[#282828]">{data.displayName}</h1>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#282828]/65">
                  {data.professionalTitle && <span>{data.professionalTitle}</span>}
                  {data.professionalRegistry && <span className="font-semibold text-[#005EFF]">{data.professionalRegistry}</span>}
                </div>
              </div>
            </div>

            <div className="flex flex-col items-end gap-1">
              <Badge
                variant="secondary"
                className="gap-1"
              >
                <Clock className="h-3.5 w-3.5 text-[#005EFF]" />
                {data.slotDurationMinutes} min
              </Badge>
              {typeof data.defaultBookingPriceCents === "number" && data.defaultBookingPriceCents > 0 && (
                <span className="text-sm font-extrabold text-[#282828] tabular-nums">{formatBRL(data.defaultBookingPriceCents)}</span>
              )}
            </div>
          </div>

          {data.bookingDescription && (
            <p className="mt-4 border-t border-[#E5E5E5] pt-4 text-sm leading-relaxed text-[#282828]/75">{data.bookingDescription}</p>
          )}
        </div>

        {/* Main Content */}
        {paymentStatus === "success" ? (
          <div className="mt-6 rounded-2xl border-2 border-[#0D9488]/30 bg-[#ECFDFB] p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0D9488] text-[#FFFFFF]">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-2xl font-semibold text-[#0F1D3A]">Pagamento aprovado e consulta confirmada!</h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#51607A]">
              Seu pagamento com <strong>{data.displayName}</strong> foi processado com segurança e seu horário já está garantido na agenda. Você pode
              acompanhar sua consulta em <strong>Minhas Consultas</strong>.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <Button
                asChild
                className="rounded-xl bg-[#0D9488] font-semibold text-white hover:bg-[#0F766E]"
              >
                <Link href="/consultas">Ver Minhas Consultas</Link>
              </Button>
              <Button
                asChild
                variant="outline"
                className="rounded-xl bg-white"
              >
                <Link href="/psicologos">Voltar para Psicólogos</Link>
              </Button>
            </div>
          </div>
        ) : confirmation ? (
          <div className="mt-6 rounded-2xl border-2 border-[#005EFF]/30 bg-[#005EFF]/4 p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#005EFF] text-[#FFFFFF]">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h2 className="mt-4 text-2xl font-extrabold text-[#282828]">Horário confirmado!</h2>
            <p className="mt-2 text-sm text-[#282828]/75">
              Seu atendimento com <strong>{confirmation.professionalName}</strong> foi reservado com sucesso.
            </p>

            <div className="mx-auto mt-6 max-w-sm rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] p-4 text-left text-sm space-y-1.5">
              <p>
                <span className="text-[#282828]/60">Paciente:</span> <strong>{confirmation.patientName}</strong>
              </p>
              <p>
                <span className="text-[#282828]/60">Data:</span> <strong>{confirmation.dateFormatted}</strong>
              </p>
              <p>
                <span className="text-[#282828]/60">Horário:</span> <strong className="text-[#005EFF]">{confirmation.hourLabel}</strong> •{" "}
                {confirmation.durationMinutes} min
              </p>
            </div>

            <Button
              type="button"
              variant="outline"
              onClick={() => window.location.reload()}
              className="mt-6 rounded-xl"
            >
              Agendar outro horário
            </Button>
          </div>
        ) : data.availableDays.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-10 text-center">
            <Calendar className="mx-auto h-10 w-10 text-[#005EFF]/50" />
            <h2 className="mt-3 text-base font-bold text-[#282828]">Sem horários disponíveis nos próximos 14 dias</h2>
            <p className="mt-1 text-sm text-[#282828]/60">Entre em contato diretamente com {data.displayName} para consultar encaixes.</p>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="mt-6 space-y-6"
          >
            {/* Step 1: Date & Time */}
            <div className="rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-6">
              <div className="grid grid-cols-1 gap-6 md:grid-cols-[296px_minmax(0,1fr)] md:items-start">
                <div>
                  <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#005EFF]">1. Escolha o dia</h2>
                  <p className="mt-1 text-xs text-[#51607A]">Dias com ponto verde possuem horários livres.</p>
                  <div className="mt-3">
                    <CalendarDatePicker
                      mode="inline"
                      value={selectedDayIso}
                      onChange={handleSelectDay}
                      availableDateIsos={availableDateIsos}
                      className="shadow-none"
                    />
                  </div>
                </div>

                {selectedDay && (
                  <div>
                    <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#005EFF]">
                      2. Escolha o horário ({selectedDay.dateFormatted})
                    </h2>
                    <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-4">
                      {selectedDay.slots.map((slot) => {
                        const active = slot.totalMinutes === selectedSlotMin;
                        return (
                          <button
                            key={slot.totalMinutes}
                            type="button"
                            onClick={() => setSelectedSlotMin(slot.totalMinutes)}
                            className={`rounded-xl border px-3 py-2 text-xs font-bold tabular-nums transition-colors cursor-pointer ${
                              active
                                ? "border-[#005EFF] bg-[#005EFF] text-[#FFFFFF]"
                                : "border-[#E5E5E5] bg-[#FFFFFF] text-[#282828] hover:border-[#005EFF]/40 hover:text-[#005EFF]"
                            }`}
                          >
                            {slot.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Step 2: Patient Info (Requires Authenticated Account) */}
            <div className="rounded-2xl border border-[#DFE6F2] bg-[#FFFFFF] p-6 space-y-4">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-[#005EFF]">3. Seus dados</h2>

              {!authenticatedUser ? (
                <div className="rounded-2xl border border-[#005EFF]/20 bg-[#F5F8FD] p-5 text-center space-y-4">
                  <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#005EFF]/10 text-[#005EFF]">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-base font-semibold text-[#0F1D3A]">Entre ou crie sua conta para agendar</h3>
                    <p className="mx-auto max-w-md text-xs leading-relaxed text-[#51607A]">
                      Para proteger a agenda do profissional contra agendamentos falsos, o agendamento online exige uma conta cadastrada. Seu{" "}
                      <strong>nome e sobrenome</strong> do cadastro serão preenchidos automaticamente.
                    </p>
                  </div>
                  <div className="flex flex-col justify-center gap-2.5 sm:flex-row">
                    <Button
                      asChild
                      className="h-10 gap-2 rounded-xl bg-[#005EFF] px-5 font-semibold text-white hover:bg-[#004AD4]"
                    >
                      <Link href={signUpHref}>
                        <UserPlus className="h-4 w-4" />
                        Criar conta grátis
                      </Link>
                    </Button>
                    <Button
                      asChild
                      variant="outline"
                      className="h-10 gap-2 rounded-xl border-[#DFE6F2] bg-white px-5 font-medium text-[#0F1D3A]"
                    >
                      <Link href={signInHref}>
                        <LogIn className="h-4 w-4 text-[#005EFF]" />
                        Já tenho conta (Entrar)
                      </Link>
                    </Button>
                  </div>
                </div>
              ) : !hasValidRegisteredName ? (
                <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-5 space-y-3">
                  <p className="text-sm font-semibold text-amber-900">Complete seu nome e sobrenome para agendar</p>
                  <p className="text-xs leading-relaxed text-amber-800">
                    Sua conta ({authenticatedUser.email}) ainda não possui <strong>nome e sobrenome</strong> completos. Atualize seu perfil para
                    liberar o agendamento.
                  </p>
                  <Button
                    asChild
                    size="sm"
                    className="rounded-xl bg-[#005EFF] font-semibold text-white hover:bg-[#004AD4]"
                  >
                    <Link href="/perfil">Completar meu perfil</Link>
                  </Button>
                </div>
              ) : (
                <>
                  <div className="space-y-1.5">
                    <Label>Paciente (identificado pela sua conta)</Label>
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DFE6F2] bg-[#FAF9FC] px-3.5 py-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#005EFF]/10 text-[#005EFF]">
                          <User className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#0F1D3A]">{verifiedName}</p>
                          <p className="truncate text-xs text-[#51607A]">{authenticatedUser.email}</p>
                        </div>
                      </div>
                      <Badge
                        variant="purpleSoft"
                        className="shrink-0 gap-1 text-[11px] font-medium"
                      >
                        <ShieldCheck className="h-3 w-3" />
                        Conta verificada
                      </Badge>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="pb-phone">WhatsApp (com DDD) *</Label>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#51607A]/60" />
                        <Input
                          id="pb-phone"
                          type="tel"
                          inputMode="tel"
                          value={phone}
                          onChange={(e) => {
                            setPhone(masks.phoneNumber(e.target.value));
                            if (fieldErrors.phone) setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                          }}
                          placeholder="(00) 90000-0000"
                          maxLength={15}
                          className="pl-9 tabular-nums"
                          required
                        />
                      </div>
                      {fieldErrors.phone?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.phone[0]}</p>}
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pb-cpf">CPF *</Label>
                      <Input
                        id="pb-cpf"
                        inputMode="numeric"
                        value={cpf}
                        onChange={(e) => {
                          setCpf(masks.cpf(e.target.value));
                          if (fieldErrors.cpf) setFieldErrors((prev) => ({ ...prev, cpf: undefined }));
                        }}
                        placeholder="000.000.000-00"
                        maxLength={14}
                        className="tabular-nums"
                        required
                      />
                      {fieldErrors.cpf?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.cpf[0]}</p>}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="pb-notes">Observações (opcional)</Label>
                    <Input
                      id="pb-notes"
                      value={notes}
                      onChange={(e) => setNotes(masks.appointmentNotes(e.target.value))}
                      placeholder="Ex: Primeira consulta, prefiro atendimento online"
                      maxLength={300}
                    />
                  </div>

                  {formError && (
                    <div
                      role="alert"
                      className="rounded-xl border border-[#C62828]/25 bg-[#C62828]/6 px-3.5 py-2.5 text-xs font-medium text-[#C62828]"
                    >
                      {formError}
                    </div>
                  )}

                  {isPaidMarketplaceFlow && typeof data.defaultBookingPriceCents === "number" && (
                    <div className="rounded-xl border border-[#005EFF]/20 bg-[#F5F8FD] px-3.5 py-2.5 text-xs text-[#51607A]">
                      <strong className="text-[#0F1D3A]">Pagamento via Pix na Stripe:</strong> para confirmar sua 1ª consulta pela Vitrine, você será
                      direcionado ao checkout protegido para pagar exclusivamente via Pix no valor de{" "}
                      <strong className="text-[#005EFF]">{formatBRL(data.defaultBookingPriceCents)}</strong>. Seu horário fica reservado por 30 minutos durante o pagamento. Em consultas com comissão da Psiquia (15% ou 20%), ela não é devolvida no reembolso, salvo falha da plataforma ou exigência legal.{" "}
                      <Link href="/termos#pacientes" target="_blank" className="font-semibold text-[#005EFF] hover:underline">
                        Ver regras
                      </Link>
                    </div>
                  )}

                  <Button
                    type="submit"
                    size="lg"
                    disabled={submitting || !selectedDay || !selectedSlot}
                    className="w-full rounded-xl font-semibold"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        {isPaidMarketplaceFlow ? "Preparando pagamento seguro..." : "Confirmando horário..."}
                      </>
                    ) : selectedDay && selectedSlot ? (
                      isPaidMarketplaceFlow && typeof data.defaultBookingPriceCents === "number" ? (
                        `Pagar ${formatBRL(data.defaultBookingPriceCents)} e confirmar (${selectedDay.dateFormatted} às ${selectedSlot.label})`
                      ) : (
                        `Confirmar em ${selectedDay.dateFormatted} às ${selectedSlot.label}`
                      )
                    ) : (
                      "Confirmar Agendamento"
                    )}
                  </Button>
                </>
              )}
            </div>
          </form>
        )}

        {/* Verified Patient Reviews Section */}
        {reviewsSummary.reviewCount > 0 && (
          <section className="mt-8 rounded-2xl border border-[#DFE6F2] bg-white p-6 shadow-(--shadow-sm)">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EBF0F8] pb-4">
              <div>
                <h2 className="text-base font-bold text-[#001B5E]">Avaliações de pacientes</h2>
                <p className="text-xs text-[#51607A]">Apenas pacientes que agendaram consulta com este profissional podem avaliar.</p>
              </div>
              {typeof reviewsSummary.averageRating === "number" && (
                <div className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5">
                  <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                  <span className="text-sm font-bold text-amber-900 tabular-nums">{formatRatingPTBR(reviewsSummary.averageRating)}</span>
                  <span className="text-xs text-amber-800/80">
                    ({reviewsSummary.reviewCount} {reviewsSummary.reviewCount === 1 ? "avaliação" : "avaliações"})
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4 space-y-3">
              {reviewsSummary.reviews.map((review) => (
                <article
                  key={review.id}
                  className="rounded-xl border border-[#DFE6F2] bg-[#F5F8FD]/60 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#EBF3FF] text-[10px] font-bold text-[#005EFF]">
                        {review.reviewerAvatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={review.reviewerAvatarUrl}
                            alt={`Foto de ${review.reviewerLabel}`}
                            className="h-full w-full rounded-full object-cover"
                          />
                        ) : (
                          getUserInitials(review.reviewerLabel, null, "P")
                        )}
                      </span>
                      <span className="text-xs font-semibold text-[#0F1D3A]">{review.reviewerLabel}</span>
                      <Badge
                        variant={review.sessionOccurred ? "teal" : "secondary"}
                        className="text-[10px]"
                      >
                        {review.sessionOccurred ? "Consulta verificada" : "Consulta não realizada"}
                      </Badge>
                    </div>
                    <div className="flex items-center gap-2">
                      <div
                        className="inline-flex items-center gap-0.5"
                        aria-label={`Nota ${review.rating} de 5 estrelas`}
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Star
                            key={n}
                            className={`h-3.5 w-3.5 ${n <= review.rating ? "fill-amber-400 text-amber-500" : "text-[#CBD5E1]"}`}
                          />
                        ))}
                      </div>
                      <span className="text-[11px] text-[#51607A] tabular-nums">{formatDateDDMMYY(new Date(review.createdAtIso))}</span>
                    </div>
                  </div>
                  {review.comment && <p className="mt-2 text-xs leading-relaxed text-[#0F1D3A]/85">&ldquo;{review.comment}&rdquo;</p>}
                </article>
              ))}
            </div>
          </section>
        )}

        {/* Footer */}
        <footer className="mt-10 flex flex-col items-center justify-between gap-3 border-t border-[#E5E5E5] pt-6 sm:flex-row">
          <BrandLogo size="sm" />
          <p className="inline-flex items-center gap-1.5 text-xs text-[#282828]/55">
            <ShieldCheck className="h-3.5 w-3.5 text-[#005EFF]" />
            Agendamento seguro em horário oficial de Brasília
          </p>
        </footer>
      </div>
    </div>
  );
}
