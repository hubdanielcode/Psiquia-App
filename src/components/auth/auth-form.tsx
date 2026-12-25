"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Eye, EyeClosed, Loader2, Lock, Mail, Phone, User } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { isValidFullName, isValidPhoneBR } from "@/shared/validation/masks-and-regex";
import { isValidCPF } from "@/modules/clinical/domain/clinic-utils";
import type { PublicSignUpRole } from "@/modules/authentication/domain/professional-access";
import { masks } from "@/shared/validation/masks";
import { AuthGoogleSection } from "@/components/auth/auth-google-section";
import { AuthProfessionalDocsFields } from "@/components/auth/auth-professional-docs-fields";
import { useAuthForm } from "@/components/auth/use-auth-form";

interface AuthFormProps {
  initialMode: "signin" | "signup";
  googleEnabled: boolean;
  initialError?: string | null;
  nextPath?: string;
}

export function AuthForm({ initialMode, googleEnabled, initialError = null, nextPath = "/painel" }: AuthFormProps) {
  const [accountType, setAccountType] = React.useState<PublicSignUpRole>(() =>
    nextPath.startsWith("/agendar/") ? "PATIENT" : "PROFESSIONAL",
  );
  const f = useAuthForm({ initialMode, initialError, nextPath, accountType });

  return (
    <Card className="border-[#E5E5E5] shadow-[0_12px_36px_rgba(40,40,40,0.06)]">
      <CardHeader className="space-y-4 pb-4">
        <Tabs
          value={f.mode}
          onValueChange={f.handleModeChange}
          className="w-full"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="signin">Entrar</TabsTrigger>
            <TabsTrigger value="signup">Criar conta</TabsTrigger>
          </TabsList>
        </Tabs>

        <div className="space-y-1">
          <CardTitle className="text-2xl font-extrabold text-[#001B5E]">
            {f.mode === "signin" ? "Que bom ver você por aqui" : f.isProfessionalStepTwo ? "Documentação profissional" : "Crie sua conta no Psiquia"}
          </CardTitle>
          <CardDescription>
            {f.mode === "signin"
              ? "Acesse suas consultas e documentos ou sua agenda clínica."
              : f.isProfessionalStepTwo
                ? "Informe seu CRP e envie seus documentos para validação da conta de psicólogo(a)."
                : "Escolha seu perfil de paciente ou psicólogo(a) e comece em segundos."}
          </CardDescription>
        </div>

        {f.mode === "signup" && accountType === "PROFESSIONAL" && (
          <div className="flex items-center gap-2 text-xs font-semibold text-[#51607A]">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
                f.signupStep === 1 ? "bg-[#EBF3FF] text-[#005EFF]" : "bg-[#ECFDFB] text-[#0F766E]"
              }`}
            >
              {f.signupStep === 2 ? <Check className="h-3.5 w-3.5" /> : "1."} Dados da conta
            </span>
            <span className="text-[#51607A]/50">→</span>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
                f.signupStep === 2 ? "bg-[#EBF3FF] text-[#005EFF]" : "bg-[#F5F8FD] text-[#51607A]"
              }`}
            >
              2. CRP e documentos
            </span>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-5">
        <AuthGoogleSection
          googleEnabled={googleEnabled}
          isProfessionalStepTwo={f.isProfessionalStepTwo}
          inAppBrowserName={f.inAppBrowserName}
          copiedLink={f.copiedLink}
          isGoogleLoading={f.isGoogleLoading}
          isPending={f.isPending}
          onCopyAuthLink={f.handleCopyAuthLink}
          onGoogleSignIn={f.handleGoogleSignIn}
        />

        <form
          onSubmit={f.handleSubmit}
          className="space-y-4"
        >
          {f.mode === "signup" && !f.isProfessionalStepTwo && (
            <>
              <div className="space-y-1.5">
                <Label>Tipo de conta</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAccountType("PATIENT");
                      f.setSignupStep(1);
                      f.setFieldErrors((prev) => ({
                        ...prev,
                        crpCode: undefined,
                        crpDocument: undefined,
                        identityDocument: undefined,
                      }));
                    }}
                    className={`flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-all ${
                      accountType === "PATIENT"
                        ? "border-[#0D9488] bg-[#ECFDFB]/70 ring-1 ring-[#0D9488]"
                        : "border-[#DFE6F2] bg-white hover:border-[#0D9488]/45"
                    }`}
                  >
                    <span className="mx-auto text-xs font-semibold text-[#0F1D3A]">Sou Paciente</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAccountType("PROFESSIONAL")}
                    className={`flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2.5 text-left transition-all ${
                      accountType === "PROFESSIONAL"
                        ? "border-[#005EFF] bg-[#EBF3FF]/70 ring-1 ring-[#005EFF]"
                        : "border-[#DFE6F2] bg-white hover:border-[#005EFF]/45"
                    }`}
                  >
                    <span className="mx-auto text-xs font-semibold text-[#0F1D3A]">Sou Psicólogo(a)</span>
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
                    placeholder={accountType === "PROFESSIONAL" ? "Camila Ferreira" : "Seu nome e sobrenome"}
                    value={f.name}
                    onChange={(e) => {
                      const masked = masks.name(e.target.value);
                      f.setName(masked);
                      if (f.fieldErrors.name && isValidFullName(masked)) {
                        f.clearFieldError("name");
                      }
                    }}
                    onBlur={() => {
                      if (f.name.trim().length > 0 && !isValidFullName(f.name)) {
                        f.setFieldErrors((prev) => ({
                          ...prev,
                          name: ["Informe nome e sobrenome válidos (apenas letras, sem títulos, repetições ou símbolos)."],
                        }));
                      }
                    }}
                    aria-invalid={Boolean(f.fieldErrors.name?.[0])}
                    className="pl-9"
                    maxLength={100}
                    required
                  />
                </div>
                {f.fieldErrors.name?.[0] && <p className="text-xs font-medium text-[#C62828]">{f.fieldErrors.name[0]}</p>}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="signup-cpf">CPF *</Label>
                  <Input
                    id="signup-cpf"
                    type="text"
                    inputMode="numeric"
                    placeholder="000.000.000-00"
                    value={f.cpf}
                    onChange={(e) => {
                      const masked = masks.cpf(e.target.value);
                      f.setCpf(masked);
                      if (f.fieldErrors.cpf && isValidCPF(masked)) {
                        f.clearFieldError("cpf");
                      }
                    }}
                    aria-invalid={Boolean(f.fieldErrors.cpf?.[0])}
                    className="tabular-nums"
                    maxLength={14}
                    required
                  />
                  {f.fieldErrors.cpf?.[0] && <p className="text-xs font-medium text-[#C62828]">{f.fieldErrors.cpf[0]}</p>}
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
                      value={f.phone}
                      onChange={(e) => {
                        const masked = masks.phoneNumber(e.target.value);
                        f.setPhone(masked);
                        if (f.fieldErrors.phone && isValidPhoneBR(masked)) {
                          f.clearFieldError("phone");
                        }
                      }}
                      aria-invalid={Boolean(f.fieldErrors.phone?.[0])}
                      className="pl-9 tabular-nums"
                      maxLength={15}
                      required
                    />
                  </div>
                  {f.fieldErrors.phone?.[0] && <p className="text-xs font-medium text-[#C62828]">{f.fieldErrors.phone[0]}</p>}
                </div>
              </div>
            </>
          )}

          {f.isProfessionalStepTwo && (
            <AuthProfessionalDocsFields
              crpCode={f.crpCode}
              onCrpCodeChange={f.setCrpCode}
              crpDocumentName={f.crpDocumentName}
              identityDocumentName={f.identityDocumentName}
              crpFileInputRef={f.crpFileInputRef}
              identityFileInputRef={f.identityFileInputRef}
              fieldErrors={f.fieldErrors}
              clearFieldError={f.clearFieldError}
              onDocumentFileChange={f.handleDocumentFileChange}
            />
          )}

          {!f.isProfessionalStepTwo && (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="email">E-mail</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#282828]/45" />
                  <Input
                    id="email"
                    type="email"
                    placeholder="voce@exemplo.com.br"
                    value={f.email}
                    onChange={(e) => f.setEmail(masks.email(e.target.value))}
                    className="pl-9"
                    maxLength={120}
                    required
                  />
                </div>
                {f.fieldErrors.email?.[0] && <p className="text-xs font-medium text-[#C62828]">{f.fieldErrors.email[0]}</p>}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Senha</Label>
                  {f.mode === "signin" && (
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
                    type={f.showPassword ? "text" : "password"}
                    autoComplete={f.mode === "signin" ? "current-password" : "new-password"}
                    placeholder={f.mode === "signup" ? "Mínimo 8 caracteres, com maiúscula e número" : "••••••••"}
                    value={f.password}
                    onChange={(e) => f.setPassword(e.target.value)}
                    className="pl-9 pr-10"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => f.setShowPassword((prev) => !prev)}
                    aria-label={f.showPassword ? "Ocultar senha" : "Mostrar senha"}
                    aria-pressed={f.showPassword}
                    className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg p-1.5 text-[#51607A] transition-colors hover:bg-[#EBF0F8]/70 hover:text-[#0F1D3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005EFF]/35"
                  >
                    {f.showPassword ? <EyeClosed className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {f.fieldErrors.password?.[0] && <p className="text-xs font-medium text-[#C62828]">{f.fieldErrors.password[0]}</p>}
              </div>

              {f.mode === "signup" && (
                <div className="space-y-1.5">
                  <Label htmlFor="confirmPassword">Confirmar senha</Label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#51607A]/70" />
                    <Input
                      id="confirmPassword"
                      type={f.showConfirmPassword ? "text" : "password"}
                      autoComplete="new-password"
                      placeholder="••••••••"
                      value={f.confirmPassword}
                      onChange={(e) => f.setConfirmPassword(e.target.value)}
                      className="pl-9 pr-10"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => f.setShowConfirmPassword((prev) => !prev)}
                      aria-label={f.showConfirmPassword ? "Ocultar confirmação de senha" : "Mostrar confirmação de senha"}
                      aria-pressed={f.showConfirmPassword}
                      className="absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer rounded-lg p-1.5 text-[#51607A] transition-colors hover:bg-[#EBF0F8]/70 hover:text-[#0F1D3A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#005EFF]/35"
                    >
                      {f.showConfirmPassword ? <EyeClosed className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  {f.fieldErrors.confirmPassword?.[0] && <p className="text-xs font-medium text-[#C62828]">{f.fieldErrors.confirmPassword[0]}</p>}
                </div>
              )}
            </>
          )}

          {f.pendingVerifyEmail && (
            <div className="space-y-3 rounded-xl border border-[#005EFF]/25 bg-[#F5F8FD] p-4 text-xs text-[#0F1D3A]">
              <p className="font-semibold text-[#005EFF]">Confirme seu e-mail para liberar o acesso</p>
              <p className="leading-relaxed text-[#51607A]">
                Enviamos um link de confirmação para <strong>{f.pendingVerifyEmail}</strong>. Clique no link enviado para ativar sua conta e depois
                faça login.
              </p>
              {f.devVerifyUrl && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900">
                  <strong>Ambiente local:</strong>{" "}
                  <Link
                    href={f.devVerifyUrl}
                    className="font-semibold underline"
                  >
                    Clique aqui para confirmar agora
                  </Link>
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={f.resendingVerify}
                  onClick={() => f.handleResendVerification(f.pendingVerifyEmail!)}
                  className="h-8 rounded-lg text-xs"
                >
                  {f.resendingVerify ? "Reenviando..." : "Reenviar e-mail"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    f.setPendingVerifyEmail(null);
                    f.handleModeChange("signin");
                  }}
                  className="h-8 rounded-lg bg-[#005EFF] text-xs text-white hover:bg-[#004AD4]"
                >
                  Ir para o Login
                </Button>
              </div>
            </div>
          )}

          {f.formError && (
            <div className="space-y-2 rounded-xl border border-[#C62828]/25 bg-[#C62828]/6 px-3.5 py-2.5 text-xs font-medium text-[#C62828]">
              <p>{f.formError}</p>
              {f.needsVerifyResend && f.email.trim() && (
                <div className="space-y-1.5 pt-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={f.resendingVerify}
                    onClick={() => f.handleResendVerification(f.email.trim())}
                    className="h-8 rounded-lg border-[#C62828]/30 bg-white text-xs font-semibold text-[#C62828] hover:bg-red-50"
                  >
                    {f.resendingVerify ? "Reenviando..." : "Reenviar e-mail de confirmação"}
                  </Button>
                  {f.devVerifyUrl && (
                    <p className="text-[11px] text-amber-900">
                      <strong>Ambiente local:</strong>{" "}
                      <Link
                        href={f.devVerifyUrl}
                        className="font-semibold underline"
                      >
                        Confirmar e-mail agora
                      </Link>
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {f.isProfessionalStepTwo ? (
            <div className="flex gap-2.5">
              <Button
                type="button"
                variant="outline"
                disabled={f.isPending}
                onClick={() => {
                  f.setFieldErrors({});
                  f.setFormError(null);
                  f.setSignupStep(1);
                }}
                className="h-11 rounded-xl px-4 text-sm font-semibold"
              >
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Button>
              <Button
                type="submit"
                disabled={f.isPending}
                className="h-11 flex-1 rounded-xl text-sm font-bold"
              >
                {f.isPending ? (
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
              disabled={f.isPending}
              className="h-11 w-full rounded-xl text-sm font-bold"
            >
              {f.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {f.mode === "signin" ? "Entrando..." : "Criando conta..."}
                </>
              ) : f.mode === "signin" ? (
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
            {f.mode === "signup" ? "Ao criar sua conta, você concorda com nossos " : "Ao continuar, você concorda com nossos "}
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
