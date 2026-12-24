import { auth } from "@/auth";
import { prisma } from "@/shared/database/prisma";
import { isAdminEmail } from "@/modules/admin/domain/admin-auth";
import { canAccessProfessionalWorkspace, isAdminAccount } from "@/modules/authentication/domain/professional-access";
import { Header } from "@/components/layout/header";
import { AssistantDrawerProvider } from "@/components/layout/assistant-context";

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  let headerUser = session?.user ?? null;
  let isAdmin = isAdminEmail(headerUser?.email);
  let canAccessProfessional = isAdmin;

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
              crpVerificationStatus: true,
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
        isAdmin = isAdminAccount({
          role: dbUser.role,
          isAdmin: isAdminEmail(dbUser.email),
        });
        canAccessProfessional = canAccessProfessionalWorkspace({
          role: dbUser.role,
          isAdmin,
          crpCode: dbUser.scheduleConfig?.crpCode,
          professionalRegistry: dbUser.scheduleConfig?.professionalRegistry,
          crpVerificationStatus: dbUser.scheduleConfig?.crpVerificationStatus,
        });
      }
    } catch {
      // Fall back to JWT session user on transient DB errors so public pages never crash
    }
  }

  return (
    <AssistantDrawerProvider>
      <div className="flex min-h-screen flex-col text-(--text)">
        <Header user={headerUser} isAdmin={isAdmin} canAccessProfessional={canAccessProfessional} />
        <main className="flex-1">{children}</main>
      </div>
    </AssistantDrawerProvider>
  );
}
