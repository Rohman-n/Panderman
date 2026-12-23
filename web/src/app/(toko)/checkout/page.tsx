import type { Metadata } from "next";
import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { PageSkeleton } from "@/components/skeletons";
import { CheckoutFlow } from "@/components/checkout-flow";
import { getAllItems, getLockedInstallDates, getPackages, getSettings } from "@/lib/data";

export const metadata: Metadata = { title: "Checkout" };

export default function CheckoutPage() {
  return <Suspense fallback={<PageSkeleton />}><Content /></Suspense>;
}

async function Content() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/masuk?next=%2Fcheckout");
  const [items, packages, settings, lockedDates] = await Promise.all([getAllItems(), getPackages(), getSettings(), getLockedInstallDates()]);
  return (
    <div className="mx-auto max-w-6xl space-y-8 px-4 py-10 sm:px-6">
      <h1 className="font-display text-5xl leading-[1.02]">Checkout</h1>
      <CheckoutFlow items={items} packages={packages} settings={settings} lockedDates={lockedDates} />
    </div>
  );
}
import Image from "next/image";
import { Logo } from "@/components/shared";
import { SIDE_PHOTO } from "@/lib/data/mock";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-[100dvh] lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="flex flex-1 items-center justify-center py-12">
          <div className="rise w-full max-w-sm">{children}</div>
        </div>
      </div>
      <div className="hidden p-3 lg:block">
        <div className="relative h-full overflow-hidden rounded-[2rem] bg-pine">
          <Image src={SIDE_PHOTO} alt="Interior tenda dengan tirai kain putih" fill sizes="50vw" className="object-cover" />
          <div className="absolute inset-0 bg-[linear-gradient(180deg,transparent_40%,oklch(0.18_0.04_168/0.88))]" />
          <div className="absolute inset-x-0 bottom-0 p-12 text-white">
            <p className="max-w-md font-display text-4xl leading-[1.1]">Satu akun untuk pesanan, nota, dan <em className="text-janur">jadwal pemasangan.</em></p>
            <p className="mt-4 text-sm text-white/70">Data akun dan alamat hanya dilihat Anda dan admin.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ShieldCheckIcon, StorefrontIcon, TruckIcon } from "@phosphor-icons/react/ssr";
import { AddToCart } from "@/components/add-to-cart";
import { StockPill } from "@/components/catalog-cards";
import { DateParam } from "@/components/date-param";
import { Bezel, ItemImage, MobileBookBar } from "@/components/shared";
import { PageSkeleton } from "@/components/skeletons";
import { getEventAvailability, getItem, getSettings } from "@/lib/data";
import { CATEGORY_LABEL, rupiah, UNIT_LABEL } from "@/lib/format";

export async function generateMetadata({ params }: PageProps<"/barang/[slug]">) {
  const item = await getItem((await params).slug);
  return { title: item?.name ?? "Barang" };
}

