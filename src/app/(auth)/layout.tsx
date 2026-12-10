import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";
import { AnimatedMeshBackground } from "@/components/motion/motion-primitives";

/**
 * Auth route group layout intentionally omits the main Header,
 * matching psiquia.md UI requirements.
 */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#F6F5FA] px-4 py-10 text-[#1E1B29]">
      <AnimatedMeshBackground variant="light" />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <BrandLogo
            href="/"
            size="md"
          />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5B566E] transition-colors hover:text-[#1E1B29]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Voltar ao início
          </Link>
        </div>

        {children}
      </div>
    </div>
  );
}
