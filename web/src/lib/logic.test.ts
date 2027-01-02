// Jalankan: npm test
import assert from "node:assert/strict";
import { test } from "node:test";
import { availableQty, lockedInstallDates } from "./booking.ts";
import { orders, packages, items, settings } from "./data/mock.ts";
import { calculateOrderPrice, calculatePenalty, calculatePrice } from "./pricing.ts";
import { countDays } from "./dates.ts";
import { distanceKm, zoneForDistance } from "./distance.ts";
import { createTextPdf } from "./pdf-document.ts";
import { findAddress, parseAddress } from "./geocode.ts";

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
  assert.ok(km > 14 && km < 16, String(km));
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

test("alamat lengkap dipecah jadi jalan dan wilayah tanpa nomor, RT/RW, kode pos", () => {
  assert.deepEqual(parseAddress("Jl. Apel No.26, Oro-Oro Ombo, Kec. Batu, Kota Batu, Jawa Timur 65316"), { main: "Jalan Apel", area: ["Oro-Oro Ombo", "Batu"] });
  assert.deepEqual(parseAddress("Rumah Pak Budi, Jln Gondorejo Gg. 2 No 28B RT 03/RW 01\nDesa Oro-Oro Ombo, Kota Batu"), { main: "Jalan Gondorejo", area: ["Oro-Oro Ombo", "Batu"] });
  assert.deepEqual(parseAddress("jalan sareh"), { main: "jalan sareh", area: [] });
});

test("cari alamat: jalan yang tidak ada di peta tidak jatuh ke pusat kota", async () => {
  const near = settings.storeLocation;
  const full = "Jl. Apel No.26, Oro-Oro Ombo, Kec. Batu, Kota Batu, Jawa Timur 65316";
  const city = { display_name: "Batu, Jawa Timur, Indonesia", lat: "-7.87", lon: "112.52", category: "boundary" };
  const village = { display_name: "Oro-Oro Ombo, Batu, Jawa Timur, Indonesia", lat: "-7.895", lon: "112.53", category: "boundary" };
  const road = { display_name: "Jalan Apel, Oro-Oro Ombo, Batu, Jawa Timur, 65316, Indonesia", lat: "-7.896", lon: "112.531", category: "highway" };
  const elsewhere = { ...road, display_name: "Jalan Apel, Sisir, Batu, Jawa Timur, Indonesia" };
  const far = { ...road, display_name: "Jalan Apel, Sukun, Malang, Jawa Timur, Indonesia" };

  assert.equal((await findAddress(full, near, async () => [city])).kind, "wilayah");
  const found = await findAddress(full, near, async (q) => (q === "Jalan Apel" ? [far, elsewhere, road] : [city]));
  assert.deepEqual(found, { kind: "tepat", places: [{ label: road.display_name, lat: -7.896, lng: 112.531 }] });
  const choice = await findAddress(full, near, async () => [far, elsewhere]);
  assert.ok(choice.kind === "pilihan" && choice.places.length === 1);
  const region = await findAddress(full, near, async (q) => (q.startsWith("Oro-Oro Ombo") ? [village] : []));
  assert.ok(region.kind === "wilayah" && region.area.label.startsWith("Oro-Oro Ombo"));
  assert.equal((await findAddress("jalan apel batu", near, async () => [road])).kind, "tepat");
  assert.equal((await findAddress(full, near, async () => [])).kind, "kosong");
});
