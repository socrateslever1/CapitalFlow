import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

/**
 * Pedido 24/12/2026 ("Cadê a data de recebimento" na folha Pagamento de
 * fatura): toda folha de conferência/pagamento/recebimento mostra a data
 * editável, pré-preenchida com a data da notificação ou hoje em
 * America/Manaus, e a data é usada de fato no registro (RPC/lançamento).
 */
test('folha Pagamento de fatura tem data do pagamento editável e usa no registro', () => {
  const modal = read('components/wallet/PayInvoiceModal.tsx');
  assert.match(modal, /Data do pagamento/);
  assert.match(modal, /type="date" max=\{businessDateInManaus\(\)\}/);
  assert.match(modal, /useState\(initialDate \|\| businessDateInManaus\(\)\)/);
  assert.match(modal, /onPay\(card\.id, activeMonth, account, amount, operation\.current\.id, paymentDate\)/);
  // Data entra na assinatura: trocar a data não reaproveita a baixa anterior.
  assert.match(modal, /amount\.toFixed\(2\), paymentDate, remainderMode/);
  for (const caller of ['features/wallet/pages/WalletCardsPage.tsx', 'pages/PersonalWalletPage.tsx']) {
    assert.match(read(caller), /payInvoicePartial\(cardId, (?:month|dueMonth), accountId, amount, requestId, paymentDate\)/);
  }
});

test('conferência do radar usa a data da notificação na baixa de fatura', () => {
  const review = read('features/wallet/components/BankNoticeSuggestion.tsx');
  assert.match(review, /const \[date, setDate\] = useState\(\(\) => localIsoDate\(item\.at\)\)/);
  assert.match(review, /invoiceAccountId === 'MANUAL' \? null : invoiceAccountId, amount, requestId, date\)/);
  assert.match(review, /classification === 'INVOICE' \? 'Data do pagamento' : 'Data'/);
});

test('demais folhas de pagamento/recebimento têm data visível e ligada ao registro', () => {
  const movement = read('components/wallet/AccountMovementModal.tsx');
  assert.match(movement, /Data do pagamento/);
  assert.match(movement, /payInvoicePartial\([\s\S]*?requestIdFor\(signature\), date,/);

  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  assert.match(income, /Data do recebimento/);
  assert.match(income, /useState\(notificationPrefill\?\.date \|\| today\(\)\)/);
  assert.match(income, /confirmAgreementReceipt\(agreement, installment, amount, false, destination, receiptDate\)/);
  assert.match(income, /setPaymentModal\(\{ loan: selected\.loan, inst: selected\.inst, calculations, paymentDate: receiptDate \}\)/);

  const transfer = read('features/wallet/components/CapitalSourceTransferModal.tsx');
  assert.match(transfer, /Data da movimentação/);
  assert.match(transfer, /operationDate,/);

  const recurring = read('components/wallet/RecurringIncomePanel.tsx');
  assert.match(recurring, /Data do recebimento/);
  assert.match(recurring, /postRecurringIncome\(x\.id,month\(\),generateUUID\(\),receiptDate\)/);

  const pix = read('components/wallet/WalletPixCharge.tsx');
  assert.match(pix, /Data do recebimento/);
  assert.match(pix, /receiptDate\}T12:00:00-04:00/);
});

test('recebimento de contrato pré-preenche a data e hoje é Manaus, não UTC', () => {
  const hook = read('components/modals/payment/hooks/usePaymentManagerState.ts');
  assert.match(hook, /data\?\.paymentDate \|\| businessDateInManaus\(\)/);
  assert.doesNotMatch(hook, /useState\(toISODateOnlyUTC\(new Date\(\)\)\)/);
  assert.match(read('hooks/useUiState.ts'), /paymentDate\?: string/);
});

test('acordo recebe a data escolhida e recusa data futura', () => {
  const service = read('features/agreements/services/agreementService.ts');
  assert.match(service, /p_payment_date: storedPaymentDate/);
  assert.match(service, /paymentDate < agreementPaymentDate\(\)/);
  assert.match(read('features/agreements/services/agreementReceiptFlow.ts'), /paymentDate\?: string/);
});

test('serviço envia p_payment_date só retroativo e traduz migration pendente', () => {
  const service = read('services/personalWallet.service.ts');
  for (const rpc of ['personal_wallet_pay_invoice_partial', 'capital_source_transfer_to_wallet', 'personal_wallet_post_recurring_income']) {
    assert.ok(service.includes(`supabase.rpc('${rpc}'`), rpc);
  }
  assert.match(service, /resolveRetroactivePaymentDate\(paymentDate\)/);
  assert.match(service, /resolveRetroactivePaymentDate\(input\.operationDate\)/);
  assert.match(service, /p_payment_date: retroactiveDate/);
  assert.match(service, /p_operation_date: retroactiveDate/);
  assert.match(service, /aguarda atualização do banco de dados/);
});

test('migration adiciona data às 3 RPCs sem sobrecarga e bloqueia futuro', () => {
  const sql = read('supabase/migrations/20261224020000_wallet_payment_date_invoice_capital_recurring.sql');
  for (const [fn, args] of [
    ['personal_wallet_pay_invoice_partial', 'uuid, date, uuid, numeric, uuid'],
    ['capital_source_transfer_to_wallet', 'uuid, uuid, uuid, numeric, uuid'],
    ['personal_wallet_post_recurring_income', 'uuid, date, uuid'],
  ] as const) {
    assert.ok(sql.includes(`DROP FUNCTION IF EXISTS public.${fn}(${args});`), fn);
    assert.ok(sql.includes(`CREATE FUNCTION public.${fn}(`), fn);
  }
  assert.match(sql, /p_payment_date date DEFAULT NULL/);
  assert.match(sql, /p_operation_date date DEFAULT NULL/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS payment_date date/);
  assert.match(sql, /ADD COLUMN IF NOT EXISTS operation_date date/);
  // Data vira a data do lançamento no extrato, não só um campo decorativo.
  assert.match(sql, /'Cartao de credito',v_pay_date,v_paid_ts/);
  assert.match(sql, /'Movimentação interna de Capital', v_day, v_occurred_ts/);
  assert.match(sql, /v_income\.category,v_pay_date,p_request_id/);
  assert.equal((sql.match(/Data futura deve ser agendada/g) || []).length, 3);
  assert.doesNotMatch(sql, /GRANT EXECUTE[^;]*TO anon/);
});
