import type { Metadata } from "next";
import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { PageSkeleton } from "@/components/skeletons";
import { CheckoutFlow } from "@/components/checkout-flow";
import { getCatalogItems, getLockedInstallDates, getPackages, getSettings } from "@/lib/data";

export const metadata: Metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return <Suspense fallback={<PageSkeleton />}><Content /></Suspense>;
}

async function Content() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/masuk?next=%2Fcheckout");
  const [items, packages, settings, lockedDates] = await Promise.all([getCatalogItems(), getPackages(), getSettings(), getLockedInstallDates()]);
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <h1 className="font-display text-5xl leading-[1.02]">Checkout</h1>
      <CheckoutFlow items={items} packages={packages} settings={settings} lockedDates={lockedDates} />
    </div>
  );
}
