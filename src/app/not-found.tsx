import Link from "next/link";
import { Button } from "@/components/ui/button";
import { BrandLogo } from "@/components/BrandLogo";

export default function NotFound() {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-background px-4 text-center">
      <div className="mb-8">
        <BrandLogo size="lg" />
      </div>
      <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
        404 — Page Not Found
      </p>
      <h1 className="font-heading text-3xl font-bold text-foreground mt-2">
        This page doesn&apos;t exist
      </h1>
      <p className="text-sm text-muted-foreground mt-2 max-w-md">
        The route you tried to open may have moved or you may need to sign in to access this workspace.
      </p>
      <div className="flex items-center gap-3 mt-6">
        <Button asChild>
          <Link href="/dashboard">Go to Dashboard</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href="/">Back Home</Link>
        </Button>
      </div>
    </div>
  );
}
