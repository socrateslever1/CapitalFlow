import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { parseWalletMoney, parseWalletRate, parseWalletSignedMoney } from '../../features/wallet/utils/parseWalletMoney';
import { buildSourceReferenceDisplay } from '../../domain/sources/sourceReferenceDisplay';
import { formatLiveBrazilianCents, formatLiveBrazilianMoney, isAllowedFinancialInputDraft } from '../../features/wallet/utils/liveBrazilianMoneyInput';

test('principal, custos e juros calculam expressões sem arredondamento prematuro', () => {
  const examples: Array<[string, number]> = [
    ['700+200', 900],
    ['700+4,99%', 734.93],
    ['700-4,99%', 665.07],
    ['700×2', 1400],
    ['700÷2', 350],
    ['(700+200)*2', 1800],
    ['0,1+0,2', 0.3],
  ];
  for (const [input, expected] of examples) assert.equal(parseWalletMoney(input), expected);
  assert.equal(parseWalletRate('4,999999'), 4.999999);
  assert.equal(parseWalletSignedMoney('100-150'), -50);
  assert.equal(parseWalletSignedMoney('-200+50'), -150);
  assert.equal(parseWalletRate('700+4,99%'), 734.93);
  assert.throws(() => parseWalletMoney('1/0'));
  assert.throws(() => parseWalletRate('2**8'));
  assert.throws(() => parseWalletMoney('100+'));
  assert.throws(() => parseWalletMoney('495,611'));
});

