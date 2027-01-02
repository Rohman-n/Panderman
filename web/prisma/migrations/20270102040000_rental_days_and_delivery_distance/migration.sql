-- Harga sewa dihitung per hari acara. Pesanan lama tetap 1 supaya totalnya tidak berubah.
ALTER TABLE "Order" ADD COLUMN "rentalDays" INTEGER NOT NULL DEFAULT 1;

-- Titik lokasi acara dan jaraknya dari gudang (dasar zona ongkir otomatis).
ALTER TABLE "Order" ADD COLUMN "deliveryLat" DOUBLE PRECISION;
ALTER TABLE "Order" ADD COLUMN "deliveryLng" DOUBLE PRECISION;
ALTER TABLE "Order" ADD COLUMN "deliveryDistanceKm" DOUBLE PRECISION;

-- Titik gudang, bisa diubah admin.
ALTER TABLE "Settings" ADD COLUMN "storeLat" DOUBLE PRECISION;
ALTER TABLE "Settings" ADD COLUMN "storeLng" DOUBLE PRECISION;
