"use client";

import Link from "next/link";
import { DashboardLayout } from "@/components/DashboardLayout";
import { useAuth } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { useCachedData } from "@/hooks/useCachedData";
import { CardGridSkeleton } from "@/components/PageSkeletons";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Clock, CalendarDays, ClipboardCheck, ArrowRight } from "lucide-react";

async function safeFetch<T>(path: string): Promise<T | null> {
  try {
    const res = await apiFetch<{ data: T }>(path);
    return res.data;
  } catch {
    return null;
  }
}

export default function EmployeeDashboardPage() {
  const { user } = useAuth();

  const { data, loading } = useCachedData("employeeWorkspace:dashboard", async () => {
    const [profile, today, balances] = await Promise.all([
      safeFetch<any>("/employees/me"),
      safeFetch<any>("/attendance/today"),
      safeFetch<any[]>("/leave/balances/me"),
    ]);
    const tasks = profile?.id
      ? await safeFetch<any[]>(`/checklists/employee/${profile.id}`)
      : null;
    return { profile, today, balances: balances || [], tasks: tasks || [] };
  });

  const profile = data?.profile ?? null;
  const todayLog = data?.today?.todayLog ?? null;
  const balances = data?.balances ?? [];
  const pendingTasks = (data?.tasks ?? []).filter((t: any) => t.status !== "Completed");

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-6xl">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">
            Welcome back, {user?.name?.split(" ")[0] || "there"}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            {profile ? `${profile.jobTitle} · ${profile.departmentName || "Unassigned"}` : "Your self-service home."}
          </p>
        </div>

        {loading && !data ? (
          <CardGridSkeleton count={3} />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card className="border-border">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Clock className="h-4 w-4" /> Today&apos;s Attendance
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Badge variant={todayLog ? "default" : "secondary"}>
                  {todayLog ? todayLog.status : "Not Clocked In"}
                </Badge>
                <Button variant="link" size="sm" className="px-0 mt-2 h-auto" asChild>
                  <Link href="/employeeWorkspace/attendance">
                    Go to Attendance <ArrowRight className="h-3 w-3 ml-1" />
                  </Link>
                </Button>
              </CardContent>
            </Card>

            <Card className="border-border">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <CalendarDays className="h-4 w-4" /> Leave Balance
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1">
                {balances.length === 0 ? (
                  <p className="text-xs text-muted-foreground">No leave balances allocated yet.</p>
                ) : (
                  balances.slice(0, 3).map((b: any) => (
                    <div key={b.id} className="flex justify-between text-xs">
                      <span className="text-muted-foreground">{b.leaveTypeName}</span>
                      <span className="font-medium">{b.remainingDays}d left</span>
                    </div>
                  ))
                )}
                <Button variant="link" size="sm" className="px-0 mt-2 h-auto" asChild>
                  <Link href="/employeeWorkspace/leave">
                    Request Leave <ArrowRight className="h-3 w-3 ml-1" />
                  </Link>
                </Button>
              </CardContent>
            </Card>

            <Card className="border-border">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4" /> Pending Tasks
                </CardTitle>
                <CardDescription className="text-xs">Onboarding / offboarding checklist</CardDescription>
              </CardHeader>
              <CardContent>
                {pendingTasks.length === 0 ? (
                  <p className="text-xs text-muted-foreground">Nothing pending — you&apos;re all caught up.</p>
                ) : (
                  <ul className="space-y-1 text-xs">
                    {pendingTasks.slice(0, 4).map((t: any) => (
                      <li key={t.id} className="text-foreground">
                        {t.title}
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        )}

        {!profile && !loading && (
          <Card className="border-dashed">
            <CardContent className="py-6 text-sm text-muted-foreground">
              Your account isn&apos;t linked to an employee profile yet — ask HR to link your work email to unlock
              attendance, leave, and payroll.
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