async function Content({ params, searchParams }: PageProps<"/barang/[slug]">) {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const item = await getItem(slug);
  if (!item) notFound();
  const mulai = typeof sp.mulai === "string" ? sp.mulai : undefined;
  const selesai = typeof sp.selesai === "string" ? sp.selesai : undefined;
  const [avail, settings] = await Promise.all([getEventAvailability(mulai, selesai), getSettings()]);
  const qty = avail?.items[item.id];
  const selfPickup = item.category === "prasmanan";

  return (
    <div className="mx-auto max-w-6xl px-4 pt-10 pb-24 sm:px-6 lg:pb-0">
      <MobileBookBar price={rupiah(item.price)} unit={UNIT_LABEL[item.unit]} />
      <nav className="mb-8 flex items-center gap-2 text-sm text-muted-foreground">
        <Link href="/katalog" className="hover:text-foreground">Katalog</Link>
        <span aria-hidden>/</span>
        <Link href={`/katalog?kategori=${item.category}`} className="hover:text-foreground">{CATEGORY_LABEL[item.category]}</Link>
      </nav>

      <div className="grid gap-10 lg:grid-cols-[1.1fr_1fr] lg:gap-14">
        <ItemImage category={item.category} image={item.image} alt={item.name} priority sizes="(min-width:1024px) 55vw, 100vw" className="aspect-[4/5] rounded-[2rem] lg:sticky lg:top-24 lg:self-start" />

        <div className="space-y-8">
          <div className="space-y-4">
            <h1 className="font-display text-5xl leading-[1.02] sm:text-6xl">{item.name}</h1>
            <p className="max-w-[52ch] text-lg text-muted-foreground">{item.description}</p>
            <p className="text-2xl font-medium tabular">
              {rupiah(item.price)} <span className="text-base font-normal text-muted-foreground">/ {UNIT_LABEL[item.unit]} per acara</span>
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-6 border-y border-foreground/10 py-5 text-sm">
            <div><dt className="text-muted-foreground">Ukuran / kapasitas</dt><dd className="mt-1 font-medium">{item.spec}</dd></div>
            <div><dt className="text-muted-foreground">Dihitung per</dt><dd className="mt-1 font-medium">{UNIT_LABEL[item.unit]}</dd></div>
          </dl>

          <Bezel className="scroll-mt-24" innerClassName="space-y-4 p-5 sm:p-6" id="pesan">
            <div className="flex items-center justify-between">
              <p className="font-display text-2xl">Cek tanggal acara</p>
              <StockPill qty={qty} />
            </div>
            <Suspense><DateParam /></Suspense>
            <AddToCart kind="item" id={item.id} name={item.name} max={qty} />
          </Bezel>

          <ul className="space-y-4 text-sm">
            <li className="flex gap-3">
              {selfPickup ? <StorefrontIcon size={20} className="shrink-0 text-primary" /> : <TruckIcon size={20} className="shrink-0 text-primary" />}
              <span>{selfPickup ? <>Bisa <b className="font-medium">diantar</b> atau <b className="font-medium">diambil sendiri</b> di {settings.pickupAddress}.</> : <>Diantar dan dipasang tim kami. Ongkir sesuai zona, mulai {rupiah(settings.zones[0].fee)}.</>}</span>
            </li>
            <li className="flex gap-3"><ShieldCheckIcon size={20} className="shrink-0 text-primary" /><span>DP menjadi bagian pembayaran sewa sekaligus jaminan pesanan. Denda kerusakan atau kehilangan dihitung sesuai harga barang.</span></li>
          </ul>
        </div>
      </div>
    </div>
  );
}

export default function BarangPage(props: PageProps<"/barang/[slug]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Content {...props} />
    </Suspense>
  );
}
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowLeftIcon as ArrowLeft, FileTextIcon as FileText, MapPinIcon as MapPin, PhoneIcon as Phone } from "@phosphor-icons/react/ssr";
import { CashPayment, PaymentReview, ReturnForm, ScheduleReview, StatusSelect } from "@/components/admin-order-actions";
import { Card, CostBreakdown, ScheduleList } from "@/components/order-parts";
import { StatusBadge } from "@/components/shared";
import { buttonVariants } from "@/components/ui/button";
import { itemQuantities } from "@/lib/booking";
import { getAllItems, getLockedInstallDates, getOrder, getPackages, getSettings } from "@/lib/data";
import { rupiah, tanggal } from "@/lib/format";
import { orderSummary } from "@/lib/order-utils";
import { cn } from "@/lib/utils";

export const metadata = { title: "Detail pesanan" };

