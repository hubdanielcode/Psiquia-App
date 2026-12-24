"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Eye, EyeClosed, KeyRound, Loader2, Lock, Mail } from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestPasswordResetAction, resetPasswordAction } from "@/actions/auth";
import { getFriendlyErrorMessage } from "@/shared/errors/friendly-errors";
import { isValidEmail } from "@/shared/validation/masks-and-regex";
import { newPasswordSchema } from "@/modules/authentication/presentation/schemas/auth.schema";
import { masks } from "@/shared/validation/masks";

interface RecoverPasswordFormProps {
  token?: string;
}

export function RecoverPasswordForm({ token }: RecoverPasswordFormProps) {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [confirmPassword, setConfirmPassword] = React.useState("");
  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);
  const [isPending, setIsPending] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string[] | undefined>>({});
  const [successMsg, setSuccessMsg] = React.useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = React.useState<string | null>(null);

  const handleRequestLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setFieldErrors({});

    if (!isValidEmail(email)) {
      setFieldErrors({ email: ["Informe um endereço de e-mail válido."] });
      return;
    }

    setIsPending(true);

    try {
      const res = await requestPasswordResetAction({ email });
      if (!res.success) {
        setErrorMsg(res.message);
        setFieldErrors(res.fieldErrors ?? {});
        return;
      }
      setSuccessMsg(res.message);
      setDevResetUrl(res.data?.devResetUrl ?? null);
      toast.success("Solicitação processada!");
    } catch (error) {
      const msg = getFriendlyErrorMessage(
        error,
        "Não conseguimos gerar o link agora. Verifique sua conexão e tente novamente."
      );
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsPending(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setErrorMsg(null);
    setFieldErrors({});

    const passwordCheck = newPasswordSchema.safeParse(password);
    const clientErrors: Record<string, string[]> = {};
    if (!passwordCheck.success) {
      clientErrors.password = [passwordCheck.error.issues[0]?.message ?? "Senha inválida."];
    }
    if (password !== confirmPassword) {
      clientErrors.confirmPassword = ["As senhas não coincidem."];
    }
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      return;
    }

    setIsPending(true);

    try {
      const res = await resetPasswordAction({
        token,
        password,
        confirmPassword,
      });
      if (!res.success) {
        setErrorMsg(res.message);
        setFieldErrors(res.fieldErrors ?? {});
        return;
      }
      toast.success(res.message);
      router.push("/entrar?modo=entrar");
    } catch (error) {
      const msg = getFriendlyErrorMessage(
        error,
        "Não foi possível salvar sua nova senha agora. Tente novamente em instantes."
      );
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setIsPending(false);
    }
  };

  if (token) {
    return (
      <Card className="border-[#E5E5E5] shadow-[0_12px_36px_rgba(40,40,40,0.06)]">
        <CardHeader className="space-y-1">
          <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-[#005EFF]/10 text-[#005EFF]">
            <KeyRound className="h-5 w-5" />
          </div>
          <CardTitle className="text-2xl font-extrabold">Definir nova senha</CardTitle>
          <CardDescription>Escolha uma nova senha segura para voltar a acessar sua agenda.</CardDescription>
        </CardHeader>

        <CardContent>
          <form
            onSubmit={handleResetPassword}
            className="space-y-4"
          >
            <div className="space-y-1.5">
              <Label htmlFor="new-password">Nova senha</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#51607A]/70" />
                <Input
                  id="new-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Mínimo 8 caracteres, com maiúscula e número"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="pl-9 pr-10"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? "Ocultar nova senha" : "Mostrar nova senha"}
                  aria-pressed={showPassword}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-[#51607A] transition-colors hover:bg-[#EBF0F8]/70 hover:text-[#0F1D3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005EFF]/35 cursor-pointer"
                >
                  {showPassword ? <Eye className="h-4 w-4" /> : <EyeClosed className="h-4 w-4" />}
                </button>
              </div>
              {fieldErrors.password?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.password[0]}</p>}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirm-new-password">Confirmar nova senha</Label>
              <div className="relative">
                <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#51607A]/70" />
                <Input
                  id="confirm-new-password"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Repita a nova senha"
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
                  {showConfirmPassword ? <Eye className="h-4 w-4" /> : <EyeClosed className="h-4 w-4" />}
                </button>
              </div>
              {fieldErrors.confirmPassword?.[0] && <p className="text-xs font-medium text-[#C62828]">{fieldErrors.confirmPassword[0]}</p>}
            </div>

            {errorMsg && (
              <div className="rounded-xl border border-[#C62828]/25 bg-[#C62828]/6 px-3.5 py-2.5 text-xs font-medium text-[#C62828]">{errorMsg}</div>
            )}

            <Button
              type="submit"
              disabled={isPending}
              className="h-11 w-full rounded-xl font-bold"
            >
              {isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Salvando senha...
                </>
              ) : (
                "Atualizar senha"
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-[#E5E5E5] shadow-[0_12px_36px_rgba(40,40,40,0.06)]">
      <CardHeader className="space-y-1">
        <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-[#005EFF]/10 text-[#005EFF]">
          <KeyRound className="h-5 w-5" />
        </div>
        <CardTitle className="text-2xl font-extrabold">Recuperar senha</CardTitle>
        <CardDescription>Informe o e-mail da sua conta para gerar um link seguro de redefinição.</CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <form
          onSubmit={handleRequestLink}
          className="space-y-4"
        >
          <div className="space-y-1.5">
            <Label htmlFor="recover-email">E-mail cadastrado</Label>
            <div className="relative">
              <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
              <Input
                id="recover-email"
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

          {errorMsg && (
            <div className="rounded-xl border border-[#C62828]/25 bg-[#C62828]/6 px-3.5 py-2.5 text-xs font-medium text-[#C62828]">{errorMsg}</div>
          )}

          {successMsg && (
            <div className="space-y-3 rounded-xl border border-[#005EFF]/25 bg-[#005EFF]/5 p-4 text-sm text-[#282828]">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#005EFF]" />
                <p className="text-xs leading-relaxed font-medium">{successMsg}</p>
              </div>
              {devResetUrl && (
                <div className="rounded-lg border border-[#E5E5E5] bg-[#FFFFFF] p-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#005EFF]">Modo Local (Sem SMTP)</p>
                  <p className="mt-1 text-xs text-[#282828]/70">Clique abaixo para abrir o link de redefinição imediatamente:</p>
                  <Button
                    asChild
                    size="sm"
                    className="mt-2.5 w-full rounded-lg"
                  >
                    <Link href={devResetUrl}>
                      Redefinir minha senha agora
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </Button>
                </div>
              )}
            </div>
          )}

          <Button
            type="submit"
            disabled={isPending}
            className="h-11 w-full rounded-xl font-bold"
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Gerando link...
              </>
            ) : (
              "Enviar link de recuperação"
            )}
          </Button>
        </form>

        <div className="pt-1 text-center">
          <Link
            href="/entrar?modo=entrar"
            className="text-xs font-semibold text-[#282828]/65 hover:text-[#005EFF] hover:underline"
          >
            Lembrou a senha? Voltar para o login
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
