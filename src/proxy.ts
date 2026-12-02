import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";
import { ALL_ROLES, WORKSPACE_ROUTES, getWorkspaceHome, resolveLegacyPath } from "@/lib/roles";

const AUTH_COOKIE_NAME = "brainhire_token";

function normalizeRole(role?: string): string {
  if (!role) return "";
  if (role === "Recruiter") return "HRManager";
  return role;
}

async function verifySessionCookie(
  token: string | undefined
): Promise<{ role: string; sub?: string } | null> {
  if (!token) return null;
  try {
    const secret = new TextEncoder().encode(
      process.env.JWT_SECRET || "dev-only-insecure-secret-change-me-32chars"
    );
    const { payload } = await jwtVerify(token, secret);
    const role = normalizeRole(typeof payload.role === "string" ? payload.role : "");
    if (!ALL_ROLES.includes(role)) return null;
    return {
      role,
      sub: typeof payload.sub === "string" ? payload.sub : undefined,
    };
  } catch {
    return null;
  }
}

function redirectSafe(req: NextRequest, targetPath: string): NextResponse {
  if (req.nextUrl.pathname === targetPath) {
    return NextResponse.next();
  }
  const url = new URL(targetPath, req.url);
  url.search = req.nextUrl.search;
  return NextResponse.redirect(url);
}

const PUBLIC_PATHS = ["/", "/login", "/signup", "/forgot-password", "/jobs"];

function isProtected(path: string): boolean {
  if (PUBLIC_PATHS.some((p) => path === p || (p !== "/" && path.startsWith(`${p}/`)))) {
    return false;
  }
  // Legacy flat paths also need the auth check before they get redirected.
  return true;
}

export async function proxy(req: NextRequest) {
  const token = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = await verifySessionCookie(token);
  const path = req.nextUrl.pathname;

  if (isProtected(path) && !session) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", path + req.nextUrl.search);
    const res = NextResponse.redirect(loginUrl);
    if (token) {
      // Clear stale/invalid cookie so it never loops
      res.cookies.delete(AUTH_COOKIE_NAME);
    }
    return res;
  }

  if (!session) {
    return NextResponse.next();
  }

  const role = session.role;
  const defaultHome = getWorkspaceHome(role);

  // Old flat URLs (bookmarks, emailed links, notification links written before
  // the role-workspace restructure) redirect to their new role-prefixed home.
  const legacyTarget = resolveLegacyPath(path, role);
  if (legacyTarget) {
    return redirectSafe(req, legacyTarget);
  }

  for (const route of WORKSPACE_ROUTES) {
    if ((path === route.prefix || path.startsWith(`${route.prefix}/`)) && !route.roles.includes(role)) {
      return redirectSafe(req, defaultHome);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/candidate-dashboard/:path*",
    "/candidateWorkspace/:path*",
    "/hiringWorkspace/:path*",
    "/hrWorkspace/:path*",
    "/employeeWorkspace/:path*",
    "/applicants/:path*",
    "/screening/:path*",
    "/interviews/:path*",
    "/offers/:path*",
    "/employees/:path*",
    "/org-chart/:path*",
    "/onboarding/:path*",
    "/organization/:path*",
    "/attendance/:path*",
    "/leave/:path*",
    "/payroll/:path*",
    "/expenses/:path*",
    "/assets/:path*",
    "/performance/:path*",
    "/policies/:path*",
    "/helpdesk/:path*",
    "/analytics/:path*",
    "/notifications/:path*",
    "/settings/:path*",
  ],
};
