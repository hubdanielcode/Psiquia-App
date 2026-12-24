"use client";

import * as React from "react";
import { Ban, Clock, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import {
  ALLOWED_SLOT_DURATIONS,
  formatMinutesToHHMM,
  formatMinutesToTimeLabel,
  parseHHMMToMinutes,
  type BlockedSlotDTO,
  type ScheduleConfigDTO,
} from "@/modules/clinical/domain/clinic-utils";
import { PT_BR_WEEKDAYS } from "@/shared/datetime/date-utils";
import {
  createBlockedSlotAction,
  deleteBlockedSlotAction,
  updateScheduleConfigAction,
} from "@/actions/schedule";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";
import { masks } from "@/shared/validation/masks";

interface ScheduleSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  config: ScheduleConfigDTO;
  blockedSlots: BlockedSlotDTO[];
  onConfigSaved: (next: ScheduleConfigDTO) => void;
  onBlockedSlotsChanged: (next: BlockedSlotDTO[]) => void;
}

export function ScheduleSettingsDialog({
  open,
  onOpenChange,
  config,
  blockedSlots,
  onConfigSaved,
  onBlockedSlotsChanged,
}: ScheduleSettingsDialogProps) {
  const [tab, setTab] = React.useState<"hours" | "blocks">("hours");

  // Hours state
  const [startTime, setStartTime] = React.useState(formatMinutesToHHMM(config.workStartMinutes));
  const [endTime, setEndTime] = React.useState(formatMinutesToHHMM(config.workEndMinutes));
  const [duration, setDuration] = React.useState<number>(config.slotDurationMinutes);
  const [workingDays, setWorkingDays] = React.useState<number[]>(config.workingDays);
  const [savingHours, setSavingHours] = React.useState(false);

  // New block state
  const [blockMode, setBlockMode] = React.useState<"weekly" | "date">("weekly");
  const [blockTitle, setBlockTitle] = React.useState("Almoço");
  const [blockDayOfWeek, setBlockDayOfWeek] = React.useState<number>(1);
  const [blockDateIso, setBlockDateIso] = React.useState("");
  const [blockStart, setBlockStart] = React.useState("12:00");
  const [blockEnd, setBlockEnd] = React.useState("13:00");
  const [savingBlock, setSavingBlock] = React.useState(false);
  const [deletingId, setDeletingId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) return;
    setStartTime(formatMinutesToHHMM(config.workStartMinutes));
    setEndTime(formatMinutesToHHMM(config.workEndMinutes));
    setDuration(config.slotDurationMinutes);
    setWorkingDays(config.workingDays);
  }, [open, config]);

  const toggleDay = (dayKey: number) => {
    setWorkingDays((prev) =>
      prev.includes(dayKey) ? prev.filter((d) => d !== dayKey) : [...prev, dayKey]
    );
  };

  const handleSaveHours = async (e: React.FormEvent) => {
    e.preventDefault();
    const startMin = parseHHMMToMinutes(startTime);
    const endMin = parseHHMMToMinutes(endTime);
    if (startMin === null || endMin === null) {
      toast.error("Informe horários válidos no formato HH:MM.");
      return;
    }

    setSavingHours(true);
    try {
      const res = await updateScheduleConfigAction({
        workStartMinutes: startMin,
        workEndMinutes: endMin,
        slotDurationMinutes: duration,
        workingDays,
      });

      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      onConfigSaved(res.data);
      onOpenChange(false);
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Não foi possível salvar os horários."));
    } finally {
      setSavingHours(false);
    }
  };

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    const startMin = parseHHMMToMinutes(blockStart);
    const endMin = parseHHMMToMinutes(blockEnd);
    if (startMin === null || endMin === null) {
      toast.error("Informe horários válidos para o bloqueio.");
      return;
    }

    setSavingBlock(true);
    try {
      const res = await createBlockedSlotAction({
        title: blockTitle,
        dayOfWeek: blockMode === "weekly" ? blockDayOfWeek : null,
        dateIso: blockMode === "date" ? blockDateIso : null,
        startMinutes: startMin,
        endMinutes: endMin,
      });

      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      onBlockedSlotsChanged([...blockedSlots, res.data]);
      setBlockTitle(blockMode === "weekly" ? "Almoço" : "Feriado");
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Não foi possível criar o bloqueio."));
    } finally {
      setSavingBlock(false);
    }
  };

  const handleDeleteBlock = async (id: string) => {
    setDeletingId(id);
    try {
      const res = await deleteBlockedSlotAction(id);
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      onBlockedSlotsChanged(blockedSlots.filter((b) => b.id !== id));
    } catch (error) {
      toast.error(getFriendlyErrorMessage(error, "Erro ao remover bloqueio."));
    } finally {
      setDeletingId(null);
    }
  };

  const weekdayLabel = (dayKey: number | null) =>
    PT_BR_WEEKDAYS.find((d) => d.key === dayKey)?.full ?? "Semanal";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-130 max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="text-xl font-extrabold">Configurar Agenda</DialogTitle>
          <DialogDescription>
            Personalize seus horários de atendimento, duração padrão das sessões e bloqueios (almoço ou feriados).
          </DialogDescription>
        </DialogHeader>

        <Tabs value={tab} onValueChange={(v) => setTab(v as "hours" | "blocks")}>
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="hours" className="gap-1.5 text-xs">
              <Clock className="h-3.5 w-3.5" />
              Horários e Duração
            </TabsTrigger>
            <TabsTrigger value="blocks" className="gap-1.5 text-xs">
              <Ban className="h-3.5 w-3.5" />
              Bloqueios ({blockedSlots.length})
            </TabsTrigger>
          </TabsList>
        </Tabs>

        {tab === "hours" ? (
          <form onSubmit={handleSaveHours} className="space-y-4 pt-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="work-start">Início do expediente</Label>
                <Input
                  id="work-start"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="work-end">Fim do expediente</Label>
                <Input
                  id="work-end"
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  className="tabular-nums"
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Duração padrão da sessão</Label>
              <div className="grid grid-cols-4 gap-2">
                {ALLOWED_SLOT_DURATIONS.map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setDuration(mins)}
                    className={`rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                      duration === mins
                        ? "border-[#005EFF] bg-[#005EFF] text-[#FFFFFF]"
                        : "border-[#E5E5E5] bg-[#FFFFFF] text-[#282828] hover:border-[#005EFF]/40"
                    }`}
                  >
                    {mins} min
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Dias de atendimento</Label>
              <div className="flex flex-wrap gap-2">
                {PT_BR_WEEKDAYS.map((day) => {
                  const active = workingDays.includes(day.key);
                  return (
                    <button
                      key={day.key}
                      type="button"
                      onClick={() => toggleDay(day.key)}
                      className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                        active
                          ? "border-[#005EFF] bg-[#005EFF]/10 text-[#005EFF]"
                          : "border-[#E5E5E5] bg-[#FFFFFF] text-[#282828]/50 hover:text-[#282828]"
                      }`}
                    >
                      {day.short}
                    </button>
                  );
                })}
              </div>
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savingHours}>
                {savingHours ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  "Salvar horários"
                )}
              </Button>
            </DialogFooter>
          </form>
        ) : (
          <div className="space-y-4 pt-2">
            <form onSubmit={handleAddBlock} className="space-y-3 rounded-2xl border border-[#E5E5E5] bg-[#E5E5E5]/20 p-4">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setBlockMode("weekly")}
                  className={`rounded-lg px-3 py-1 text-xs font-bold cursor-pointer ${
                    blockMode === "weekly" ? "bg-[#005EFF] text-[#FFFFFF]" : "bg-[#FFFFFF] text-[#282828]/70"
                  }`}
                >
                  Semanal (ex: Almoço)
                </button>
                <button
                  type="button"
                  onClick={() => setBlockMode("date")}
                  className={`rounded-lg px-3 py-1 text-xs font-bold cursor-pointer ${
                    blockMode === "date" ? "bg-[#005EFF] text-[#FFFFFF]" : "bg-[#FFFFFF] text-[#282828]/70"
                  }`}
                >
                  Data específica (ex: Feriado)
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="block-title" className="text-xs">Motivo</Label>
                  <Input
                    id="block-title"
                    value={blockTitle}
                    onChange={(e) => setBlockTitle(masks.blockTitle(e.target.value))}
                    placeholder="Almoço, Feriado..."
                    maxLength={60}
                    required
                  />
                </div>

                {blockMode === "weekly" ? (
                  <div className="space-y-1">
                    <Label htmlFor="block-weekday" className="text-xs">Dia da semana</Label>
                    <select
                      id="block-weekday"
                      value={blockDayOfWeek}
                      onChange={(e) => setBlockDayOfWeek(Number(e.target.value))}
                      className="flex h-10 w-full rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3 text-sm text-[#282828]"
                    >
                      {PT_BR_WEEKDAYS.map((d) => (
                        <option key={d.key} value={d.key}>
                          {d.full}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-1">
                    <Label htmlFor="block-date" className="text-xs">Data</Label>
                    <Input
                      id="block-date"
                      type="date"
                      value={blockDateIso}
                      onChange={(e) => setBlockDateIso(e.target.value)}
                      required
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="block-start" className="text-xs">Das</Label>
                  <Input
                    id="block-start"
                    type="time"
                    value={blockStart}
                    onChange={(e) => setBlockStart(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="block-end" className="text-xs">Até</Label>
                  <Input
                    id="block-end"
                    type="time"
                    value={blockEnd}
                    onChange={(e) => setBlockEnd(e.target.value)}
                    className="tabular-nums"
                    required
                  />
                </div>
              </div>

              <Button type="submit" size="sm" disabled={savingBlock} className="w-full rounded-xl">
                {savingBlock ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Adicionar bloqueio
              </Button>
            </form>

            {blockedSlots.length === 0 ? (
              <p className="text-center text-xs text-[#282828]/55 py-2">
                Nenhum bloqueio configurado.
              </p>
            ) : (
              <div className="space-y-2">
                {blockedSlots.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between rounded-xl border border-[#E5E5E5] bg-[#FFFFFF] px-3.5 py-2.5"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-bold text-[#282828]">{b.title}</p>
                        <Badge variant="secondary" className="text-[10px]">
                          {b.dateIso ? b.dateIso : weekdayLabel(b.dayOfWeek)}
                        </Badge>
                      </div>
                      <p className="text-[11px] text-[#282828]/60 tabular-nums">
                        {formatMinutesToTimeLabel(b.startMinutes)} – {formatMinutesToTimeLabel(b.endMinutes)}
                      </p>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={deletingId === b.id}
                      onClick={() => handleDeleteBlock(b.id)}
                      aria-label={`Remover bloqueio ${b.title}`}
                      className="h-8 w-8 text-[#282828]/60 hover:bg-red-50 hover:text-[#C62828]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
