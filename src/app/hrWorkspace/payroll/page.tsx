import { Suspense } from "react";
import { PayrollWorkspace } from "@/components/workspace/PayrollWorkspace";

export default function HrPayrollPage() {
  return (
    <Suspense>
      <PayrollWorkspace scope="org" />
    </Suspense>
  );
}
