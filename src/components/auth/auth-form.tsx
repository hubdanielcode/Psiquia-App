"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, Copy, Eye, EyeClosed, Loader2, Lock, Mail, User } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { signInWithCredentialsAction, signInWithGoogleAction, signUpAction } from "@/actions/auth";
import { getFriendlyErrorMessage, isNextRedirectError } from "@/lib/friendly-errors";
import { detectInAppBrowser } from "@/lib/auth-utils";
import { isValidEmail, isValidFullName } from "@/lib/masks-and-regex";
import { masks } from "@/lib/masks";

interface AuthFormProps {
  initialMode: "signin" | "signup";
  googleEnabled: boolean;
  initialError?: string | null;
}

export function AuthForm({ initialMode, googleEnabled, initialError = null }: AuthFormProps) {
  const router = useRouter();
  const [mode, setMode] = React.useState<"signin" | "signup">(initialMode);
  const [isPending, setIsPending] = React.useState(false);
  const [isGoogleLoading, setIsGoogleLoading] = React.useState(false);
  const [inAppBrowserName, setInAppBrowserName] = React.useState<string | null>(null);
  const [copiedLink, setCopiedLink] = React.useState(false);

  const [name, setName] = React.useState("");
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[] | undefined>>({});
  const [formError, setFormError] = React.useState<string | null>(initialError);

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
    setShowPassword(false);
    setShowConfirmPassword(false);
    setFieldErrors({});
    setFormError(null);
    router.replace(`/auth?mode=${normalized}`, { scroll: false });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFieldErrors({});
    setFormError(null);

    const clientErrors: Record<string, string[]> = {};
    if (mode === "signup" && !isValidFullName(name)) {
      clientErrors.name = ["Informe nome e sobrenome válidos (apenas letras, sem repetições ou símbolos)."];
    }
    if (!isValidEmail(email)) {
      clientErrors.email = ["Informe um endereço de e-mail válido."];
    }
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setIsPending(true);

    try {
      if (mode === "signin") {
        const res = await signInWithCredentialsAction({ email, password });
        if (!res.success) {
          setFieldErrors(res.fieldErrors ?? {});
          setFormError(res.message);
          return;
        }
        toast.success(res.message);
        router.push("/dashboard");
        router.refresh();
      } else {
        const res = await signUpAction({
          name,
          email,
          password,
          confirmPassword,
        });
        if (!res.success) {
          setFieldErrors(res.fieldErrors ?? {});
          setFormError(res.message);
          return;
        }
        toast.success(res.message);
        router.push("/dashboard");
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

  const handleGoogleSignIn = async () => {
    setFormError(null);
    setIsGoogleLoading(true);
    let redirecting = false;
    try {
      const res = await signInWithGoogleAction();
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
          <CardTitle className="text-2xl font-extrabold">{mode === "signin" ? "Bem-vindo de volta" : "Crie sua conta"}</CardTitle>
          <CardDescription>
            {mode === "signin"
              ? "Acesse sua agenda semanal e os lembretes do assistente."
              : "Comece a organizar seus pacientes e cobranças em segundos."}
          </CardDescription>
        </div>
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

        {googleEnabled && (
          <>
            <Button
              type="button"
              variant="outline"
              onClick={handleGoogleSignIn}
              disabled={isGoogleLoading || isPending}
              className="h-11 w-full rounded-xl border-[#E5E5E5] bg-[#FFFFFF] font-semibold text-[#282828] hover:border-[#7A00AA]/40 hover:bg-[#7A00AA]/3"
            >
              {isGoogleLoading ? (
                <Loader2 className="h-4 w-4 animate-spin text-[#7A00AA]" />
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
          {mode === "signup" && (
            <div className="space-y-1.5">
              <Label htmlFor="name">Nome completo</Label>
              <div className="relative">
                <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
                <Input
                  id="name"
                  type="text"
                  placeholder="Dra. Camila Ferreira"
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
          )}

          <div className="space-y-1.5">
            <Label htmlFor="email">E-mail</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
              <Input
                id="email"
                type="email"
                placeholder="voce@clinica.com.br"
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
                  href="/recover-password"
                  className="text-xs font-semibold text-[#7A00AA] hover:underline"
                >
                  Esqueceu a senha?
                </Link>
              )}
            </div>
            <div className="relative">
              <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#5B566E]/70" />
              <Input
                id="password"
                type={showPassword ? "text" : "password"}
                autoComplete={mode === "signin" ? "current-password" : "new-password"}
                placeholder="••••••••"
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
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#5B566E] transition-colors hover:bg-[#EEEDF5]/70 hover:text-[#1E1B29] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A00AA]/35 cursor-pointer"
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
                <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#5B566E]/70" />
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
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#5B566E] transition-colors hover:bg-[#EEEDF5]/70 hover:text-[#1E1B29] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7A00AA]/35 cursor-pointer"
                >
                  {showConfirmPassword ? <EyeClosed className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {fieldErrors.confirmPassword?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.confirmPassword[0]}</p>}
            </div>
          )}

          {formError && (
            <div className="rounded-xl border border-[#C62828]/25 bg-[#C62828]/6 px-3.5 py-2.5 text-xs font-medium text-[#C62828]">{formError}</div>
          )}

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
              "Entrar na minha agenda"
            ) : (
              "Criar conta gratuita"
            )}
          </Button>

          <p className="pt-1 text-center text-[11px] leading-relaxed text-[#282828]/60">
            {mode === "signup" ? "Ao criar sua conta, você concorda com nossos " : "Ao continuar, você concorda com nossos "}
            <Link
              href="/termos"
              className="font-semibold text-[#7A00AA] hover:underline"
            >
              Termos de Uso
            </Link>
            ,{" "}
            <Link
              href="/privacidade"
              className="font-semibold text-[#7A00AA] hover:underline"
            >
              Política de Privacidade
            </Link>{" "}
            e{" "}
            <Link
              href="/dpa"
              className="font-semibold text-[#7A00AA] hover:underline"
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
