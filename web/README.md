# Web Panderman

Aplikasi Next.js App Router untuk layanan sewa tenda dan perlengkapan acara. Backend menggunakan PostgreSQL melalui Prisma; autentikasi menggunakan Better Auth.

## Perintah

Jalankan dari direktori `web`:

```bash
npm install
npx prisma migrate dev
npx prisma generate
npx tsx prisma/seed.ts   # data awal; hanya menambah yang belum ada, tidak menimpa perubahan admin
npm run dev
```

Buka http://localhost:3000. Untuk tes logika lokal: `npm test`.

## Konfigurasi

Buat `.env` lokal. Isi `DATABASE_URL`, `BETTER_AUTH_SECRET` (acak dan minimal 32 karakter), `BETTER_AUTH_URL=http://localhost:3000`, `RESEND_API_KEY`, dan `EMAIL_FROM`. Email OTP/reset memerlukan konfigurasi Resend yang valid. Jangan commit `.env` atau secret.

- **Tanpa Resend (development):** kalau `RESEND_API_KEY` kosong, kode OTP, link reset, dan nota dicetak di terminal `npm run dev` (baris `[email dev]`).
- **Akun admin:** isi `ADMIN_EMAIL` dan `ADMIN_PASSWORD` (minimal 8 karakter, opsional `ADMIN_NAME`) lalu jalankan seed. Admin masuk dari halaman `/masuk` yang sama dengan pelanggan dan diminta OTP email di setiap login, jadi `ADMIN_EMAIL` harus alamat yang inbox-nya bisa dibuka. Pelanggan mengisi OTP sekali saat daftar, sesudah itu cukup password.
- **Sesi login:** berakhir setelah 30 menit tanpa aktivitas (NFR-04).
- **Cron:** isi `CRON_SECRET`. `/api/cron/expire-unpaid-orders` (harian) membatalkan pesanan transfer yang lewat batas bayar (juga dicek setiap ada cek stok, checkout, dan unggah bukti; pesanan tunai dikecualikan), `/api/cron/payment-reminders` (harian) mengirim pengingat pelunasan H-3. Keduanya terjadwal di `vercel.json`.
- **Harga sewa:** dihitung per hari acara (harga × jumlah × hari). Jumlah hari disimpan di pesanan (`rentalDays`); pesanan lama tetap 1 hari.
- **Ongkir:** zona dipilih otomatis dari jarak garis lurus titik gudang ke titik acara (`src/lib/distance.ts`). Titik gudang dan radius zona diatur di Admin → Tarif. Peta dan pencarian alamat memakai OpenStreetMap/Nominatim langsung dari browser, tanpa API key.

## Struktur penting

- `src/app/actions.ts`: aksi backend dan validasi server.
- `src/lib/data/`: query dan transformasi data Prisma.
- `src/lib/auth.ts`: konfigurasi Better Auth.
- `prisma/schema.prisma`, `prisma/migrations/`: skema dan migrasi database.
- `prisma/seed.ts`: data awal katalog/paket/zona.

Upload lokal tersimpan sesuai kebijakan aplikasi; file identitas dan bukti pembayaran bersifat privat. Sebelum push, periksa `git status` dan pastikan file rahasia atau data pengguna tidak ikut.
