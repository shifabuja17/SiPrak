import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text } from 'react-native';

import Dropdown from '@/components/common/Dropdown';
import { FONT } from '@/constants/fonts';
import type { ClassInput } from '@/features/academic/services/class-service';
import type { LatePolicyInput, RoomInput } from '@/features/academic/services/catalog-service';
import { HARI_LABEL, type Jadwal, type MataKuliah, type PracticumClass, type Room } from '@/features/academic/types';
import { UI } from '@/features/praktikan/ui/praktikan-ui';

import { parseNumericString } from '../utils/laboratory-form';
import FormSheet, { ChoiceChips, FieldCol, FieldError, FieldHint, FieldInput, FieldLabel, FieldRow } from './form-sheet';
import LabLocationPickerModal from './lab-location-picker-modal';

type Errors = Record<string, string>;
const DECIMAL = Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric';

// ==========================================
// RUANGAN
// ==========================================

export function RoomFormModal({
  visible,
  room,
  saving,
  submitError,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  /** null = tambah ruangan baru. */
  room: Room | null;
  saving: boolean;
  submitError: string;
  onClose: () => void;
  onSubmit: (input: RoomInput) => void;
}) {
  const [nama, setNama] = useState('');
  const [lokasi, setLokasi] = useState('');
  const [lat, setLat] = useState('');
  const [lng, setLng] = useState('');
  const [radius, setRadius] = useState('50');
  const [errors, setErrors] = useState<Errors>({});
  const [picker, setPicker] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setNama(room?.nama ?? '');
    setLokasi(room?.lokasi ?? '');
    setLat(room ? String(room.lat) : '');
    setLng(room ? String(room.lng) : '');
    setRadius(room ? String(room.radius) : '50');
    setErrors({});
    setPicker(false);
  }, [visible, room]);

  function submit() {
    const next: Errors = {};
    const latNum = parseNumericString(lat);
    const lngNum = parseNumericString(lng);
    const radiusNum = parseNumericString(radius);
    if (!nama.trim()) next.nama = 'Nama ruangan wajib diisi.';
    if (latNum === null || latNum < -90 || latNum > 90) next.lat = 'Latitude -90 s.d. 90.';
    if (lngNum === null || lngNum < -180 || lngNum > 180) next.lng = 'Longitude -180 s.d. 180.';
    if (radiusNum === null || radiusNum < 5 || radiusNum > 1000) next.radius = 'Radius 5–1000 meter.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    onSubmit({ nama, lokasi, lat: latNum!, lng: lngNum!, radius: radiusNum! });
  }

  return (
    <FormSheet
      visible={visible}
      title={room ? 'Edit Ruangan' : 'Tambah Ruangan'}
      subtitle="Ruangan menentukan titik dan radius presensi semua kelas yang memakainya."
      saving={saving}
      submitError={submitError}
      submitLabel={room ? 'Simpan Perubahan' : 'Simpan Ruangan'}
      onClose={onClose}
      onSubmit={submit}
      overlay={
        <LabLocationPickerModal
          visible={picker}
          initialLat={parseNumericString(lat)}
          initialLng={parseNumericString(lng)}
          initialRadius={parseNumericString(radius)}
          onClose={() => setPicker(false)}
          onConfirm={(result) => {
            setLat(result.lat.toFixed(6));
            setLng(result.lng.toFixed(6));
            setRadius(String(result.radius));
            setPicker(false);
          }}
        />
      }
    >
      <FieldLabel label="Nama Ruangan" required />
      <FieldInput value={nama} onChangeText={setNama} placeholder="Contoh: Lab B Informatika" editable={!saving} error={errors.nama} />
      <FieldError message={errors.nama} />

      <FieldLabel label="Keterangan Lokasi" />
      <FieldInput value={lokasi} onChangeText={setLokasi} placeholder="Contoh: Gedung E Lantai 2, FSM UNDIP" editable={!saving} />

      <Pressable
        accessibilityRole="button"
        disabled={saving}
        onPress={() => setPicker(true)}
        style={({ pressed }) => [styles.mapButton, pressed && styles.pressed]}
      >
        <Text style={styles.mapButtonText}>Pilih Titik di Peta</Text>
      </Pressable>

      <FieldRow>
        <FieldCol>
          <FieldLabel label="Latitude" required />
          <FieldInput value={lat} onChangeText={setLat} placeholder="-7.0482375" keyboardType={DECIMAL} editable={!saving} error={errors.lat} />
          <FieldError message={errors.lat} />
        </FieldCol>
        <FieldCol>
          <FieldLabel label="Longitude" required />
          <FieldInput value={lng} onChangeText={setLng} placeholder="110.4407656" keyboardType={DECIMAL} editable={!saving} error={errors.lng} />
          <FieldError message={errors.lng} />
        </FieldCol>
      </FieldRow>

      <FieldLabel label="Radius Presensi (meter)" required />
      <FieldInput value={radius} onChangeText={setRadius} keyboardType="number-pad" editable={!saving} error={errors.radius} />
      <FieldError message={errors.radius} />
    </FormSheet>
  );
}

