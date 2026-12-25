"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { resendEmailVerificationAction, signInWithCredentialsAction, signInWithGoogleAction, signUpAction } from "@/actions/auth";
import { getFriendlyErrorMessage, isNextRedirectError } from "@/shared/errors/friendly-errors";
import { detectInAppBrowser } from "@/modules/authentication/application/auth-utils";
import { isValidEmail, isValidFullName, isValidPhoneBR } from "@/shared/validation/masks-and-regex";
import { ALLOWED_CRP_DOCUMENT_MIME_TYPES, isValidCrpCode, MAX_CRP_DOCUMENT_BYTES } from "@/modules/directory/domain/crp-validation";
import { isValidCPF } from "@/modules/clinical/domain/clinic-utils";
import type { PublicSignUpRole } from "@/modules/authentication/domain/professional-access";
import { newPasswordSchema } from "@/modules/authentication/presentation/schemas/auth.schema";

interface UseAuthFormParams {
  initialMode: "signin" | "signup";
  initialError: string | null;
  nextPath: string;
  accountType: PublicSignUpRole;
}

export function useAuthForm({ initialMode, initialError, nextPath, accountType }: UseAuthFormParams) {
  const router = useRouter();
  const [mode, setMode] = React.useState<"signin" | "signup">(initialMode);
  const [isPending, setIsPending] = React.useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = React.useState(false);
  const [inAppBrowserName, setInAppBrowserName] = React.useState<string | null>(null);
  const [copiedLink, setCopiedLink] = React.useState(false);

  const [name, setName] = React.useState("");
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

  const clearFieldError = React.useCallback((key: string) => {
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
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
      errors.name = ["Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos)."];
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

  const handleDocumentFileChange = (e: React.ChangeEvent<HTMLInputElement>, target: "crp" | "identity") => {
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
        (clientErrors.name || clientErrors.cpf || clientErrors.phone || clientErrors.email || clientErrors.password || clientErrors.confirmPassword)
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
            (nextErrors.name || nextErrors.cpf || nextErrors.phone || nextErrors.email || nextErrors.password || nextErrors.confirmPassword)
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
        const destination = nextPath !== "/painel" ? nextPath : accountType === "PROFESSIONAL" ? "/painel" : "/consultas";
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
      const googleNextPath = mode === "signup" && accountType === "PROFESSIONAL" ? "/ativar-psicologo" : nextPath;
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

  return {
    mode,
    isPending,
    isGoogleLoading,
    inAppBrowserName,
    copiedLink,
    name,
    setName,
    signupStep,
    setSignupStep,
    crpCode,
    setCrpCode,
    crpDocumentName,
    identityDocumentName,
    crpFileInputRef,
    identityFileInputRef,
    cpf,
    setCpf,
    phone,
    setPhone,
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    showPassword,
    setShowPassword,
    showConfirmPassword,
    setShowConfirmPassword,
    fieldErrors,
    setFieldErrors,
    clearFieldError,
    formError,
    setFormError,
    pendingVerifyEmail,
    setPendingVerifyEmail,
    devVerifyUrl,
    needsVerifyResend,
    resendingVerify,
    isProfessionalStepTwo,
    handleCopyAuthLink,
    handleModeChange,
    handleDocumentFileChange,
    handleSubmit,
    handleResendVerification,
    handleGoogleSignIn,
  };
}
