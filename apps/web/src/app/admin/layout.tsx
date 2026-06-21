import type { ReactNode } from "react";
import { requireAdminPage } from "@/lib/supabase/admin-auth";

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // Side-vakt (lag 1): ikke-admin sendes til innlogging før noen admin-side rendres.
  // Server Actions har egen vakt (assertAdminAction) siden de er selvstendige POST-endepunkter.
  await requireAdminPage();
  return <div className="emd-admin-shell">{children}</div>;
}