// ==========================================
// KELAS
// ==========================================

const HARI_OPTIONS = [1, 2, 3, 4, 5, 6, 7].map((hari) => ({ value: hari, label: HARI_LABEL[hari] }));
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** "730" / "7.30" / "07:30" -> "07:30". */
function normalizeTime(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '');
  if (digits.length === 3) return `0${digits[0]}:${digits.slice(1)}`;
  if (digits.length === 4) return `${digits.slice(0, 2)}:${digits.slice(2)}`;
  return raw.trim();
}

export function ClassFormModal({
  visible,
  kelas,
  defaultPeriode,
  mataKuliah,
  rooms,
  saving,
  submitError,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  /** null = kelas baru. Saat edit, hanya ruangan & jadwal yang bisa diubah. */
  kelas: PracticumClass | null;
  defaultPeriode: string;
  mataKuliah: MataKuliah[];
  rooms: Room[];
  saving: boolean;
  submitError: string;
  onClose: () => void;
  onSubmit: (input: ClassInput) => void;
}) {
  const editing = kelas !== null;
  const [periode, setPeriode] = useState('');
  const [mkId, setMkId] = useState('');
  const [namaKelas, setNamaKelas] = useState('');
  const [labId, setLabId] = useState('');
  const [hari, setHari] = useState<number | null>(null);
  const [jamMulai, setJamMulai] = useState('');
  const [jamSelesai, setJamSelesai] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  useEffect(() => {
    if (!visible) return;
    setPeriode(kelas?.periode ?? defaultPeriode);
    setMkId(kelas?.mataKuliahId ?? '');
    setNamaKelas(kelas?.kelas ?? '');
    setLabId(kelas?.labId ?? '');
    setHari(kelas?.jadwal?.hari ?? null);
    setJamMulai(kelas?.jadwal?.jamMulai ?? '');
    setJamSelesai(kelas?.jadwal?.jamSelesai ?? '');
    setErrors({});
  }, [visible, kelas, defaultPeriode]);

  const mk = mataKuliah.find((item) => item.kode === mkId);
  const kodePreview = mk?.singkatan && namaKelas.trim() ? `${mk.singkatan}-${namaKelas.trim().toUpperCase()}` : '';

  function submit() {
    const next: Errors = {};
    const mulai = normalizeTime(jamMulai);
    const selesai = normalizeTime(jamSelesai);
    if (!periode.trim()) next.periode = 'Periode wajib diisi.';
    if (!mk) next.mk = 'Pilih mata kuliah.';
    else if (!mk.singkatan) next.mk = 'Mata kuliah ini belum punya singkatan untuk kode kelas.';
    if (!/^[A-Za-z]\d{1,2}$/.test(namaKelas.trim())) next.kelas = 'Huruf + angka, mis. D1 atau E2.';
    if (!labId) next.labId = 'Pilih ruangan.';
    const anyJadwal = hari !== null || jamMulai.trim() || jamSelesai.trim();
    let jadwal: Jadwal | null = null;
    if (anyJadwal) {
      if (hari === null) next.hari = 'Pilih hari.';
      if (!TIME.test(mulai)) next.jamMulai = 'Format HH:MM.';
      if (!TIME.test(selesai)) next.jamSelesai = 'Format HH:MM.';
      else if (TIME.test(mulai) && selesai <= mulai) next.jamSelesai = 'Harus setelah jam mulai.';
      if (hari !== null) jadwal = { hari, jamMulai: mulai, jamSelesai: selesai };
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !mk) return;
    onSubmit({ periode, mataKuliahId: mk.kode, kelas: namaKelas, singkatan: mk.singkatan, labId, jadwal });
  }

  return (
    <FormSheet
      visible={visible}
      title={editing ? `Edit ${kelas.kode}` : 'Tambah Kelas'}
      subtitle={
        editing
          ? 'Pindahkan ruangan atau jadwal tetap. Sesi yang sudah dibuat tidak ikut berubah.'
          : 'Satu kelas punya satu jadwal tetap per pekan.'
      }
      saving={saving}
      submitError={submitError}
      submitLabel={editing ? 'Simpan Perubahan' : 'Simpan Kelas'}
      onClose={onClose}
      onSubmit={submit}
    >
      {!editing ? (
        <>
          <FieldLabel label="Periode" required />
          <FieldInput value={periode} onChangeText={setPeriode} placeholder="2026/2027-Ganjil" editable={!saving} error={errors.periode} />
          <FieldError message={errors.periode} />

          <FieldLabel label="Mata Kuliah" required />
          <Dropdown
            value={mkId}
            onChange={setMkId}
            placeholder="Pilih mata kuliah"
            disabled={saving}
            options={mataKuliah.map((item) => ({
              value: item.kode,
              label: item.nama,
              detail: `${item.kode} · ${item.singkatan || 'tanpa singkatan'} · Semester ${item.semester}`,
            }))}
          />
          <FieldError message={errors.mk} />

          <FieldLabel label="Kelas" required />
          <FieldInput
            value={namaKelas}
            onChangeText={setNamaKelas}
            placeholder="D1"
            autoCapitalize="characters"
            maxLength={3}
            editable={!saving}
            error={errors.kelas}
          />
          <FieldError message={errors.kelas} />
          {kodePreview ? <FieldHint>Kode kelas: {kodePreview}</FieldHint> : null}
        </>
      ) : null}

      <FieldLabel label="Ruangan" required />
      <Dropdown
        value={labId}
        onChange={setLabId}
        placeholder={rooms.length ? 'Pilih ruangan' : 'Belum ada ruangan'}
        disabled={saving || rooms.length === 0}
        options={rooms.map((room) => ({ value: room.id, label: room.nama, detail: room.lokasi || `Radius ${room.radius} m` }))}
      />
      <FieldError message={errors.labId} />

      <FieldLabel label="Hari" />
      <ChoiceChips options={HARI_OPTIONS} value={hari} onChange={setHari} disabled={saving} />
      <FieldError message={errors.hari} />

      <FieldRow>
        <FieldCol>
          <FieldLabel label="Jam Mulai" />
          <FieldInput value={jamMulai} onChangeText={setJamMulai} placeholder="13:00" keyboardType={DECIMAL} maxLength={5} editable={!saving} error={errors.jamMulai} />
          <FieldError message={errors.jamMulai} />
        </FieldCol>
        <FieldCol>
          <FieldLabel label="Jam Selesai" />
          <FieldInput value={jamSelesai} onChangeText={setJamSelesai} placeholder="15:30" keyboardType={DECIMAL} maxLength={5} editable={!saving} error={errors.jamSelesai} />
          <FieldError message={errors.jamSelesai} />
        </FieldCol>
      </FieldRow>
      <FieldHint>Kosongkan hari dan jam bila jadwal belum ditentukan.</FieldHint>
    </FormSheet>
  );
}

