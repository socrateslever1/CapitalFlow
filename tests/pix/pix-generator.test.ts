import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateCRC16,
  detectPixKeyKind,
  generatePixCopiaECola,
  isValidBrazilianCPF,
  normalizePixKey,
} from '../../utils/pixGenerator';

test('celular de 11 dígitos sem +55 é normalizado para E.164 (+55...) no BR Code', () => {
  // Número fictício que não é CPF válido (falha no módulo 11)
  const phone = '11987654321';
  assert.equal(isValidBrazilianCPF(phone), false);
  assert.equal(detectPixKeyKind(phone), 'PHONE');
  assert.equal(normalizePixKey(phone), '+5511987654321');

  const payload = generatePixCopiaECola({
    pixKey: phone,
    merchantName: 'CapitalFlow Teste',
    merchantCity: 'Manaus',
    amount: 1300,
    txid: 'CF123456',
    description: 'PARC 1',
  });

  assert.match(payload, /^00020126/);
  assert.ok(payload.includes('0014br.gov.bcb.pix0114+5511987654321'));
  assert.ok(payload.includes('54071300.00'));
  assert.ok(payload.includes('5802BR'));
  assert.match(payload, /6304[0-9A-F]{4}$/);
  assert.equal(calculateCRC16(payload.slice(0, -4)), payload.slice(-4));
});

test('telefone com máscara ou +55 explícito preserva E.164 corretamente', () => {
  assert.equal(normalizePixKey('(11) 98765-4321'), '+5511987654321');
  assert.equal(normalizePixKey('+55 11 98765-4321'), '+5511987654321');
  assert.equal(normalizePixKey('1133334444'), '+551133334444');
});

test('CPF válido de 11 dígitos não recebe +55', () => {
  const validCpf = '52998224725';
  assert.equal(isValidBrazilianCPF(validCpf), true);
  assert.equal(detectPixKeyKind(validCpf), 'CPF');
  assert.equal(normalizePixKey(validCpf), validCpf);
  assert.equal(normalizePixKey('529.982.247-25'), validCpf);
});

test('forçar tipo PHONE ou CPF sobrescreve detecção automática em colisão de 11 dígitos', () => {
  const validCpf = '52998224725';
  assert.equal(normalizePixKey(validCpf, 'PHONE'), '+5552998224725');
  assert.equal(normalizePixKey('11987654321', 'CPF'), '11987654321');
});

test('e-mail, CNPJ e chave aleatória EVP são preservados sem alteração indevida', () => {
  assert.equal(normalizePixKey('PIX@Example.com'), 'pix@example.com');
  assert.equal(normalizePixKey('11.222.333/0001-81'), '11222333000181');
  assert.equal(
    normalizePixKey('123e4567-e89b-12d3-a456-426614174000'),
    '123e4567-e89b-12d3-a456-426614174000',
  );
});
