# SiPrak Payment Backend (P3)

Backend pembayaran denda keterlambatan lewat **Midtrans Sandbox**, dijalankan sebagai
fungsi serverless di **Vercel**. Mencakup FR-32, FR-34, FR-35, FR-36, FR-39 dan NFR-05
SRS Sprint 4.

Alur: aplikasi → backend → Midtrans → webhook ke backend → Firestore → aplikasi (real-time).
Secret (server key Midtrans, service account Firebase) hanya ada di environment variable
Vercel, tidak pernah di aplikasi React Native maupun repositori.

## Endpoint

| Method & path | Dipanggil oleh | Fungsi |
| --- | --- | --- |
| `POST /api/payments/create` | Aplikasi praktikan | Membuat (atau memakai ulang) transaksi Snap untuk satu tagihan. |
| `POST /api/midtrans/notification` | Midtrans | Webhook: verifikasi signature, cek ulang status ke API Midtrans, perbarui `payments` & `fines`, kirim notifikasi. |
| `POST /api/fines/notify-created` | Server pembuat tagihan (P2) | Notifikasi "tagihan denda baru" ke praktikan, sekali per tagihan. |

### `POST /api/payments/create`

```http
Authorization: Bearer <Firebase ID token praktikan>
Content-Type: application/json

{ "fineId": "<id dokumen fines>" }
```

Respon `201` (baru) / `200` (transaksi pending lama dipakai ulang):

```json
{ "orderId": "SPK-…", "snapToken": "…", "redirectUrl": "https://app.sandbox.midtrans.com/snap/v3/redirection/…", "expiresAt": "2026-11-28T10:00:00.000Z", "reused": false }
```

Galat: `401` belum login, `404` tagihan tidak ada / bukan miliknya, `409` sudah lunas atau
dibebaskan, `422` nominal tidak valid, `502` Midtrans tidak bisa dihubungi.

Aplikasi membuka `redirectUrl` (mis. `expo-web-browser` `openAuthSessionAsync(redirectUrl, 'siprak://payments')`).
Setelah itu status dibaca **dari Firestore secara real-time**, bukan dari respons Snap (FR-35).

### `POST /api/fines/notify-created`

```http
X-Internal-Key: <INTERNAL_API_KEY>
Content-Type: application/json

{ "fineId": "<id dokumen fines>" }
```

## Data di Firestore

### `fines/{fineId}` — milik P2, dibaca & diperbarui backend ini

| Field | Isi | Ditulis oleh |
| --- | --- | --- |
| `userId` | UID praktikan (`praktikanId`/`uid` juga dibaca) | P2 |
| `sessionId`, `attendanceId`, `labId` | Keterkaitan tagihan (FR-19) | P2 |
| `nominal` | Angka bulat rupiah, mis. `5000` (`amount` juga dibaca) | P2 |
| `status` | `unpaid` → `pending` → `paid` / `failed` / `expired`, atau `waived` | P2 membuat `unpaid` dan mengubah ke `waived`; backend ini mengubah sisanya |
| `lastOrderId` | Order Midtrans terakhir | backend |
| `paidAt`, `paidOrderId`, `createdNotifiedAt` | Catatan backend | backend |

Ejaan Indonesia (`belum_dibayar`, `lunas`, `dibebaskan`, `kedaluwarsa`, `gagal`) juga dikenali,
tetapi **sepakati satu ejaan dengan P2** (saran: yang Inggris di atas).

### `payments/{orderId}` — milik P3, satu dokumen per percobaan bayar

`orderId, fineId, userId, sessionId, grossAmount, status (pending|success|failed|expired),
midtransStatus, fraudStatus, paymentType, transactionId, transactionTime, snapToken,
redirectUrl, expiresAt, createdAt, updatedAt, paidAt`

Aturan keamanan (branch P1): praktikan hanya bisa **membaca** tagihan & pembayarannya
sendiri; semua penulisan lewat backend (Admin SDK).

## Aturan yang dijamin

- **Nominal dari Firestore**, bukan dari klien (FR-32).
- **Signature webhook diverifikasi**: `SHA512(order_id + status_code + gross_amount + ServerKey)`,
  lalu status dicek ulang ke `GET /v2/{order_id}/status` dan nominal dicocokkan (FR-34, NFR-05).
- **Idempoten**: notifikasi berulang/tidak berurutan aman; status tidak pernah mundur
  (`success` final, `failed`/`expired` tidak kembali ke `pending`) dan notifikasi push hanya
  dikirim saat status berubah.
- **Bayar ulang** tagihan `failed`/`expired` membuat order ID baru dengan `fineId` yang sama;
  tagihan `pending` yang masih berlaku memakai transaksi yang sama (FR-39).
- **Pembayaran tidak menyentuh presensi** (FR-20): backend hanya menulis `fines` & `payments`.
- Order lama yang kedaluwarsa tidak menimpa percobaan bayar ulang yang lebih baru;
  pembayaran sukses dari order mana pun tetap melunasi tagihan.

## Setup

1. **Midtrans Sandbox**: daftar di <https://dashboard.sandbox.midtrans.com>, ambil
   *Server Key* (Settings › Access Keys, diawali `SB-Mid-server-`).
2. **Service account Firebase**: Firebase Console › Project settings › Service accounts ›
   *Generate new private key*. Encode base64 satu baris:
   - PowerShell: `[Convert]::ToBase64String([IO.File]::ReadAllBytes("service-account.json"))`
   - Simpan file JSON-nya di luar repo; jangan di-commit.
3. **Deploy ke Vercel**: import repo di Vercel, set **Root Directory = `backend`**, lalu isi
   Environment Variables sesuai `.env.example` (`MIDTRANS_SERVER_KEY`,
   `FIREBASE_SERVICE_ACCOUNT_BASE64`, `INTERNAL_API_KEY`, dst.).
4. **Notification URL**: Dashboard Sandbox › Settings › Configuration ›
   *Payment Notification URL* = `https://<project>.vercel.app/api/midtrans/notification`.
5. Di aplikasi, simpan URL backend sebagai `EXPO_PUBLIC_PAYMENT_API_URL` (bukan secret).

## Pengembangan

```bash
cd backend
npm install
npm run typecheck   # TypeScript
npm test            # signature & aturan status
npx vercel dev      # jalankan lokal (perlu .env.local)
```

Webhook tidak bisa diarahkan ke localhost; uji webhook setelah deploy, atau pakai
tunnel (mis. `ngrok http 3000`) lalu isi Notification URL dengan alamat tunnel.
