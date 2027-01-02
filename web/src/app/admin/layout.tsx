import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminTopbar } from "@/components/admin-nav";
import { getOrders } from "@/lib/data";
import { requireAdmin } from "@/lib/require-admin";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin" } };

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="min-h-[60vh] animate-pulse bg-muted/30" />}><AuthenticatedAdminLayout>{children}</AuthenticatedAdminLayout></Suspense>;
}

async function AuthenticatedAdminLayout({ children }: { children: React.ReactNode }) {
  const session = await requireAdmin();

  const orders = await getOrders();
  const badge = orders.filter((o) => o.status === "menunggu_jadwal" || o.status === "menunggu_verifikasi").length;
  return (
    <div className="min-h-[100dvh]">
      <AdminTopbar badge={badge} user={{ name: session.user.name, email: session.user.email }} />
      <main className="mx-auto max-w-6xl space-y-8 px-4 pt-10 pb-20 sm:px-6">
        {children}
      </main>
    </div>
  );
}
