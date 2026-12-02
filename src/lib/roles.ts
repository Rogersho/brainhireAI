/**
 * Single source of truth for role predicates, workspace URL structure, and the
 * legacy-flat-path -> role-workspace redirect map. Imported by both
 * `src/context/AuthContext.tsx` (client) and `src/proxy.ts` (edge middleware) so
 * the two can never again disagree on "where does this role land".
 */

export type UserRole = "Admin" | "HRManager" | "HiringManager" | "Employee" | "Candidate";

export const HR_ROLES: readonly string[] = ["Admin", "HRManager"];
export const HIRING_ROLES: readonly string[] = ["Admin", "HRManager", "HiringManager"];
export const INTERNAL_ROLES: readonly string[] = ["Admin", "HRManager", "HiringManager", "Employee"];
export const ALL_ROLES: readonly string[] = [...INTERNAL_ROLES, "Candidate"];

export function isHrRole(role?: string | null): boolean {
  return !!role && HR_ROLES.includes(role);
}

export function isHiringRole(role?: string | null): boolean {
  return !!role && HIRING_ROLES.includes(role);
}

export function isInternalRole(role?: string | null): boolean {
  return !!role && INTERNAL_ROLES.includes(role);
}

/** The home a role lands on right after login / when visiting "/". */
export function getWorkspaceHome(role?: string | null): string {
  if (role === "Candidate") return "/candidateWorkspace";
  if (role === "Employee") return "/employeeWorkspace/dashboard";
  if (isHiringRole(role)) return "/hiringWorkspace/dashboard";
  return "/employeeWorkspace/dashboard";
}

/**
 * Role-workspace route table: every protected prefix, which roles may reach it,
 * in one place. `src/proxy.ts` walks this instead of a hand-written if-chain.
 */
export const WORKSPACE_ROUTES: ReadonlyArray<{ prefix: string; roles: readonly string[] }> = [
  { prefix: "/candidateWorkspace", roles: ["Candidate"] },
  { prefix: "/hiringWorkspace", roles: HIRING_ROLES },
  // hrWorkspace hosts the org-wide ("everyone's data") view of every module —
  // that view has always required HR_ROLES at the API layer, so the URL now
  // carries the same requirement instead of hiding it inside a page branch.
  { prefix: "/hrWorkspace", roles: HR_ROLES },
  // employeeWorkspace hosts every internal role's own self-service data.
  { prefix: "/employeeWorkspace", roles: INTERNAL_ROLES },
  { prefix: "/settings", roles: ALL_ROLES },
  { prefix: "/notifications", roles: ALL_ROLES },
];

/**
 * Legacy flat paths this app used before the role-workspace restructure.
 * `resolveLegacyPath` maps an old path + the visiting role to the new one, so
 * old bookmarks/links keep working via a redirect instead of a 404.
 */
const HR_WORKSPACE_ONLY = ["/dashboard"]; // old hiring-funnel dashboard -> hiringWorkspace
const HR_ROLES_ONLY_PATHS = ["/organization", "/onboarding", "/offers", "/analytics", "/employees"];
const HIRING_PATHS = ["/applicants", "/screening", "/interviews"];
// Pages that today branch internally into "my data" vs "everyone's data" by role —
// split by the visiting role's capability instead of guessing.
const DUAL_MODE_PATHS = [
  "/payroll",
  "/leave",
  "/attendance",
  "/performance",
  "/expenses",
  "/assets",
  "/policies",
  "/helpdesk",
];

export function resolveLegacyPath(pathname: string, role: string): string | null {
  if (pathname === "/candidate-dashboard" || pathname.startsWith("/candidate-dashboard/")) {
    return pathname.replace("/candidate-dashboard", "/candidateWorkspace");
  }
  for (const p of HR_WORKSPACE_ONLY) {
    if (pathname === p || pathname.startsWith(`${p}/`)) {
      return pathname.replace(p, "/hiringWorkspace/dashboard");
    }
  }
  for (const p of HIRING_PATHS) {
    if (pathname === p || pathname.startsWith(`${p}/`)) {
      return pathname.replace(p, `/hiringWorkspace${p}`);
    }
  }
  for (const p of HR_ROLES_ONLY_PATHS) {
    if (pathname === p || pathname.startsWith(`${p}/`)) {
      if (p === "/employees") {
        // Employees directory: HR-capable roles manage it in hrWorkspace,
        // everyone else only ever gets the read-only self-service directory.
        return isHrRole(role)
          ? pathname.replace(p, "/hrWorkspace/employees")
          : "/employeeWorkspace/directory";
      }
      return pathname.replace(p, `/hrWorkspace${p}`);
    }
  }
  if (pathname === "/org-chart" || pathname.startsWith("/org-chart/")) {
    return isHrRole(role)
      ? pathname.replace("/org-chart", "/hrWorkspace/org-chart")
      : pathname.replace("/org-chart", "/employeeWorkspace/org-chart");
  }
  for (const p of DUAL_MODE_PATHS) {
    if (pathname === p || pathname.startsWith(`${p}/`)) {
      return isHrRole(role)
        ? pathname.replace(p, `/hrWorkspace${p}`)
        : pathname.replace(p, `/employeeWorkspace${p}`);
    }
  }
  return null;
}
