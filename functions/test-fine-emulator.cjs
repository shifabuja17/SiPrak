process.env.FIRESTORE_EMULATOR_HOST = "127.0.0.1:8080";
process.env.GCLOUD_PROJECT = "siprak-10999";

const { initializeApp } = require("firebase-admin/app");
const {
  FieldValue,
  Timestamp,
  getFirestore,
} = require("firebase-admin/firestore");

initializeApp({ projectId: "siprak-10999" });

const db = getFirestore();

async function main() {
  const sessionId = `test-session-${Date.now()}`;
  const uid = "test-praktikan-fr18";
  const labId = "lab-b-informatika";

  // Waktu mulai sesi dibuat 10 menit sebelum presensi.
  const sessionStart = Timestamp.fromMillis(
    Date.now() - 10 * 60 * 1000,
  );

  // Data laboratorium simulasi.
  await db.collection("laboratories").doc(labId).set(
    {
      gracePeriodMenit: 0,
      nominalDenda: 5000,
    },
    { merge: true },
  );

  // Membuat sesi praktikum simulasi.
  await db.collection("sessions").doc(sessionId).set({
    labId,
    status: "dibuka",
    openedAt: sessionStart,
    updatedAt: FieldValue.serverTimestamp(),
  });

  // Membuat presensi praktikan.
  await db
    .collection("sessions")
    .doc(sessionId)
    .collection("attendance")
    .doc(uid)
    .create({
      uid,
      nama: "Praktikan Pengujian",
      waktu: FieldValue.serverTimestamp(),
      labId,
      latitude: -7.05,
      longitude: 110.44,
      jarak: 0,
      status: "hadir",
      isLate: false,
      gracePeriodMenit: 0,
    });

  console.log("Data presensi berhasil dibuat.");
  console.log("Session ID:", sessionId);

  // Menunggu Cloud Function memproses presensi.
  await new Promise((resolve) => setTimeout(resolve, 8000));

  // Memeriksa dokumen denda.
  const fineId = `${sessionId}_${uid}`;
  const fineSnapshot = await db.collection("fines").doc(fineId).get();

  // Memeriksa hasil verifikasi keterlambatan.
  const attendanceSnapshot = await db
    .collection("sessions")
    .doc(sessionId)
    .collection("attendance")
    .doc(uid)
    .get();

  console.log("\n=== HASIL PENGUJIAN ===");
  console.log("Status keterlambatan:",
    attendanceSnapshot.data()?.isLate);

  if (fineSnapshot.exists) {
    console.log("Denda berhasil dibuat:");
    console.log(JSON.stringify(fineSnapshot.data(), null, 2));
  } else {
    console.log("Dokumen denda belum ditemukan.");
  }
}

main().catch((error) => {
  console.error("Pengujian gagal:", error);
  process.exitCode = 1;
});