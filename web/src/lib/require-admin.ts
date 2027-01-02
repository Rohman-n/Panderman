import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/lib/auth";

/**
 * Wajib dipanggil di setiap halaman admin sebelum mengambil data. Pemeriksaan di layout saja tidak cukup:
 * layout dan halaman dirender bersamaan, jadi data halaman tetap terkirim ke browser walau layout mengalihkan.
 */
export const requireAdmin = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) redirect("/masuk?next=%2Fadmin");
  if (session.user.role !== "admin") redirect("/");
  return session;
});
