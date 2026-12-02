import { Suspense } from "react";
import { PayrollWorkspace } from "@/components/workspace/PayrollWorkspace";

export default function MyPayrollPage() {
  return (
    <Suspense>
      <PayrollWorkspace scope="self" />
    </Suspense>
  );
}
