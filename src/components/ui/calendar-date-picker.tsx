"use client";

import * as React from "react";
import { Calendar, ChevronDown, ChevronUp } from "lucide-react";
import { buildUTC3Date, formatDateISOKeyUTC3, getUTC3Parts, isoDateToDDMMYY, PT_BR_MONTHS } from "@/shared/datetime/date-utils";
import { cn } from "@/lib/utils/cn";

const WEEKDAY_HEADERS = [
  { key: 0, label: "D", title: "Domingo" },
  { key: 1, label: "S", title: "Segunda-feira" },
  { key: 2, label: "T", title: "Terça-feira" },
  { key: 3, label: "Q", title: "Quarta-feira" },
  { key: 4, label: "Q", title: "Quinta-feira" },
  { key: 5, label: "S", title: "Sexta-feira" },
  { key: 6, label: "S", title: "Sábado" },
] as const;

interface CalendarDayCell {
  isoKey: string;
  dayNumber: number;
  inCurrentMonth: boolean;
}

function parseIsoParts(isoDate: string): { year: number; monthIndex: number; day: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const monthIndex = Number(match[2]) - 1;
  const day = Number(match[3]);
  if (monthIndex < 0 || monthIndex > 11 || day < 1 || day > 31) return null;
  return { year, monthIndex, day };
}

function buildMonthGridUTC3(year: number, monthIndex: number): CalendarDayCell[] {
  const firstOfMonth = buildUTC3Date(year, monthIndex, 1, 12, 0);
  const startWeekday = getUTC3Parts(firstOfMonth).dayOfWeek; // 0 (Dom) .. 6 (Sáb)
  const cells: CalendarDayCell[] = [];

  for (let i = 0; i < 42; i++) {
    const dayOffset = i - startWeekday;
    const cellDate = buildUTC3Date(year, monthIndex, 1 + dayOffset, 12, 0);
    const parts = getUTC3Parts(cellDate);
    cells.push({
      isoKey: formatDateISOKeyUTC3(cellDate),
      dayNumber: parts.day,
      inCurrentMonth: parts.year === year && parts.monthIndex === monthIndex,
    });
  }

  return cells;
}

interface CalendarGridPanelProps {
  value: string;
  onChange: (isoDate: string) => void;
  availableDateIsos?: ReadonlySet<string>;
  minDateIso?: string;
  maxDateIso?: string;
  className?: string;
}

