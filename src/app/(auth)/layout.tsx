import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BrandLogo } from "@/components/layout/brand-logo";

/**
 * Auth route group layout intentionally omits the main Header,
 * matching Marcai.md UI requirements.
 */
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-[#F7F2FC] px-4 py-10 text-[#282828]">
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 bg-[radial-gradient(circle_at_top_right,rgba(218,181,255,0.45),transparent_48%),radial-gradient(circle_at_bottom_left,rgba(122,0,170,0.08),transparent_50%)]"
      />

      <div className="relative z-10 w-full max-w-md space-y-6">
        <div className="flex items-center justify-between">
          <BrandLogo href="/" size="md" />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#282828]/65 transition-colors hover:text-[#7A00AA]"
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
