import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { advanceOriginKey, chooseAdvanceOrigin, validateAdvanceOrigin, type CapitalAdvanceOrigin } from '../../domain/finance/capitalAdvanceOrigins';

const makeOrigin = (overrides: Partial<CapitalAdvanceOrigin>): CapitalAdvanceOrigin => ({
  kind: 'SOURCE', origin_id: 'source', source_id: 'source', label: 'Fixture', institution: 'Fixture',
  logo_url: null, available: -20, selectable: true, detail: 'Saldo da fonte', ...overrides,
});
const source = makeOrigin({});
const account = makeOrigin({kind: 'ACCOUNT', origin_id: 'account', source_id: 'shared', available: 200});
const card = makeOrigin({kind: 'CARD', origin_id: 'card', source_id: 'shared', available: 50});

test('separates a bank account and card even if they share a legacy source', () => {
  assert.notEqual(advanceOriginKey(account), advanceOriginKey(card));
  assert.equal(chooseAdvanceOrigin([account, card], 'shared', 'CREDIT_CARD'), 'CARD:card');
  assert.equal(chooseAdvanceOrigin([account, card], 'shared', 'BANK_ACCOUNT_DEBIT'), 'ACCOUNT:account');
  assert.equal(chooseAdvanceOrigin([account, card], 'shared'), '');
  assert.equal(chooseAdvanceOrigin([source], 'source'), 'SOURCE:source');
});

test('validates cash, credit with costs and independent negative capital separately', () => {
  assert.equal(validateAdvanceOrigin(source, 100, 100), null);
  assert.equal(validateAdvanceOrigin(account, 200, 200), null);
  assert.equal(validateAdvanceOrigin(account, 200.01, 200.01), null);
  assert.equal(validateAdvanceOrigin(card, 40, 45), null);
  assert.equal(validateAdvanceOrigin(card, 50, 50.01), null);
  assert.ok(validateAdvanceOrigin(card, 40, 30));
  assert.ok(validateAdvanceOrigin(card, NaN, 45));
  assert.ok(validateAdvanceOrigin({...card, selectable: false}, 40, 40));
  assert.ok(validateAdvanceOrigin({...card, available: null}, 40, 40));
  assert.ok(validateAdvanceOrigin(source, 1.001, 1.001));
});

