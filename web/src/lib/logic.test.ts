// Jalankan: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { availableQty, lockedInstallDates, requiresDelivery } from "./booking.ts";
import { orders, packages, items, settings } from "./data/mock.ts";
import { calculateOrderPrice, calculatePenalty, calculatePrice } from "./pricing.ts";
import { countDays } from "./dates.ts";
import { distanceKm, zoneForDistance } from "./distance.ts";
import { createTextPdf } from "./pdf-document.ts";
import { addressParts, decodePlusCode, findMapsUrl, findPlusCode, followMapsLink, parseCoordinates, parseMapsUrl } from "./geo-parse.ts";
import type { GeoPoint } from "./types.ts";

test("hitung biaya: subtotal + ongkir zona + tambahan hari, DP 50%", () => {
  const p = calculatePrice(
    { lines: [{ price: 650000, qty: 2 }, { price: 3500, qty: 80 }], needsDelivery: true, zoneId: "z2", extraDays: 1 },
    settings,
  );
  assert.deepEqual(p, { days: 1, subtotal: 1580000, deliveryFee: 750000, extraDaysFee: 250000, total: 2580000, dp: 1290000, remaining: 1290000 });
});

test("sewa tanggal 1-3 dihitung 3 hari, ongkir tetap sekali", () => {
  assert.equal(countDays("2027-01-01", "2027-01-03"), 3);
  assert.equal(countDays("2027-01-31", "2027-02-01"), 2);
  assert.equal(countDays("2027-01-01"), 1);
  const p = calculatePrice({ lines: [{ price: 5000, qty: 50 }], needsDelivery: true, zoneId: "z1", days: 3, extraDays: 0 }, settings);
  assert.equal(p.subtotal, 750000);
  assert.equal(p.total, 750000 + p.deliveryFee);
});

test("pesanan lama tanpa jumlah hari tetap dihitung 1 hari", () => {
  const input = { lines: [{ price: 5000, qty: 50 }], needsDelivery: false, extraDays: 0 };
  assert.equal(calculateOrderPrice(input, settings, {}).subtotal, 250000);
  assert.equal(calculateOrderPrice(input, settings, { rentalDays: 3 }).subtotal, 750000);
});

test("zona ongkir dipilih dari jarak, di luar radius terjauh ditolak", () => {
  const malang = { lat: -7.9826, lng: 112.6308 }; // alun-alun Malang
  const km = distanceKm(settings.storeLocation, malang);
  assert.ok(km > 13 && km < 15, String(km));
  assert.equal(distanceKm(malang, malang), 0);
  assert.equal(zoneForDistance(settings.zones, 0)?.id, "z1");
  assert.equal(zoneForDistance(settings.zones, 5)?.id, "z1");
  assert.equal(zoneForDistance(settings.zones, 5.1)?.id, "z2");
  assert.equal(zoneForDistance([...settings.zones].reverse(), 20)?.id, "z3");
  assert.equal(zoneForDistance(settings.zones, 30.1), undefined);
});

test("ambil sendiri: tanpa ongkir; DP ganjil dibulatkan ke atas, total tetap pas", () => {
  const p = calculatePrice({ lines: [{ price: 35001, qty: 1 }], needsDelivery: false, zoneId: "z1", extraDays: 0 }, settings);
  assert.equal(p.deliveryFee, 0);
  assert.equal(p.dp + p.remaining, p.total);
});

test("denda = harga asli × jumlah rusak", () => {
  assert.equal(calculatePenalty([{ replacementPrice: 85000, damagedQty: 3 }]), 255000);
});

