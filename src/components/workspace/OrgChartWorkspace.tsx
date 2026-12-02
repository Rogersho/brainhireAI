"use client";

import { useMemo } from "react";
import Link from "next/link";
import { DashboardLayout } from "@/components/DashboardLayout";
import { CardGridSkeleton } from "@/components/PageSkeletons";
import { useAuth, isHrRole } from "@/context/AuthContext";
import { apiFetch } from "@/lib/api";
import { useCachedData } from "@/hooks/useCachedData";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Network, Users } from "lucide-react";

interface OrgNode {
  id: string;
  fullName: string;
  jobTitle: string;
  departmentName: string | null;
  employeeCode: string;
  managerId: string | null;
  children: OrgNode[];
}

function OrgTreeBranch({ node, depth = 0, linkable }: { node: OrgNode; depth?: number; linkable: boolean }) {
  const card = (
    <div className="inline-flex items-center gap-3 p-3.5 rounded-lg border border-border bg-card hover:border-foreground/30 transition-colors min-w-[260px]">
      <div className="h-9 w-9 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold shrink-0">
        {node.fullName
          .split(" ")
          .map((p) => p[0])
          .slice(0, 2)
          .join("")}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground truncate">{node.fullName}</p>
        <p className="text-xs text-muted-foreground truncate">{node.jobTitle}</p>
        <div className="flex items-center gap-1.5 mt-1">
          {node.departmentName && (
            <Badge variant="secondary" className="text-[10px]">
              {node.departmentName}
            </Badge>
          )}
          {node.children.length > 0 && (
            <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
              <Users className="h-2.5 w-2.5" /> {node.children.length}
            </span>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className={depth > 0 ? "ml-6 pl-5 border-l border-border mt-3" : "mt-4"}>
      {linkable ? <Link href={`/hrWorkspace/employees/${node.id}`}>{card}</Link> : card}

      {node.children.length > 0 && (
        <div>
          {node.children.map((child) => (
            <OrgTreeBranch key={child.id} node={child} depth={depth + 1} linkable={linkable} />
          ))}
        </div>
      )}
    </div>
  );
}

export function OrgChartWorkspace() {
  const { user } = useAuth();
  const linkable = isHrRole(user?.role);

  const { data: employeesData, loading } = useCachedData<any[]>("employees:org-chart", async () => {
    const res = await apiFetch<{ data: any[] }>("/employees/org-chart");
    return res.data || [];
  });
  const employees = employeesData || [];

  const roots = useMemo(() => {
    const map = new Map<string, OrgNode>();
    employees.forEach((e) => {
      map.set(e.id, {
        id: e.id,
        fullName: e.fullName,
        jobTitle: e.jobTitle,
        departmentName: e.departmentName,
        employeeCode: e.employeeCode,
        managerId: e.managerId,
        children: [],
      });
    });

    const topLevel: OrgNode[] = [];
    map.forEach((node) => {
      if (node.managerId && map.has(node.managerId)) {
        map.get(node.managerId)!.children.push(node);
      } else {
        topLevel.push(node);
      }
    });
    return topLevel;
  }, [employees]);

  return (
    <DashboardLayout>
      <div className="space-y-6 max-w-6xl">
        <div>
          <h1 className="font-heading text-2xl font-bold text-foreground">Organization Chart</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Live reporting hierarchy across all active departments and teams.
          </p>
        </div>

        <Card className="border-border">
          <CardContent className="p-6">
            {loading && employees.length === 0 ? (
              <CardGridSkeleton count={4} colsClass="grid-cols-1 md:grid-cols-2" />
            ) : roots.length === 0 ? (
              <div className="py-16 text-center space-y-2">
                <Network className="h-8 w-8 text-muted-foreground mx-auto" />
                <p className="text-sm font-medium">No active employees yet</p>
                <p className="text-xs text-muted-foreground">
                  Add employees and assign reporting managers in the Employee Directory to visualize your org tree.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto pb-4">
                {roots.map((root) => (
                  <OrgTreeBranch key={root.id} node={root} linkable={linkable} />
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}