async function Content({ params }: PageProps<"/admin/pesanan/[id]">) {
  const { id } = await params;
  const [order, items, packages, settings, locked] = await Promise.all([getOrder(id), getAllItems(), getPackages(), getSettings(), getLockedInstallDates()]);
  if (!order) notFound();
  const s = orderSummary(order, items, packages, settings);
  const returnLines = [...itemQuantities(order.lines, packages)].map(([itemId, qty]) => {
    const i = items.find((x) => x.id === itemId)!;
    return { itemId, qty, name: i.name, replacementPrice: i.replacementPrice };
  });
  const canReturn = ["dp_terverifikasi", "lunas"].includes(order.status);

  return (
    <>
      <Link href="/admin/pesanan" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" /> Pesanan</Link>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-3"><h1 className="font-display text-4xl leading-[1.05]">{order.code}</h1><StatusBadge status={order.status} /></div>
          <p className="text-sm text-muted-foreground">Masuk {tanggal(order.createdAt.slice(0, 10))} · {order.scheme === "dp" ? `DP ${settings.dpPercent}%` : "Lunas"} · {order.method}</p>
        </div>
        {s.paid > 0 && <Link href={`/nota/${order.id}`} target="_blank" className={cn(buttonVariants({ variant: "outline" }))}><FileText /> Nota</Link>}
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          {order.status === "menunggu_jadwal" && order.installDate && (
            <Card title="Tinjau jadwal pemasangan">
              {order.proposal?.status === "menunggu" ? (
                <p className="text-sm text-muted-foreground">Menunggu tanggapan penyewa atas usulan {tanggal(order.proposal.installDate)} (+{order.proposal.extraDays} hari).</p>
              ) : (
                <ScheduleReview orderId={order.id} installDate={order.installDate} lockedDates={locked} extraDayRate={settings.extraDayRate} />
              )}
            </Card>
          )}

          {s.pendingPayment && <Card title="Verifikasi pembayaran"><PaymentReview payment={s.pendingPayment} /></Card>}

          {canReturn && <Card title="Pengembalian barang"><ReturnForm orderId={order.id} lines={returnLines} /></Card>}

          <Card title="Rincian biaya"><CostBreakdown s={s} /></Card>

          <Card title="Riwayat pembayaran">
            {order.payments.length === 0 ? <p className="text-sm text-muted-foreground">Belum ada pembayaran.</p> : (
              <ul className="divide-y text-sm">
                {order.payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between py-2.5">
                    <span>{p.type.toUpperCase()} · {p.method} <span className="text-muted-foreground">· {tanggal(p.createdAt.slice(0, 10))}</span></span>
                    <span className="flex items-center gap-3"><span className="tabular">{rupiah(p.amount)}</span><span className={cn("text-xs", p.status === "terverifikasi" ? "text-emerald-700 dark:text-emerald-400" : p.status === "ditolak" ? "text-red-700 dark:text-red-400" : "text-violet-700 dark:text-violet-300")}>{p.status}</span></span>
                  </li>
                ))}
              </ul>
            )}
            {s.outstanding > 0 && order.status !== "menunggu_jadwal" && order.method === "tunai" && (
              <div className="mt-4 space-y-2 border-t pt-4"><p className="text-sm text-muted-foreground">Terima pembayaran tunai</p><CashPayment orderId={order.id} outstanding={s.outstanding} /></div>
            )}
          </Card>
        </div>

        <div className="space-y-6 lg:sticky lg:top-8 lg:self-start">
          <Card title="Status"><StatusSelect orderId={order.id} status={order.status} /></Card>
          <Card title="Penyewa">
            <div className="space-y-3 text-sm">
              <p className="font-medium">{order.customer.name}</p>
              <a href={`https://wa.me/62${order.customer.phone.slice(1)}`} target="_blank" rel="noreferrer" className="flex items-center gap-2 text-primary hover:underline"><Phone className="size-4" />{order.customer.phone}</a>
              {order.address && <p className="flex gap-2"><MapPin className="size-4 shrink-0 text-muted-foreground" /><span>{order.address.text}{order.address.note && <span className="block text-muted-foreground">{order.address.note}</span>}<span className="block text-muted-foreground">{s.zone?.name}</span></span></p>}
            </div>
          </Card>
          <Card title="Jadwal"><ScheduleList order={order} /></Card>
          {order.penalty && <Card title="Denda"><p className="text-sm">{order.penalty.note}: <b className="tabular">{rupiah(order.penalty.amount)}</b></p></Card>}
        </div>
      </div>
    </>
  );
}

export default function Page(props: PageProps<"/admin/pesanan/[id]">) {
  return <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" />}><Content {...props} /></Suspense>;
}
