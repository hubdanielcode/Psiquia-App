import NextAuth from "next-auth";
import { authConfig } from "@/auth.config";

export default NextAuth(authConfig).auth;

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/billing/:path*",
    "/patients/:path*",
    "/fiscal/:path*",
    "/integrations/:path*",
    "/marketing/:path*",
    "/profile/:path*",
    "/auth",
    "/sign-in",
    "/sign-up",
  ],
};
