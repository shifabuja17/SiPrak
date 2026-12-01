import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { SHEET_COLORS as SC, sheetStyles } from '@/components/common/sheet-styles';
import HistoryHeader from '@/features/praktikan/components/history-header';

import { BORDER_COLOR, CARD_BG, PAGE_BG } from '@/constants/colors';
import { FONT } from '@/constants/fonts';
import { getCurrentDeviceLocation } from '@/features/location/services/device-location';

import {
  DEFAULT_ROOM_RADIUS_METERS as DEFAULT_LABORATORY_RADIUS_METERS,
  parseNumericString,
  ROOM_PRESETS as DEFAULT_LABORATORIES,
  validateRoomCoordinates as validateLaboratoryCoordinates,
} from '../utils/laboratory-form';
import {
  FSM_UNDIP_DEFAULT_CENTER,
  RADIUS_PRESETS,
  type LabLocationPickerModalProps,
} from './lab-location-picker-types';

/**
 * Fallback web untuk `LabLocationPickerModal`: `react-native-maps` tidak tersedia
 * di web, jadi pengguna tetap dapat memakai preset, GPS browser, dan input manual.
 */
export default function LabLocationPickerModal({
  visible,
  initialLat,
  initialLng,
  initialRadius,
  onClose,
  onConfirm,
}: LabLocationPickerModalProps) {
  const [latText, setLatText] = useState('');
  const [lngText, setLngText] = useState('');
  const [radiusText, setRadiusText] = useState(String(DEFAULT_LABORATORY_RADIUS_METERS));
  const [radiusMeters, setRadiusMeters] = useState<number>(DEFAULT_LABORATORY_RADIUS_METERS);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [validationError, setValidationError] = useState('');

  useEffect(() => {
    if (!visible) return;
    const startLat =
      initialLat !== null && initialLat >= -90 && initialLat <= 90
        ? initialLat
        : FSM_UNDIP_DEFAULT_CENTER.latitude;
    const startLng =
      initialLng !== null && initialLng >= -180 && initialLng <= 180
        ? initialLng
        : FSM_UNDIP_DEFAULT_CENTER.longitude;
    const startRadius =
      initialRadius !== null && initialRadius > 0
        ? initialRadius
        : DEFAULT_LABORATORY_RADIUS_METERS;

    setLatText(startLat.toFixed(6));
    setLngText(startLng.toFixed(6));
    setRadiusMeters(startRadius);
    setRadiusText(String(startRadius));
    setGpsError('');
    setValidationError('');
  }, [visible, initialLat, initialLng, initialRadius]);

  async function handleUseCurrentLocation() {
    if (locating) return;
    setLocating(true);
    setGpsError('');
    setValidationError('');
    try {
      const coords = await getCurrentDeviceLocation();
      setLatText(coords.latitude.toFixed(6));
      setLngText(coords.longitude.toFixed(6));
    } catch (err) {
      setGpsError(
        err instanceof Error
          ? err.message
          : 'Gagal mengambil lokasi perangkat saat ini.',
      );
    } finally {
      setLocating(false);
    }
  }

  function handleConfirm() {
    const parsedLat = parseNumericString(latText);
    const parsedLng = parseNumericString(lngText);
    const parsedRadius = parseNumericString(radiusText);

    try {
      const valid = validateLaboratoryCoordinates(
        parsedLat as number,
        parsedLng as number,
        parsedRadius as number,
      );
      onConfirm({ lat: valid.lat, lng: valid.lng, radius: valid.radius });
    } catch (err) {
      setValidationError(
        err instanceof Error ? err.message : 'Koordinat atau radius belum valid.',
      );
    }
  }

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safeArea} edges={['bottom']}>
        <HistoryHeader title="Lokasi & Radius" art="rectangles" onBack={onClose} />
        <KeyboardAvoidingView style={styles.flex} behavior="padding">

          <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <View style={styles.noticeBox}>
              <Text style={styles.noticeText}>Peta hanya tersedia di aplikasi Android / iOS.</Text>
            </View>

            <Pressable
              disabled={locating}
              onPress={() => void handleUseCurrentLocation()}
              style={[styles.gpsBtn, locating && styles.disabled]}
            >
              {locating ? (
                <ActivityIndicator size="small" color={SC.accent} />
              ) : (
                <Text style={styles.gpsBtnText}>Gunakan Lokasi Saat Ini</Text>
              )}
            </Pressable>

            {gpsError ? <Text style={styles.errorInline}>{gpsError}</Text> : null}

            <Text style={styles.label}>Preset Lokasi</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              {DEFAULT_LABORATORIES.map((preset) => (
                <Pressable
                  key={preset.id}
                  onPress={() => {
                    setLatText(preset.latitude.toFixed(6));
                    setLngText(preset.longitude.toFixed(6));
                    setValidationError('');
                  }}
                  style={styles.chip}
                >
                  <Text style={styles.chipText}>{preset.name}</Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.label}>Latitude</Text>
            <TextInput value={latText} onChangeText={setLatText} style={styles.input} />

            <Text style={styles.label}>Longitude</Text>
            <TextInput value={lngText} onChangeText={setLngText} style={styles.input} />

            <Text style={styles.label}>Radius Presensi (meter)</Text>
            <View style={styles.chipRow}>
              {RADIUS_PRESETS.map((preset) => (
                <Pressable
                  key={preset}
                  onPress={() => {
                    setRadiusMeters(preset);
                    setRadiusText(String(preset));
                  }}
                  style={[styles.chip, radiusMeters === preset && styles.chipActive]}
                >
                  <Text style={[styles.chipText, radiusMeters === preset && styles.chipTextActive]}>
                    {preset}m
                  </Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={radiusText}
              onChangeText={(text) => {
                setRadiusText(text);
                const parsed = parseNumericString(text);
                if (parsed !== null && parsed > 0) setRadiusMeters(parsed);
              }}
              style={styles.input}
            />

            {validationError ? <Text style={styles.errorInline}>{validationError}</Text> : null}

            <View style={styles.actions}>
              <Pressable onPress={onClose} style={({ pressed }) => [styles.cancelBtn, pressed && styles.pressed]}>
                <Text style={styles.cancelText}>Batal</Text>
              </Pressable>
              <Pressable onPress={handleConfirm} style={({ pressed }) => [styles.confirmBtn, pressed && styles.pressed]}>
                <Text style={styles.confirmText}>Pilih Lokasi</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { backgroundColor: PAGE_BG, flex: 1 },
  content: { gap: 10, paddingBottom: 24, paddingHorizontal: 22, paddingTop: 16 },
  noticeBox: { backgroundColor: CARD_BG, borderColor: BORDER_COLOR, borderRadius: 14, borderWidth: 1, padding: 12 },
  noticeText: { color: SC.muted, fontFamily: FONT.medium, fontSize: 12.5, lineHeight: 17, textAlign: 'center' },
  gpsBtn: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: SC.accent,
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
  },
  gpsBtnText: { color: SC.accent, fontFamily: FONT.semibold, fontSize: 13.5 },
  label: { color: SC.ink, fontFamily: FONT.semibold, fontSize: 13, marginTop: 4 },
  chipRow: { flexDirection: 'row', gap: 6 },
  chip: {
    alignItems: 'center',
    backgroundColor: CARD_BG,
    borderColor: SC.accent,
    borderRadius: 17,
    borderWidth: 1,
    height: 34,
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  chipActive: { backgroundColor: SC.accent },
  chipText: { color: SC.accent, fontFamily: FONT.semibold, fontSize: 12.5 },
  chipTextActive: { color: SC.white },
  input: {
    backgroundColor: CARD_BG,
    borderColor: BORDER_COLOR,
    borderRadius: 11,
    borderWidth: 1,
    color: SC.ink,
    fontFamily: FONT.medium,
    fontSize: 14,
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorInline: { ...sheetStyles.error },
  actions: { ...sheetStyles.actions, marginTop: 10 },
  cancelBtn: { ...sheetStyles.button, ...sheetStyles.cancel },
  cancelText: { ...sheetStyles.cancelText },
  confirmBtn: { ...sheetStyles.button, ...sheetStyles.confirm },
  confirmText: { ...sheetStyles.confirmText },
  pressed: { opacity: 0.72 },
  disabled: { opacity: 0.55 },
});
