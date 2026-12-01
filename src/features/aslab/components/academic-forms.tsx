import { useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import Dropdown from '@/components/common/Dropdown';
import { FigmaIcon } from '@/components/common/FigmaIcon';
import { TimeField } from '@/components/common/time-picker';
import { FONT } from '@/constants/fonts';
import type { ClassInput } from '@/features/academic/services/class-service';
import type { LatePolicyInput, RoomInput } from '@/features/academic/services/catalog-service';
import { HARI_LABEL, type Jadwal, type MataKuliah, type PracticumClass, type Room } from '@/features/academic/types';
import { ActionSquare } from '@/features/assistant/components/asprak-ui';
import { UI } from '@/features/praktikan/ui/praktikan-ui';

import { parseNumericString } from '../utils/laboratory-form';
import FormSheet, { FieldCol, FieldError, FieldHint, FieldInput, FieldLabel, FieldRow } from './form-sheet';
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
  onDelete,
}: {
  visible: boolean;
  /** null = tambah ruangan baru. */
  room: Room | null;
  saving: boolean;
  submitError: string;
  onClose: () => void;
  onSubmit: (input: RoomInput) => void;
  /** Tombol hapus bulat merah di kanan atas (hanya saat mengedit). */
  onDelete?: () => void;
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
      saving={saving}
      submitError={submitError}
      submitLabel={room ? 'Simpan Perubahan' : 'Simpan Ruangan'}
      onClose={onClose}
      onSubmit={submit}
      headerAction={
        room && onDelete ? (
          <ActionSquare
            icon="deleteBold"
            label={`Hapus ruangan ${room.nama}`}
            color={UI.danger}
            size={34}
            round
            disabled={saving}
            onPress={onDelete}
          />
        ) : null
      }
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

      <FieldRow>
        <FieldCol>
          <FieldLabel label="Latitude" required />
          <FieldInput value={lat} onChangeText={setLat} placeholder="-7.0482375" keyboardType={DECIMAL} editable={!saving} error={errors.lat} />
          <FieldError message={errors.lat} />
        </FieldCol>
        <FieldCol>
          <FieldLabel label="Longitude" required />
          {/* Tombol kotak setinggi kolom isian: pilih titik & radius di peta. */}
          <View style={styles.inputWithButton}>
            <FieldInput
              value={lng}
              onChangeText={setLng}
              placeholder="110.4407656"
              keyboardType={DECIMAL}
              editable={!saving}
              error={errors.lng}
              style={styles.flexInput}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Pilih titik di peta"
              disabled={saving}
              onPress={() => setPicker(true)}
              style={({ pressed }) => [styles.gpsButton, pressed && styles.pressed]}
            >
              <FigmaIcon name="gpsBold" size={22} color="#FFFFFF" />
            </Pressable>
          </View>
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

const HARI_OPTIONS = [1, 2, 3, 4, 5, 6, 7].map((hari) => ({ value: String(hari), label: HARI_LABEL[hari] }));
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
  onBulk,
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
  /** Tombol Bulk di pojok kanan atas saat menambah kelas baru. */
  onBulk?: () => void;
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
    // Jadwal tetap wajib: hari, jam mulai, dan jam selesai.
    if (hari === null) next.hari = 'Pilih hari.';
    if (!TIME.test(mulai)) next.jamMulai = 'Pilih jam mulai.';
    if (!TIME.test(selesai)) next.jamSelesai = 'Pilih jam selesai.';
    else if (TIME.test(mulai) && selesai <= mulai) next.jamSelesai = 'Harus setelah jam mulai.';
    setErrors(next);
    if (Object.keys(next).length > 0 || !mk || hari === null) return;
    const jadwal: Jadwal = { hari, jamMulai: mulai, jamSelesai: selesai };
    onSubmit({ periode, mataKuliahId: mk.kode, kelas: namaKelas, singkatan: mk.singkatan, labId, jadwal });
  }

  return (
    <FormSheet
      visible={visible}
      title={editing ? `Edit ${kelas.kode}` : 'Tambah Kelas'}
      saving={saving}
      submitError={submitError}
      submitLabel={editing ? 'Simpan Perubahan' : 'Simpan Kelas'}
      onClose={onClose}
      onSubmit={submit}
      headerAction={
        !editing && onBulk ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Bulk insert kelas"
            disabled={saving}
            onPress={onBulk}
            style={({ pressed }) => [styles.bulkButton, pressed && styles.bulkPressed]}
          >
            <Text style={styles.bulkText}>Bulk</Text>
          </Pressable>
        ) : null
      }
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

      <FieldLabel label="Hari" required />
      <Dropdown
        value={hari === null ? '' : String(hari)}
        onChange={(value) => setHari(Number(value))}
        options={HARI_OPTIONS}
        placeholder="Pilih hari"
        accessibilityLabel="Hari"
        disabled={saving}
      />
      <FieldError message={errors.hari} />

      <FieldRow>
        <FieldCol>
          <FieldLabel label="Jam Mulai" required />
          <TimeField
            value={jamMulai}
            onChange={setJamMulai}
            placeholder="Pilih jam"
            title="Jam Mulai"
            accessibilityLabel="Jam mulai"
            disabled={saving}
            error={Boolean(errors.jamMulai)}
          />
          <FieldError message={errors.jamMulai} />
        </FieldCol>
        <FieldCol>
          <FieldLabel label="Jam Selesai" required />
          <TimeField
            value={jamSelesai}
            onChange={setJamSelesai}
            placeholder="Pilih jam"
            title="Jam Selesai"
            accessibilityLabel="Jam selesai"
            disabled={saving}
            error={Boolean(errors.jamSelesai)}
          />
          <FieldError message={errors.jamSelesai} />
        </FieldCol>
      </FieldRow>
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
      subtitle={mataKuliah?.nama}
      saving={saving}
      submitError={submitError}
      submitLabel="Simpan Kebijakan"
      onClose={onClose}
      onSubmit={submit}
    >
      <FieldLabel label="Toleransi Keterlambatan (menit)" required />
      <FieldInput value={grace} onChangeText={setGrace} placeholder="15" keyboardType="number-pad" editable={!saving} error={errors.grace} />
      <FieldError message={errors.grace} />

      <FieldLabel label="Nominal Denda (Rp)" required />
      <FieldInput value={nominal} onChangeText={setNominal} placeholder="5000" keyboardType="number-pad" editable={!saving} error={errors.nominal} />
      <FieldError message={errors.nominal} />
    </FormSheet>
  );
}

const styles = StyleSheet.create({
  bulkButton: {
    alignItems: 'center',
    borderColor: UI.accent,
    borderRadius: 15,
    borderWidth: 1,
    height: 30,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  bulkPressed: { backgroundColor: '#FDE3D3' },
  bulkText: { color: UI.accent, fontFamily: FONT.semibold, fontSize: 12.5 },
  inputWithButton: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  flexInput: { flex: 1 },
  gpsButton: {
    alignItems: 'center',
    backgroundColor: UI.accent,
    borderRadius: 11,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  pressed: { opacity: 0.72 },
});
