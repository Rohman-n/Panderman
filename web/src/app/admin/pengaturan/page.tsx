import { SettingsForm } from "@/components/admin-forms";
import { PageHeader } from "@/components/shared";
import { getSettings } from "@/lib/data";
import { requireAdmin } from "@/lib/require-admin";
import { Suspense } from "react";

export const metadata = { title: "Tarif & ketentuan" };

export default function PengaturanPage() {
  return (
    <>
      <PageHeader title="Tarif & ketentuan" description="Semua nilai bisnis bisa diubah di sini tanpa mengubah kode." />
      <Suspense fallback={<div className="min-h-72 animate-pulse rounded-2xl bg-muted/30" />}>
        <SettingsContent />
      </Suspense>
    </>
  );
}

async function SettingsContent() {
  await requireAdmin();
  const settings = await getSettings();
  return <SettingsForm settings={settings} />;
}
