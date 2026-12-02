# SiPrak

SiPrak (Sistem Informasi Praktikum) adalah aplikasi Android untuk mengelola praktikum di laboratorium: presensi berbasis lokasi dan QR, pengajuan izin dengan bantuan AI, manajemen laboratorium, dan denda keterlambatan yang dibayar lewat Midtrans Sandbox. Aplikasi ini dibuat untuk tugas besar mata kuliah Pengembangan Platform Khusus (PPK), Kelompok 4 kelas D, Gasal 2026/2027.

## Peran pengguna

| Peran | Yang bisa dilakukan |
| --- | --- |
| Praktikan | Melihat jadwal, presensi (GPS + QR), mengajukan izin, melihat dan membayar tagihan denda, membaca riwayat notifikasi |
| Asprak (asisten praktikum) | Membuat dan membuka sesi pada jam jadwalnya, menampilkan QR presensi, mengoreksi kehadiran, memutuskan izin |
| Aslab (asisten laboratorium) | Dashboard harian, mingguan, dan bulanan; mengelola ruangan, kelas, dan anggota; bulk insert; memindahkan praktikan atau asprak; mengatur toleransi keterlambatan dan nominal denda |

## Teknologi

- Expo SDK 58, React Native 0.88, React 19, TypeScript, Expo Router
- Firebase Authentication dan Cloud Firestore (data real-time lewat `onSnapshot`, akses dijaga `firestore.rules`)
- `expo-location` dan `react-native-maps` untuk radius presensi dan peta lab, `expo-camera` untuk scan QR
- `expo-notifications` dengan Expo Push Service (FCM) untuk push notification
- API AI pengajar untuk kategori alasan izin, ditambah model sentimen lokal
- Backend Node.js serverless di Vercel (folder `backend/`) untuk Midtrans dan validasi bentrok jadwal

## Struktur folder

```
src/app/            layar, satu file = satu rute (Expo Router)
src/features/       logika per fitur: services, hooks, components
src/components/     komponen UI bersama (picker, dropdown, modal, ikon)
src/context/        status login dan role pengguna
src/lib/            inisialisasi Firebase dan shim react-native (batas font, Alert bergaya SiPrak)
backend/            API Vercel: pembayaran, webhook Midtrans, validasi jadwal
firestore.rules     aturan keamanan Firestore
scripts/            skrip migrasi dan seed data
```

## Menjalankan aplikasi

Butuh Node.js 20 atau lebih baru dan Android SDK (untuk emulator atau build lokal).

1. Pasang dependensi:

   ```bash
   npm install
   ```

2. Buat file `.env` di root berisi variabel berikut. Nilainya minta ke anggota tim; file ini tidak di-commit.

   ```
   EXPO_PUBLIC_FIREBASE_API_KEY=
   EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=
   EXPO_PUBLIC_FIREBASE_PROJECT_ID=
   EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=
   EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
   EXPO_PUBLIC_FIREBASE_APP_ID=
   EXPO_PUBLIC_AI_BASE_URL=
   EXPO_PUBLIC_AI_API_KEY=
   EXPO_PUBLIC_AI_MODEL=
   EXPO_PUBLIC_PAYMENT_API_URL=https://siprak-payment.vercel.app
   GOOGLE_MAPS_API_KEY=
   ```

   `EXPO_PUBLIC_SCHEDULE_API_URL` boleh diisi bila validasi jadwal memakai backend lain; kalau kosong, aplikasi memakai `EXPO_PUBLIC_PAYMENT_API_URL`.

3. Jalankan development build di emulator atau HP yang tersambung:

   ```bash
   npx expo run:android
   ```

   Expo Go tidak cukup karena aplikasi memakai modul native (peta, kamera, notifikasi).

## Build APK lokal

```bash
npx expo prebuild -p android
cd android
./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a
```

APK ada di `android/app/build/outputs/apk/release/app-release.apk`. Beberapa hal yang perlu dicek setelah `prebuild`, karena perintah itu menulis ulang folder `android/`:

- `android/gradle.properties` harus berisi `android.enableMinifyInReleaseBuilds=false`. Kalau `true`, R8 membuang kelas WorkManager dan aplikasi langsung keluar saat dibuka.
- Di Windows, `android/local.properties` perlu `cmake.dir` yang menunjuk CMake 4.x supaya build native tidak gagal karena path terlalu panjang.
- Tambahkan `x86_64` ke `-PreactNativeArchitectures` bila APK juga mau dipasang di emulator.

Build lewat cloud juga bisa: `npx eas-cli@latest build -p android --profile preview`.

## Firestore rules

Setiap kali `firestore.rules` berubah, publish ulang lewat Firebase Console (Firestore Database, tab Rules). Banyak fitur bergantung pada rules terbaru: masa berlaku QR 10 menit, jendela waktu buka sesi, lock sesi asprak, koreksi kehadiran, dan notifikasi.

## Backend

Backend ada di folder `backend/` dan di-deploy ke project Vercel `siprak-payment`.

| Endpoint | Fungsi |
| --- | --- |
| `POST /api/payments/create` | Membuat transaksi Midtrans Snap untuk satu tagihan (nominal diambil dari Firestore) |
| `POST /api/midtrans/notification` | Webhook Midtrans; status dicek ulang ke Status API Midtrans lalu tagihan diperbarui |
| `POST /api/fines/notify-created` | Notifikasi tagihan baru (dipanggil server dengan kunci internal) |
| `POST /api/schedule/validate-session` | Menolak sesi yang bentrok dengan jadwal praktikan atau dengan sesi lain di ruangan yang sama |

Server key Midtrans dan service account Firebase hanya disimpan di Environment Variables Vercel. Pembayaran memakai Midtrans Sandbox, jadi tidak ada uang sungguhan; untuk uji kartu pakai `4811 1111 1111 1114` dengan OTP `112233`. Panduan setup dan variabel lingkungan backend ada di `backend/README.md`.

## Pengujian dan pemeriksaan

```bash
npx tsc --noEmit
npx expo lint
npx tsx --test $(git ls-files "*.test.ts" | grep -v backend)
cd backend && npm test
```

## Tim

| Nama | NIM |
| --- | --- |
| Alodia Evelyn Pratikno | 24060124130087 |
| Alyssa Shane Kurniawan | 24060124120038 |
| Shifa Buja Jauza | 24060124140182 |
| Syuraih Umar Khotthob | 24060124130092 |

Peran programmer dan project manager bergilir setiap sprint. Rincian pembagian tugas per sprint ada di laporan tugas besar.
