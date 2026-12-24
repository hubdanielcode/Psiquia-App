"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { MapPin, Search, SlidersHorizontal, Sparkles, Video, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BRAZIL_UF_LIST, DIRECTORY_SPECIALTIES } from "@/modules/directory/domain/directory-utils";

interface DirectoryFiltersProps {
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

export function DirectoryFilters({ initialQ, initialSpecialty, initialModality, initialState }: DirectoryFiltersProps) {
  const router = useRouter();
  const [q, setQ] = React.useState(initialQ);
  const [specialty, setSpecialty] = React.useState(() => normalizeSpecialty(initialSpecialty));
  const [modality, setModality] = React.useState(() => normalizeModality(initialModality));
  const [state, setState] = React.useState(() => normalizeState(initialState));
  const lastAppliedQRef = React.useRef(initialQ.trim());

  React.useEffect(() => {
    const trimmedInitialQ = initialQ.trim();
    if (trimmedInitialQ !== lastAppliedQRef.current) {
      lastAppliedQRef.current = trimmedInitialQ;
      setQ(initialQ);
    }
    setSpecialty(normalizeSpecialty(initialSpecialty));
    setModality(normalizeModality(initialModality));
    setState(normalizeState(initialState));
  }, [initialQ, initialSpecialty, initialModality, initialState]);

  const applyFilters = React.useCallback(
    (
      next: { q?: string; specialty?: string; modality?: string; state?: string },
      options?: { replace?: boolean },
    ) => {
      const params = new URLSearchParams();
      const nextQ = (next.q ?? q).trim();
      const nextSpecialty = next.specialty ?? specialty;
      const nextModality = next.modality ?? modality;
      const nextState = next.state ?? state;

      lastAppliedQRef.current = nextQ;

      if (nextQ) params.set("q", nextQ);
      if (nextSpecialty && nextSpecialty !== "ALL") params.set("specialty", nextSpecialty);
      if (nextModality && nextModality !== "ALL") params.set("modality", nextModality);
      if (nextState && nextState !== "ALL") params.set("state", nextState);

      const qs = params.toString();
      const target = qs ? `/psicologos?${qs}` : "/psicologos";
      if (options?.replace) {
        router.replace(target, { scroll: false });
      } else {
        router.push(target, { scroll: false });
      }
    },
    [q, specialty, modality, state, router],
  );

  // Live-filter while typing (debounced) using router.replace to avoid polluting history
  React.useEffect(() => {
    const trimmedQ = q.trim();
    if (trimmedQ === lastAppliedQRef.current) {
      return;
    }

    const timer = window.setTimeout(() => {
      applyFilters({ q: trimmedQ }, { replace: true });
    }, 250);

    return () => window.clearTimeout(timer);
  }, [q, applyFilters]);

  const hasActiveFilters = Boolean(q.trim()) || specialty !== "ALL" || modality !== "ALL" || state !== "ALL";

  const handleReset = () => {
    lastAppliedQRef.current = "";
    setQ("");
    setSpecialty("ALL");
    setModality("ALL");
    setState("ALL");
    router.push("/psicologos", { scroll: false });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    applyFilters({});
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-[#DFE6F2] bg-white p-4 shadow-[0_8px_28px_rgba(0,27,94,0.05)] sm:p-5"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div className="relative md:col-span-4">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#51607A]/70" />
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
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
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
                <Video className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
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
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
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
        <div className="mt-3 flex items-center justify-end border-t border-[#EBF0F8] pt-3">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="h-8 gap-1.5 text-xs text-[#51607A] hover:text-[#0F1D3A]"
          >
            <X className="h-3.5 w-3.5" />
            Limpar filtros
          </Button>
        </div>
      )}
    </form>
  );
}
