-- Titik gudang sementara (tengah Desa Oro-Oro Ombo) yang mungkin ikut tersimpan lewat form Tarif & ketentuan
-- diganti titik gudang asli. Titik yang sudah diubah admin tidak disentuh.
UPDATE "Settings"
SET "storeLat" = -7.891935, "storeLng" = 112.543476
WHERE abs("storeLat" - (-7.8940468)) < 0.0000005 AND abs("storeLng" - 112.5291987) < 0.0000005;
