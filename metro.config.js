// Konfigurasi Metro (default Expo) + pengalihan `react-native` ke shim aplikasi.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// Path dinormalkan (huruf kecil, garis miring /) karena di Windows Metro bisa
// memberi originModulePath dengan bentuk yang berbeda dari path.join.
const norm = (p) => path.resolve(p).split(path.sep).join('/').toLowerCase();
const SRC_DIR = norm(path.join(__dirname, 'src')) + '/';
const SHIM = path.join(__dirname, 'src', 'lib', 'react-native-shim.js');
// File yang wajib memakai react-native asli agar tidak terjadi impor melingkar.
const USE_REAL_RN = new Set([SHIM, path.join(__dirname, 'src', 'components', 'common', 'themed-alert.tsx')].map(norm));

const defaultResolve = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const origin = norm(context.originModulePath);
  if (moduleName === 'react-native' && origin.startsWith(SRC_DIR) && !USE_REAL_RN.has(origin)) {
    // Batas ukuran font sistem & Alert bergaya SiPrak (lihat src/lib/react-native-shim.js).
    return { type: 'sourceFile', filePath: SHIM };
  }
  return (defaultResolve ?? context.resolveRequest)(context, moduleName, platform);
};

module.exports = config;