test('new advance uses one server mutation and routes reversal through the original origin', () => {
  const service = readFileSync('services/contracts.service.ts', 'utf8');
  const advance = service.slice(service.indexOf('async addAporte'), service.indexOf('async markAsBilled'));
  assert.match(advance, /rpc\('process_wallet_capital_advance_v1'/);
  assert.equal((advance.match(/supabase\.rpc\(/g) || []).length, 1);
  assert.match(advance, /isAdvanceSignatureUnavailable/);
  assert.match(advance, /p_operation_date: normalizedDate/);
  assert.match(advance, /p_card_installments: normalizedInstallments/);
  assert.match(advance, /p_pass_card_fee_to_client: normalizedPassFee/);
  assert.match(advance, /rpc\('process_wallet_capital_advance_v1', routedParams\)/);
  assert.doesNotMatch(advance, /rpc\('process_wallet_capital_advance_v1', baseParams\)/);
  assert.match(advance, /Atualize o banco de dados para registrar aportes com juros e auditoria integrados/);
  assert.match(advance, /data\?\.success !== true/);
  const modal = readFileSync('components/modals/NewAporteModal.tsx','utf8');
  assert.match(modal, /<BankLogo/);
  assert.match(modal, /listAporteOrigins/);
  assert.match(modal, /validateAdvanceOrigin/);
  const sql = readFileSync('supabase/migrations/20261129043000_wallet_capital_advance_v1_card_options.sql','utf8');
  assert.match(sql, /v_kind\s*=\s*'SOURCE'\s+then\s+update public\.fontes/);
  assert.match(sql, /personal_wallet_create_expense/);
  assert.match(sql, /private\.capital_advance_wallet_routes/);
  assert.match(sql, /revoke all on function public\.process_wallet_capital_advance_v1\([\s\S]*?\)\s+from public, anon/);
  assert.doesNotMatch(sql, /v_account\.balance < p_amount/);
  assert.doesNotMatch(sql, /credit_limit-v_card\.used_limit,2\) < v_total/);
  assert.doesNotMatch(sql, /personal_wallet_ensure_capital_source\(p_origin_id\)/);
  assert.doesNotMatch(sql, /insert into public\.fontes\(profile_id, name, type, balance\) values\(p_profile_id, left\(v_card\.nickname/);
  const selector = readFileSync('supabase/migrations/20261129184500_allow_negative_card_availability.sql', 'utf8');
  assert.match(selector, /round\(c\.credit_limit-c\.used_limit,2\)/);
  assert.doesNotMatch(selector, /greatest\(0/);
});

test('aumento de capital na edição: contrato recebe o aporte e o cartão a compra com custo', () => {
  const cardWithLimit = makeOrigin({ kind: 'CARD', origin_id: 'card-edit', source_id: 'card-source', available: 600 });
  assert.equal(validateAdvanceOrigin(cardWithLimit, 500, 524.95), null); // 500 no contrato, 524,95 no cartão
  assert.equal(validateAdvanceOrigin({ ...cardWithLimit, available: 520 }, 500, 524.95), null); // posição negativa é permitida
  assert.ok(validateAdvanceOrigin(cardWithLimit, 500, 499.99)); // o cartão nunca cobra menos que o aporte
});

test('edição de contrato: aumento usa a RPC do aporte roteado e a redução segue a RPC antiga', () => {
  const service = readFileSync('services/contracts.service.ts', 'utf8');
  const routed = service.indexOf('routedAdvance');
  const legacy = service.indexOf("rpc('process_contract_capital_edit_v1'");
  assert.ok(routed > 0 && legacy > routed, 'aporte roteado deve ser decidido antes da RPC antiga');
  assert.match(service.slice(routed, legacy), /additionalCapital > 0 && routedAdvance[\s\S]*contractsService\.addAporte\(/);
  assert.match(service.slice(legacy, legacy + 400), /p_target_principal: requestedPrincipal/);

  const hook = readFileSync('features/loans/hooks/useLoanForm.ts', 'utf8');
  assert.match(hook, /validateAdvanceOrigin\(origin \?\? undefined, delta, cardTotal\)/);
  assert.match(hook, /capitalAdvance: \{ originKind: origin\.kind, originId: origin\.origin_id/);
  // origem e custo ficam fora de formData: não contam como "outra alteração" do contrato.
  assert.match(hook, /useState<CapitalAdvanceDraft>/);

  const section = readFileSync('components/forms/LoanFormFinancialSection.tsx', 'utf8');
  assert.match(section, /advanceAmount > 0 \?[\s\S]*<CapitalAdvanceOriginFields/);
  const fields = readFileSync('components/forms/CapitalAdvanceOriginFields.tsx', 'utf8');
  assert.match(fields, /listAporteOrigins/);
  assert.match(fields, /<LoanFundingCostFields/);
  assert.match(fields, /<BankLogo/);
  // O custo do cartão não sobrevive a uma mudança do valor do aporte, e o rascunho não vaza entre contratos.
  assert.match(fields, /lastAmount\.current === amount[\s\S]*total: '', fee: ''/);
  assert.match(hook, /setCapitalAdvance\(EMPTY_CAPITAL_ADVANCE_DRAFT\); \}, \[initialData\?\.id\]\)/);
});

test('novo aporte valida data retroativa, parcelamento no cartão (1..48x) e repasse opcional de taxa', () => {
  const cardWithLimit = makeOrigin({ kind: 'CARD', origin_id: 'card-opt', source_id: 'card-src', available: 1000 });
  // Data retroativa válida + parcelado em 6x + repasse de taxa
  assert.equal(
    validateAdvanceOrigin(cardWithLimit, 500, 540, {
      operationDate: '2026-11-20',
      maxDate: '2026-11-29',
      cardInstallments: 6,
      passCardFeeToClient: true,
    }),
    null,
  );
  // Data futura rejeitada
  assert.ok(validateAdvanceOrigin(cardWithLimit, 500, 540, { operationDate: '2026-12-01', maxDate: '2026-11-29' }));
  // Parcelas fora do intervalo rejeitadas
  assert.ok(validateAdvanceOrigin(cardWithLimit, 500, 540, { cardInstallments: 0 }));
  assert.ok(validateAdvanceOrigin(cardWithLimit, 500, 540, { cardInstallments: 49 }));
  // Parcelamento e repasse rejeitados fora do cartão
  assert.ok(validateAdvanceOrigin(account, 100, 100, { cardInstallments: 3 }));
  assert.ok(validateAdvanceOrigin(account, 100, 100, { passCardFeeToClient: true }));
  assert.ok(validateAdvanceOrigin(source, 100, 100, { cardInstallments: 2 }));

  // Verifica contrato da migration aditiva (drop overload 9 args + 12 args com defaults + snapshot de juros + revoke)
  const migration = readFileSync('supabase/migrations/20261129043000_wallet_capital_advance_v1_card_options.sql', 'utf8');
  assert.match(migration, /drop function if exists public\.process_wallet_capital_advance_v1\(/i);
  assert.match(migration, /p_operation_date date default null/);
  assert.match(migration, /p_card_installments integer default 1/);
  assert.match(migration, /p_pass_card_fee_to_client boolean default false/);
  assert.match(migration, /'interest_remaining',\s*round\(coalesce\(v_inst\.interest_remaining,\s*0\)\s*\+\s*v_client_fee,\s*2\)/);
  assert.match(migration, /revoke all on function public\.process_wallet_capital_advance_v1\([\s\S]*?\) from public, anon;/i);
});
