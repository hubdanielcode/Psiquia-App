"use client";

import * as React from "react";
import { Check, ChevronDown, MapPin, Search } from "lucide-react";
import { cn } from "@/lib/utils/cn";
import { getCitiesForUf, matchValidBrazilCity, normalizeCityLookup } from "@/shared/locale/brazil/cities";

interface CityComboboxProps {
  id?: string;
  value: string;
  onChange: (city: string) => void;
  uf?: string | null;
  placeholder?: string;
  allowEmpty?: boolean;
  emptyLabel?: string;
  className?: string;
  disabled?: boolean;
}

/**
 * Searchable city selector styled to match the UF `<Select>` trigger.
 * Shows a list of valid Brazilian cities (filtered by UF when selected) and also accepts
 * typing a valid city name directly (accent- and case-insensitive).
 */
export function CityCombobox({
  id,
  value,
  onChange,
  uf,
  placeholder = "Escolha ou digite a cidade",
  allowEmpty = true,
  emptyLabel = "Prefiro não informar",
  className,
  disabled = false,
}: CityComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [invalidHint, setInvalidHint] = React.useState<string | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);
  const searchInputRef = React.useRef<HTMLInputElement | null>(null);

  const cities = React.useMemo(() => getCitiesForUf(uf), [uf]);

  const filteredCities = React.useMemo(() => {
    const q = normalizeCityLookup(query);
    if (!q) return cities;
    return cities.filter((c) => normalizeCityLookup(c).includes(q));
  }, [cities, query]);

  const commitTypedValue = React.useCallback(
    (raw: string): boolean => {
      const trimmed = raw.trim();
      if (!trimmed) {
        setInvalidHint(null);
        return true;
      }
      const matched = matchValidBrazilCity(trimmed, uf);
      if (matched) {
        onChange(matched);
        setQuery("");
        setInvalidHint(null);
        return true;
      }
      setInvalidHint(
        uf
          ? `Escolha uma cidade válida de ${uf} na lista.`
          : "Escolha uma cidade brasileira válida na lista.",
      );
      return false;
    },
    [onChange, uf],
  );

  React.useEffect(() => {
    if (!open) return;
    const timer = window.setTimeout(() => searchInputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        if (query.trim()) {
          commitTypedValue(query);
        }
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open, query, commitTypedValue]);

  const handleSelect = (city: string) => {
    onChange(city);
    setQuery("");
    setInvalidHint(null);
    setOpen(false);
  };

  return (
    <div ref={containerRef} className={cn("relative w-full", className)}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => {
          if (disabled) return;
          setInvalidHint(null);
          setOpen((prev) => !prev);
        }}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-[#DFE6F2] bg-[#FFFFFF] px-3 py-2 text-sm text-[#0F1D3A] shadow-xs transition-[color,box-shadow,border-color] outline-none hover:border-[#C2D1E8] focus-visible:border-[#005EFF] focus-visible:ring-2 focus-visible:ring-[#005EFF]/20 disabled:cursor-not-allowed disabled:opacity-50",
        )}
      >
        <div className="flex min-w-0 items-center gap-2">
          <MapPin className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
          <span className={cn("truncate", !value && "text-[#51607A]")}>
            {value || placeholder}
          </span>
        </div>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-[#51607A] transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="absolute left-0 right-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-[#DFE6F2] bg-[#FFFFFF] shadow-lg">
          <div className="flex items-center gap-2 border-b border-[#EBF0F8] px-3 py-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#51607A]" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                if (invalidHint) setInvalidHint(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (commitTypedValue(query)) {
                    setOpen(false);
                  } else if (filteredCities.length === 1) {
                    handleSelect(filteredCities[0]);
                  }
                }
              }}
              placeholder={uf ? `Buscar cidade em ${uf}...` : "Digite o nome da cidade..."}
              className="w-full bg-transparent text-xs text-[#0F1D3A] placeholder:text-[#51607A]/70 outline-none"
            />
          </div>

          <ul role="listbox" className="max-h-56 overflow-y-auto p-1">
            {allowEmpty && !query.trim() && (
              <li>
                <button
                  type="button"
                  role="option"
                  aria-selected={!value}
                  onClick={() => handleSelect("")}
                  className={cn(
                    "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-[#F5F8FC]",
                    !value ? "bg-[#EBF3FF]/70 font-semibold text-[#005EFF]" : "text-[#51607A]",
                  )}
                >
                  <span>{emptyLabel}</span>
                  {!value && <Check className="h-3.5 w-3.5 text-[#005EFF]" />}
                </button>
              </li>
            )}

            {filteredCities.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-[#51607A]">
                Nenhuma cidade encontrada{uf ? ` em ${uf}` : ""}.
              </li>
            ) : (
              filteredCities.map((city) => {
                const isSelected = normalizeCityLookup(value) === normalizeCityLookup(city);
                return (
                  <li key={city}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => handleSelect(city)}
                      className={cn(
                        "flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-xs transition-colors hover:bg-[#F5F8FC]",
                        isSelected ? "bg-[#EBF3FF] font-semibold text-[#005EFF]" : "text-[#0F1D3A]",
                      )}
                    >
                      <span className="truncate">{city}</span>
                      {isSelected && <Check className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      )}

      {invalidHint && <p className="mt-1 text-[11px] font-medium text-[#C62828]">{invalidHint}</p>}
    </div>
  );
}
