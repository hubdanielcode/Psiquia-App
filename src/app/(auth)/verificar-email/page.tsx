import Link from "next/link";
import { CheckCircle2, XCircle } from "lucide-react";
import { verifyEmailTokenAction } from "@/actions/auth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export const dynamic = "force-dynamic";

interface VerifyEmailPageProps {
  searchParams: Promise<{ token?: string }>;
}

export default async function VerifyEmailPage({ searchParams }: VerifyEmailPageProps) {
  const params = await searchParams;
  const token = params.token?.trim() ?? "";
  const result = token
    ? await verifyEmailTokenAction(token)
    : { success: false, message: "Link de confirmação ausente ou inválido." };

  return (
    <Card className="w-full max-w-md border-[#DFE6F2] bg-white shadow-sm">
      <CardHeader className="space-y-3 text-center">
        <div
          className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl ${
            result.success ? "bg-emerald-50 text-emerald-600" : "bg-red-50 text-red-600"
          }`}
        >
          {result.success ? <CheckCircle2 className="h-6 w-6" /> : <XCircle className="h-6 w-6" />}
        </div>
        <CardTitle className="text-xl font-semibold text-[#0F1D3A]">
          {result.success ? "E-mail confirmado!" : "Não foi possível confirmar"}
        </CardTitle>
        <CardDescription className="text-sm text-[#51607A]">{result.message}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-2.5">
        <Button asChild className="h-10 w-full rounded-xl bg-[#005EFF] font-semibold text-white hover:bg-[#004AD4]">
          <Link href="/entrar?modo=entrar">Ir para o Login</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
