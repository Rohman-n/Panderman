import { NextResponse } from "next/server";
import { expireUnpaidOrders } from "@/lib/expire-orders";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET belum dikonfigurasi." }, { status: 503 });
  if (request.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Tidak diizinkan." }, { status: 401 });
  return NextResponse.json({ cancelled: await expireUnpaidOrders() });
}