function WindowsCalendarPanel({ value, onChange, availableDateIsos, minDateIso, maxDateIso, className }: CalendarGridPanelProps) {
  const todayIso = React.useMemo(() => formatDateISOKeyUTC3(new Date()), []);
  const initialParts = React.useMemo(
    () => parseIsoParts(value) ?? parseIsoParts(todayIso) ?? { year: 2026, monthIndex: 0, day: 1 },
    [value, todayIso],
  );

  const [viewYear, setViewYear] = React.useState(initialParts.year);
  const [viewMonth, setViewMonth] = React.useState(initialParts.monthIndex);
  const [pickerView, setPickerView] = React.useState<"days" | "months">("days");

  React.useEffect(() => {
    const parsed = parseIsoParts(value);
    if (parsed) {
      setViewYear(parsed.year);
      setViewMonth(parsed.monthIndex);
    }
  }, [value]);

  const cells = React.useMemo(() => buildMonthGridUTC3(viewYear, viewMonth), [viewYear, viewMonth]);

  const goPrev = () => {
    if (pickerView === "months") {
      setViewYear((y) => y - 1);
      return;
    }
    if (viewMonth === 0) {
      setViewYear((y) => y - 1);
      setViewMonth(11);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const goNext = () => {
    if (pickerView === "months") {
      setViewYear((y) => y + 1);
      return;
    }
    if (viewMonth === 11) {
      setViewYear((y) => y + 1);
      setViewMonth(0);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const isDateDisabled = (isoKey: string): boolean => {
    if (availableDateIsos && !availableDateIsos.has(isoKey)) return true;
    if (minDateIso && isoKey < minDateIso) return true;
    if (maxDateIso && isoKey > maxDateIso) return true;
    return false;
  };

  const canJumpToday = !isDateDisabled(todayIso);

  return (
    <div
      className={cn(
        "w-full select-none rounded-xl border border-[#DFE6F2] bg-[#FFFFFF] p-3.5 text-[#0F1D3A] shadow-[0_14px_34px_rgba(0,27,94,0.12)]",
        className,
      )}
    >
      {/* Windows 11 style header: clickable Month Year + vertical Up/Down chevrons */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setPickerView((prev) => (prev === "days" ? "months" : "days"))}
          className="rounded-lg px-2 py-1 text-left text-sm font-semibold text-[#0F1D3A] transition-colors hover:bg-[#F5F8FD] cursor-pointer"
        >
          {pickerView === "days" ? `${PT_BR_MONTHS[viewMonth]} de ${viewYear}` : String(viewYear)}
        </button>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={goPrev}
            aria-label={pickerView === "days" ? "Mês anterior" : "Ano anterior"}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#51607A] transition-colors hover:bg-[#F5F8FD] hover:text-[#0F1D3A] cursor-pointer"
          >
            <ChevronUp className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={goNext}
            aria-label={pickerView === "days" ? "Próximo mês" : "Próximo ano"}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[#51607A] transition-colors hover:bg-[#F5F8FD] hover:text-[#0F1D3A] cursor-pointer"
          >
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
      </div>

      {pickerView === "months" ? (
        <div className="grid grid-cols-3 gap-1.5 py-1">
          {PT_BR_MONTHS.map((monthName, idx) => {
            const isActiveMonth = idx === viewMonth;
            return (
              <button
                key={monthName}
                type="button"
                onClick={() => {
                  setViewMonth(idx);
                  setPickerView("days");
                }}
                className={cn(
                  "rounded-lg px-2 py-2.5 text-xs font-medium transition-colors cursor-pointer",
                  isActiveMonth ? "bg-[#005EFF] font-semibold text-[#FFFFFF]" : "text-[#0F1D3A] hover:bg-[#F5F8FD]",
                )}
              >
                {monthName.slice(0, 3)}
              </button>
            );
          })}
        </div>
      ) : (
        <>
          {/* Weekday labels */}
          <div className="mb-1.5 grid grid-cols-7 text-center">
            {WEEKDAY_HEADERS.map((wd) => (
              <span
                key={wd.title}
                title={wd.title}
                className="py-1 text-[11px] font-semibold text-[#51607A]"
              >
                {wd.label}
              </span>
            ))}
          </div>

          {/* 6x7 Windows-style circular day grid */}
          <div className="grid grid-cols-7 gap-y-1 text-center">
            {cells.map((cell) => {
              const isSelected = cell.isoKey === value;
              const isToday = cell.isoKey === todayIso;
              const disabled = isDateDisabled(cell.isoKey);
              const hasAvailabilityDot = Boolean(availableDateIsos && availableDateIsos.has(cell.isoKey));

              return (
                <div
                  key={cell.isoKey}
                  className="flex items-center justify-center"
                >
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onChange(cell.isoKey)}
                    aria-label={isoDateToDDMMYY(cell.isoKey) ?? cell.isoKey}
                    aria-pressed={isSelected}
                    className={cn(
                      "relative flex h-8 w-8 items-center justify-center rounded-full text-xs tabular-nums transition-colors",
                      disabled ? "cursor-not-allowed text-[#51607A]/30" : "cursor-pointer",
                      !disabled && !isSelected && cell.inCurrentMonth && "font-medium text-[#0F1D3A] hover:bg-[#EBF3FF] hover:text-[#005EFF]",
                      !disabled && !isSelected && !cell.inCurrentMonth && "text-[#51607A]/55 hover:bg-[#F5F8FD]",
                      isToday && !isSelected && "ring-1 ring-[#005EFF] font-bold text-[#005EFF]",
                      isSelected && "bg-[#005EFF] font-bold text-[#FFFFFF] shadow-xs",
                    )}
                  >
                    {cell.dayNumber}
                    {hasAvailabilityDot && !isSelected && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0.5 h-1 w-1 rounded-full bg-[#0D9488]"
                      />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* Footer with Hoje shortcut */}
      <div className="mt-3 flex items-center justify-between border-t border-[#EBF0F8] pt-2.5 text-[11px]">
        <span className="text-[#51607A]">Horário de Brasília</span>
        {canJumpToday && (
          <button
            type="button"
            onClick={() => {
              const parts = parseIsoParts(todayIso);
              if (parts) {
                setViewYear(parts.year);
                setViewMonth(parts.monthIndex);
                setPickerView("days");
              }
              onChange(todayIso);
            }}
            className="font-semibold text-[#005EFF] hover:underline cursor-pointer"
          >
            Hoje
          </button>
        )}
      </div>
    </div>
  );
}

export interface CalendarDatePickerProps {
  id?: string;
  value: string; // YYYY-MM-DD in UTC-3
  onChange: (isoDate: string) => void;
  mode?: "popover" | "inline";
  availableDateIsos?: ReadonlySet<string>;
  minDateIso?: string;
  maxDateIso?: string;
  placeholder?: string;
  className?: string;
  ariaInvalid?: boolean;
}

export function CalendarDatePicker({
  id,
  value,
  onChange,
  mode = "popover",
  availableDateIsos,
  minDateIso,
  maxDateIso,
  placeholder = "Selecione a data",
  className,
  ariaInvalid = false,
}: CalendarDatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!open || mode !== "popover") return;

    const handlePointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, mode]);

  if (mode === "inline") {
    return (
      <WindowsCalendarPanel
        value={value}
        onChange={onChange}
        availableDateIsos={availableDateIsos}
        minDateIso={minDateIso}
        maxDateIso={maxDateIso}
        className={className}
      />
    );
  }

  const displayLabel = isoDateToDDMMYY(value) || placeholder;

  return (
    <div
      ref={containerRef}
      className={cn("relative", className)}
    >
      <button
        id={id}
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-invalid={ariaInvalid}
        className={cn(
          "flex h-10 w-full items-center justify-between gap-2 rounded-xl border border-[#DFE6F2] bg-[#FFFFFF] px-3 text-left text-sm text-[#0F1D3A] shadow-2xs transition-colors hover:border-[#005EFF]/45 focus:outline-none focus:ring-2 focus:ring-[#005EFF]/25 cursor-pointer",
          ariaInvalid && "border-[#C62828] focus:ring-[#C62828]/25",
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Calendar className="h-4 w-4 shrink-0 text-[#005EFF]" />
          <span className="truncate font-medium tabular-nums">{displayLabel}</span>
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Selecionar data"
          className="absolute left-0 top-full z-50 mt-1.5 w-71"
        >
          <WindowsCalendarPanel
            value={value}
            onChange={(iso) => {
              onChange(iso);
              setOpen(false);
            }}
            availableDateIsos={availableDateIsos}
            minDateIso={minDateIso}
            maxDateIso={maxDateIso}
          />
        </div>
      )}
    </div>
  );
}
