"use client";

import { useMemo, useState } from "react";
import { DashboardLayout } from "@/components/DashboardLayout";
import { apiFetch } from "@/lib/api";
import { useCachedData } from "@/hooks/useCachedData";
import { TableSkeleton } from "@/components/PageSkeletons";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Search, Users } from "lucide-react";

/**
 * Read-only colleague directory for every internal role. `GET /employees`
 * already redacts salary/personal fields for non-HR callers server-side
 * (employees.controller.ts), so this just renders what comes back — no
 * Add/Edit/CSV-export controls, those stay HR-only in hrWorkspace/employees.
 */
export default function DirectoryPage() {
  const [search, setSearch] = useState("");

  const { data, loading } = useCachedData("employees:directory:self", async () => {
    const res = await apiFetch<{ data: any[] }>("/employees");
    return res.data || [];
  });

  const employees = data ?? [];

  const filtered = useMemo(() => {
    const q = search.toLowerCase().trim();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.fullName?.toLowerCase().includes(q) ||
        e.jobTitle?.toLowerCase().includes(q) ||
        e.departmentName?.toLowerCase().includes(q)
    );
  }, [employees, search]);

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-5xl">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Employee Directory</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Browse your colleagues across the company.
          </p>
        </div>

        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by name, title, department..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>

        {loading && !data ? (
          <TableSkeleton rows={8} cols={3} />
        ) : (
          <Card className="border-border">
            <CardContent className="p-0 divide-y divide-border">
              {filtered.length === 0 ? (
                <div className="py-14 text-center space-y-2">
                  <Users className="h-8 w-8 text-muted-foreground mx-auto" />
                  <p className="text-sm font-medium">No colleagues found</p>
                </div>
              ) : (
                filtered.map((emp) => (
                  <div key={emp.id} className="flex items-center gap-3 p-4">
                    <div className="h-9 w-9 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold shrink-0">
                      {emp.firstName?.[0]}
                      {emp.lastName?.[0]}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-foreground truncate">{emp.fullName}</p>
                      <p className="text-xs text-muted-foreground truncate">{emp.jobTitle}</p>
                    </div>
                    {emp.departmentName && (
                      <Badge variant="secondary" className="text-[11px] shrink-0">
                        {emp.departmentName}
                      </Badge>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </DashboardLayout>
  );
}
