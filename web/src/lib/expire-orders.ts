import "server-only";
import { prisma } from "@/lib/prisma";
import { sendOrderNotification } from "@/lib/email";

/**
 * FR-27: batalkan pesanan transfer yang lewat batas bayar, sehingga stok dan tanggal pasangnya lepas.
 * Pesanan tunai dikecualikan karena memang dibayar saat pemasangan/pengambilan (FR-25).
 * Dipanggil cron harian dan juga sebelum cek stok/checkout, jadi batas 24 jam tidak menunggu cron.
 */
export async function expireUnpaidOrders() {
  const overdue = {
    status: "menunggu_pembayaran" as const,
    method: "transfer" as const,
    paymentDueAt: { lte: new Date() },
    payments: { none: { status: "terverifikasi" as const } },
  };
  const expired = await prisma.order.findMany({ where: overdue, select: { id: true, code: true, customerEmail: true } });
  let cancelled = 0;
  for (const order of expired) {
    const result = await prisma.order.updateMany({ where: { id: order.id, ...overdue }, data: { status: "dibatalkan" } });
    if (!result.count) continue;
    cancelled += 1;
    await sendOrderNotification(order.customerEmail, order.code, "Pesanan dibatalkan otomatis", "Batas waktu pembayaran telah berakhir. Hubungi admin jika Anda masih ingin menyewa.");
  }
  return cancelled;
}
