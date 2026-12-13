import { auth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { isAdminEmail } from "@/lib/admin-auth";
import { canAccessProfessionalWorkspace } from "@/lib/professional-access";
import { Header } from "@/components/layout/header";
import { AssistantDrawerProvider } from "@/components/layout/assistant-context";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  let headerUser = session?.user ?? null;
  let canAccessProfessional = false;

  if (session?.user?.id) {
    try {
      const dbUser = await prisma.user.findUnique({
        where: { id: session.user.id },
        select: {
          name: true,
          email: true,
          image: true,
          role: true,
          scheduleConfig: {
            select: {
              crpCode: true,
              professionalRegistry: true,
            },
          },
        },
      });
      if (dbUser) {
        headerUser = {
          name: dbUser.name,
          email: dbUser.email,
          image: dbUser.image,
        };
        canAccessProfessional = canAccessProfessionalWorkspace({
          role: dbUser.role,
          crpCode: dbUser.scheduleConfig?.crpCode,
          professionalRegistry: dbUser.scheduleConfig?.professionalRegistry,
        });
      }
    } catch {
      // Fall back to JWT session user on transient DB errors so public pages never crash
    }
  }

  const isAdmin = isAdminEmail(headerUser?.email);

  return (
    <AssistantDrawerProvider>
      <div className="flex min-h-screen flex-col text-[#0F1D3A]">
        <Header user={headerUser} isAdmin={isAdmin} canAccessProfessional={canAccessProfessional} />
        <main className="flex-1">{children}</main>
      </div>
    </AssistantDrawerProvider>
  );
}
