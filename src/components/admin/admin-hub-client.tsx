"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Coins,
  Cpu,
  Crown,
  Download,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  Percent,
  RefreshCw,
  Search,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  Users,
  Wallet,
  XCircle,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import {
  adminRevokeUserSessionsAction,
  adminToggleDirectoryListingAction,
  adminUpdateLeadStatusAction,
  adminUpdateUserRoleAction,
  adminUpdateUserSubscriptionAction,
  type AdminHubDataDTO,
  type AdminLeadRowDTO,
  type AdminUserRowDTO,
} from "@/actions/admin";
import dynamic from "next/dynamic";
import { AdminCrpQueueClient } from "@/components/admin/admin-crp-queue-client";
import {
  AnalyticsKpiCard,
  AnalyticsRangeSelector,
} from "@/components/analytics/analytics-charts";

const AnalyticsAreaChart = dynamic(
  () => import("@/components/analytics/analytics-charts").then((m) => m.AnalyticsAreaChart),
  { ssr: false },
);
const AnalyticsBarChart = dynamic(
  () => import("@/components/analytics/analytics-charts").then((m) => m.AnalyticsBarChart),
  { ssr: false },
);
const AnalyticsDonutChart = dynamic(
  () => import("@/components/analytics/analytics-charts").then((m) => m.AnalyticsDonutChart),
  { ssr: false },
);
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatBrlFromMicros, formatCompactTokens, formatUsdFromMicros, resolveUsdToBrlRate } from "@/lib/ai-pricing";
import { computePlatformAnalytics, type AnalyticsRange } from "@/lib/analytics-utils";
import { formatBRL } from "@/lib/assistant-utils";
import { formatCrpVerificationStatusLabel } from "@/lib/crp-validation";
import { formatDateDDMMYY } from "@/lib/date-utils";
import { formatLeadStatusLabel, LEAD_STATUSES, type LeadStatus } from "@/lib/directory-utils";

interface AdminHubClientProps {
  initialData: AdminHubDataDTO;
}

