"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  BriefcaseMedical,
  Camera,
  Cookie,
  CreditCard,
  FileText,
  Loader2,
  MapPin,
  Megaphone,
  Plug,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  Video,
} from "lucide-react";
import { toast } from "sonner";
import { updateProfessionalProfileAction, updateProfileAction, type ProfileHubDTO } from "@/actions/profile";
import { useCookieConsent } from "@/components/legal/cookie-consent-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CityCombobox } from "@/components/ui/city-combobox";
import { isValidBrazilCity } from "@/lib/brazil-cities";
import { formatCentsForInput, parseBRLInputToCents } from "@/lib/assistant-utils";
import { BRAZIL_UF_LIST, DIRECTORY_APPROACHES, DIRECTORY_SPECIALTIES, type DirectoryModality } from "@/lib/directory-utils";
import { masks } from "@/lib/masks";
import { isValidFullName } from "@/lib/masks-and-regex";
import { AVATAR_TARGET_SIZE_PX, getUserInitials, MAX_AVATAR_DATA_URL_LENGTH } from "@/lib/profile-utils";

interface ProfileHubClientProps {
  initialData: ProfileHubDTO;
}

const MAX_RAW_FILE_BYTES = 8 * 1024 * 1024; // 8 MB

async function resizeAvatarFile(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Selecione um arquivo de imagem (JPG, PNG ou WebP).");
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error("A imagem é muito grande. Escolha um arquivo de até 8 MB.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("Não foi possível ler essa imagem."));
      element.src = objectUrl;
    });

    const size = AVATAR_TARGET_SIZE_PX;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Seu navegador não suportou o processamento da foto.");
    }

    // Center-crop square from source image
    const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = ((img.naturalWidth || img.width) - minSide) / 2;
    const sy = ((img.naturalHeight || img.height) - minSide) / 2;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

    // Prefer WebP for crisp small payloads, fall back to JPEG
    let dataUrl = canvas.toDataURL("image/webp", 0.85);
    if (!dataUrl.startsWith("data:image/webp")) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    }

    if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    }

    if (dataUrl.length > MAX_AVATAR_DATA_URL_LENGTH) {
      throw new Error("Não foi possível comprimir a foto o suficiente. Tente outra imagem.");
    }

    return dataUrl;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function ProfileHubClient({ initialData }: ProfileHubClientProps) {
  const router = useRouter();
  const { openSettings: openCookieSettings } = useCookieConsent();
  const isProfessional = initialData.canAccessProfessional;

  // Basic account & photo state
  const [name, setName] = React.useState(initialData.name);
  const [image, setImage] = React.useState<string | null>(initialData.image);
  const [processingPhoto, setProcessingPhoto] = React.useState(false);
  const [savingAccount, setSavingAccount] = React.useState(false);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Public professional profile state (Vitrine de Psicólogos)
  const [professionalTitle, setProfessionalTitle] = React.useState(initialData.professionalTitle);
  const [professionalRegistry, setProfessionalRegistry] = React.useState(initialData.professionalRegistry ?? "");
  const [priceInput, setPriceInput] = React.useState(
    initialData.defaultBookingPriceCents
      ? masks.sessionPrice(String(initialData.defaultBookingPriceCents))
      : formatCentsForInput(initialData.defaultBookingPriceCents),
  );
  const [modality, setModality] = React.useState<DirectoryModality>(initialData.modality);
  const [approach, setApproach] = React.useState(initialData.approach || "NONE");
  const [city, setCity] = React.useState(initialData.city);
  const [state, setState] = React.useState(initialData.state || "NONE");
  const [bookingDescription, setBookingDescription] = React.useState(initialData.bookingDescription);
  const [specialties, setSpecialties] = React.useState<string[]>(initialData.specialties);
  const [savingProfessional, setSavingProfessional] = React.useState(false);

  const initials = getUserInitials(name, initialData.email);
  const hasAccountChanges = name.trim() !== initialData.name.trim() || image !== initialData.image;

  const toggleSpecialty = (item: string) => {
    setSpecialties((prev) => {
      if (prev.includes(item)) {
        return prev.filter((s) => s !== item);
      }
      if (prev.length >= 6) {
        toast.info("Você pode escolher até 6 especialidades para o seu perfil.");
        return prev;
      }
      return [...prev, item];
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setProcessingPhoto(true);
    try {
      const resized = await resizeAvatarFile(file);
      setImage(resized);
      toast.info("Foto pronta! Clique em Salvar perfil para aplicar.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao processar a foto.");
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleAccountSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = name.trim();
    if (!isValidFullName(cleanedName)) {
      setNameError("Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos).");
      return;
    }

    setNameError(null);
    setSavingAccount(true);
    try {
      const res = await updateProfileAction({
        name: cleanedName,
        image,
      });

      if (!res.success) {
        if (res.fieldErrors?.name?.[0]) {
          setNameError(res.fieldErrors.name[0]);
        }
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      router.refresh();
    } catch {
      toast.error("Não foi possível salvar seu perfil agora.");
    } finally {
      setSavingAccount(false);
    }
  };

  const handleProfessionalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedPrice = parseBRLInputToCents(priceInput);
    if (!parsedPrice.valid) {
      toast.error("Informe um valor de consulta válido (ex: 180,00).");
      return;
    }

    setSavingProfessional(true);
    try {
      const res = await updateProfessionalProfileAction({
        professionalTitle: professionalTitle.trim(),
        professionalRegistry: professionalRegistry.trim(),
        defaultBookingPriceCents: parsedPrice.cents,
        modality,
        approach: approach === "NONE" ? "" : approach,
        city: city.trim(),
        state: state === "NONE" ? "" : state,
        bookingDescription: bookingDescription.trim(),
        specialties,
      });

      if (!res.success) {
        toast.error(res.message);
        return;
      }

      toast.success(res.message);
      router.refresh();
    } catch {
      toast.error("Não foi possível salvar seus dados profissionais agora.");
    } finally {
      setSavingProfessional(false);
    }
  };

  const managementCards = [
    {
      href: "/fiscal",
      title: "Recibos e Agenda Online",
      description: "Configure seu link de agendamento, CPF profissional, chave Pix e emissão de recibos.",
      icon: FileText,
      iconBg: "bg-[#EBF3FF] text-[#005EFF]",
      status: initialData.bookingEnabled ? "Agenda ativa" : "Não ativada",
      statusPositive: initialData.bookingEnabled,
    },
    {
      href: "/divulgacao",
      title: "Divulgar meu consultório",
      description: "Ative sua presença na Vitrine de Psicólogos e compartilhe sua agenda sem taxas.",
      icon: Megaphone,
      iconBg: "bg-[#EBF3FF] text-[#005EFF]",
      status: initialData.directoryListed ? "Na Vitrine" : "Oculto",
      statusPositive: initialData.directoryListed,
    },
    {
      href: "/integracoes",
      title: "Integrações (WhatsApp & Meet)",
      description: "Conecte o Google Agenda/Meet e ative lembretes automáticos de confirmação no WhatsApp.",
      icon: Plug,
      iconBg: "bg-[#ECFDFB] text-[#0D9488]",
      status: initialData.googleCalendarConnected || initialData.whatsappRemindersEnabled ? "Conectado" : "Configurar",
      statusPositive: initialData.googleCalendarConnected || initialData.whatsappRemindersEnabled,
    },
    {
      href: "/planos",
      title: "Plano e Cobrança",
      description: "Acompanhe seu plano atual, limite de agendamentos, faturas e assinatura.",
      icon: CreditCard,
      iconBg: "bg-[#EBF0F8] text-[#0F1D3A]",
      status: initialData.isUltra ? "Psiquia Ultra" : initialData.isPro ? "Psiquia Pro" : "Plano Gratuito",
      statusPositive: initialData.isPro,
    },
  ];

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className="rounded-full bg-[#EBF3FF] text-[#005EFF] hover:bg-[#EBF3FF]">
            <User className="mr-1 h-3 w-3" />
            {initialData.isAdmin ? "Admin • Acesso Completo" : isProfessional ? "Conta e Consultório" : "Minha Conta"}
          </Badge>
          {initialData.isAdmin && (
            <Badge className="gap-1 rounded-full bg-[#001B5E] text-white hover:bg-[#001B5E]">
              <ShieldCheck className="h-3 w-3" />
              Admin
            </Badge>
          )}
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#0F1D3A] sm:text-3xl">Meu Perfil</h1>
        <p className="text-sm text-[#51607A]">
          {isProfessional
            ? "Atualize sua foto, seus dados exibidos na Vitrine de Psicólogos e acesse as configurações do seu consultório."
            : "Atualize sua foto, seu nome completo e suas preferências de privacidade."}
        </p>
      </div>

      {!isProfessional && initialData.professionalDenial === "CRP_REJECTED" && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-red-200 bg-red-50/75 p-4">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-red-900">Seu CRP não foi aprovado</p>
            <p className="text-xs text-red-800">
              Veja o motivo da recusa e reenvie seus documentos (CRP ou RG/CNH) para liberar o painel profissional.
            </p>
          </div>
          <Button
            asChild
            size="sm"
            className="rounded-xl bg-red-600 font-semibold text-white hover:bg-red-700"
          >
            <Link href="/crp-em-analise?estado=rejeitado">Reenviar documentos</Link>
          </Button>
        </div>
      )}

      {!isProfessional && initialData.professionalDenial === "CRP_PENDING" && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-200 bg-amber-50/75 p-4">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-amber-950">Seu CRP está em análise</p>
            <p className="text-xs text-amber-900">
              O painel profissional será liberado automaticamente assim que nossa equipe validar seus documentos.
            </p>
          </div>
          <Button
            asChild
            size="sm"
            variant="outline"
            className="rounded-xl border-amber-300 bg-white font-semibold text-amber-950 hover:bg-amber-100/60"
          >
            <Link href="/crp-em-analise">Acompanhar análise</Link>
          </Button>
        </div>
      )}

      {!isProfessional &&
        initialData.professionalDenial !== "CRP_REJECTED" &&
        initialData.professionalDenial !== "CRP_PENDING" && (
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#005EFF]/25 bg-[#EBF3FF]/55 p-4">
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-[#0F1D3A]">É psicólogo(a) e quer usar o consultório digital?</p>
              <p className="text-xs text-[#51607A]">
                Informe seu CRP e CPF para ativar sua agenda profissional, pacientes e prontuário criptografado.
              </p>
            </div>
            <Button
              asChild
              size="sm"
              className="rounded-xl bg-[#005EFF] font-semibold text-white hover:bg-[#004AD4]"
            >
              <Link href="/ativar-psicologo">Ativar conta de psicólogo</Link>
            </Button>
          </div>
        )}

      {/* Profile Photo & Basic Details */}
      <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
        <CardHeader className="pb-4">
          <CardTitle className="text-lg font-bold text-[#0F1D3A]">Foto de perfil e identificação</CardTitle>
          <CardDescription className="text-[#51607A]">
            {isProfessional
              ? "Sua foto aparece na Vitrine de Psicólogos, na sua página de agendamento online e no topo da sua conta."
              : "Seu nome completo e sua foto são usados na sua conta e ao agendar consultas no Psiquia."}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleAccountSubmit}
            className="space-y-6"
          >
            {/* Avatar uploader row */}
            <div className="flex flex-col items-start gap-5 rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/70 p-5 sm:flex-row sm:items-center">
              <div className="relative h-22 w-22 shrink-0 overflow-hidden rounded-full border-2 border-white bg-[#EBF3FF] shadow-sm">
                {image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={image}
                    alt={`Foto de ${name || "perfil"}`}
                    className="h-full w-full object-cover rounded-full"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-2xl font-bold text-[#005EFF]">{initials}</div>
                )}
              </div>

              <div className="flex-1 space-y-2.5">
                <div>
                  <p className="text-sm font-semibold text-[#0F1D3A]">Foto profissional</p>
                  <p className="text-xs leading-relaxed text-[#51607A]">
                    Envie uma foto nítida do seu rosto (JPG, PNG ou WebP). Ajustamos automaticamente o recorte para ficar bem alinhado.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={processingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 gap-1.5 rounded-xl bg-white text-xs font-semibold"
                  >
                    {processingPhoto ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin text-[#005EFF]" />
                    ) : (
                      <Camera className="h-3.5 w-3.5 text-[#005EFF]" />
                    )}
                    {image ? "Alterar foto" : "Adicionar foto"}
                  </Button>
                  {image && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setImage(null)}
                      className="h-9 gap-1.5 rounded-xl text-xs font-medium text-[#51607A] hover:text-[#C62828]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remover foto
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Name & Email */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label
                  htmlFor="profile-name"
                  className="text-xs font-semibold text-[#0F1D3A]"
                >
                  Nome completo
                </Label>
                <Input
                  id="profile-name"
                  value={name}
                  onChange={(e) => {
                    setName(masks.name(e.target.value));
                    if (nameError) setNameError(null);
                  }}
                  placeholder="Ex: Dra. Ana Carolina Silva"
                  className="h-10 rounded-xl"
                  maxLength={80}
                />
                {nameError && <p className="text-xs font-medium text-[#C62828]">{nameError}</p>}
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="profile-email"
                  className="text-xs font-semibold text-[#0F1D3A]"
                >
                  E-mail da conta
                </Label>
                <Input
                  id="profile-email"
                  value={initialData.email}
                  disabled
                  className="discreet-blur h-10 rounded-xl bg-[#F5F8FD] text-[#51607A]"
                />
                {initialData.professionalRegistry && (
                  <p className="inline-flex items-center gap-1 text-[11px] font-medium text-[#0F766E]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    Registro informado: <span className="discreet-blur">{initialData.professionalRegistry}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-[#DFE6F2] pt-4">
              <Button
                type="submit"
                disabled={savingAccount || processingPhoto || !hasAccountChanges}
                className="h-10 w-full rounded-xl bg-[#005EFF] px-6 font-semibold text-white hover:bg-[#004AD4] sm:w-auto"
              >
                {savingAccount ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  "Salvar perfil"
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Public Professional Profile (Vitrine de Psicólogos) — only for psychologists with CRP */}
      {isProfessional && (
        <Card className="rounded-2xl border-[#DFE6F2] shadow-xs">
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-lg font-bold text-[#0F1D3A]">
                <BriefcaseMedical className="h-4.5 w-4.5 text-[#005EFF]" />
                Dados profissionais na Vitrine
              </CardTitle>
              <CardDescription className="text-[#51607A]">
                Edite as informações que os pacientes veem na página de Psicólogos e na sua agenda online.
              </CardDescription>
            </div>
            <Badge
              variant="outline"
              className={`rounded-full text-xs font-medium ${
                initialData.directoryListed ? "border-[#0D9488]/30 bg-[#ECFDFB] text-[#0F766E]" : "border-[#DFE6F2] bg-[#F5F8FD] text-[#51607A]"
              }`}
            >
              {initialData.directoryListed ? "Visível na Vitrine" : "Oculto na Vitrine"}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form
            onSubmit={handleProfessionalSubmit}
            className="space-y-5"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label
                  htmlFor="prof-title"
                  className="text-xs font-semibold text-[#0F1D3A]"
                >
                  Título profissional
                </Label>
                <Input
                  id="prof-title"
                  value={professionalTitle}
                  onChange={(e) => setProfessionalTitle(masks.professionalTitle(e.target.value))}
                  placeholder="Ex: Psicólogo Clínico"
                  className="h-10 rounded-xl"
                  maxLength={100}
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="prof-registry"
                  className="text-xs font-semibold text-[#0F1D3A]"
                >
                  Registro (CRP)
                </Label>
                <Input
                  id="prof-registry"
                  value={professionalRegistry}
                  onChange={(e) => setProfessionalRegistry(masks.professionalRegistry(e.target.value))}
                  placeholder="Ex: CRP 03/12345"
                  className="discreet-blur h-10 rounded-xl"
                  maxLength={30}
                />
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor="prof-price"
                  className="text-xs font-semibold text-[#0F1D3A]"
                >
                  Valor da consulta (R$)
                </Label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-[#51607A]">R$</span>
                  <Input
                    id="prof-price"
                    inputMode="numeric"
                    value={priceInput}
                    onChange={(e) => setPriceInput(masks.sessionPrice(e.target.value))}
                    placeholder="180,00"
                    className="discreet-blur h-10 rounded-xl pl-9"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-[#0F1D3A]">Como você atende</Label>
                <Select
                  value={modality}
                  onValueChange={(v) => setModality(v as DirectoryModality)}
                >
                  <SelectTrigger className="h-10 w-full rounded-xl">
                    <div className="flex min-w-0 items-center gap-2">
                      <Video className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                      <SelectValue />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ONLINE">Online (Todo o Brasil)</SelectItem>
                    <SelectItem value="PRESENCIAL">Presencial</SelectItem>
                    <SelectItem value="AMBOS">Online e Presencial</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-[#0F1D3A]">Abordagem clínica</Label>
                <Select
                  value={approach}
                  onValueChange={setApproach}
                >
                  <SelectTrigger className="h-10 w-full rounded-xl">
                    <div className="flex min-w-0 items-center gap-2">
                      <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                      <SelectValue placeholder="Escolha sua abordagem" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Prefiro não informar</SelectItem>
                    {DIRECTORY_APPROACHES.map((item) => (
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

              <div className="space-y-1.5">
                <Label
                  htmlFor="prof-city"
                  className="text-xs font-semibold text-[#0F1D3A]"
                >
                  Cidade
                </Label>
                <CityCombobox
                  id="prof-city"
                  value={city}
                  onChange={setCity}
                  uf={state === "NONE" ? null : state}
                  placeholder="Escolha ou digite a cidade"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-[#0F1D3A]">Estado</Label>
                <Select
                  value={state}
                  onValueChange={(nextUf) => {
                    setState(nextUf);
                    if (nextUf !== "NONE" && city && !isValidBrazilCity(city, nextUf)) {
                      setCity("");
                    }
                  }}
                >
                  <SelectTrigger className="h-10 w-full rounded-xl">
                    <div className="flex min-w-0 items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#005EFF]" />
                      <SelectValue placeholder="Escolha o estado" />
                    </div>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NONE">Prefiro não informar</SelectItem>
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
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label
                  htmlFor="prof-bio"
                  className="text-xs font-semibold text-[#0F1D3A]"
                >
                  Apresentação para pacientes
                </Label>
                <span className="text-[11px] text-[#51607A]">{bookingDescription.length}/400</span>
              </div>
              <textarea
                id="prof-bio"
                rows={3}
                value={bookingDescription}
                onChange={(e) => setBookingDescription(masks.bookingDescription(e.target.value).slice(0, 400))}
                placeholder="Conte brevemente como funciona seu atendimento, sua experiência e para quem é indicado."
                maxLength={400}
                className="w-full rounded-xl border border-[#DFE6F2] bg-white px-3 py-2.5 text-sm text-[#0F1D3A] placeholder:text-[#51607A]/60 focus:border-[#005EFF] focus:outline-none focus:ring-2 focus:ring-[#005EFF]/20"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-[#0F1D3A]">Temas e especialidades que você atende ({specialties.length}/6)</Label>
                <span className="text-xs text-[#51607A]">Toque para agendar</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {DIRECTORY_SPECIALTIES.map((spec) => {
                  const active = specialties.includes(spec);
                  return (
                    <button
                      key={spec}
                      type="button"
                      onClick={() => toggleSpecialty(spec)}
                      className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                        active
                          ? "border-[#005EFF] bg-[#005EFF] text-white"
                          : "border-[#DFE6F2] bg-white text-[#51607A] hover:border-[#005EFF]/40 hover:text-[#0F1D3A]"
                      }`}
                    >
                      {spec}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end border-t border-[#DFE6F2] pt-4">
              <Button
                type="submit"
                disabled={savingProfessional}
                className="h-10 w-full rounded-xl bg-[#005EFF] px-6 font-semibold text-white hover:bg-[#004AD4] sm:w-auto"
              >
                {savingProfessional ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  "Salvar dados profissionais"
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      )}

      {/* Management Hub (only for psychologists with CRP) */}
      <div className="space-y-3">
        {isProfessional && (
          <>
            <div>
              <h2 className="text-lg font-bold text-[#0F1D3A]">Gerenciar consultório</h2>
              <p className="text-xs text-[#51607A]">Acesse rapidamente suas ferramentas de agenda, divulgação, integrações e assinatura.</p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {managementCards.map((item) => {
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className="group flex flex-col justify-between rounded-2xl border border-[#DFE6F2] bg-white p-5 shadow-xs transition-all hover:border-[#005EFF]/40 hover:shadow-[0_10px_28px_rgba(0,94,255,0.07)]"
                  >
                    <div className="space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${item.iconBg}`}>
                          <Icon className="h-5 w-5" />
                        </span>
                        <Badge
                          variant="outline"
                          className={`rounded-full text-[11px] font-medium ${
                            item.statusPositive ? "border-[#0D9488]/30 bg-[#ECFDFB] text-[#0F766E]" : "border-[#DFE6F2] bg-[#F5F8FD] text-[#51607A]"
                          }`}
                        >
                          {item.status}
                        </Badge>
                      </div>
                      <div className="space-y-1">
                        <h3 className="text-sm font-bold text-[#0F1D3A] transition-colors group-hover:text-[#005EFF]">{item.title}</h3>
                        <p className="text-xs leading-relaxed text-[#51607A]">{item.description}</p>
                      </div>
                    </div>

                    <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-[#005EFF]">
                      Abrir
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}

        {/* Privacy & Cookies Utility Row */}
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DFE6F2] bg-white p-4 shadow-xs">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EBF0F8] text-[#51607A]">
              <Cookie className="h-4 w-4" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#0F1D3A]">Privacidade e Cookies</p>
              <p className="text-xs text-[#51607A]">Revise ou altere suas preferências de cookies quando quiser.</p>
            </div>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openCookieSettings}
            className="h-9 rounded-xl text-xs font-semibold"
          >
            Configurar cookies
          </Button>
        </div>
      </div>
    </div>
  );
}