// ==========================================
// KEBIJAKAN DENDA PER MATA KULIAH
// ==========================================

export function LatePolicyFormModal({
  visible,
  mataKuliah,
  saving,
  submitError,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  mataKuliah: MataKuliah | null;
  saving: boolean;
  submitError: string;
  onClose: () => void;
  onSubmit: (input: LatePolicyInput) => void;
}) {
  const [grace, setGrace] = useState('');
  const [nominal, setNominal] = useState('');
  const [errors, setErrors] = useState<Errors>({});

  useEffect(() => {
    if (!visible) return;
    setGrace(mataKuliah?.gracePeriodMenit != null ? String(mataKuliah.gracePeriodMenit) : '');
    setNominal(mataKuliah?.nominalDenda != null ? String(mataKuliah.nominalDenda) : '');
    setErrors({});
  }, [visible, mataKuliah]);

  function submit() {
    const next: Errors = {};
    const graceNum = Number(grace.trim());
    const nominalNum = Number(nominal.replace(/\./g, '').trim());
    if (!/^\d+$/.test(grace.trim()) || graceNum > 180) next.grace = 'Bilangan bulat 0–180 menit.';
    if (!/^\d+$/.test(nominal.replace(/\./g, '').trim()) || nominalNum <= 0) next.nominal = 'Bilangan bulat lebih dari 0.';
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    onSubmit({ gracePeriodMenit: graceNum, nominalDenda: nominalNum });
  }

  return (
    <FormSheet
      visible={visible}
      title="Toleransi & Denda"
      subtitle={
        mataKuliah
          ? `${mataKuliah.nama}. Berlaku untuk sesi yang dibuka setelah disimpan; sesi yang sudah dibuka tetap memakai nilai lama.`
          : undefined
      }
      saving={saving}
      submitError={submitError}
      submitLabel="Simpan Kebijakan"
      onClose={onClose}
      onSubmit={submit}
    >
      <FieldLabel label="Toleransi Keterlambatan (menit)" required />
      <FieldInput value={grace} onChangeText={setGrace} placeholder="15" keyboardType="number-pad" editable={!saving} error={errors.grace} />
      <FieldError message={errors.grace} />
      <FieldHint>Praktikan yang presensi lewat dari waktu mulai + toleransi dianggap terlambat.</FieldHint>

      <FieldLabel label="Nominal Denda (Rp)" required />
      <FieldInput value={nominal} onChangeText={setNominal} placeholder="5000" keyboardType="number-pad" editable={!saving} error={errors.nominal} />
      <FieldError message={errors.nominal} />
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  mapButton: {
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: UI.soft,
    borderColor: UI.ink,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  mapButtonText: { fontFamily: FONT.bold, color: UI.ink, fontSize: 12 },
  pressed: { opacity: 0.72 },
});