export function AdminHubClient({ initialData }: AdminHubClientProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = React.useState("overview");
  const [range, setRange] = React.useState<AnalyticsRange>("30d");
  const [usdRateInput, setUsdRateInput] = React.useState(initialData.defaultUsdToBrlRate.toFixed(2));

  // Local mutable state for optimistic admin actions
  const [users, setUsers] = React.useState<AdminUserRowDTO[]>(initialData.users);
  const [leads, setLeads] = React.useState<AdminLeadRowDTO[]>(initialData.leads);

  // User filters
  const [userSearch, setUserSearch] = React.useState("");
  const [roleFilter, setRoleFilter] = React.useState<"ALL" | "ADMIN" | "PROFESSIONAL" | "PATIENT">("ALL");
  const [planFilter, setPlanFilter] = React.useState<"ALL" | "ULTRA" | "PRO" | "FREE">("ALL");
  const [crpFilter, setCrpFilter] = React.useState<string>("ALL");

  // Lead filter
  const [leadStatusFilter, setLeadStatusFilter] = React.useState<string>("ALL");
  const [busyLeadId, setBusyLeadId] = React.useState<string | null>(null);

  // User action modal state
  const [proModalUser, setProModalUser] = React.useState<AdminUserRowDTO | null>(null);
  const [courtesyTier, setCourtesyTier] = React.useState<"PRO" | "ULTRA">("ULTRA");
  const [proDurationDays, setProDurationDays] = React.useState<30 | 90 | 365>(365);
  const [roleModalUser, setRoleModalUser] = React.useState<AdminUserRowDTO | null>(null);
  const [selectedRole, setSelectedRole] = React.useState<"ADMIN" | "PROFESSIONAL" | "PATIENT">("PROFESSIONAL");
  const [roleCrpInput, setRoleCrpInput] = React.useState("");
  const [busyUserId, setBusyUserId] = React.useState<string | null>(null);

  React.useEffect(() => {
    setUsers(initialData.users);
    setLeads(initialData.leads);
  }, [initialData]);

  const usdToBrlRate = React.useMemo(() => resolveUsdToBrlRate(usdRateInput), [usdRateInput]);

  const analytics = React.useMemo(
    () => computePlatformAnalytics(initialData.analyticsInput, range, usdToBrlRate),
    [initialData.analyticsInput, range, usdToBrlRate],
  );

  const pendingCrpCount = React.useMemo(
    () => initialData.crpQueue.filter((item) => item.crpVerificationStatus === "SUBMITTED").length,
    [initialData.crpQueue],
  );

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

  const filteredLeads = React.useMemo(() => {
    if (leadStatusFilter === "ALL") return leads;
    return leads.filter((l) => l.status === leadStatusFilter);
  }, [leads, leadStatusFilter]);

  const [isRefreshing, startRefreshTransition] = React.useTransition();

  const handleRefresh = () => {
    startRefreshTransition(() => {
      router.refresh();
    });
  };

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

  const handleLeadStatusChange = async (leadId: string, nextStatus: LeadStatus) => {
    setBusyLeadId(leadId);
    try {
      const res = await adminUpdateLeadStatusAction({ leadId, status: nextStatus });
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      setLeads((prev) => prev.map((l) => (l.id === leadId ? { ...l, status: nextStatus } : l)));
      toast.success(res.message);
    } catch {
      toast.error("Não foi possível atualizar o status da comissão.");
    } finally {
      setBusyLeadId(null);
    }
  };

  const { kpis } = analytics;

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6 lg:px-8">
      {/* Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <Badge className="rounded-full bg-[#EBF3FF] text-[#005EFF] hover:bg-[#EBF3FF]">
            <ShieldCheck className="mr-1 h-3.5 w-3.5" />
            Administração & Analytics
          </Badge>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F1D3A] sm:text-3xl">Painel Admin Psiquia</h1>
          <p className="text-sm text-[#51607A]">
            Receita do app, consumo e custo de tokens Gemini, margem líquida, moderação de CRP e operação da plataforma.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5 rounded-xl border border-[#DFE6F2] bg-white px-3 py-1.5 text-xs">
            <span className="font-medium text-[#51607A]">USD → BRL:</span>
            <Input
              type="number"
              step="0.05"
              min="1"
              max="20"
              aria-label="Cotação USD para BRL"
              value={usdRateInput}
              onChange={(e) => setUsdRateInput(e.target.value)}
              className="h-7 w-18 rounded-lg border-[#DFE6F2] px-2 text-xs font-semibold tabular-nums"
            />
          </div>

          <AnalyticsRangeSelector
            value={range}
            onChange={setRange}
          />

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            className="h-9 gap-1.5 rounded-xl border-[#DFE6F2] bg-white text-xs font-semibold"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
            Atualizar
          </Button>
        </div>
      </div>

      {/* Main 5-Tab Workspace */}
      <Tabs
        value={activeTab}
        onValueChange={setActiveTab}
        className="space-y-6"
      >
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 rounded-2xl border border-[#DFE6F2] bg-[#EBF0F8] p-1.5">
          <TabsTrigger
            value="overview"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <BarChart3 className="h-3.5 w-3.5" />
            Financeiro & Visão Geral
          </TabsTrigger>
          <TabsTrigger
            value="tokens"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Cpu className="h-3.5 w-3.5" />
            Tokens & Custo IA
          </TabsTrigger>
          <TabsTrigger
            value="crp"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            Moderação CRP
            {pendingCrpCount > 0 ? (
              <span className="ml-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#005EFF] px-1.5 text-[10px] font-bold text-white">
                {pendingCrpCount}
              </span>
            ) : null}
          </TabsTrigger>
          <TabsTrigger
            value="users"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Users className="h-3.5 w-3.5" />
            Usuários ({users.length})
          </TabsTrigger>
          <TabsTrigger
            value="ops"
            className="gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Activity className="h-3.5 w-3.5" />
            Comissões & Saúde
          </TabsTrigger>
        </TabsList>

        {/* ==================== TAB 1: FINANCEIRO & VISÃO GERAL ==================== */}
        <TabsContent
          value="overview"
          className="space-y-6"
        >
          {/* Actionable Alerts */}
          {(pendingCrpCount > 0 || kpis.whatsappFailedCount > 0) && (
            <div className="flex flex-wrap items-center gap-3">
              {pendingCrpCount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab("crp")}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-[#E9D5FF] bg-[#EBF3FF] px-3.5 py-2 text-xs font-semibold text-[#005EFF] transition-colors hover:bg-[#ebd7f8]"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {pendingCrpCount} solicitação(ões) de CRP aguardando revisão
                </button>
              )}
              {kpis.whatsappFailedCount > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveTab("ops")}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
                >
                  <AlertTriangle className="h-4 w-4" />
                  {kpis.whatsappFailedCount} falha(s) de envio no WhatsApp (30d)
                </button>
              )}
            </div>
          )}

          {/* Revenue & Unit Economics KPI Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <AnalyticsKpiCard
              label="MRR Estimado (Pagos)"
              value={formatBRL(kpis.estimatedMrrCents)}
              subtitle={`ARR: ${formatBRL(kpis.estimatedArrCents)} • ${kpis.paidSubscribers} pagos (${kpis.paidProUsers} Pro, ${kpis.paidUltraUsers} Ultra • ${kpis.conversionRatePercent}%)${kpis.compedSubscribers > 0 ? ` + ${kpis.compedSubscribers} cortesia` : ""}`}
              icon={<Wallet className="h-5 w-5" />}
              tone="teal"
            />
            <AnalyticsKpiCard
              label="Comissões Marketplace (20%)"
              value={formatBRL(kpis.paidCommissionsCents)}
              subtitle={`Pendentes: ${formatBRL(kpis.pendingCommissionsCents)} • ${kpis.totalLeads} leads`}
              icon={<Coins className="h-5 w-5" />}
              tone="purple"
            />
            <AnalyticsKpiCard
              label={`Custo de Tokens IA (${range})`}
              value={formatBrlFromMicros(kpis.totalAiCostUsdMicros, usdToBrlRate)}
              subtitle={`${formatUsdFromMicros(kpis.totalAiCostUsdMicros)} • ${formatCompactTokens(kpis.totalTokens)} tokens`}
              icon={<Cpu className="h-5 w-5" />}
              tone={kpis.aiCostToRevenuePercent > 15 ? "red" : "amber"}
            />
            <AnalyticsKpiCard
              label={`Margem Líquida Estimada (${range})`}
              value={formatBRL(kpis.estimatedNetMarginCents)}
              subtitle={`IA consome ${kpis.aiCostToRevenuePercent}% da receita • Margem ${kpis.estimatedNetMarginPercent}%`}
              icon={<TrendingUp className="h-5 w-5" />}
              tone={kpis.estimatedNetMarginCents >= 0 ? "teal" : "red"}
            />
          </div>

          {/* Secondary Unit Economics Strip */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <AnalyticsKpiCard
              label="Taxa de Conversão Token → Receita"
              value={`${kpis.aiCostToRevenuePercent}%`}
              subtitle="Percentual da receita do período gasto em tokens Gemini"
              icon={<Percent className="h-5 w-5" />}
              tone={kpis.aiCostToRevenuePercent <= 10 ? "teal" : "amber"}
            />
            <AnalyticsKpiCard
              label="Custo IA por Usuário Ultra"
              value={formatBRL(kpis.costPerUltraUserBrlCents)}
              subtitle={`Média no período (${kpis.ultraUsers} Ultra ativos • ${kpis.proUsers} Pro)`}
              icon={<Sparkles className="h-5 w-5" />}
              tone="purple"
            />
            <AnalyticsKpiCard
              label="Total de Usuários"
              value={kpis.totalUsers.toLocaleString("pt-BR")}
              subtitle={`${kpis.ultraUsers} Ultra • ${kpis.proUsers} Pro • ${kpis.freeUsers} Gratuito • ${kpis.activeDirectoryProfiles} na Vitrine`}
              icon={<Users className="h-5 w-5" />}
              tone="neutral"
            />
            <AnalyticsKpiCard
              label="Agendamentos na Plataforma"
              value={kpis.totalAppointments.toLocaleString("pt-BR")}
              subtitle={`CRPs verificados: ${kpis.verifiedCrpCount} • Pendentes: ${kpis.pendingCrpCount}`}
              icon={<CheckCircle2 className="h-5 w-5" />}
              tone="neutral"
            />
          </div>

          {/* Primary Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <AnalyticsAreaChart
              title="Receita do App vs. Custo de IA (6 meses)"
              description="Comparativo mensal em R$ entre faturamento (MRR + comissões pagas) e gasto com tokens Gemini."
              data={analytics.revenueVsCostSeries as unknown as Array<Record<string, unknown>>}
              xKey="label"
              valueFormat="brl"
              series={[
                { dataKey: "revenueBRL", label: "Receita (R$)", color: "#0D9488" },
                { dataKey: "aiCostBRL", label: "Custo IA (R$)", color: "#C62828" },
              ]}
            />
            <AnalyticsBarChart
              title="Crescimento de Usuários & Assinantes (6 meses)"
              description="Novos cadastros por mês (UTC-3) separados entre assinantes Pro e Ultra."
              data={analytics.growthSeries as unknown as Array<Record<string, unknown>>}
              xKey="label"
              series={[
                { dataKey: "newUsers", label: "Novos Usuários", color: "#005EFF" },
                { dataKey: "proUsers", label: "Usuários Pro", color: "#0D9488" },
                { dataKey: "ultraUsers", label: "Usuários Ultra", color: "#6366F1" },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <AnalyticsDonutChart
              title="Distribuição de Planos"
              description="Proporção entre Plano Gratuito, Pro (Mensal, Anual, Cortesia), Ultra (Mensal, Anual, Cortesia) e cancelados."
              data={analytics.planBreakdown}
            />
            <AnalyticsBarChart
              title="Funil de Verificação de CRP"
              description="Status atual dos cadastros profissionais para publicação na Vitrine."
              data={analytics.crpFunnel.map((item) => ({
                label: item.label,
                total: item.value,
              }))}
              xKey="label"
              series={[{ dataKey: "total", label: "Profissionais", color: "#005EFF" }]}
            />
          </div>
        </TabsContent>

        {/* ==================== TAB 2: TOKENS & CUSTO IA ==================== */}
        <TabsContent
          value="tokens"
          className="space-y-6"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <AnalyticsKpiCard
              label={`Total de Tokens (${range})`}
              value={formatCompactTokens(kpis.totalTokens)}
              subtitle={`In: ${formatCompactTokens(kpis.totalInputTokens)} • Out: ${formatCompactTokens(kpis.totalOutputTokens)} • Think: ${formatCompactTokens(kpis.totalThoughtTokens)}`}
              icon={<Cpu className="h-5 w-5" />}
              tone="purple"
            />
            <AnalyticsKpiCard
              label={`Custo Total Gemini (${range})`}
              value={formatBrlFromMicros(kpis.totalAiCostUsdMicros, usdToBrlRate)}
              subtitle={`${formatUsdFromMicros(kpis.totalAiCostUsdMicros)} (USD ${usdToBrlRate.toFixed(2)})`}
              icon={<Coins className="h-5 w-5" />}
              tone="amber"
            />
            <AnalyticsKpiCard
              label="Custo Médio por Chamada"
              value={formatBrlFromMicros(kpis.avgCostPerRequestUsdMicros, usdToBrlRate)}
              subtitle={`${formatUsdFromMicros(kpis.avgCostPerRequestUsdMicros)} • ${kpis.totalAiRequests} chamadas`}
              icon={<Sparkles className="h-5 w-5" />}
              tone="teal"
            />
            <AnalyticsKpiCard
              label="Saúde & Latência Gemini"
              value={`${kpis.avgLatencyMs > 0 ? `${(kpis.avgLatencyMs / 1000).toFixed(2)}s` : "—"}`}
              subtitle={`Sucesso: ${kpis.successfulAiRequests} • Falhas: ${kpis.failedAiRequests}`}
              icon={<Activity className="h-5 w-5" />}
              tone={kpis.failedAiRequests > 0 ? "amber" : "teal"}
            />
          </div>

          {/* Token Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <AnalyticsBarChart
              title={`Consumo de Tokens ao Longo do Tempo (${range})`}
              description="Tokens de entrada (Input), saída (Output) e raciocínio (Thinking) agrupados em UTC-3."
              data={analytics.tokenUsageSeries as unknown as Array<Record<string, unknown>>}
              xKey="label"
              stacked
              valueFormat="tokens"
              series={[
                { dataKey: "inputTokens", label: "Input", color: "#005EFF" },
                { dataKey: "outputTokens", label: "Output", color: "#0D9488" },
                { dataKey: "thoughtTokens", label: "Thinking", color: "#F59E0B" },
              ]}
              emptyMessage="Nenhuma chamada Gemini registrada neste período ainda."
            />
            <AnalyticsAreaChart
              title={`Custo Diário/Mensal de Tokens em R$ (${range})`}
              description="Evolução do custo estimado da API do Gemini em reais."
              data={analytics.tokenUsageSeries as unknown as Array<Record<string, unknown>>}
              xKey="label"
              valueFormat="brl"
              series={[{ dataKey: "costBRL", label: "Custo IA (R$)", color: "#005EFF" }]}
              emptyMessage="Nenhum custo de IA registrado neste período ainda."
            />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <AnalyticsDonutChart
              title="Custo por Modelo Gemini (R$)"
              description="Quanto cada modelo (primário e failovers) representa no custo total."
              data={analytics.costByModel}
              valueFormat="brl"
              emptyMessage="Aguardando chamadas registradas por modelo."
            />
            <AnalyticsDonutChart
              title="Consumo de Tokens por Funcionalidade"
              description="Comparativo de tokens entre Copiloto IA e Pré-análise de CRP."
              data={analytics.usageByFeature}
              valueFormat="tokens"
              emptyMessage="Aguardando chamadas registradas por recurso."
            />
          </div>
        </TabsContent>

        {/* ==================== TAB 3: MODERAÇÃO DE CRP ==================== */}
        <TabsContent value="crp">
          <AdminCrpQueueClient
            initialItems={initialData.crpQueue}
            embedded
          />
        </TabsContent>

        {/* ==================== TAB 4: USUÁRIOS & ASSINATURAS ==================== */}
        <TabsContent
          value="users"
          className="space-y-4"
        >
          <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-bold text-[#0F1D3A]">Usuários & Assinaturas</CardTitle>
                  <CardDescription className="text-xs text-[#51607A]">
                    Gerencie perfis (Psicólogo / Paciente), cortesias Psiquia Pro e Ultra, Vitrine pública e sessões.
                  </CardDescription>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-[#51607A]" />
                    <Input
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Buscar nome, e-mail ou CRP..."
                      className="h-9 w-52 rounded-xl pl-8 text-xs"
                    />
                  </div>
                  <Select
                    value={roleFilter}
                    onValueChange={(v) => setRoleFilter(v as "ALL" | "ADMIN" | "PROFESSIONAL" | "PATIENT")}
                  >
                    <SelectTrigger className="h-9 w-36 rounded-xl text-xs">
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
                    <SelectTrigger className="h-9 w-36 rounded-xl text-xs">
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
                    <SelectTrigger className="h-9 w-40 rounded-xl text-xs">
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
                <div className="rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/60 py-10 text-center text-xs text-[#51607A]">
                  Nenhum usuário encontrado com os filtros selecionados.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Usuário</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Plano</TableHead>
                        <TableHead className="text-center">CRP / Vitrine</TableHead>
                        <TableHead className="text-right">Agenda / IA</TableHead>
                        <TableHead>Cadastro</TableHead>
                        <TableHead className="text-right">Ações</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredUsers.map((u) => {
                        const isBusy = busyUserId === u.id;
                        const isSelf = u.id === initialData.currentAdminId;
                        return (
                          <TableRow key={u.id}>
                            <TableCell>
                              <div className="font-medium text-[#0F1D3A]">{u.name}</div>
                              <div className="text-[11px] text-[#51607A]">{u.email}</div>
                            </TableCell>
                            <TableCell>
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
                                  <Badge className="gap-1 rounded-full bg-[#001B5E] px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-[#001B5E]">
                                    <ShieldCheck className="h-3 w-3" />
                                    Admin
                                  </Badge>
                                ) : u.role === "PROFESSIONAL" ? (
                                  <Badge className="rounded-full border border-[#005EFF]/20 bg-[#EBF3FF] px-2.5 py-0.5 text-[11px] font-semibold text-[#005EFF] hover:bg-[#EBF3FF]">
                                    Psicólogo
                                  </Badge>
                                ) : (
                                  <Badge className="rounded-full border border-[#0D9488]/25 bg-[#ECFDFB] px-2.5 py-0.5 text-[11px] font-semibold text-[#0F766E] hover:bg-[#ECFDFB]">
                                    Paciente
                                  </Badge>
                                )}
                              </button>
                            </TableCell>
                            <TableCell>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {u.role === "ADMIN" ? (
                                  <span className="text-xs text-[#51607A]">Acesso total (Admin)</span>
                                ) : u.isUltra ? (
                                  <Badge className="rounded-full bg-indigo-600 text-white hover:bg-indigo-600">
                                    <Zap className="mr-1 h-3 w-3" />
                                    Ultra {u.interval === "yearly" ? "Anual" : "Mensal"}
                                  </Badge>
                                ) : u.isPro ? (
                                  <Badge className="rounded-full bg-[#EBF3FF] text-[#005EFF] hover:bg-[#EBF3FF]">
                                    <Crown className="mr-1 h-3 w-3" />
                                    Pro {u.interval === "yearly" ? "Anual" : "Mensal"}
                                  </Badge>
                                ) : u.role === "PATIENT" ? (
                                  <span className="text-xs text-[#51607A]">Gratuito (Paciente)</span>
                                ) : (
                                  <Badge
                                    variant="secondary"
                                    className="rounded-full"
                                  >
                                    Gratuito
                                  </Badge>
                                )}
                                {u.isPro && u.role !== "ADMIN" ? (
                                  u.isStripeManaged ? (
                                    <Badge
                                      variant="outline"
                                      className="rounded-full text-[10px]"
                                    >
                                      Stripe
                                    </Badge>
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="rounded-full border-indigo-200 bg-indigo-50 text-[10px] text-indigo-700"
                                    >
                                      Cortesia
                                    </Badge>
                                  )
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="text-center">
                              {u.role === "PATIENT" ? (
                                <span className="inline-block text-xs text-[#51607A]">—</span>
                              ) : u.role === "ADMIN" ? (
                                u.directoryListed ? (
                                  <Badge className="rounded-full bg-[#ECFDFB] text-[10px] whitespace-nowrap text-[#0F766E] hover:bg-[#ECFDFB]">Na Vitrine</Badge>
                                ) : (
                                  <span className="inline-block text-xs text-[#51607A]">—</span>
                                )
                              ) : (
                                <div className="flex flex-nowrap items-center justify-center gap-1.5 whitespace-nowrap text-xs">
                                  <Badge
                                    variant="outline"
                                    className="rounded-full text-[10px] whitespace-nowrap"
                                  >
                                    {formatCrpVerificationStatusLabel(u.crpVerificationStatus as "UNSUBMITTED" | "SUBMITTED" | "VERIFIED" | "REJECTED")}
                                  </Badge>
                                  {u.directoryListed ? (
                                    <Badge className="rounded-full bg-[#ECFDFB] text-[10px] whitespace-nowrap text-[#0F766E] hover:bg-[#ECFDFB]">Na Vitrine</Badge>
                                  ) : null}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className="text-right text-xs tabular-nums">
                              {u.role === "PATIENT" ? (
                                <span className="text-xs text-[#51607A]">—</span>
                              ) : (
                                <>
                                  <div className="text-[#0F1D3A]">
                                    {u.appointmentsCount} {u.appointmentsCount === 1 ? "sessão" : "sessões"} • {u.patientsCount}{" "}
                                    {u.patientsCount === 1 ? "paciente" : "pacientes"}
                                  </div>
                                  <div className="text-[11px] text-[#51607A]">
                                    {u.aiRequestsCount} IA ({formatBrlFromMicros(u.aiCostUsdMicros, usdToBrlRate)})
                                  </div>
                                </>
                              )}
                            </TableCell>
                            <TableCell className="text-xs tabular-nums text-[#51607A]">{formatDateDDMMYY(new Date(u.createdAtIso))}</TableCell>
                            <TableCell className="text-right">
                              <div className="flex justify-end gap-1.5">
                                {u.role !== "ADMIN" && (u.role === "PROFESSIONAL" || u.isPro) && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setCourtesyTier(u.isUltra ? "ULTRA" : u.isPro ? "PRO" : "ULTRA");
                                      setProModalUser(u);
                                    }}
                                    className="h-8 gap-1 rounded-lg px-2.5 text-[11px] font-semibold"
                                  >
                                    {u.isUltra ? <Zap className="h-3 w-3 text-indigo-600" /> : <Crown className="h-3 w-3 text-[#005EFF]" />}
                                    {u.isPro ? "Gerenciar Plano" : "Conceder Plano"}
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
                                    className={`h-8 gap-1 rounded-lg px-2.5 text-[11px] font-semibold ${
                                      u.directoryListed
                                        ? "border-amber-200 text-amber-800 hover:bg-amber-50"
                                        : "border-[#99F6E4] text-[#0F766E] hover:bg-[#ECFDFB]"
                                    }`}
                                  >
                                    {u.directoryListed ? (
                                      <>
                                        <EyeOff className="h-3.5 w-3.5" />
                                        Remover da Vitrine
                                      </>
                                    ) : (
                                      <>
                                        <Eye className="h-3.5 w-3.5" />
                                        Publicar na Vitrine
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
                                    className="h-8 rounded-lg border-red-200 px-2 text-[11px] text-red-700 hover:bg-red-50"
                                  >
                                    <LogOut className="h-3.5 w-3.5" />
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
        </TabsContent>

        {/* ==================== TAB 5: COMISSÕES & SAÚDE DO SISTEMA ==================== */}
        <TabsContent
          value="ops"
          className="space-y-6"
        >
          {/* Marketplace Commissions Section */}
          <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
            <CardHeader>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-base font-bold text-[#0F1D3A]">Marketplace & Liquidação de Comissões (20%)</CardTitle>
                  <CardDescription className="text-xs text-[#51607A]">
                    Pendentes: {formatBRL(kpis.pendingCommissionsCents)} • Pagas: {formatBRL(kpis.paidCommissionsCents)}
                  </CardDescription>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    value={leadStatusFilter}
                    onValueChange={setLeadStatusFilter}
                  >
                    <SelectTrigger className="h-9 w-44 rounded-xl text-xs">
                      <SelectValue placeholder="Filtrar status" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ALL">Todos os status</SelectItem>
                      {LEAD_STATUSES.map((st) => (
                        <SelectItem
                          key={st}
                          value={st}
                        >
                          {formatLeadStatusLabel(st)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Button
                    asChild
                    size="sm"
                    variant="outline"
                    className="h-9 gap-1.5 rounded-xl border-[#DFE6F2] text-xs font-semibold"
                  >
                    <a href="/api/admin/export/leads">
                      <Download className="h-3.5 w-3.5 text-[#005EFF]" />
                      Exportar CSV
                    </a>
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {filteredLeads.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/60 py-10 text-center text-xs text-[#51607A]">
                  Nenhuma comissão de marketplace encontrada.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Data</TableHead>
                        <TableHead>Profissional</TableHead>
                        <TableHead className="text-right">Sessão</TableHead>
                        <TableHead className="text-right">Comissão</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredLeads.map((lead) => (
                        <TableRow key={lead.id}>
                          <TableCell className="text-xs tabular-nums text-[#51607A]">{formatDateDDMMYY(new Date(lead.createdAtIso))}</TableCell>
                          <TableCell>
                            <div className="text-xs font-medium text-[#0F1D3A]">{lead.clinicianName}</div>
                            <div className="text-[11px] text-[#51607A]">
                              {lead.clinicianEmail}
                              {lead.crpCode ? ` • CRP ${lead.crpCode}` : ""}
                            </div>
                          </TableCell>
                          <TableCell className="text-right text-xs tabular-nums">{formatBRL(lead.sessionPriceCents)}</TableCell>
                          <TableCell className="text-right text-xs font-semibold tabular-nums text-[#005EFF]">
                            {formatBRL(lead.commissionCents)} ({lead.commissionPercent}%)
                          </TableCell>
                          <TableCell>
                            <Select
                              value={lead.status}
                              disabled={busyLeadId === lead.id}
                              onValueChange={(v) => handleLeadStatusChange(lead.id, v as LeadStatus)}
                            >
                              <SelectTrigger className="h-8 w-44 rounded-lg text-xs">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                {LEAD_STATUSES.map((st) => (
                                  <SelectItem
                                    key={st}
                                    value={st}
                                  >
                                    {formatLeadStatusLabel(st)}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>

          {/* System Health & Integrations */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
              <CardHeader>
                <CardTitle className="text-base font-bold text-[#0F1D3A]">Checklist de Serviços & Variáveis</CardTitle>
                <CardDescription className="text-xs text-[#51607A]">
                  Status booleano de prontidão do servidor (nenhum segredo é exposto).
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {initialData.systemHealth.envChecks.map((check) => (
                  <div
                    key={check.key}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#DFE6F2] bg-[#F5F8FD]/60 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-[#0F1D3A]">{check.label}</span>
                    {check.configured ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0D9488]" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-amber-600" />
                    )}
                  </div>
                ))}
              </CardContent>
            </Card>

            <AnalyticsDonutChart
              title="Entregabilidade WhatsApp Cloud API (30d)"
              description={`Taxa de entrega: ${kpis.whatsappDeliveryRatePercent}% • Google Calendar conectados: ${initialData.systemHealth.googleCalendarConnectedCount}`}
              data={analytics.whatsappHealthBreakdown}
              emptyMessage="Nenhum lembrete WhatsApp enviado nos últimos 30 dias."
            />
          </div>

          {/* Recent Integration Errors */}
          {(initialData.systemHealth.whatsappRecentFailures.length > 0 || initialData.systemHealth.googleCalendarSyncErrors.length > 0) && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              {initialData.systemHealth.whatsappRecentFailures.length > 0 && (
                <Card className="rounded-2xl border-red-200 shadow-xs">
                  <CardHeader>
                    <CardTitle className="text-sm font-bold text-red-700">Últimas Falhas no WhatsApp</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {initialData.systemHealth.whatsappRecentFailures.map((f) => (
                      <div
                        key={f.id}
                        className="rounded-xl border border-red-100 bg-red-50/50 p-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between font-medium text-[#0F1D3A]">
                          <span>{f.userEmail}</span>
                          <span className="text-[11px] text-[#51607A]">{formatDateDDMMYY(new Date(f.createdAtIso))}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-red-700">{f.errorMessage || "Erro desconhecido no envio."}</p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}

              {initialData.systemHealth.googleCalendarSyncErrors.length > 0 && (
                <Card className="rounded-2xl border-amber-200 shadow-xs">
                  <CardHeader>
                    <CardTitle className="text-sm font-bold text-amber-800">Erros de Sync Google Calendar</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-2">
                    {initialData.systemHealth.googleCalendarSyncErrors.map((g) => (
                      <div
                        key={g.id}
                        className="rounded-xl border border-amber-100 bg-amber-50/50 p-2.5 text-xs"
                      >
                        <div className="font-medium text-[#0F1D3A]">
                          {g.userEmail} ({g.googleAccountEmail})
                        </div>
                        <p className="mt-1 text-[11px] text-amber-800">{g.lastSyncError}</p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              )}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Grant / Revoke Pro & Ultra Courtesy Modal */}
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
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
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
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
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
                  onClick={() =>
                    handleSubscriptionAction(
                      proModalUser,
                      courtesyTier === "ULTRA" ? "GRANT_ULTRA" : "GRANT_PRO",
                    )
                  }
                  className={`gap-1.5 rounded-xl text-xs font-semibold text-white ${
                    courtesyTier === "ULTRA"
                      ? "bg-indigo-600 hover:bg-indigo-700"
                      : "bg-[#005EFF] hover:bg-[#004AD4]"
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

      {/* Switch User Role (Psicólogo / Paciente) Modal */}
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
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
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
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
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
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left text-xs font-semibold transition-all cursor-pointer ${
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
