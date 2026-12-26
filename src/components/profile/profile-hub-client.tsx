"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Camera, Loader2, ShieldCheck, Trash2, User } from "lucide-react";
import { toast } from "sonner";
import { updateProfessionalProfileAction, updateProfileAction, type ProfileHubDTO } from "@/actions/profile";
import { useCookieConsent } from "@/components/legal/cookie-consent-provider";
import { ProfileManagementHub } from "@/components/profile/profile-management-hub";
import { ProfileDeleteAccountCard } from "@/components/profile/profile-delete-account-card";
import { ProfileProfessionalCard } from "@/components/profile/profile-professional-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatCentsForInput, parseBRLInputToCents } from "@/modules/assistant/domain/assistant-utils";
import type { DirectoryModality } from "@/modules/directory/domain/directory-utils";
import { masks } from "@/shared/validation/masks";
import { isValidFullName } from "@/shared/validation/masks-and-regex";
import { AVATAR_TARGET_SIZE_PX, getUserInitials, MAX_AVATAR_DATA_URL_LENGTH } from "@/modules/directory/domain/profile-utils";

interface ProfileHubClientProps {
  initialData: ProfileHubDTO;
}

const MAX_RAW_FILE_BYTES = 8 * 1024 * 1024;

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

    const minSide = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = ((img.naturalWidth || img.width) - minSide) / 2;
    const sy = ((img.naturalHeight || img.height) - minSide) / 2;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);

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

  const [name, setName] = React.useState(initialData.name);
  const [image, setImage] = React.useState<string | null>(initialData.image);
  const [processingPhoto, setProcessingPhoto] = React.useState(false);
  const [savingAccount, setSavingAccount] = React.useState(false);
  const [nameError, setNameError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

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
      if (prev.includes(item)) return prev.filter((s) => s !== item);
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
      setNameError("Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos).");
      return;
    }

    setNameError(null);
    setSavingAccount(true);
    try {
      const res = await updateProfileAction({ name: cleanedName, image });
      if (!res.success) {
        if (res.fieldErrors?.name?.[0]) setNameError(res.fieldErrors.name[0]);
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

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6 lg:px-8">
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
          <Button asChild size="sm" className="rounded-xl bg-red-600 font-semibold text-white hover:bg-red-700">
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
          <Button asChild size="sm" variant="outline" className="rounded-xl border-amber-300 bg-white font-semibold text-amber-950 hover:bg-amber-100/60">
            <Link href="/crp-em-analise">Acompanhar análise</Link>
          </Button>
        </div>
      )}

      {!isProfessional && initialData.professionalDenial !== "CRP_REJECTED" && initialData.professionalDenial !== "CRP_PENDING" && (
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#005EFF]/25 bg-[#EBF3FF]/55 p-4">
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-[#0F1D3A]">É psicólogo(a) e quer usar o consultório digital?</p>
            <p className="text-xs text-[#51607A]">
              Informe seu CRP e CPF para ativar sua agenda profissional, pacientes e prontuário criptografado.
            </p>
          </div>
          <Button asChild size="sm" className="rounded-xl bg-[#005EFF] font-semibold text-white hover:bg-[#004AD4]">
            <Link href="/ativar-psicologo">Ativar conta de psicólogo</Link>
          </Button>
        </div>
      )}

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
          <form onSubmit={handleAccountSubmit} className="space-y-6">
            <div className="flex flex-col items-start gap-5 rounded-2xl border border-[#DFE6F2] bg-[#F5F8FD]/70 p-5 sm:flex-row sm:items-center">
              <div className="relative h-22 w-22 shrink-0 overflow-hidden rounded-full border-2 border-white bg-[#EBF3FF] shadow-sm">
                {image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={image} alt={`Foto de ${name || "perfil"}`} className="h-full w-full rounded-full object-cover" />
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
                  <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" onChange={handleFileChange} className="hidden" />
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={processingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="h-9 gap-1.5 rounded-xl bg-white text-xs font-semibold"
                  >
                    {processingPhoto ? <Loader2 className="h-3.5 w-3.5 animate-spin text-[#005EFF]" /> : <Camera className="h-3.5 w-3.5 text-[#005EFF]" />}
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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="profile-name" className="text-xs font-semibold text-[#0F1D3A]">Nome completo</Label>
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
                <Label htmlFor="profile-email" className="text-xs font-semibold text-[#0F1D3A]">E-mail da conta</Label>
                <Input id="profile-email" value={initialData.email} disabled className="discreet-blur h-10 rounded-xl bg-[#F5F8FD] text-[#51607A]" />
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

      {isProfessional && (
        <ProfileProfessionalCard
          directoryListed={initialData.directoryListed}
          professionalTitle={professionalTitle}
          onProfessionalTitleChange={setProfessionalTitle}
          professionalRegistry={professionalRegistry}
          onProfessionalRegistryChange={setProfessionalRegistry}
          priceInput={priceInput}
          onPriceInputChange={setPriceInput}
          modality={modality}
          onModalityChange={setModality}
          approach={approach}
          onApproachChange={setApproach}
          city={city}
          onCityChange={setCity}
          state={state}
          onStateChange={setState}
          bookingDescription={bookingDescription}
          onBookingDescriptionChange={setBookingDescription}
          specialties={specialties}
          onToggleSpecialty={toggleSpecialty}
          savingProfessional={savingProfessional}
          onSubmit={handleProfessionalSubmit}
        />
      )}

      <ProfileManagementHub
        initialData={initialData}
        isProfessional={isProfessional}
        onOpenCookieSettings={openCookieSettings}
      />

      <ProfileDeleteAccountCard isProfessional={isProfessional} />
    </div>
  );
}
