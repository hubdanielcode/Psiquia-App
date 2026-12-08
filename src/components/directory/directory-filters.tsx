"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { MapPin, Search, SlidersHorizontal, Sparkles, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BRAZIL_UF_LIST, DIRECTORY_SPECIALTIES } from "@/lib/directory-utils";

interface DirectoryFiltersProps {
  initialQ: string;
  initialSpecialty: string;
  initialModality: string;
  initialState: string;
}

export function DirectoryFilters({ initialQ, initialSpecialty, initialModality, initialState }: DirectoryFiltersProps) {
  const router = useRouter();
  const [q, setQ] = React.useState(initialQ);
  const [specialty, setSpecialty] = React.useState(initialSpecialty || "ALL");
  const [modality, setModality] = React.useState(
    initialModality === "ONLINE" || initialModality === "PRESENCIAL" ? initialModality : "ALL",
  );
  const [state, setState] = React.useState(initialState || "ALL");

  React.useEffect(() => {
    setQ(initialQ);
    setSpecialty(initialSpecialty || "ALL");
    setModality(initialModality || "ALL");
    setState(initialState || "ALL");
  }, [initialQ, initialSpecialty, initialModality, initialState]);

  const applyFilters = React.useCallback(
    (next: { q?: string; specialty?: string; modality?: string; state?: string }) => {
      const params = new URLSearchParams();
      const nextQ = (next.q ?? q).trim();
      const nextSpecialty = next.specialty ?? specialty;
      const nextModality = next.modality ?? modality;
      const nextState = next.state ?? state;

      if (nextQ) params.set("q", nextQ);
      if (nextSpecialty && nextSpecialty !== "ALL") params.set("specialty", nextSpecialty);
      if (nextModality && nextModality !== "ALL") params.set("modality", nextModality);
      if (nextState && nextState !== "ALL") params.set("state", nextState);

      const qs = params.toString();
      router.push(qs ? `/psicologos?${qs}` : "/psicologos");
    },
    [q, specialty, modality, state, router],
  );

  const hasActiveFilters = Boolean(q.trim()) || specialty !== "ALL" || modality !== "ALL" || state !== "ALL";

  const handleReset = () => {
    setQ("");
    setSpecialty("ALL");
    setModality("ALL");
    setState("ALL");
    router.push("/psicologos");
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    applyFilters({});
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-[#E4E2EE] bg-white p-4 shadow-[0_8px_28px_rgba(30,27,41,0.05)] sm:p-5"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5B566E]/70" />
          <Input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar por nome, cidade ou abordagem..."
            className="h-10 pl-9"
            maxLength={80}
          />
        </div>

        <div className="md:col-span-3">
          <Select
            value={specialty}
            onValueChange={(val) => {
              setSpecialty(val);
              applyFilters({ specialty: val });
            }}
          >
            <SelectTrigger className="h-10 w-full">
              <div className="flex min-w-0 items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
                <SelectValue placeholder="Especialidade" />
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Todas as especialidades</SelectItem>
              {DIRECTORY_SPECIALTIES.map((item) => (
                <SelectItem
                  key={item}
                  value={item}
                >
                  {item}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="md:col-span-2">
          <Select
            value={modality}
            onValueChange={(val) => {
              setModality(val);
              applyFilters({ modality: val });
            }}
          >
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
          <Select
            value={state}
            onValueChange={(val) => {
              setState(val);
              applyFilters({ state: val });
            }}
          >
            <SelectTrigger className="h-10 w-full">
              <div className="flex min-w-0 items-center gap-2">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#7A00AA]" />
                <SelectValue placeholder="Estado (UF)" />
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Todo o Brasil</SelectItem>
              {BRAZIL_UF_LIST.map((uf) => (
                <SelectItem
                  key={uf}
                  value={uf}
                >
                  {uf}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2 md:col-span-1">
          <Button
            type="submit"
            className="h-10 w-full rounded-xl px-3"
          >
            <SlidersHorizontal className="h-4 w-4 md:hidden" />
            <span className="md:sr-only">Buscar</span>
            <Search className="hidden h-4 w-4 md:block" />
          </Button>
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
  );
}
