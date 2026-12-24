"use client";

import * as React from "react";
import { Crown, Eye, EyeOff, Loader2, LogOut, Search, ShieldCheck, Zap } from "lucide-react";
import { toast } from "sonner";
import {
  adminRevokeUserSessionsAction,
  adminToggleDirectoryListingAction,
  adminUpdateUserRoleAction,
  adminUpdateUserSubscriptionAction,
  type AdminUserRowDTO,
} from "@/actions/admin";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBrlFromMicros } from "@/modules/assistant/domain/ai-pricing";
import { formatCrpVerificationStatusLabel } from "@/modules/directory/domain/crp-validation";
import { formatDateDDMMYY } from "@/shared/datetime/date-utils";

interface AdminUsersTabProps {
  users: AdminUserRowDTO[];
  setUsers: React.Dispatch<React.SetStateAction<AdminUserRowDTO[]>>;
  currentAdminId: string;
  usdToBrlRate: number;
}

export function AdminUsersTab({ users, setUsers, currentAdminId, usdToBrlRate }: AdminUsersTabProps) {
  const [userSearch, setUserSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<"ALL" | "ADMIN" | "PROFESSIONAL" | "PATIENT">("ALL");
  const [planFilter, setPlanFilter] = React.useState<"ALL" | "ULTRA" | "PRO" | "FREE">("ALL");
  const [crpFilter, setCrpFilter] = React.useState<string>("ALL");

  const [proModalUser, setProModalUser] = React.useState<AdminUserRowDTO | null>(null);
  const [courtesyTier, setCourtesyTier] = React.useState<"PRO" | "ULTRA">("ULTRA");
  const [proDurationDays, setProDurationDays] = React.useState<30 | 90 | 365>(365);
  const [roleModalUser, setRoleModalUser] = React.useState<AdminUserRowDTO | null>(null);
  const [selectedRole, setSelectedRole] = React.useState<"ADMIN" | "PROFESSIONAL" | "PATIENT">("PROFESSIONAL");
  const [roleCrpInput, setRoleCrpInput] = React.useState("");
  const [busyUserId, setBusyUserId] = React.useState<string | null>(null);

  const filteredUsers = React.useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
      if (planFilter === "ULTRA" && !u.isUltra) return false;
      if (planFilter === "PRO" && (!u.isPro || u.isUltra)) return false;
      if (planFilter === "FREE" && u.isPro) return false;
      if (crpFilter !== "ALL" && (u.role !== "PROFESSIONAL" || u.crpVerificationStatus !== crpFilter)) return false;
      if (q) {
        const hay = `${u.name} ${u.email} ${u.crpCode ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [users, userSearch, roleFilter, planFilter, crpFilter]);

  const handleSubscriptionAction = async (user: AdminUserRowDTO, action: "GRANT_PRO" | "GRANT_ULTRA" | "REVOKE_PRO") => {
    setBusyUserId(user.id);
    try {
      const res = await adminUpdateUserSubscriptionAction({
        userId: user.id,
        action,
        durationDays: proDurationDays,
      });
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      const isGrant = action === "GRANT_PRO" || action === "GRANT_ULTRA";
      const nextPlan = action === "GRANT_ULTRA" ? "ULTRA" : action === "GRANT_PRO" ? "PRO" : "FREE";
      setUsers((prev) =>
        prev.map((row) =>
          row.id === user.id
            ? {
                ...row,
                isPro: isGrant,
                isUltra: action === "GRANT_ULTRA",
                plan: nextPlan,
                subscriptionStatus: isGrant ? "ACTIVE" : "CANCELED",
                interval: isGrant ? (proDurationDays >= 365 ? "yearly" : "monthly") : row.interval,
              }
            : row,
        ),
      );
      setProModalUser(null);
      toast.success(res.message);
    } catch {
      toast.error("Não foi possível atualizar a assinatura agora.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleUpdateUserRole = async () => {
    if (!roleModalUser) return;
    setBusyUserId(roleModalUser.id);
    try {
      const res = await adminUpdateUserRoleAction({
        userId: roleModalUser.id,
        role: selectedRole,
        crpCode: selectedRole === "PROFESSIONAL" ? roleCrpInput.trim() || null : null,
      });
      if (!res.success || !res.data) {
        toast.error(res.message);
        return;
      }
      const nextRole = res.data.role;
      const nextCrp = res.data.crpCode;
      setUsers((prev) =>
        prev.map((row) =>
          row.id === roleModalUser.id
            ? {
                ...row,
                role: nextRole,
                crpCode: nextCrp ?? row.crpCode,
                directoryListed: nextRole === "PATIENT" ? false : row.directoryListed,
              }
            : row,
        ),
      );
      setRoleModalUser(null);
      toast.success(res.message);
    } catch {
      toast.error("Não foi possível alterar o perfil do usuário agora.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleToggleDirectory = async (user: AdminUserRowDTO) => {
    const nextListed = !user.directoryListed;
    setBusyUserId(user.id);
    try {
      const res = await adminToggleDirectoryListingAction({
        userId: user.id,
        directoryListed: nextListed,
      });
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      setUsers((prev) => prev.map((row) => (row.id === user.id ? { ...row, directoryListed: nextListed } : row)));
      toast.success(res.message);
    } catch {
      toast.error("Não foi possível atualizar a Vitrine.");
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRevokeSessions = async (user: AdminUserRowDTO) => {
    setBusyUserId(user.id);
    try {
      const res = await adminRevokeUserSessionsAction({ userId: user.id });
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
    } catch {
      toast.error("Não foi possível revogar as sessões.");
    } finally {
      setBusyUserId(null);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="w-full rounded-2xl border-[#DFE6F2] shadow-xs">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <CardTitle className="text-lg font-bold text-[#0F1D3A]">Usuários & Assinaturas</CardTitle>
              <CardDescription className="text-sm text-[#51607A]">
                Gerencie perfis (Psicólogo / Paciente), cortesias Psiquia Pro e Ultra, Vitrine pública e sessões.
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#51607A]" />
                <Input
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Buscar nome, e-mail ou CRP..."
                  className="h-10 w-64 rounded-xl pl-9 text-sm"
                />
              </div>
              <Select
                value={roleFilter}
                onValueChange={(v) => setRoleFilter(v as "ALL" | "ADMIN" | "PROFESSIONAL" | "PATIENT")}
              >
                <SelectTrigger className="h-10 w-40 rounded-xl text-sm">
                  <SelectValue placeholder="Perfil" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos os perfis</SelectItem>
                  <SelectItem value="ADMIN">Admins</SelectItem>
                  <SelectItem value="PROFESSIONAL">Psicólogos</SelectItem>
                  <SelectItem value="PATIENT">Pacientes</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={planFilter}
                onValueChange={(v) => setPlanFilter(v as "ALL" | "ULTRA" | "PRO" | "FREE")}
              >
                <SelectTrigger className="h-10 w-40 rounded-xl text-sm">
                  <SelectValue placeholder="Plano" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos os planos</SelectItem>
                  <SelectItem value="ULTRA">Apenas Ultra</SelectItem>
                  <SelectItem value="PRO">Apenas Pro</SelectItem>
                  <SelectItem value="FREE">Apenas Gratuito</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={crpFilter}
                onValueChange={setCrpFilter}
              >
                <SelectTrigger className="h-10 w-44 rounded-xl text-sm">
                  <SelectValue placeholder="Status CRP" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">Todos os CRPs</SelectItem>
                  <SelectItem value="VERIFIED">CRP Verificado</SelectItem>
                  <SelectItem value="SUBMITTED">CRP Pendente</SelectItem>
                  <SelectItem value="REJECTED">CRP Recusado</SelectItem>
                  <SelectItem value="UNSUBMITTED">CRP Não enviado</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {filteredUsers.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/60 py-14 text-center text-sm text-[#51607A]">
              Nenhum usuário encontrado com os filtros selecionados.
            </div>
          ) : (
            <div className="max-h-115 w-full overflow-x-hidden overflow-y-auto rounded-xl border border-[#DFE6F2]">
              <Table className="w-full">
                <TableHeader className="sticky top-0 z-10 bg-[#F8FAFD] shadow-xs">
                  <TableRow className="whitespace-nowrap">
                    <TableHead className="px-3 py-3 text-xs font-semibold uppercase tracking-wide text-[#51607A]">Usuário</TableHead>
                    <TableHead className="px-2.5 py-3 text-xs font-semibold uppercase tracking-wide text-[#51607A]">Role</TableHead>
                    <TableHead className="px-2.5 py-3 text-xs font-semibold uppercase tracking-wide text-[#51607A]">Plano</TableHead>
                    <TableHead className="px-2.5 py-3 text-center text-xs font-semibold uppercase tracking-wide text-[#51607A]">
                      CRP / Vitrine
                    </TableHead>
                    <TableHead className="px-2.5 py-3 text-right text-xs font-semibold uppercase tracking-wide text-[#51607A]">Agenda / IA</TableHead>
                    <TableHead className="px-2.5 py-3 text-xs font-semibold uppercase tracking-wide text-[#51607A]">Cadastro</TableHead>
                    <TableHead className="px-3 py-3 text-right text-xs font-semibold uppercase tracking-wide text-[#51607A]">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredUsers.map((u) => {
                    const isBusy = busyUserId === u.id;
                    const isSelf = u.id === currentAdminId;
                    return (
                      <TableRow
                        key={u.id}
                        className="whitespace-nowrap hover:bg-[#F5F8FD]/50"
                      >
                        <TableCell className="px-3 py-3 align-middle">
                          <div
                            className="max-w-45 truncate text-sm font-semibold text-[#0F1D3A]"
                            title={u.name}
                          >
                            {u.name}
                          </div>
                          <div
                            className="max-w-45 truncate text-xs text-[#51607A]"
                            title={u.email}
                          >
                            {u.email}
                          </div>
                        </TableCell>
                        <TableCell className="px-2.5 py-3 align-middle">
                          <button
                            type="button"
                            title="Clique para alterar entre Admin, Psicólogo e Paciente"
                            onClick={() => {
                              setSelectedRole(u.role);
                              setRoleCrpInput(u.crpCode ?? "");
                              setRoleModalUser(u);
                            }}
                            className="cursor-pointer transition-opacity hover:opacity-80"
                          >
                            {u.role === "ADMIN" ? (
                              <Badge className="gap-1 whitespace-nowrap rounded-full bg-[#001B5E] px-2.5 py-0.5 text-xs font-semibold text-white hover:bg-[#001B5E]">
                                <ShieldCheck className="h-3 w-3 shrink-0" />
                                Admin
                              </Badge>
                            ) : u.role === "PROFESSIONAL" ? (
                              <Badge className="whitespace-nowrap rounded-full border border-[#005EFF]/20 bg-[#EBF3FF] px-2.5 py-0.5 text-xs font-semibold text-[#005EFF] hover:bg-[#EBF3FF]">
                                Psicólogo
                              </Badge>
                            ) : (
                              <Badge className="whitespace-nowrap rounded-full border border-[#0D9488]/25 bg-[#ECFDFB] px-2.5 py-0.5 text-xs font-semibold text-[#0F766E] hover:bg-[#ECFDFB]">
                                Paciente
                              </Badge>
                            )}
                          </button>
                        </TableCell>
                        <TableCell className="px-2.5 py-3 align-middle">
                          <div className="flex flex-nowrap items-center gap-1.5 whitespace-nowrap">
                            {u.role === "ADMIN" ? (
                              <span className="text-xs text-[#51607A]">Acesso total</span>
                            ) : u.isUltra ? (
                              <Badge className="whitespace-nowrap rounded-full bg-indigo-600 px-2.5 py-0.5 text-xs text-white hover:bg-indigo-600">
                                <Zap className="mr-1 h-3 w-3 shrink-0" />
                                Ultra {u.interval === "yearly" ? "Anual" : "Mensal"}
                              </Badge>
                            ) : u.isPro ? (
                              <Badge className="whitespace-nowrap rounded-full bg-[#EBF3FF] px-2.5 py-0.5 text-xs text-[#005EFF] hover:bg-[#EBF3FF]">
                                <Crown className="mr-1 h-3 w-3 shrink-0" />
                                Pro {u.interval === "yearly" ? "Anual" : "Mensal"}
                              </Badge>
                            ) : u.role === "PATIENT" ? (
                              <span className="text-xs text-[#51607A]">Gratuito</span>
                            ) : (
                              <Badge
                                variant="secondary"
                                className="whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs"
                              >
                                Gratuito
                              </Badge>
                            )}
                            {u.isPro && u.role !== "ADMIN" ? (
                              u.isStripeManaged ? (
                                <Badge
                                  variant="outline"
                                  className="whitespace-nowrap rounded-full px-2 py-0.5 text-[11px]"
                                >
                                  Stripe
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="whitespace-nowrap rounded-full border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] text-indigo-700"
                                >
                                  Cortesia
                                </Badge>
                              )
                            ) : null}
                          </div>
                        </TableCell>
                        <TableCell className="px-2.5 py-3 text-center align-middle">
                          {u.role === "PATIENT" ? (
                            <span className="inline-block text-xs text-[#51607A]">—</span>
                          ) : u.role === "ADMIN" ? (
                            u.directoryListed ? (
                              <Badge className="whitespace-nowrap rounded-full bg-[#ECFDFB] px-2 py-0.5 text-[11px] text-[#0F766E] hover:bg-[#ECFDFB]">
                                Vitrine
                              </Badge>
                            ) : (
                              <span className="inline-block text-xs text-[#51607A]">—</span>
                            )
                          ) : (
                            <div className="flex flex-nowrap items-center justify-center gap-1 whitespace-nowrap text-xs">
                              <Badge
                                variant="outline"
                                className="whitespace-nowrap rounded-full px-2 py-0.5 text-[11px]"
                              >
                                {formatCrpVerificationStatusLabel(u.crpVerificationStatus as "UNSUBMITTED" | "SUBMITTED" | "VERIFIED" | "REJECTED")}
                              </Badge>
                              {u.directoryListed ? (
                                <Badge className="whitespace-nowrap rounded-full bg-[#ECFDFB] px-2 py-0.5 text-[11px] text-[#0F766E] hover:bg-[#ECFDFB]">
                                  Vitrine
                                </Badge>
                              ) : null}
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="px-2.5 py-3 text-right align-middle text-xs tabular-nums">
                          {u.role === "PATIENT" ? (
                            <span className="text-xs text-[#51607A]">—</span>
                          ) : (
                            <div className="whitespace-nowrap">
                              <div className="font-medium text-[#0F1D3A]">
                                {u.appointmentsCount} {u.appointmentsCount === 1 ? "sessão" : "sessões"} • {u.patientsCount}{" "}
                                {u.patientsCount === 1 ? "paciente" : "pacientes"}
                              </div>
                              <div className="text-[11px] text-[#51607A]">
                                {u.aiRequestsCount} IA ({formatBrlFromMicros(u.aiCostUsdMicros, usdToBrlRate)})
                              </div>
                            </div>
                          )}
                        </TableCell>
                        <TableCell className="px-2.5 py-3 align-middle text-xs tabular-nums text-[#51607A]">
                          {formatDateDDMMYY(new Date(u.createdAtIso))}
                        </TableCell>
                        <TableCell className="px-3 py-3 text-right align-middle">
                          <div className="flex flex-nowrap justify-end gap-1.5 whitespace-nowrap">
                            {u.role !== "ADMIN" && (u.role === "PROFESSIONAL" || u.isPro) && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                title={u.isPro ? "Gerenciar Plano" : "Conceder Plano"}
                                onClick={() => {
                                  setCourtesyTier(u.isUltra ? "ULTRA" : u.isPro ? "PRO" : "ULTRA");
                                  setProModalUser(u);
                                }}
                                className="h-8 shrink-0 gap-1 rounded-lg px-2.5 text-xs font-semibold"
                              >
                                {u.isUltra ? (
                                  <Zap className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                                ) : (
                                  <Crown className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                                )}
                                Plano
                              </Button>
                            )}

                            {(u.directoryListed || u.crpVerificationStatus === "VERIFIED") && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => handleToggleDirectory(u)}
                                title={u.directoryListed ? "Remover da Vitrine pública" : "Publicar na Vitrine pública"}
                                className={`h-8 shrink-0 gap-1 rounded-lg px-2.5 text-xs font-semibold ${
                                  u.directoryListed
                                    ? "border-amber-200 text-amber-800 hover:bg-amber-50"
                                    : "border-[#99F6E4] text-[#0F766E] hover:bg-[#ECFDFB]"
                                }`}
                              >
                                {u.directoryListed ? (
                                  <>
                                    <EyeOff className="h-3.5 w-3.5 shrink-0" />
                                    Ocultar
                                  </>
                                ) : (
                                  <>
                                    <Eye className="h-3.5 w-3.5 shrink-0" />
                                    Publicar
                                  </>
                                )}
                              </Button>
                            )}

                            {!isSelf && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={isBusy}
                                onClick={() => handleRevokeSessions(u)}
                                title="Revogar sessões ativas do usuário"
                                className="h-8 shrink-0 rounded-lg border-red-200 px-2 text-xs text-red-700 hover:bg-red-50"
                              >
                                <LogOut className="h-3.5 w-3.5 shrink-0" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(proModalUser)}
        onOpenChange={(open) => !open && setProModalUser(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Gerenciar Plano Cortesia</DialogTitle>
            <DialogDescription>{proModalUser ? `${proModalUser.name} (${proModalUser.email})` : ""}</DialogDescription>
          </DialogHeader>

          {proModalUser && (
            <div className="space-y-4 py-2">
              {proModalUser.isStripeManaged && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Este usuário possui assinatura vinculada ao Stripe. Para cancelar cobranças recorrentes, use o painel do Stripe.
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#0F1D3A]">Plano a conceder</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setCourtesyTier("PRO")}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                      courtesyTier === "PRO"
                        ? "border-[#005EFF] bg-[#EBF3FF]/70 text-[#005EFF] ring-1 ring-[#005EFF]"
                        : "border-[#DFE6F2] bg-white text-[#0F1D3A] hover:border-[#005EFF]/40"
                    }`}
                  >
                    <Crown className="h-4 w-4 shrink-0" />
                    <div>
                      <div>Psiquia Pro</div>
                      <div className="text-[10px] font-normal text-[#51607A]">Consultório + Prontuário</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCourtesyTier("ULTRA")}
                    className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                      courtesyTier === "ULTRA"
                        ? "border-indigo-600 bg-indigo-50/80 text-indigo-700 ring-1 ring-indigo-600"
                        : "border-[#DFE6F2] bg-white text-[#0F1D3A] hover:border-indigo-400"
                    }`}
                  >
                    <Zap className="h-4 w-4 shrink-0" />
                    <div>
                      <div>Psiquia Ultra</div>
                      <div className="text-[10px] font-normal text-[#51607A]">Tudo + IA + WhatsApp + Meet</div>
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#0F1D3A]">Duração do acesso cortesia / manual</label>
                <Select
                  value={String(proDurationDays)}
                  onValueChange={(v) => setProDurationDays(Number(v) as 30 | 90 | 365)}
                >
                  <SelectTrigger className="rounded-xl text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="30">30 dias (Mensal)</SelectItem>
                    <SelectItem value="90">90 dias (Trimestral)</SelectItem>
                    <SelectItem value="365">365 dias (Anual)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:justify-between">
            {proModalUser?.isPro && !proModalUser.isStripeManaged ? (
              <Button
                type="button"
                variant="outline"
                disabled={busyUserId === proModalUser.id}
                onClick={() => handleSubscriptionAction(proModalUser, "REVOKE_PRO")}
                className="rounded-xl border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
              >
                Revogar cortesia
              </Button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setProModalUser(null)}
                className="rounded-xl text-xs"
              >
                Fechar
              </Button>
              {proModalUser && (
                <Button
                  type="button"
                  disabled={busyUserId === proModalUser.id}
                  onClick={() => handleSubscriptionAction(proModalUser, courtesyTier === "ULTRA" ? "GRANT_ULTRA" : "GRANT_PRO")}
                  className={`gap-1.5 rounded-xl text-xs font-semibold text-white ${
                    courtesyTier === "ULTRA" ? "bg-indigo-600 hover:bg-indigo-700" : "bg-[#005EFF] hover:bg-[#004AD4]"
                  }`}
                >
                  {busyUserId === proModalUser.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : courtesyTier === "ULTRA" ? (
                    <Zap className="h-3.5 w-3.5" />
                  ) : (
                    <Crown className="h-3.5 w-3.5" />
                  )}
                  Conceder {courtesyTier === "ULTRA" ? "Ultra" : "Pro"} ({proDurationDays}d)
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(roleModalUser)}
        onOpenChange={(open) => !open && setRoleModalUser(null)}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Alterar Perfil do Usuário</DialogTitle>
            <DialogDescription>{roleModalUser ? `${roleModalUser.name} (${roleModalUser.email})` : ""}</DialogDescription>
          </DialogHeader>

          {roleModalUser && (
            <div className="space-y-4 py-2">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[#0F1D3A]">Tag / tipo de conta</label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setSelectedRole("ADMIN")}
                    className={`flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                      selectedRole === "ADMIN"
                        ? "border-[#001B5E] bg-[#001B5E]/8 text-[#001B5E] ring-1 ring-[#001B5E]"
                        : "border-[#DFE6F2] bg-white text-[#0F1D3A] hover:border-[#001B5E]/40"
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      <ShieldCheck className="h-3 w-3" />
                      Admin
                    </span>
                    <span className="mt-0.5 text-[10px] font-normal text-[#51607A]">Todas as features + Ultra, sem CRP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRole("PROFESSIONAL")}
                    className={`flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                      selectedRole === "PROFESSIONAL"
                        ? "border-[#005EFF] bg-[#EBF3FF]/70 text-[#005EFF] ring-1 ring-[#005EFF]"
                        : "border-[#DFE6F2] bg-white text-[#0F1D3A] hover:border-[#005EFF]/40"
                    }`}
                  >
                    <span>Psicólogo</span>
                    <span className="mt-0.5 text-[10px] font-normal text-[#51607A]">Acessa agenda, pacientes e prontuário</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedRole("PATIENT")}
                    className={`flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all ${
                      selectedRole === "PATIENT"
                        ? "border-[#0D9488] bg-[#ECFDFB] text-[#0F766E] ring-1 ring-[#0D9488]"
                        : "border-[#DFE6F2] bg-white text-[#0F1D3A] hover:border-[#0D9488]/40"
                    }`}
                  >
                    <span>Paciente</span>
                    <span className="mt-0.5 text-[10px] font-normal text-[#51607A]">Acessa apenas Portal do Paciente</span>
                  </button>
                </div>
              </div>

              {selectedRole === "PROFESSIONAL" && (
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-[#0F1D3A]">
                    CRP {roleModalUser.crpCode ? "(atual preenchido — edite se quiser)" : "(obrigatório para liberar agenda)"}
                  </label>
                  <Input
                    value={roleCrpInput}
                    onChange={(e) => setRoleCrpInput(e.target.value.toUpperCase().slice(0, 16))}
                    placeholder="06/123456"
                    className="rounded-xl text-xs tabular-nums"
                  />
                </div>
              )}

              {selectedRole === "PATIENT" && roleModalUser.directoryListed && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Ao alterar para Paciente, este perfil também será removido automaticamente da Vitrine pública.
                </div>
              )}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setRoleModalUser(null)}
              className="rounded-xl text-xs"
            >
              Cancelar
            </Button>
            {roleModalUser && (
              <Button
                type="button"
                disabled={busyUserId === roleModalUser.id}
                onClick={handleUpdateUserRole}
                className="gap-1.5 rounded-xl bg-[#005EFF] text-xs font-semibold text-white hover:bg-[#004AD4]"
              >
                {busyUserId === roleModalUser.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Salvar perfil ({selectedRole === "ADMIN" ? "Admin" : selectedRole === "PROFESSIONAL" ? "Psicólogo" : "Paciente"})
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
