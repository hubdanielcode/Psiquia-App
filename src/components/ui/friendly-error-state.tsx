"use client";

import Link from "next/link";
import { AlertCircle, ArrowLeft, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/layout/brand-logo";

interface FriendlyErrorStateProps {
  title?: string;
  description?: string;
  onRetry?: () => void;
  retryLabel?: string;
  homeHref?: string;
  homeLabel?: string;
  showLogo?: boolean;
}

export function FriendlyErrorState({
  title = "Ops! Algo não saiu como esperado",
  description = "Encontramos um imprevisto temporário ao carregar esta página. Seus dados continuam seguros — tente novamente em alguns instantes.",
  onRetry,
  retryLabel = "Tentar novamente",
  homeHref = "/",
  homeLabel = "Voltar ao início",
  showLogo = true,
}: FriendlyErrorStateProps) {
  return (
    <div className="flex min-h-[70vh] w-full flex-col items-center justify-center bg-transparent px-4 py-12 text-[#282828]">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E5E5] bg-[#FFFFFF] p-8 text-center shadow-[0_12px_36px_rgba(40,40,40,0.06)]">
        {showLogo && (
          <div className="mb-6 flex justify-center">
            <BrandLogo href="/" size="sm" />
          </div>
        )}

        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#7A00AA]/10 text-[#7A00AA]">
          <AlertCircle className="h-6 w-6" />
        </div>

        <h1 className="mt-5 text-xl font-extrabold tracking-tight text-[#282828]">
          {title}
        </h1>

        <p className="mt-2.5 text-sm leading-relaxed text-[#282828]/70">
          {description}
        </p>

        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          {onRetry && (
            <Button
              type="button"
              onClick={onRetry}
              className="rounded-xl font-bold"
            >
              <RefreshCw className="h-4 w-4" />
              {retryLabel}
            </Button>
          )}
          <Button asChild variant="outline" className="rounded-xl">
            <Link href={homeHref}>
              <ArrowLeft className="h-4 w-4" />
              {homeLabel}
            </Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
