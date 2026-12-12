"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  Clock,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  UserPlus,
  Video,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatBRL } from "@/lib/assistant-utils";
import {
  BRAZIL_UF_LIST,
  DIRECTORY_SPECIALTIES,
  filterDirectoryProfessionals,
  formatLocationLabel,
  type DirectoryProfessionalCardDTO,
} from "@/lib/directory-utils";

interface DirectoryWorkspaceProps {
  professionals: DirectoryProfessionalCardDTO[];
  initialQ: string;
  initialSpecialty: string;
  initialModality: string;
  initialState: string;
}

function normalizeSpecialty(value: string): string {
  return (DIRECTORY_SPECIALTIES as readonly string[]).includes(value) ? value : "ALL";
}

function normalizeModality(value: string): string {
  const upper = value.trim().toUpperCase();
  return upper === "ONLINE" || upper === "PRESENCIAL" ? upper : "ALL";
}

function normalizeState(value: string): string {
  const upper = value.trim().toUpperCase();
  return (BRAZIL_UF_LIST as readonly string[]).includes(upper) ? upper : "ALL";
}

export function DirectoryWorkspace({
  professionals,
  initialQ,
  initialSpecialty,
  initialModality,
  initialState,
}: DirectoryWorkspaceProps) {
  const [q, setQ] = React.useState(initialQ);
  const [specialty, setSpecialty] = React.useState(() => normalizeSpecialty(initialSpecialty));
  const [modality, setModality] = React.useState(() => normalizeModality(initialModality));
  const [state, setState] = React.useState(() => normalizeState(initialState));

  const filteredProfessionals = React.useMemo(
    () =>
      filterDirectoryProfessionals(professionals, {
        q,
        specialty,
        modality,
        state,
      }),
    [professionals, q, specialty, modality, state],
  );

  const hasActiveFilters =
    Boolean(q.trim()) || specialty !== "ALL" || modality !== "ALL" || state !== "ALL";

  // Keep the URL shareable without triggering slow server round-trips on every keystroke
  React.useEffect(() => {
    const params = new URLSearchParams();
    const cleanQ = q.trim();
    if (cleanQ) params.set("q", cleanQ);
    if (specialty !== "ALL") params.set("specialty", specialty);
    if (modality !== "ALL") params.set("modality", modality);
    if (state !== "ALL") params.set("state", state);

    const qs = params.toString();
    const nextUrl = qs ? `/psicologos?${qs}` : "/psicologos";
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [q, specialty, modality, state]);

  const handleReset = () => {
    setQ("");
    setSpecialty("ALL");
    setModality("ALL");
    setState("ALL");
  };

  return (
    <>
      {/* Hero + Instant Filter Bar */}
      <section className="border-b border-[#E4E2EE] bg-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
          <div className="max-w-3xl space-y-4">
            <Badge
              variant="secondary"
              className="gap-1.5 rounded-full bg-[#7A00AA]/10 px-3 py-1 text-xs font-semibold text-[#7A00AA]"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Diretório Público • Profissionais com CRP
            </Badge>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#1E1B29] sm:text-4xl">
              Encontre o psicólogo ideal e agende sua sessão em minutos
            </h1>
            <p className="text-base leading-relaxed text-[#5B566E]">
              Filtre por especialidade, modalidade de atendimento ou estado. Veja os horários
              disponíveis em tempo real e marque diretamente na agenda do profissional.
            </p>
          </div>

          <div className="mt-8">
            <form
              onSubmit={(e) => e.preventDefault()}
              className="rounded-2xl border border-[#E4E2EE] bg-white p-4 shadow-[0_8px_28px_rgba(30,27,41,0.05)] sm:p-5"
            >
              <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                <div className="relative md:col-span-5">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B566E]/70" />
                  <Input
                    type="search"
                    value={q}
                    onChange={(e) => setQ(e.target.value)}
                    placeholder="Buscar por nome, cidade, abordagem ou tema..."
                    className="h-10 pl-9"
                    maxLength={80}
                  />
                </div>

                <div className="md:col-span-3">
                  <Select value={specialty} onValueChange={setSpecialty}>
                    <SelectTrigger className="h-10 w-full">
                      <div className="flex min-w-0 items-center gap-2">
                        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
                        <SelectValue placeholder="Especialidade" />
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Todas as especialidades</SelectItem>
                      {DIRECTORY_SPECIALTIES.map((item) => (
                        <SelectItem key={item} value={item}>
                          {item}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="md:col-span-2">
                  <Select value={modality} onValueChange={setModality}>
                    <SelectTrigger className="h-10 w-full">
                      <div className="flex min-w-0 items-center gap-2">
                        <Video className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
                        <SelectValue placeholder="Modalidade" />
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Ambos</SelectItem>
                      <SelectItem value="ONLINE">Online</SelectItem>
                      <SelectItem value="PRESENCIAL">Presencial</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="md:col-span-2">
                  <Select value={state} onValueChange={setState}>
                    <SelectTrigger className="h-10 w-full">
                      <div className="flex min-w-0 items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
                        <SelectValue placeholder="Estado (UF)" />
                      </div>
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Todo o Brasil</SelectItem>
                      {BRAZIL_UF_LIST.map((uf) => (
                        <SelectItem key={uf} value={uf}>
                          {uf}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {hasActiveFilters && (
                <div className="mt-3 flex items-center justify-end border-t border-[#F0EEF7] pt-3">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleReset}
                    className="h-8 gap-1.5 text-xs text-[#5B566E] hover:text-[#1E1B29]"
                  >
                    <X className="h-3.5 w-3.5" />
                    Limpar filtros
                  </Button>
                </div>
              )}
            </form>
          </div>
        </div>
      </section>

      {/* Instant Results */}
      <section className="mx-auto max-w-6xl px-4 pt-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm font-medium text-[#5B566E]">
            {filteredProfessionals.length === 0
              ? "Nenhum profissional encontrado com os filtros atuais."
              : filteredProfessionals.length === 1
                ? "1 profissional disponível para agendamento"
                : `${filteredProfessionals.length} profissionais disponíveis para agendamento`}
          </p>
          <Link
            href="/auth?mode=signup"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#7A00AA] hover:underline"
          >
            <UserPlus className="h-3.5 w-3.5" />
            É psicólogo(a)? Apareça neste diretório
          </Link>
        </div>

        {filteredProfessionals.length === 0 ? (
          <div className="rounded-2xl border border-[#E4E2EE] bg-white p-10 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7A00AA]/10 text-[#7A00AA]">
              <Sparkles className="h-6 w-6" />
            </div>
            <h2 className="text-lg font-bold text-[#1E1B29]">
              Ainda estamos conectando profissionais para esta busca
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#5B566E]">
              Tente limpar os filtros para ver psicólogos com atendimento online em todo o Brasil,
              ou cadastre seu consultório se você for profissional de psicologia.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={handleReset}
                className="rounded-xl"
              >
                Ver todos os profissionais
              </Button>
              <Button asChild className="rounded-xl">
                <Link href="/auth?mode=signup">Cadastrar meu perfil profissional</Link>
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filteredProfessionals.map((pro) => {
              const initials = pro.displayName
                .split(" ")
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase())
                .join("");

              return (
                <article
                  key={pro.slug}
                  className="flex flex-col justify-between rounded-2xl border border-[#E4E2EE] bg-white p-5 shadow-[0_6px_22px_rgba(30,27,41,0.04)] transition-all hover:border-[#7A00AA]/35 hover:shadow-[0_12px_30px_rgba(122,0,170,0.08)]"
                >
                  <div className="space-y-4">
                    <div className="flex items-start gap-3.5">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#7A00AA]/10 text-sm font-extrabold text-[#7A00AA]">
                        {pro.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={pro.avatarUrl}
                            alt={`Foto de ${pro.displayName}`}
                            className="h-full w-full rounded-full object-cover"
                          />
                        ) : (
                          initials || "PS"
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <h2 className="truncate text-base font-bold text-[#1E1B29]">
                          {pro.displayName}
                        </h2>
                        {pro.professionalTitle && (
                          <p className="truncate text-xs font-medium text-[#5B566E]">
                            {pro.professionalTitle}
                          </p>
                        )}
                        {pro.professionalRegistry && (
                          <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0F766E]">
                            <ShieldCheck className="h-3.5 w-3.5" />
                            {pro.professionalRegistry}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 text-xs text-[#5B566E]">
                      <div className="flex items-center gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
                        <span className="truncate">
                          {formatLocationLabel(pro.city, pro.state, pro.modality)}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Clock className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
                        <span>Sessão de {pro.slotDurationMinutes} min</span>
                        {typeof pro.defaultBookingPriceCents === "number" &&
                          pro.defaultBookingPriceCents > 0 && (
                            <span className="ml-auto font-bold text-[#1E1B29]">
                              {formatBRL(pro.defaultBookingPriceCents)}
                            </span>
                          )}
                      </div>
                    </div>

                    {pro.approach && (
                      <p className="text-xs font-medium text-[#1E1B29]/80">
                        Abordagem:{" "}
                        <span className="font-semibold text-[#7A00AA]">{pro.approach}</span>
                      </p>
                    )}

                    {pro.specialties.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {pro.specialties.slice(0, 4).map((spec) => (
                          <Badge
                            key={spec}
                            variant="secondary"
                            className="rounded-full bg-[#F3EFFA] px-2.5 py-0.5 text-[11px] font-medium text-[#4A2574]"
                          >
                            {spec}
                          </Badge>
                        ))}
                        {pro.specialties.length > 4 && (
                          <Badge
                            variant="outline"
                            className="rounded-full px-2 py-0.5 text-[11px] text-[#5B566E]"
                          >
                            +{pro.specialties.length - 4}
                          </Badge>
                        )}
                      </div>
                    )}

                    {pro.bookingDescription && (
                      <p className="line-clamp-3 text-xs leading-relaxed text-[#5B566E]">
                        {pro.bookingDescription}
                      </p>
                    )}
                  </div>

                  <div className="mt-5 border-t border-[#F0EEF7] pt-4">
                    <Button asChild className="h-10 w-full gap-2 rounded-xl font-semibold">
                      <Link href={`/agendar/${pro.slug}?src=marketplace`}>
                        <Calendar className="h-4 w-4" />
                        Ver horários e agendar
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </>
  );
}
