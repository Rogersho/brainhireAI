"use client";

import { ReactNode } from "react";
import Link from "next/link";
import { useAuth, isHrRole, isHiringRole } from "@/context/AuthContext";
import {
  LayoutDashboard,
  Briefcase,
  Users,
  Brain,
  Settings,
  Bell,
  LogOut,
  UserCheck,
  Network,
  ClipboardCheck,
  Building2,
  CalendarClock,
  FileSignature,
  Clock,
  CalendarDays,
  Wallet,
  Receipt,
  Laptop,
  Target,
  BookOpen,
  LifeBuoy,
  BarChart3,
  Heart,
} from "lucide-react";
import {
  SidebarProvider,
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  SidebarTrigger,
  SidebarInset,
  useSidebar,
} from "@/components/ui/sidebar";
import { NavLink } from "@/components/NavLink";
import { ThemeToggle } from "@/components/ThemeToggle";
import { NotificationBell } from "@/components/NotificationBell";
import { BrandLogo } from "@/components/BrandLogo";
import { AiAssistantWidget } from "@/components/AiAssistantWidget";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface NavSection {
  label: string;
  items: Array<{ title: string; url: string; icon: any; exact?: boolean }>;
}

function AppSidebar() {
  const { state } = useSidebar();
  const { user } = useAuth();
  const collapsed = state === "collapsed";

  const hrAccess = isHrRole(user?.role);
  const hiringAccess = isHiringRole(user?.role);

  const sections: NavSection[] = [
    {
      label: "Overview",
      items: [
        ...(hiringAccess
          ? [{ title: "Dashboard", url: "/hiringWorkspace/dashboard", icon: LayoutDashboard, exact: true }]
          : []),
        ...(hrAccess ? [{ title: "HR Analytics", url: "/hrWorkspace/analytics", icon: BarChart3 }] : []),
      ],
    },
    {
      label: "My Workspace",
      items: [
        { title: "My Dashboard", url: "/employeeWorkspace/dashboard", icon: LayoutDashboard, exact: true },
        { title: "Attendance", url: "/employeeWorkspace/attendance", icon: Clock },
        { title: "Leave & PTO", url: "/employeeWorkspace/leave", icon: CalendarDays },
        { title: "Payroll", url: "/employeeWorkspace/payroll", icon: Wallet },
        { title: "Performance", url: "/employeeWorkspace/performance", icon: Target },
        { title: "Expenses", url: "/employeeWorkspace/expenses", icon: Receipt },
        { title: "Assets", url: "/employeeWorkspace/assets", icon: Laptop },
        { title: "Directory", url: "/employeeWorkspace/directory", icon: UserCheck },
        { title: "Org Chart", url: "/employeeWorkspace/org-chart", icon: Network },
        { title: "Engagement", url: "/employeeWorkspace/engagement", icon: Heart },
      ],
    },
    ...(hrAccess
      ? [
          {
            label: "People (HR)",
            items: [
              { title: "Employees", url: "/hrWorkspace/employees", icon: UserCheck },
              { title: "Org Chart", url: "/hrWorkspace/org-chart", icon: Network },
              { title: "Onboarding", url: "/hrWorkspace/onboarding", icon: ClipboardCheck },
              { title: "Performance", url: "/hrWorkspace/performance", icon: Target },
              { title: "Engagement", url: "/hrWorkspace/engagement", icon: Heart },
            ],
          },
          {
            label: "Operations (HR)",
            items: [
              { title: "Attendance", url: "/hrWorkspace/attendance", icon: Clock },
              { title: "Leave & PTO", url: "/hrWorkspace/leave", icon: CalendarDays },
              { title: "Payroll", url: "/hrWorkspace/payroll", icon: Wallet },
              { title: "Expenses", url: "/hrWorkspace/expenses", icon: Receipt },
              { title: "Assets", url: "/hrWorkspace/assets", icon: Laptop },
            ],
          },
        ]
      : []),
    ...(hiringAccess
      ? [
          {
            label: "Recruitment",
            items: [
              { title: "Jobs", url: "/jobs", icon: Briefcase },
              { title: "Applicants", url: "/hiringWorkspace/applicants", icon: Users },
              { title: "AI Screening", url: "/hiringWorkspace/screening", icon: Brain },
              { title: "Interviews", url: "/hiringWorkspace/interviews", icon: CalendarClock },
              ...(hrAccess ? [{ title: "Offers", url: "/hrWorkspace/offers", icon: FileSignature }] : []),
            ],
          },
        ]
      : [
          {
            label: "Internal Roles",
            items: [{ title: "Open Jobs", url: "/jobs", icon: Briefcase }],
          },
        ]),
    {
      label: "Company",
      items: [
        ...(hrAccess ? [{ title: "Organization", url: "/hrWorkspace/organization", icon: Building2 }] : []),
        {
          title: "Policies & News",
          url: hrAccess ? "/hrWorkspace/policies" : "/employeeWorkspace/policies",
          icon: BookOpen,
        },
        {
          title: "HR Helpdesk",
          url: hrAccess ? "/hrWorkspace/helpdesk" : "/employeeWorkspace/helpdesk",
          icon: LifeBuoy,
        },
      ],
    },
  ].filter((section) => section.items.length > 0);

  return (
    <Sidebar collapsible="icon" className="border-r border-sidebar-border">
      <SidebarContent>
        <div className="p-4 flex items-center gap-2">
          <Link href="/" className="focus:outline-none">
            <BrandLogo showText={!collapsed} size="md" />
          </Link>
        </div>

        {sections.map((section) => (
          <SidebarGroup key={section.label}>
            <SidebarGroupLabel>{section.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {section.items.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton asChild>
                      <NavLink
                        href={item.url}
                        exact={item.exact}
                        className="hover:bg-sidebar-accent/50"
                        activeClassName="bg-sidebar-accent text-sidebar-primary font-medium"
                      >
                        <item.icon className="mr-2 h-4 w-4 shrink-0" />
                        {!collapsed && <span>{item.title}</span>}
                      </NavLink>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>
    </Sidebar>
  );
}

export function DashboardLayout({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const initials = user?.name ? user.name.substring(0, 2).toUpperCase() : "HR";

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b px-4 transition-[width,height] ease-linear group-has-[[data-collapsible=icon]]/sidebar-wrapper:h-12">
          <div className="flex items-center gap-2">
            <SidebarTrigger className="-ml-1" />
          </div>
          <div className="flex items-center gap-3">
            {user?.role && (
              <Badge variant="secondary" className="hidden sm:inline-flex text-[11px] font-medium">
                {user.role}
              </Badge>
            )}
            <ThemeToggle />
            <NotificationBell />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary text-sm font-bold border border-primary/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                  {initials}
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel className="font-normal">
                  <p className="text-sm font-medium leading-none truncate">{user?.name || "Account"}</p>
                  <p className="text-xs text-muted-foreground mt-1 truncate">{user?.email}</p>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/notifications" className="cursor-pointer">
                    <Bell className="mr-2 h-4 w-4" /> Notifications
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuItem asChild>
                  <Link href="/settings" className="cursor-pointer">
                    <Settings className="mr-2 h-4 w-4" /> Settings
                  </Link>
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => logout("/")} className="cursor-pointer text-destructive">
                  <LogOut className="mr-2 h-4 w-4" /> Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>
        <main className="flex-1 overflow-y-auto p-6 md:p-8">{children}</main>
      </SidebarInset>
      <AiAssistantWidget />
    </SidebarProvider>
  );
}