test("nota memakai snapshot tarif saat pesanan, bukan tarif toko terbaru", () => {
  const currentSettings = {
    ...settings,
    dpPercent: 20,
    extraDayRate: 900000,
    zones: settings.zones.map((zone) => ({ ...zone, fee: 800000 })),
  };
  const p = calculateOrderPrice(
    { lines: [{ price: 100000, qty: 2 }], needsDelivery: true, zoneId: "z1", extraDays: 2 },
    currentSettings,
    { deliveryFeeAtOrder: 250000, extraDayRateAtOrder: 50000, dpPercentAtOrder: 50 },
  );
  assert.deepEqual(p, { days: 1, subtotal: 200000, deliveryFee: 250000, extraDaysFee: 100000, total: 550000, dp: 275000, remaining: 275000 });
});

test("stok berkurang selama rentang pasang–bongkar, termasuk isi paket", () => {
  const roder = { ...items.find((i) => i.id === "i2")!, stock: 2 }; // dipakai o1 (paket resepsi) + o4
  assert.equal(availableQty(roder, "2026-11-25", "2026-11-25", orders, packages), 1); // hanya o4
  assert.equal(availableQty(roder, "2026-11-18", "2026-11-25", orders, packages), 1);
  assert.equal(availableQty(roder, "2026-11-22", "2026-11-24", orders, packages), 1); // o1 bongkar 22, o4 pasang 24: tidak pernah di hari yang sama
  assert.equal(availableQty(roder, "2026-11-23", "2026-11-23", orders, packages), 2); // jeda kosong di antaranya
  assert.equal(availableQty(roder, "2026-12-10", "2026-12-10", orders, packages), 2);
});

test("tanggal pasang terkunci tidak termasuk pesanan batal/selesai", () => {
  const locked = lockedInstallDates(orders);
  assert.ok(locked.includes("2026-11-18"));
  assert.ok(!locked.includes("2026-10-11"));
});

test("buat PDF nota dengan beberapa halaman dan tabel xref valid", () => {
  const pdf = new TextDecoder().decode(createTextPdf(["NOTA PANDERMAN", ...Array.from({ length: 50 }, (_, i) => `Rincian ${i + 1}`)]));
  assert.ok(pdf.startsWith("%PDF-1.4\n"));
  assert.match(pdf, /\/Count 2/);
  assert.match(pdf, /xref\n0 \d+\n/);
  assert.match(pdf, /%%EOF$/);
});

const close = (a: GeoPoint | undefined, lat: number, lng: number, tol = 0.0002) =>
  assert.ok(a && Math.abs(a.lat - lat) < tol && Math.abs(a.lng - lng) < tol, JSON.stringify(a));

test("koordinat yang disalin dari Google Maps dibaca persis", () => {
  close(parseCoordinates("-7.894046, 112.529198"), -7.894046, 112.529198);
  close(parseCoordinates(`7°53'38.6"S 112°31'45.1"E`), -7.894056, 112.529194);
  assert.equal(parseCoordinates("Jl. Gondorejo No. 1443, Batu 65316"), undefined);
});

test("Plus Code penuh dan pendek", () => {
  // Contoh resmi Open Location Code: 8FVC9G8F+6X = 47.365590, 8.524997
  close(decodePlusCode("8FVC9G8F+6X"), 47.3655625, 8.5249375);
  close(decodePlusCode("9G8F+6X", { lat: 47.4, lng: 8.6 }), 47.3655625, 8.5249375);
  close(decodePlusCode("9G8F+6X", { lat: 46.95, lng: 9.01 }), 47.3655625, 8.5249375);
  assert.deepEqual(findPlusCode("9G8F+6X Oro-Oro Ombo, Kota Batu"), { code: "9G8F+6X", short: true, rest: "Oro-Oro Ombo, Kota Batu" });
  assert.equal(findPlusCode("Jl. Gondorejo No. 1443"), undefined);
});

