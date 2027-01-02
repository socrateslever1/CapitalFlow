import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  BUSINESS_REALTIME_TABLES,
  WALLET_REALTIME_TABLES,
  realtimeReconnectDelayMs,
  walletRealtimeFilterColumn,
} from '../../hooks/appRealtimePolicy';

test('espera de reconexão cresce e para no teto de 30s', () => {
  assert.equal(realtimeReconnectDelayMs(0), 2_000);
  assert.equal(realtimeReconnectDelayMs(1), 4_000);
  assert.equal(realtimeReconnectDelayMs(2), 8_000);
  assert.equal(realtimeReconnectDelayMs(3), 16_000);
  assert.equal(realtimeReconnectDelayMs(4), 30_000);
  assert.equal(realtimeReconnectDelayMs(20), 30_000);
});

test('tabelas observadas cobrem Carteira e negócio com o filtro do dono certo', () => {
  assert.equal(WALLET_REALTIME_TABLES.length, 14);
  assert.equal(walletRealtimeFilterColumn('personal_wallet_recurring_incomes'), 'user_id');
  assert.equal(walletRealtimeFilterColumn('personal_wallet_recurring_receipts'), 'user_id');
  assert.equal(walletRealtimeFilterColumn('personal_wallet_expenses'), 'owner_user_id');
  assert.deepEqual(
    BUSINESS_REALTIME_TABLES.map(({ table, filterColumn }) => [table, filterColumn]),
    [
      ['clientes', 'owner_id'],
      ['contratos', 'owner_id'],
      ['parcelas', 'profile_id'],
      ['acordos_inadimplencia', 'profile_id'],
      ['acordo_parcelas', 'profile_id'],
    ],
  );
});
