import { router } from 'expo-router';
import { useState } from 'react';

import {
  AuthButton,
  AuthError,
  AuthField,
  AuthLink,
  AuthShell,
} from '@/components/auth/auth-form';
import { useAuth } from '@/context/AuthContext';

const NIM_PATTERN = /^\d{6,20}$/;

export default function RegisterScreen() {
  const { register } = useAuth();

  const [nama, setNama] = useState('');
  const [nim, setNim] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  /** Validasi sisi klien; validasi email & password dasar ada juga di AuthContext. */
  function validate(): string {
    if (!nama.trim()) return 'Nama lengkap wajib diisi.';
    if (!NIM_PATTERN.test(nim.trim())) {
      return 'NIM harus berupa angka (6-20 digit).';
    }
    if (password !== confirmPassword) {
      return 'Konfirmasi kata sandi tidak sama.';
    }
    return '';
  }

  async function handleRegister() {
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      await register({ nama, nim, email, password });
      // Berhasil: pengguna otomatis login, guard di _layout memindahkan ke aplikasi.
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Gagal mendaftar.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthShell
      title="Daftar Akun"
      subtitle="Silakan isi kolom-kolom di bawah ini untuk membuat akun Anda"
      variant="large"
    >
      <AuthField
        label="Nama Lengkap"
        required
        value={nama}
        onChangeText={setNama}
        placeholder="Masukkan nama lengkap Anda"
        autoCapitalize="words"
        autoComplete="name"
        editable={!submitting}
      />

      <AuthField
        label="NIM"
        required
        value={nim}
        onChangeText={setNim}
        placeholder="Masukkan NIM Anda"
        keyboardType="number-pad"
        editable={!submitting}
      />

      <AuthField
        label="Email"
        required
        value={email}
        onChangeText={setEmail}
        placeholder="Masukkan email untuk akun Anda"
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        editable={!submitting}
      />

      <AuthField
        label="Kata Sandi"
        required
        value={password}
        onChangeText={setPassword}
        placeholder="Masukkan kata sandi untuk akun Anda"
        autoCapitalize="none"
        autoComplete="new-password"
        password
        textContentType="newPassword"
        editable={!submitting}
      />

      <AuthField
        label="Konfirmasi Kata Sandi"
        required
        value={confirmPassword}
        onChangeText={setConfirmPassword}
        placeholder="Masukkan ulang kata sandi"
        autoCapitalize="none"
        password
        editable={!submitting}
        onSubmitEditing={handleRegister}
        returnKeyType="go"
      />

      <AuthError message={error} />

      <AuthButton title="Daftar" onPress={handleRegister} loading={submitting} spaced />

      <AuthLink
        prompt="Sudah punya akun?"
        action="Lanjut masuk"
        onPress={() => router.replace('/login')}
      />
    </AuthShell>
  );
}