test("link Google Maps: titik tempat didahulukan dari tengah layar", () => {
  const parse = (u: string) => parseMapsUrl(new URL(u));
  const place = parse("https://www.google.com/maps/place/Balai+Desa/@-7.8,112.5,17z/data=!3m1!4b1!4m6!3m5!1s0x2e:0x1!8m2!3d-7.894046!4d112.529198!16s");
  close(place.point, -7.894046, 112.529198);
  assert.equal(place.address, "Balai Desa");
  close(parse("https://www.google.com/maps/search/-7.894046,+112.529198?entry=tts").point, -7.894046, 112.529198);
  close(parse("https://maps.google.com/?q=-7.894046,112.529198").point, -7.894046, 112.529198);
  const view = parse("https://www.google.com/maps/@-7.894046,112.529198,15z");
  assert.equal(view.point, undefined);
  close(view.view, -7.894046, 112.529198);
  assert.equal(parse("https://maps.google.com?q=Jl.+Gondorejo,+Batu&ftid=0x2e:0x1").address, "Jl. Gondorejo, Batu");
});

test("hanya host Google Maps yang boleh dibuka server", () => {
  assert.equal(findMapsUrl("Rumah\nhttps://maps.app.goo.gl/AbC123?g_st=aw")?.hostname, "maps.app.goo.gl");
  for (const bad of ["https://evil.com/maps", "https://google.com.evil.com/maps", "https://www.google.com/url?q=http://x", "https://a@www.google.com/maps", "http://169.254.169.254/maps", "https://www.google.com:8443/maps"])
    assert.equal(findMapsUrl(bad), undefined, bad);
});

test("alamat gaya Google Maps dirapikan untuk OpenStreetMap", () => {
  assert.deepEqual(addressParts("Jl. Gondorejo No.1443, RT.01/RW.02, Oro-Oro Ombo, Kec. Batu, Kota Batu, Jawa Timur 65316, Indonesia"),
    ["Jalan Gondorejo 1443", "Oro-Oro Ombo", "Batu", "Kota Batu", "Jawa Timur"]);
  assert.deepEqual(addressParts("Balai Desa Oro-Oro Ombo, Desa Oro-Oro Ombo"), ["Balai Desa Oro-Oro Ombo", "Oro-Oro Ombo"]);
});

test("link pendek diikuti sampai ketemu titik, tapi tidak keluar dari Google Maps", async (t) => {
  const opened: string[] = [];
  const replies: Record<string, Response> = {
    "https://maps.app.goo.gl/pin": new Response(null, { status: 302, headers: { location: "https://www.google.com/maps/place/X/@-7.8,112.5,17z/data=!3d-7.894046!4d112.529198" } }),
    "https://maps.app.goo.gl/jahat": new Response(null, { status: 302, headers: { location: "http://169.254.169.254/latest" } }),
    "https://maps.app.goo.gl/hp": new Response(null, { status: 302, headers: { location: "https://www.google.com/maps/place/Balai+Desa/data=!4m2!3m1!1s0x2e:0x1" } }),
    "https://www.google.com/maps/place/Balai+Desa/data=!4m2!3m1!1s0x2e:0x1": new Response('<meta content="https://maps.google.com/maps/api/staticmap?center=-7.894046%2C112.529198&amp;zoom=16">'),
  };
  t.mock.method(globalThis, "fetch", async (u: URL) => { opened.push(u.href); return replies[u.href]; });
  close((await followMapsLink(new URL("https://maps.app.goo.gl/pin")))?.point, -7.894046, 112.529198);
  assert.equal(await followMapsLink(new URL("https://maps.app.goo.gl/jahat")), null);
  const hp = await followMapsLink(new URL("https://maps.app.goo.gl/hp"));
  assert.equal(hp?.point, undefined);
  assert.equal(hp?.address, "Balai Desa");
  close(hp?.view, -7.894046, 112.529198);
  assert.ok(opened.every((u) => !u.includes("169.254")));
});

test("ambil sendiri tidak butuh alamat, kecuali ada tenda yang harus dipasang", () => {
  assert.equal(requiresDelivery(false, "ambil"), false);
  assert.equal(requiresDelivery(false, "antar"), true);
  assert.equal(requiresDelivery(false), true);
  assert.equal(requiresDelivery(true, "ambil"), true);
});
