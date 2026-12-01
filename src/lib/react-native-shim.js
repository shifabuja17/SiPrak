/**
 * Pengganti `react-native` untuk kode aplikasi di `src/` (dipasang lewat metro.config.js).
 *
 * Semua ekspor diteruskan apa adanya, kecuali:
 * - `Text` dan `TextInput`: ukuran huruf sistem (Pengaturan > Tampilan > Ukuran font)
 *   dibatasi `MAX_FONT_SCALE` agar tata letak tidak terpotong atau saling menimpa
 *   di HP yang memakai font besar. Prop `maxFontSizeMultiplier` per komponen tetap
 *   bisa menimpa nilai ini.
 * - `Alert.alert`: ditampilkan sebagai bottom sheet bergaya SiPrak (themed-alert),
 *   dengan cadangan ke dialog bawaan bila host belum terpasang.
 *
 * Ditulis dalam CommonJS dengan getter malas agar sama perilakunya dengan indeks
 * `react-native` (modul baru dimuat saat dipakai).
 */
const React = require('react');
const RN = require('react-native');

const MAX_FONT_SCALE = 1;
/** Lebar layar (dp) acuan desain; layar yang lebih sempit mengecilkan teks secara proporsional. */
const DESIGN_WIDTH = 400;
const MIN_TEXT_FACTOR = 0.8;

function textFactor(width) {
  return Math.min(1, Math.max(MIN_TEXT_FACTOR, width / DESIGN_WIDTH));
}

/** Mengecilkan fontSize, lineHeight, dan letterSpacing sesuai lebar layar. */
function scaleTextStyle(style, factor) {
  if (factor >= 1 || style == null) return style;
  const flat = RN.StyleSheet.flatten(style);
  if (!flat || (flat.fontSize == null && flat.lineHeight == null)) return style;
  const scaled = { ...flat };
  for (const key of ['fontSize', 'lineHeight', 'letterSpacing']) {
    if (typeof scaled[key] === 'number') scaled[key] = scaled[key] * factor;
  }
  return scaled;
}

function withFontScaleLimit(Component, displayName) {
  const Wrapped = React.forwardRef(function FontScaleLimited(props, ref) {
    const { width } = RN.useWindowDimensions();
    const style = scaleTextStyle(props.style, textFactor(width));
    return React.createElement(Component, { maxFontSizeMultiplier: MAX_FONT_SCALE, ...props, style, ref });
  });
  Wrapped.displayName = displayName;
  // Bawa properti statis (mis. TextInput.State) ke komponen pembungkus.
  for (const key of Object.keys(Component)) {
    if (!(key in Wrapped)) Wrapped[key] = Component[key];
  }
  return Wrapped;
}

let text;
let textInput;
let alert;

const shim = {};
for (const key of Object.getOwnPropertyNames(RN)) {
  Object.defineProperty(shim, key, { enumerable: true, configurable: true, get: () => RN[key] });
}

Object.defineProperty(shim, 'Text', {
  enumerable: true,
  get: () => (text ??= withFontScaleLimit(RN.Text, 'Text')),
});
Object.defineProperty(shim, 'TextInput', {
  enumerable: true,
  get: () => (textInput ??= withFontScaleLimit(RN.TextInput, 'TextInput')),
});
Object.defineProperty(shim, 'Alert', {
  enumerable: true,
  get: () =>
    (alert ??= {
      ...RN.Alert,
      alert: (title, message, buttons, options) => {
        // Dimuat saat dipakai (bukan di awal) agar tidak ada impor melingkar dengan shim.
        const { showThemedAlert } = require('../components/common/themed-alert');
        if (!showThemedAlert(title, message, buttons, options)) {
          RN.Alert.alert(title, message, buttons, options);
        }
      },
    }),
});

module.exports = shim;
