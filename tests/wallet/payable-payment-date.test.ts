import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resolveRetroactivePaymentDate } from '../../services/personalWallet.service';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('resolveRetroactivePaymentDate omite p_payment_date quando a data e hoje ou ausente (compatibilidade remota)', () => {
  assert.equal(resolveRetroactivePaymentDate(undefined, '2026-12-08'), null);
  assert.equal(resolveRetroactivePaymentDate(null, '2026-12-08'), null);
  assert.equal(resolveRetroactivePaymentDate('', '2026-12-08'), null);
  assert.equal(resolveRetroactivePaymentDate('2026-12-08', '2026-12-08'), null);
});

test('resolveRetroactivePaymentDate retorna YYYY-MM-DD para datas retroativas validas', () => {
  assert.equal(resolveRetroactivePaymentDate('2026-12-05', '2026-12-08'), '2026-12-05');
  assert.equal(resolveRetroactivePaymentDate('2026-11-30', '2026-12-08'), '2026-11-30');
});

test('resolveRetroactivePaymentDate rejeita datas futuras e datas invalidas', () => {
  assert.throws(
    () => resolveRetroactivePaymentDate('2026-12-09', '2026-12-08'),
    /agendados/i,
  );
  assert.throws(
    () => resolveRetroactivePaymentDate('2026-02-30', '2026-12-08'),
    /data de pagamento válida/i,
  );
  assert.throws(
    () => resolveRetroactivePaymentDate('08/12/2026', '2026-12-08'),
    /data de pagamento válida/i,
  );
});

test('migration de data de pagamento atualiza as 3 RPCs sem sobrecarga e bloqueia datas futuras', () => {
  const sql = read('supabase/migrations/20261208180000_wallet_payable_payment_date.sql');

  for (const fnName of [
    'personal_wallet_pay_payable',
    'personal_wallet_pay_payable_from_card',
    'personal_wallet_pay_payable_split',
  ]) {
    assert.match(sql, new RegExp(`DROP FUNCTION IF EXISTS public\\.${fnName}\\(`));
    assert.match(sql, new RegExp(`CREATE FUNCTION public\\.${fnName}\\([\\s\\S]*?p_payment_date date DEFAULT NULL`));
    assert.match(sql, new RegExp(`REVOKE ALL ON FUNCTION public\\.${fnName}\\([\\s\\S]*?FROM PUBLIC, anon;`));
    assert.match(sql, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fnName}\\([\\s\\S]*?TO authenticated;`));
  }

  assert.match(sql, /America\/Manaus/);
  assert.match(sql, /v_pay_date > v_today/);
});

test('WalletPayablesPanel e WalletPayablesPage suportam data atual, retroativa, agendamento futuro e atualizacao imediata pos-RPC', () => {
  const panel = read('components/wallet/WalletPayablesPanel.tsx');
  const page = read('features/wallet/pages/WalletPayablesPage.tsx');
  const service = read('services/personalWallet.service.ts');

  assert.match(panel, /Data do pagamento/);
  assert.match(panel, /type="date"/);
  assert.match(panel, /Agendar pagamento/);
  assert.match(panel, /onSchedulePayable/);
  assert.match(panel, /Data retroativa:/);
  assert.match(panel, /Data futura:/);

  assert.match(page, /onSchedulePayable=/);
  assert.match(page, /personalWalletService\.createPendingOperation/);
  assert.match(page, /direction:\s*'OUT'/);
  assert.match(page, /patchData\(current =>/);
  assert.match(page, /notifyFinancialDataChanged\(\{\s*wallet:\s*true\s*\}\)/);

  assert.match(service, /const retroactiveDate = resolveRetroactivePaymentDate\(input\.paymentDate\)/);
  assert.match(service, /p_payment_date:\s*retroactiveDate/);
});