test('calculadora inserida em todos os campos monetários principais do contrato', () => {
  const section = readFileSync('components/forms/LoanFormFinancialSection.tsx', 'utf8');
  const card = readFileSync('components/forms/LoanFundingCostFields.tsx', 'utf8');
  const preview = readFileSync('components/forms/LoanFormFinancialSection.preview.tsx', 'utf8');
  const inputs = readFileSync('components/forms/FinancialCalculatorInput.tsx', 'utf8');
  assert.match(section, /FinancialCalculatorInput required type="text" min="0.01" step="0.01" value=\{formData.principal/);
  assert.match(section, /FinancialCalculatorInput rate required type="text" step="0.01" value=\{formData.interestRate/);
  assert.match(section, /FinancialCalculatorInput rate type="text" step="0.1" value=\{formData.finePercent/);
  assert.match(section, /FinancialCalculatorInput rate type="text" step="0.1" value=\{formData.dailyInterestPercent/);
  assert.match(section, /FinancialCalculatorInput rate type="text"[^>]*value=\{formData.fundingMonthlyRate/);
  assert.match(section, /FinancialCalculatorInput type="text"[^>]*value=\{formData.fundingInstallmentValue/);
  assert.match(section, /FinancialCalculatorInput type="text"[^>]*value=\{formData.fundingTotalPayable/);
  assert.match(section, /FinancialCalculatorInput rate type="text"[^>]*value=\{formData.customerMarginPercent/);
  assert.equal((card.match(/<FinancialCalculatorInput/g) || []).length, 3);
  assert.match(preview, /<FinancialCalculatorInput/);
  assert.match(inputs, /setCustomValidity/);
  assert.match(inputs, /onBlur=\{commit\}/);
  assert.match(inputs, /onChange\?\.\(\{ target: \{ value: normalized \} \}\)/);
  assert.match(inputs, /Operadores matemáticos/);
  assert.match(section, /Definir parcela do cliente \(R\$\)/);
  assert.match(section, /<FinancialCalculatorInput\s+type="text"\s+placeholder="Ex\.: 150,00"/);
});

test('correção de saldo real é verificada no banco, sem fabricar histórico financeiro', () => {
  const sourcePage = readFileSync('pages/SourcesPage.tsx', 'utf8');
  const controller = readFileSync('hooks/controllers/useSourceController.ts', 'utf8');
  assert.match(sourcePage, /<FinancialCalculatorInput[\s\S]*?fieldLabel="saldo real"/);
  assert.match(sourcePage, /saldo real da fonte/);
  assert.match(sourcePage, /signed/);
  assert.match(controller, /select\('id,balance'\)/);
  assert.match(controller, /maybeSingle\(\)/);
  assert.match(controller, /updated\.balance/);
  assert.doesNotMatch(controller, /delete from.*ledger/i);
});

test('contrato preserva centavos em dinheiro e digitação decimal explícita em taxas', () => {
  const sources = [
    'components/forms/LoanFormFinancialSection.tsx',
    'components/forms/LoanFundingCostFields.tsx',
    'components/forms/LoanFormFinancialSection.preview.tsx',
  ];
  for (const path of sources) {
    const code = readFileSync(path, 'utf8');
    const inputs = code.match(/<FinancialCalculatorInput\b[\s\S]*?\/>/g) || [];
    assert.ok(inputs.length > 0, path);
    for (const input of inputs) assert.match(input, /\bcentsEntry\b/, path);
  }
  for (const [digits, expected] of [
    ['1', '0,01'], ['8', '0,08'], ['880', '8,80'],
    ['70025', '700,25'], ['1250', '12,50'],
    ['499', '4,99'],
  ]) {
    assert.equal(formatLiveBrazilianCents(digits)?.value, expected);
  }
  assert.equal(parseWalletMoney('700,25'), 700.25);
  assert.equal(parseWalletRate('8,80'), 8.8);
  assert.equal(parseWalletRate('4,99'), 4.99);
  assert.equal(isAllowedFinancialInputDraft('Google'), false);
  assert.equal(isAllowedFinancialInputDraft('100abc'), false);
  assert.equal(isAllowedFinancialInputDraft('700+4,99%'), true);
  assert.equal(isAllowedFinancialInputDraft('1.250,00'), true);
});

test('fontes com cartão exibem crédito real sem reclassificar saldo contábil', () => {
  const section = readFileSync('components/forms/LoanFormFinancialSection.tsx', 'utf8');
  assert.match(section, /can_manage_capital_source_wallet_origins/);
  assert.match(section, /capital_source_wallet_references/);
  assert.match(section, /\.in\('source_id', ids\)/);
  assert.match(section, /personalWalletService\.loadOverview\(\)/);
  assert.match(section, /buildSourceReferenceDisplay/);
  assert.match(section, /Crédito disponível no cartão vinculado/);
  assert.match(section, /Saldo operacional da fonte/);
  assert.match(section, /O total financiado será lançado no cartão vinculado e consumirá o crédito disponível/);
  const source = { balance: 0 };
  const cards = [{ id: 'card-nu', nickname: 'Nu', status: 'ACTIVE', available_limit: 6982.5 }];
  const display = buildSourceReferenceDisplay(
    [{ source_id: 'fonte-nu', target_kind: 'CARD', target_id: 'card-nu', allocated_amount: null }],
    [], cards,
  );
  assert.equal(display?.entries[0]?.available, 6982.5);
  assert.equal(display?.total, 6982.5);
  assert.equal(source.balance, 0, 'crédito não modifica o caixa da fonte');
  assert.equal(buildSourceReferenceDisplay(
    [{ source_id: 'fonte-nu', target_kind: 'CARD', target_id: 'card-nu', allocated_amount: null }],
    [], [],
  )?.total, null, 'cartão ausente não pode ser tratado como crédito zero');
});


test('taxas aceitam casas fracionárias e símbolo percentual sem escala indevida', () => {
  for (const [raw, expected] of [['25,5',25.5],['25.5',25.5],['25,5%',25.5],['2,75',2.75],['0,5',0.5],['30',30],['25.555',25.555],['25,555',25.555],['1.234,56',1234.56],['4,999999',4.999999],['25,5+2,75',28.25],['700+4,99%',734.93]] as const) {
    assert.equal(parseWalletRate(raw), expected, raw);
  }
  assert.equal(parseWalletMoney('495.611'), 495611);
  for (const raw of ['25,,5','1/0','25,1234567','-1','abc']) assert.throws(() => parseWalletRate(raw), undefined, raw);
  const component = readFileSync('components/forms/FinancialCalculatorInput.tsx', 'utf8');
  assert.match(component, /if \(rate\) \{\s*setDraft\(raw\);\s*setError\(''\);\s*input\.setCustomValidity\(''\);\s*return;/);
  assert.match(component, /if \(!rate && centsEntry && e\.key === 'Backspace'\)/);
  assert.ok(component.includes('const inserted = !rate &&'));
});


test('indicadores acompanham valor confirmado sem alterar rascunho ou escala financeira', () => {
  const component = readFileSync('components/forms/FinancialCalculatorInput.tsx', 'utf8');
  const section = readFileSync('components/forms/LoanFormFinancialSection.tsx', 'utf8');
  assert.ok(component.includes('value={editing ? draft : displayValue(true)}'));
  assert.ok(component.includes("return withIndicator ? formatted + '%' : formatted"));
  assert.ok(component.includes("return currencyIndicator && withIndicator ? 'R$ ' + formatted : formatted"));
  assert.ok(component.includes('const current = displayValue();'));
  assert.ok(!component.includes('right-11 top-1/2'));
  assert.ok(!component.includes('pr-20'));
  assert.ok(section.includes('grid-cols-1 min-[360px]:grid-cols-2'));
  assert.ok(section.includes('centsEntry={false} currencyIndicator')); // principal em inteiro, paridade SimpleCapital
  for (const [raw, expected] of [['30','30%'],['30,5%','30,5%'],['0,5','0,5%'],['25.555','25,555%'],['1234','1234%'],['4,999999','4,999999%']] as const) {
    const formatted = parseWalletRate(raw).toLocaleString('pt-BR', { useGrouping: false, maximumFractionDigits: 6 });
    assert.equal(formatted + '%', expected);
    assert.equal(parseWalletRate(formatted), parseWalletRate(raw));
    assert.equal(parseWalletRate(formatted + '%'), parseWalletRate(raw));
  }
  assert.equal(formatLiveBrazilianCents('200')?.value, '2,00');
  assert.equal(formatLiveBrazilianMoney('1000', 4)?.value, '1.000,00');
});
