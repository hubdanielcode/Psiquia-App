"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, ArrowLeft, ArrowRight, BadgeCheck, Check, Copy, Eye, EyeClosed, FileCheck2, FileUp, Loader2, Lock, Mail, Phone, User } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  resendEmailVerificationAction,
  signInWithCredentialsAction,
  signInWithGoogleAction,
  signUpAction,
} from "@/actions/auth";
import { getFriendlyErrorMessage, isNextRedirectError } from "@/lib/friendly-errors";
import { detectInAppBrowser } from "@/lib/auth-utils";
import { isValidEmail, isValidFullName, isValidPhoneBR } from "@/lib/masks-and-regex";
import { ALLOWED_CRP_DOCUMENT_MIME_TYPES, isValidCrpCode, MAX_CRP_DOCUMENT_BYTES } from "@/lib/crp-validation";
import { isValidCPF } from "@/lib/clinic-utils";
import type { PublicSignUpRole } from "@/lib/professional-access";
import { newPasswordSchema } from "@/lib/validations";
import { masks } from "@/lib/masks";

interface AuthFormProps {
  initialMode: "signin" | "signup";
  googleEnabled: boolean;
  initialError?: string | null;
  nextPath?: string;
}

export function AuthForm({ initialMode, googleEnabled, initialError = null, nextPath = "/painel" }: AuthFormProps) {
  const router = useRouter();
  const [mode, setMode] = React.useState<"signin" | "signup">(initialMode);
  const [isPending, setIsPending] = React.useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = React.useState(false);
  const [inAppBrowserName, setInAppBrowserName] = React.useState<string | null>(null);
  const [copiedLink, setCopiedLink] = React.useState(false);

  const [name, setName] = React.useState("");
  const [accountType, setAccountType] = React.useState<PublicSignUpRole>(() =>
    nextPath.startsWith("/agendar/") || nextPath.startsWith("/agendar/") ? "PATIENT" : "PROFESSIONAL",
  );
  const [signupStep, setSignupStep] = React.useState<1 | 2>(1);
  const [crpCode, setCrpCode] = React.useState("");
  const [crpDocumentDataUrl, setCrpDocumentDataUrl] = React.useState<string | null>(null);
  const [crpDocumentName, setCrpDocumentName] = React.useState<string | null>(null);
  const [identityDocumentDataUrl, setIdentityDocumentDataUrl] = React.useState<string | null>(null);
  const [identityDocumentName, setIdentityDocumentName] = React.useState<string | null>(null);
  const crpFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const identityFileInputRef = React.useRef<HTMLInputElement | null>(null);
  const [cpf, setCpf] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[] | undefined>>({});
  const [formError, setFormError] = React.useState<string | null>(initialError);
  const [pendingVerifyEmail, setPendingVerifyEmail] = React.useState<string | null>(null);
  const [devVerifyUrl, setDevVerifyUrl] = React.useState<string | null>(null);
  const [needsVerifyResend, setNeedsVerifyResend] = React.useState(false);
  const [resendingVerify, setResendingVerify] = React.useState(false);

  React.useEffect(() => {
    const detected = detectInAppBrowser(window.navigator.userAgent);
    if (detected.isInApp) {
      setInAppBrowserName(detected.appName);
    }
  }, []);

  const handleCopyAuthLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      toast.success("Link copiado! Cole no Chrome ou Safari para entrar com o Google.");
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      toast.error("Não foi possível copiar o link automaticamente.");
    }
  };

  const handleModeChange = (nextMode: string) => {
    const normalized = nextMode === "signup" ? "signup" : "signin";
    setMode(normalized);
    setSignupStep(1);
    setShowPassword(false);
    setShowConfirmPassword(false);
    setFieldErrors({});
    setFormError(null);
    const nextQuery = nextPath && nextPath !== "/painel" ? `&proximo=${encodeURIComponent(nextPath)}` : "";
    const modeQuery = normalized === "signup" ? "cadastro" : "entrar";
    router.replace(`/entrar?modo=${modeQuery}${nextQuery}`, { scroll: false });
  };

  const isProfessionalStepTwo = mode === "signup" && accountType === "PROFESSIONAL" && signupStep === 2;

  const validateStepOneFields = (): Record<string, string[]> => {
    const errors: Record<string, string[]> = {};
    if (!isValidFullName(name)) {
      errors.name = ["Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."];
    }
    if (!isValidCPF(cpf)) {
      errors.cpf = ["Informe um CPF válido (11 dígitos)."];
    }
    if (!isValidPhoneBR(phone)) {
      errors.phone = ["Informe um telefone válido com DDD (ex: (00) 90000-0000)."];
    }
    if (!isValidEmail(email)) {
      errors.email = ["Informe um endereço de e-mail válido."];
    }
    const passwordCheck = newPasswordSchema.safeParse(password);
    if (!passwordCheck.success) {
      errors.password = [passwordCheck.error.issues[0]?.message ?? "Senha inválida."];
    }
    if (password !== confirmPassword) {
      errors.confirmPassword = ["As senhas não coincidem."];
    }
    return errors;
  };

  const handleDocumentFileChange = (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "crp" | "identity",
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fieldKey = target === "crp" ? "crpDocument" : "identityDocument";

    if (!(ALLOWED_CRP_DOCUMENT_MIME_TYPES as readonly string[]).includes(file.type)) {
      const msg = "Formato inválido. Envie uma foto JPG, PNG, WebP ou um arquivo PDF.";
      setFieldErrors((prev) => ({ ...prev, [fieldKey]: [msg] }));
      toast.error(msg);
      e.target.value = "";
      return;
    }

    if (file.size > MAX_CRP_DOCUMENT_BYTES) {
      const msg = "O arquivo ultrapassa o limite de 2 MB. Reduza o tamanho e tente novamente.";
      setFieldErrors((prev) => ({ ...prev, [fieldKey]: [msg] }));
      toast.error(msg);
      e.target.value = "";
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        if (target === "crp") {
          setCrpDocumentDataUrl(reader.result);
          setCrpDocumentName(file.name);
        } else {
          setIdentityDocumentDataUrl(reader.result);
          setIdentityDocumentName(file.name);
        }
        setFieldErrors((prev) => ({ ...prev, [fieldKey]: undefined }));
      }
    };
    reader.onerror = () => {
      const msg = "Não foi possível ler o arquivo selecionado. Tente novamente.";
      setFieldErrors((prev) => ({ ...prev, [fieldKey]: [msg] }));
      toast.error(msg);
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    if (mode === "signup" && accountType === "PROFESSIONAL" && signupStep === 1) {
      const stepOneErrors = validateStepOneFields();
      if (Object.keys(stepOneErrors).length > 0) {
        setFieldErrors(stepOneErrors);
        return;
      }
      setSignupStep(2);
      return;
    }

    const clientErrors: Record<string, string[]> = {};
    if (mode === "signup") {
      Object.assign(clientErrors, validateStepOneFields());
    } else if (!isValidEmail(email)) {
      clientErrors.email = ["Informe um endereço de e-mail válido."];
    }
    if (mode === "signup" && accountType === "PROFESSIONAL" && !isValidCrpCode(crpCode)) {
      clientErrors.crpCode = ["Informe um CRP válido no formato XX/NNNNN (ex.: 06/123456)."];
    }
    if (mode === "signup" && accountType === "PROFESSIONAL" && !crpDocumentDataUrl) {
      clientErrors.crpDocument = ["Anexe a foto ou PDF da sua Carteira do CRP."];
    }
    if (mode === "signup" && accountType === "PROFESSIONAL" && !identityDocumentDataUrl) {
      clientErrors.identityDocument = ["Anexe a foto ou PDF da sua Carteira de Identidade (RG ou CNH)."];
    }
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      if (
        mode === "signup" &&
        accountType === "PROFESSIONAL" &&
        (clientErrors.name ||
          clientErrors.cpf ||
          clientErrors.phone ||
          clientErrors.email ||
          clientErrors.password ||
          clientErrors.confirmPassword)
      ) {
        setSignupStep(1);
      }
      return;
    }

    setIsPending(true);

    try {
      if (mode === "signin") {
        setNeedsVerifyResend(false);
        const res = await signInWithCredentialsAction({ email, password });
        if (!res.success) {
          setFieldErrors(res.fieldErrors ?? {});
          setFormError(res.message);
          if (res.data?.needsEmailVerification) {
            setNeedsVerifyResend(true);
          }
          return;
        }
        toast.success(res.message);
        router.push(nextPath);
        router.refresh();
      } else {
        const res = await signUpAction({
          name,
          cpf,
          phone,
          email,
          password,
          confirmPassword,
          accountType,
          crpCode: accountType === "PROFESSIONAL" ? crpCode : null,
          crpDocumentDataUrl: accountType === "PROFESSIONAL" ? crpDocumentDataUrl : null,
          crpDocumentName: accountType === "PROFESSIONAL" ? crpDocumentName : null,
          identityDocumentDataUrl: accountType === "PROFESSIONAL" ? identityDocumentDataUrl : null,
          identityDocumentName: accountType === "PROFESSIONAL" ? identityDocumentName : null,
        });
        if (!res.success) {
          const nextErrors = res.fieldErrors ?? {};
          setFieldErrors(nextErrors);
          setFormError(res.message);
          if (
            accountType === "PROFESSIONAL" &&
            (nextErrors.name ||
              nextErrors.cpf ||
              nextErrors.phone ||
              nextErrors.email ||
              nextErrors.password ||
              nextErrors.confirmPassword)
          ) {
            setSignupStep(1);
          }
          return;
        }
        toast.success(res.message);
        if (res.data?.requiresEmailVerification) {
          setPendingVerifyEmail(email.trim().toLowerCase());
          setDevVerifyUrl(res.data.devVerifyUrl ?? null);
          return;
        }
        const destination =
          nextPath !== "/painel"
            ? nextPath
            : accountType === "PROFESSIONAL"
              ? "/painel"
              : "/consultas";
        router.push(destination);
        router.refresh();
      }
    } catch (error) {
      const msg = getFriendlyErrorMessage(error, "Não conseguimos completar sua solicitação agora. Tente novamente em alguns instantes.");
      setFormError(msg);
      toast.error(msg);
    } finally {
      setIsPending(false);
    }
  };

  const handleResendVerification = async (targetEmail: string) => {
    setResendingVerify(true);
    try {
      const res = await resendEmailVerificationAction({ email: targetEmail });
      if (!res.success) {
        toast.error(res.message);
        return;
      }
      toast.success(res.message);
      if (res.data?.devVerifyUrl) {
        setDevVerifyUrl(res.data.devVerifyUrl);
      }
    } catch {
      toast.error("Não foi possível reenviar o e-mail de confirmação agora.");
    } finally {
      setResendingVerify(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setFormError(null);
    setIsGoogleLoading(true);
    let redirecting = false;
    try {
      const googleNextPath =
        mode === "signup" && accountType === "PROFESSIONAL" ? "/ativar-psicologo" : nextPath;
      const res = await signInWithGoogleAction(googleNextPath);
      if (!res) {
        redirecting = true;
        return;
      }
      if (!res.success) {
        toast.error(res.message);
        setFormError(res.message);
        return;
      }
      if (res.data?.url) {
        redirecting = true;
        window.location.assign(res.data.url);
        return;
      }
    } catch (error) {
      if (isNextRedirectError(error)) {
        redirecting = true;
        return;
      }
      const msg = getFriendlyErrorMessage(
        error,
        "Não foi possível iniciar o login com o Google. Tente abrir no navegador ou entrar com e-mail e senha.",
      );
      setFormError(msg);
      toast.error(msg);
    } finally {
      if (!redirecting) {
        setIsGoogleLoading(false);
      }
    }
  };

  return (
    <Card className="border-[#E5E5E5] shadow-[0_12px_36px_rgba(40,40,40,0.06)]">
      <CardHeader className="space-y-4 pb-4">
        <Tabs
          value={mode}
          onValueChange={handleModeChange}
          className="w-full"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="signin">Entrar</TabsTrigger>
            <TabsTrigger value="signup">Criar conta</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="space-y-1">
          <CardTitle className="text-2xl font-extrabold text-[#001B5E]">
            {mode === "signin"
              ? "Que bom ver você por aqui"
              : isProfessionalStepTwo
                ? "Documentação profissional"
                : "Crie sua conta no Psiquia"}
          </CardTitle>
          <CardDescription>
            {mode === "signin"
              ? "Acesse suas consultas e documentos ou sua agenda clínica."
              : isProfessionalStepTwo
                ? "Informe seu CRP e envie seus documentos para validação da conta de psicólogo(a)."
                : "Escolha seu perfil de paciente ou psicólogo(a) e comece em segundos."}
          </CardDescription>
        </div>

        {mode === "signup" && accountType === "PROFESSIONAL" && (
          <div className="flex items-center gap-2 text-xs font-semibold text-[#51607A]">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
                signupStep === 1 ? "bg-[#EBF3FF] text-[#005EFF]" : "bg-[#ECFDFB] text-[#0F766E]"
              }`}
            >
              {signupStep === 2 ? <Check className="h-3.5 w-3.5" /> : "1."} Dados da conta
            </span>
            <span className="text-[#51607A]/50">→</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
                signupStep === 2 ? "bg-[#EBF3FF] text-[#005EFF]" : "bg-[#F5F8FD] text-[#51607A]"
              }`}
            >
              2. CRP e documentos
            </span>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-5">
        {googleEnabled && inAppBrowserName && (
          <div className="rounded-xl border border-[#D97706]/30 bg-[#FFFBEB] p-3.5 text-xs leading-relaxed text-[#92400E]">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#D97706]" />
              <div className="min-w-0 flex-1 space-y-2">
                <p className="font-semibold">Você abriu pelo navegador interno do {inAppBrowserName}.</p>
                <p className="text-[#92400E]/90">
                  O Google bloqueia login dentro do {inAppBrowserName}. Para usar o Google, toque nos 3 pontinhos e escolha{" "}
                  <span className="font-semibold">&ldquo;Abrir no navegador&rdquo;</span> — ou entre com e-mail e senha abaixo.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyAuthLink}
                  className="h-8 rounded-lg border-[#D97706]/35 bg-white text-xs font-semibold text-[#92400E] hover:bg-[#FEF3C7]"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copiedLink ? "Link copiado!" : "Copiar link para abrir no navegador"}
                </Button>
              </div>
            </div>
          </div>
        )}

        {googleEnabled && !isProfessionalStepTwo && (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={handleGoogleSignIn}
              disabled={isGoogleLoading || isPending}
              className="h-11 w-full rounded-xl border-[#DFE6F2] bg-[#FFFFFF] font-semibold text-[#0F1D3A] hover:border-[#005EFF]/40 hover:bg-[#005EFF]/4"
            >
              {isGoogleLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#005EFF]" />
              ) : (
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  aria-hidden="true"
                >
                  <path
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    fill="#4285F4"
                  />
                  <path
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    fill="#34A853"
                  />
                  <path
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    fill="#FBBC05"
                  />
                  <path
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    fill="#EA4335"
                  />
                </svg>
              )}
              Continuar com Google
            </Button>

            <div className="relative flex items-center py-0.5">
              <div className="grow border-t border-[#E5E5E5]" />
              <span className="mx-3 shrink-0 text-xs font-medium text-[#282828]/50">ou com e-mail e senha</span>
              <div className="grow border-t border-[#E5E5E5]" />
            </div>
          </>
        )}

        <form
          onSubmit={handleSubmit}
          className="space-y-4"
        >
          {mode === "signup" && !isProfessionalStepTwo && (
            <>
              <div className="space-y-1.5">
                <Label>Tipo de conta</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountType("PATIENT");
                      setSignupStep(1);
                      setFieldErrors((prev) => ({
                        ...prev,
                        crpCode: undefined,
                        crpDocument: undefined,
                        identityDocument: undefined,
                      }));
                    }}
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                      accountType === "PATIENT"
                        ? "border-[#0D9488] bg-[#ECFDFB]/70 ring-1 ring-[#0D9488]"
                        : "border-[#DFE6F2] bg-white hover:border-[#0D9488]/45"
                    }`}
                  >
                    <span className="text-xs font-semibold text-[#0F1D3A]">Sou Paciente</span>
                    <span className="text-[11px] text-[#51607A]">Agendar e acompanhar consultas</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccountType("PROFESSIONAL")}
                    className={`flex flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-all cursor-pointer ${
                      accountType === "PROFESSIONAL"
                        ? "border-[#005EFF] bg-[#EBF3FF]/70 ring-1 ring-[#005EFF]"
                        : "border-[#DFE6F2] bg-white hover:border-[#005EFF]/45"
                    }`}
                  >
                    <span className="text-xs font-semibold text-[#0F1D3A]">Sou Psicólogo(a)</span>
                    <span className="text-[11px] text-[#51607A]">Agenda clínica (exige CRP e CPF)</span>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="name">Nome completo</Label>
                <div className="relative">
                  <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
                  <Input
                    id="name"
                    type="text"
                    placeholder={accountType === "PROFESSIONAL" ? "Dra. Camila Ferreira" : "Seu nome e sobrenome"}
                    value={name}
                    onChange={(e) => {
                      const masked = masks.name(e.target.value);
                      setName(masked);
                      if (fieldErrors.name && isValidFullName(masked)) {
                        setFieldErrors((prev) => ({ ...prev, name: undefined }));
                      }
                    }}
                    onBlur={() => {
                      if (name.trim().length > 0 && !isValidFullName(name)) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          name: ["Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."],
                        }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.name?.[0])}
                    className="pl-9"
                    maxLength={100}
                    required
                  />
                </div>
                {fieldErrors.name?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.name[0]}</p>}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="signup-cpf">CPF *</Label>
                  <Input
                    id="signup-cpf"
                    type="text"
                    inputMode="numeric"
                    placeholder="000.000.000-00"
                    value={cpf}
                    onChange={(e) => {
                      const masked = masks.cpf(e.target.value);
                      setCpf(masked);
                      if (fieldErrors.cpf && isValidCPF(masked)) {
                        setFieldErrors((prev) => ({ ...prev, cpf: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.cpf?.[0])}
                    className="tabular-nums"
                    maxLength={14}
                    required
                  />
                  {fieldErrors.cpf?.[0] && (
                    <p className="text-xs font-medium text-[#C62828]">{fieldErrors.cpf[0]}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="signup-phone">Telefone / WhatsApp *</Label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
                    <Input
                      id="signup-phone"
                      type="tel"
                      inputMode="tel"
                      placeholder="(00) 90000-0000"
                      value={phone}
                      onChange={(e) => {
                        const masked = masks.phoneNumber(e.target.value);
                        setPhone(masked);
                        if (fieldErrors.phone && isValidPhoneBR(masked)) {
                          setFieldErrors((prev) => ({ ...prev, phone: undefined }));
                        }
                      }}
                      aria-invalid={Boolean(fieldErrors.phone?.[0])}
                      className="pl-9 tabular-nums"
                      maxLength={15}
                      required
                    />
                  </div>
                  {fieldErrors.phone?.[0] && (
                    <p className="text-xs font-medium text-[#C62828]">{fieldErrors.phone[0]}</p>
                  )}
                </div>
              </div>
            </>
          )}

          {isProfessionalStepTwo && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="crpCode">Registro CRP *</Label>
                <div className="relative">
                  <BadgeCheck className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#005EFF]" />
                  <Input
                    id="crpCode"
                    type="text"
                    placeholder="06/123456"
                    value={crpCode}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().slice(0, 16);
                      setCrpCode(val);
                      if (fieldErrors.crpCode && isValidCrpCode(val)) {
                        setFieldErrors((prev) => ({ ...prev, crpCode: undefined }));
                      }
                    }}
                    aria-invalid={Boolean(fieldErrors.crpCode?.[0])}
                    className="pl-9 tabular-nums"
                    required
                  />
                </div>
                {fieldErrors.crpCode?.[0] && (
                  <p className="text-xs font-medium text-[#C62828]">{fieldErrors.crpCode[0]}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="signup-crp-doc">Foto ou PDF da Carteira do CRP *</Label>
                <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/70 px-3.5 py-2.5">
                  <input
                    ref={crpFileInputRef}
                    id="signup-crp-doc"
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => handleDocumentFileChange(e, "crp")}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => crpFileInputRef.current?.click()}
                    className="h-8 gap-1.5 rounded-lg border-[#DFE6F2] bg-white text-xs font-semibold text-[#0F1D3A]"
                  >
                    <FileUp className="h-3.5 w-3.5 text-[#005EFF]" />
                    {crpDocumentName ? "Trocar arquivo" : "Anexar CRP"}
                  </Button>
                  <span className="min-w-0 flex-1 truncate text-xs text-[#51607A]">
                    {crpDocumentName ? (
                      <span className="inline-flex items-center gap-1 font-medium text-[#0F766E]">
                        <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
                        {crpDocumentName}
                      </span>
                    ) : (
                      "JPG, PNG, WebP ou PDF (máx. 2 MB)"
                    )}
                  </span>
                </div>
                {fieldErrors.crpDocument?.[0] && (
                  <p className="text-xs font-medium text-[#C62828]">{fieldErrors.crpDocument[0]}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="signup-id-doc">Foto ou PDF da Carteira de Identidade (RG ou CNH) *</Label>
                <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-dashed border-[#DFE6F2] bg-[#F5F8FD]/70 px-3.5 py-2.5">
                  <input
                    ref={identityFileInputRef}
                    id="signup-id-doc"
                    type="file"
                    accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
                    onChange={(e) => handleDocumentFileChange(e, "identity")}
                    className="hidden"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => identityFileInputRef.current?.click()}
                    className="h-8 gap-1.5 rounded-lg border-[#DFE6F2] bg-white text-xs font-semibold text-[#0F1D3A]"
                  >
                    <FileUp className="h-3.5 w-3.5 text-[#005EFF]" />
                    {identityDocumentName ? "Trocar arquivo" : "Anexar RG/CNH"}
                  </Button>
                  <span className="min-w-0 flex-1 truncate text-xs text-[#51607A]">
                    {identityDocumentName ? (
                      <span className="inline-flex items-center gap-1 font-medium text-[#0F766E]">
                        <FileCheck2 className="h-3.5 w-3.5 shrink-0" />
                        {identityDocumentName}
                      </span>
                    ) : (
                      "JPG, PNG, WebP ou PDF (máx. 2 MB)"
                    )}
                  </span>
                </div>
                {fieldErrors.identityDocument?.[0] && (
                  <p className="text-xs font-medium text-[#C62828]">{fieldErrors.identityDocument[0]}</p>
                )}
              </div>
            </>
          )}

          {!isProfessionalStepTwo && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="email">E-mail</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="voce@exemplo.com.br"
                    value={email}
                    onChange={(e) => setEmail(masks.email(e.target.value))}
                    className="pl-9"
                    maxLength={120}
                    required
                  />
                </div>
                {fieldErrors.email?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.email[0]}</p>}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Senha</Label>
                  {mode === "signin" && (
                    <Link
                      href="/recuperar-senha"
                      className="text-xs font-semibold text-[#005EFF] hover:underline"
                    >
                      Esqueceu a senha?
                    </Link>
                  )}
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#51607A]/70" />
                  <Input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "signin" ? "current-password" : "new-password"}
                    placeholder={mode === "signup" ? "Mínimo 8 caracteres, com maiúscula e número" : "••••••••"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="pl-9 pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}
                    aria-pressed={showPassword}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#51607A] transition-colors hover:bg-[#EBF0F8]/70 hover:text-[#0F1D3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005EFF]/35 cursor-pointer"
                  >
                    {showPassword ? <EyeClosed className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {fieldErrors.password?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.password[0]}</p>}
              </div>

              {mode === "signup" && (
                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword">Confirmar senha</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#51607A]/70" />
                    <Input
                      id="confirmPassword"
                      type={showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="••••••••"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="pl-9 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      aria-label={showConfirmPassword ? "Ocultar confirmação de senha" : "Mostrar confirmação de senha"}
                      aria-pressed={showConfirmPassword}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#51607A] transition-colors hover:bg-[#EBF0F8]/70 hover:text-[#0F1D3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005EFF]/35 cursor-pointer"
                    >
                      {showConfirmPassword ? <EyeClosed className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {fieldErrors.confirmPassword?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.confirmPassword[0]}</p>}
                </div>
              )}
            </>
          )}

          {pendingVerifyEmail && (
            <div className="space-y-3 rounded-xl border border-[#005EFF]/25 bg-[#F5F8FD] p-4 text-xs text-[#0F1D3A]">
              <p className="font-semibold text-[#005EFF]">Confirme seu e-mail para liberar o acesso</p>
              <p className="leading-relaxed text-[#51607A]">
                Enviamos um link de confirmação para <strong>{pendingVerifyEmail}</strong>. Clique no link enviado para
                ativar sua conta e depois faça login.
              </p>
              {devVerifyUrl && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
                  <strong>Ambiente local:</strong>{" "}
                  <Link href={devVerifyUrl} className="font-semibold underline">
                    Clique aqui para confirmar agora
                  </Link>
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={resendingVerify}
                  onClick={() => handleResendVerification(pendingVerifyEmail)}
                  className="h-8 rounded-lg text-xs"
                >
                  {resendingVerify ? "Reenviando..." : "Reenviar e-mail"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setPendingVerifyEmail(null);
                    handleModeChange("signin");
                  }}
                  className="h-8 rounded-lg bg-[#005EFF] text-xs text-white hover:bg-[#004AD4]"
                >
                  Ir para o Login
                </Button>
              </div>
            </div>
          )}

          {formError && (
            <div className="space-y-2 rounded-xl border border-[#C62828]/25 bg-[#C62828]/6 px-3.5 py-2.5 text-xs font-medium text-[#C62828]">
              <p>{formError}</p>
              {needsVerifyResend && email.trim() && (
                <div className="space-y-1.5 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={resendingVerify}
                    onClick={() => handleResendVerification(email.trim())}
                    className="h-8 rounded-lg border-[#C62828]/30 bg-white text-xs font-semibold text-[#C62828] hover:bg-red-50"
                  >
                    {resendingVerify ? "Reenviando..." : "Reenviar e-mail de confirmação"}
                  </Button>
                  {devVerifyUrl && (
                    <p className="text-[11px] text-amber-900">
                      <strong>Ambiente local:</strong>{" "}
                      <Link href={devVerifyUrl} className="font-semibold underline">
                        Confirmar e-mail agora
                      </Link>
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {isProfessionalStepTwo ? (
            <div className="flex gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={isPending}
                onClick={() => {
                  setFieldErrors({});
                  setFormError(null);
                  setSignupStep(1);
                }}
                className="h-11 rounded-xl px-4 text-sm font-semibold"
              >
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Button>
              <Button
                type="submit"
                disabled={isPending}
                className="h-11 flex-1 rounded-xl text-sm font-bold"
              >
                {isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Criando conta...
                  </>
                ) : (
                  "Criar conta gratuita"
                )}
              </Button>
            </div>
          ) : (
            <Button
              type="submit"
              disabled={isPending}
              className="h-11 w-full rounded-xl text-sm font-bold"
            >
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {mode === "signin" ? "Entrando..." : "Criando conta..."}
                </>
              ) : mode === "signin" ? (
                "Entrar na minha conta"
              ) : accountType === "PROFESSIONAL" ? (
                <>
                  Continuar para documentos
                  <ArrowRight className="h-4 w-4" />
                </>
              ) : (
                "Criar conta gratuita"
              )}
            </Button>
          )}

          <p className="pt-1 text-center text-[11px] leading-relaxed text-[#282828]/60">
            {mode === "signup" ? "Ao criar sua conta, você concorda com nossos " : "Ao continuar, você concorda com nossos "}
            <Link
              href="/termos"
              className="font-semibold text-[#005EFF] hover:underline"
            >
              Termos de Uso
            </Link>
            ,{" "}
            <Link
              href="/privacidade"
              className="font-semibold text-[#005EFF] hover:underline"
            >
              Política de Privacidade
            </Link>{" "}
            e{" "}
            <Link
              href="/dpa"
              className="font-semibold text-[#005EFF] hover:underline"
            >
              DPA (LGPD)
            </Link>
            .
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
