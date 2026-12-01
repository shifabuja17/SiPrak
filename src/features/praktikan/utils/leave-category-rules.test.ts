import assert from 'node:assert/strict';
import { test } from 'node:test';

import { categoryAlias, isSelfIllnessReason } from './leave-category-rules';

test('alasan sakit diri sendiri dikenali', () => {
  assert.equal(isSelfIllnessReason('Saya demam tinggi dan perlu berobat ke klinik pada hari tersebut.'), true);
  assert.equal(isSelfIllnessReason('Izin kak, saya sakit'), true);
  assert.equal(isSelfIllnessReason('Lagi kurang enak badan, mau ke dokter.'), true);
  assert.equal(isSelfIllnessReason('Saya harus dirawat inap di rumah sakit'), true);
  assert.equal(isSelfIllnessReason('Diare dari semalam'), true);
});

test('bukan sakit diri sendiri tidak dipaksa Sakit', () => {
  assert.equal(isSelfIllnessReason('Ibu saya sakit dan harus dirawat di rumah sakit'), false);
  assert.equal(isSelfIllnessReason('Menemani nenek berobat'), false);
  assert.equal(isSelfIllnessReason('Ada lomba debat mewakili fakultas'), false);
  assert.equal(isSelfIllnessReason('Bukan karena sakit, motor saya mogok'), false);
  assert.equal(isSelfIllnessReason('Ban bocor di jalan'), false);
});

test('jawaban model dipetakan ke kategori resmi', () => {
  assert.equal(categoryAlias('Kesehatan'), 'Sakit');
  assert.equal(categoryAlias('izin sakit'), 'Sakit');
  assert.equal(categoryAlias('Izin'), null);
});
