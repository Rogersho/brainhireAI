import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const AUTH_COOKIE_NAME = "brainhire_token";

const HIRING_ROLES = new Set(["Admin", "HRManager", "HiringManager"]);
const INTERNAL_ROLES = new Set(["Admin", "HRManager", "HiringManager", "Employee"]);
const HR_ROLES = new Set(["Admin", "HRManager"]);
const ALL_VALID_ROLES = new Set(["Admin", "HRManager", "HiringManager", "Employee", "Candidate"]);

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
    if (!ALL_VALID_ROLES.has(role)) return null;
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
  return NextResponse.redirect(new URL(targetPath, req.url));
}

export async function proxy(req: NextRequest) {
  const token = req.cookies.get(AUTH_COOKIE_NAME)?.value;
  const session = await verifySessionCookie(token);
  const path = req.nextUrl.pathname;

  const protectedPaths = [
    "/dashboard",
    "/candidate-dashboard",
    "/applicants",
    "/screening",
    "/interviews",
    "/offers",
    "/employees",
    "/org-chart",
    "/onboarding",
    "/organization",
    "/attendance",
    "/leave",
    "/payroll",
    "/expenses",
    "/assets",
    "/performance",
    "/policies",
    "/helpdesk",
    "/analytics",
    "/notifications",
    "/settings",
  ];
  const isProtected = protectedPaths.some((p) => path.startsWith(p));

  if (isProtected && !session) {
    const loginUrl = new URL("/login", req.url);
    loginUrl.searchParams.set("callbackUrl", path);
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
  const defaultHome =
    role === "Candidate"
      ? "/candidate-dashboard"
      : role === "Employee"
      ? "/attendance"
      : "/dashboard";

  if (path.startsWith("/candidate-dashboard") && role !== "Candidate") {
    return redirectSafe(req, defaultHome);
  }

  if (
    (path.startsWith("/dashboard") ||
      path.startsWith("/applicants") ||
      path.startsWith("/screening") ||
      path.startsWith("/interviews")) &&
    !HIRING_ROLES.has(role)
  ) {
    return redirectSafe(req, defaultHome);
  }

  if (
    (path.startsWith("/organization") ||
      path.startsWith("/onboarding") ||
      path.startsWith("/offers") ||
      path.startsWith("/analytics")) &&
    !HR_ROLES.has(role)
  ) {
    return redirectSafe(req, defaultHome);
  }

  if (
    (path.startsWith("/employees") ||
      path.startsWith("/org-chart") ||
      path.startsWith("/attendance") ||
      path.startsWith("/leave") ||
      path.startsWith("/payroll") ||
      path.startsWith("/expenses") ||
      path.startsWith("/assets") ||
      path.startsWith("/performance") ||
      path.startsWith("/policies") ||
      path.startsWith("/helpdesk")) &&
    !INTERNAL_ROLES.has(role)
  ) {
    return redirectSafe(req, defaultHome);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/dashboard/:path*",
    "/candidate-dashboard/:path*",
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
