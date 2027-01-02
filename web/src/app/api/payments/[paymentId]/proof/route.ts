import { headers } from "next/headers";
import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { readPaymentProof } from "@/lib/storage";

export async function GET(_request: Request, { params }: RouteContext<"/api/payments/[paymentId]/proof">) {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return new NextResponse("Tidak diizinkan.", { status: 403 });

  const { paymentId } = await params;
  const payment = await prisma.payment.findFirst({
    // NFR-06: hanya pemilik pesanan dan admin.
    where: { id: paymentId, ...(session.user.role === "admin" ? {} : { order: { userId: session.user.id } }) },
    select: { proofUrl: true },
  });
  if (!payment?.proofUrl) return new NextResponse("Bukti pembayaran tidak ditemukan.", { status: 404 });

  try {
    const file = await readPaymentProof(payment.proofUrl);
    const type = payment.proofUrl.endsWith(".pdf") ? "application/pdf" : payment.proofUrl.endsWith(".png") ? "image/png" : "image/jpeg";
    return new NextResponse(file, {
      headers: {
        "Content-Type": type,
        "Content-Disposition": `inline; filename="${payment.proofUrl.split("/").at(-1)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new NextResponse("Bukti pembayaran tidak tersedia.", { status: 404 });
  }
}
