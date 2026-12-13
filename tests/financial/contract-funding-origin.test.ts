import assert from 'node:assert/strict';
import test from 'node:test';
import {
  choiceValueFor, encodeWalletChoice, isLegacyLinkedSource, isWalletOriginSelectable, originForSourceChoice,
  parseWalletChoice, projectedAvailability, toCreateContractV2Args, walletOriginSubtitle,
} from '../../domain/finance/contractFundingOrigin';
import type { CapitalAdvanceOrigin } from '../../domain/finance/capitalAdvanceOrigins';

const ID = '3f2b8a1e-5c4d-4e7a-9b6f-1a2b3c4d5e6f';
const origin = (o: Partial<CapitalAdvanceOrigin>): CapitalAdvanceOrigin => ({
  kind: 'ACCOUNT', origin_id: ID, source_id: null, label: 'Fixture', institution: 'Fixture', logo_url: null, available: 100, selectable: true, detail: '', ...o,
});
const none = new Set<string>();

test('a escolha de conta e cartão carrega o tipo; nunca se confunde com o id de uma fonte', () => {
  assert.equal(encodeWalletChoice('ACCOUNT', ID), `ACCOUNT:${ID}`);
  assert.deepEqual(parseWalletChoice(`CARD:${ID.toUpperCase()}`), { kind: 'CARD', id: ID });
  assert.equal(parseWalletChoice(ID), null);          // id puro é fonte
  assert.equal(parseWalletChoice(''), null);          // vazio é Capital padrão
  assert.equal(parseWalletChoice('ACCOUNT:not-a-uuid'), null);
  assert.equal(choiceValueFor({ kind: 'ACCOUNT', id: ID }, ''), `ACCOUNT:${ID}`);
  assert.equal(choiceValueFor({ kind: 'DEFAULT' }, ''), '');
  assert.equal(choiceValueFor({ kind: 'SOURCE', id: ID }, ID), ID);
});

test('fonte independente usa a origem direta; fonte com vínculo ou cartão segue o fluxo anterior', () => {
  const links = { cardSourceIds: new Set(['card-src']), accountSourceIds: new Set(['acc-src']), walletOriginSourceIds: new Set(['ref-src']) };
  assert.equal(isLegacyLinkedSource({ id: 'free', type: 'BANK' }, links), false);
  assert.equal(isLegacyLinkedSource({ id: 'x', type: 'CARD' }, links), true);
  assert.equal(isLegacyLinkedSource({ id: 'card-src', type: 'BANK' }, links), true);
  assert.equal(isLegacyLinkedSource({ id: 'acc-src', type: 'BANK' }, links), true);
  assert.equal(isLegacyLinkedSource({ id: 'ref-src', type: 'CASH' }, links), true);
  assert.deepEqual(originForSourceChoice('', false), { kind: 'DEFAULT' });
  assert.deepEqual(originForSourceChoice('free', false), { kind: 'SOURCE', id: 'free' });
  assert.equal(originForSourceChoice('card-src', true), null);
});

test('conta e cartão sem fonte são selecionáveis, inclusive com saldo zero ou negativo; indisponível não vira zero', () => {
  assert.equal(isWalletOriginSelectable(origin({ available: 1000 }), none), true);
  assert.equal(isWalletOriginSelectable(origin({ available: 0 }), none), true);
  assert.equal(isWalletOriginSelectable(origin({ available: -200 }), none), true);
  assert.equal(isWalletOriginSelectable(origin({ kind: 'CARD', available: -140 }), none), true);
  assert.equal(isWalletOriginSelectable(origin({ available: null }), none), false);
  assert.equal(isWalletOriginSelectable(origin({ selectable: false }), none), false);
  // conta espelhada em fonte (legado) só pela fonte
  assert.equal(isWalletOriginSelectable(origin({ source_id: 'src' }), new Set([ID])), false);
  // lista de espelhos desconhecida: com vínculo não se oferece (conservador); sem vínculo se oferece
  assert.equal(isWalletOriginSelectable(origin({ source_id: 'src' }), null), false);
  assert.equal(isWalletOriginSelectable(origin({ source_id: null }), null), true);
  // vínculo apenas informativo (sem espelho) é aceito pela emissão direta
  assert.equal(isWalletOriginSelectable(origin({ source_id: 'src' }), none), true);
  assert.equal(walletOriginSubtitle(origin({}), true), 'Saldo em conta');
  assert.equal(walletOriginSubtitle(origin({ kind: 'CARD' }), true), 'Crédito disponível');
});

test('disponibilidade projetada aceita resultado negativo e ignora dado ausente', () => {
  assert.equal(projectedAvailability(700, 900), -200);
  assert.equal(projectedAvailability(660, 800), -140);
  assert.equal(projectedAvailability(null, 100), null);
  assert.equal(projectedAvailability(undefined, 100), null);
  assert.equal(projectedAvailability(0.3, 0.1), 0.2);   // centavos, sem erro de ponto flutuante
});

test('argumentos da RPC de emissão por origem direta', () => {
  assert.deepEqual(toCreateContractV2Args({ kind: 'DEFAULT' }, 1000, null, null),
    { p_origin_kind: 'DEFAULT', p_origin_id: null, p_card_total: null, p_card_installments: 1 });
  assert.deepEqual(toCreateContractV2Args({ kind: 'ACCOUNT', id: ID }, 300, 999, 5),
    { p_origin_kind: 'ACCOUNT', p_origin_id: ID, p_card_total: null, p_card_installments: 1 });   // total/parcelas só valem no cartão
  assert.deepEqual(toCreateContractV2Args({ kind: 'CARD', id: ID }, 800, 840, 3),
    { p_origin_kind: 'CARD', p_origin_id: ID, p_card_total: 840, p_card_installments: 3 });
  assert.deepEqual(toCreateContractV2Args({ kind: 'CARD', id: ID }, 800, undefined, undefined),
    { p_origin_kind: 'CARD', p_origin_id: ID, p_card_total: 800, p_card_installments: 1 });
  assert.throws(() => toCreateContractV2Args({ kind: 'CARD', id: ID }, 800, 799.99, 1), /menor que o principal/);
  assert.equal(toCreateContractV2Args({ kind: 'CARD', id: ID }, 800, 800, 500).p_card_installments, 120);
});

test('emissão por origem direta: serviço chama a v2 e as migrations negam anon e não criam fonte para conta/cartão', async () => {
  const { readFileSync } = await import('node:fs');
  const service = readFileSync('services/contracts.service.ts', 'utf8');
  assert.match(service, /else if \(loan\.fundingOrigin && !options\?\.skipTransaction\)[\s\S]*rpc\('create_contract_atomic_v2'/);
  assert.match(service, /\.\.\.originArgs/);
  const v2 = readFileSync('supabase/migrations/20261130000100_contract_creation_direct_origins_v2.sql', 'utf8');
  assert.match(v2, /revoke all on function public\.create_contract_atomic_v2\([^)]*\) from public, anon/);
  assert.match(v2, /'source_id', case when v_kind in \('DEFAULT', 'SOURCE'\) then v_source_id else null end/);
  assert.doesNotMatch(v2, /insert into public\.fontes[\s\S]{0,200}personal_wallet/);
  const ensure = readFileSync('supabase/migrations/20261130000300_direct_origin_receipt_compat.sql', 'utf8');
  assert.match(ensure, /revoke all on function private\.ensure_contract_source\(uuid\) from public, anon, authenticated/);
  assert.match(ensure, /financial_actor_can_access\(coalesce\(v_contract\.profile_id, v_contract\.owner_id\)\)/);
});

test('emissão da simulação preserva origem, custo do cartão e cronograma do cliente no mapper canônico', async () => {
  const { mapFormToLoan } = await import('../../features/loans/domain/loanForm.mapper');
  const form = { clientId:ID, debtorName:'Fixture', debtorPhone:'', debtorDocument:'', debtorAddress:'', sourceId:'',
    preferredPaymentMethod:'PIX' as const, pixKey:'', principal:'1000', interestRate:'30', finePercent:'2',
    dailyInterestPercent:'0.1', billingCycle:'INSTALLMENT_FIXED' as const, notes:'', guaranteeDescription:'',
    startDate:'2026-12-12', fundingCalculationMode:'TOTAL' as const, fundingInstallmentsCount:'10', customerMarginPercent:'30' };
  const account = mapFormToLoan({...form, fundingOrigin:{kind:'ACCOUNT',id:ID}, fundingPaymentMethod:'BANK_ACCOUNT_DEBIT', fundingTotalPayable:'1000', fundingOperatorAbsorbsInterest:true},'30',null,[],[],[],ID);
  assert.equal(account.totalToReceive,1300);
  assert.equal(account.installments.length,10);
  assert.deepEqual(account.fundingOrigin,{kind:'ACCOUNT',id:ID});
  assert.equal(account.fundingCost,0);
  const card = mapFormToLoan({...form, fundingOrigin:{kind:'CARD',id:ID}, fundingPaymentMethod:'CREDIT_CARD', fundingTotalPayable:'1200', cardOriginInstallmentMode:'INSTALLMENTS', cardPurchaseInstallmentsCount:'10'},'30',null,[],[],[],ID);
  assert.equal(card.totalToReceive,1560);
  assert.equal(card.installments.length,10);
  assert.equal(card.fundingCost,200);
  assert.deepEqual(toCreateContractV2Args(card.fundingOrigin!,card.principal,card.fundingTotalPayable,card.cardPurchaseInstallmentsCount),{p_origin_kind:'CARD',p_origin_id:ID,p_card_total:1200,p_card_installments:10});
});

test('catálogo compartilhado preserva as políticas de compatibilidade dos dois formulários', async () => {
  const { normalizeFundingCatalogRows, resolveMirroredAccountIds } = await import('../../domain/finance/fundingCatalog');
  const row = origin({ source_id: 'source-a' });
  const denied = origin({ source_id: 'source-a', selectable: false });
  const conflicting = origin({ source_id: 'source-b' });
  assert.deepEqual(normalizeFundingCatalogRows([row, row], 'loan-form'), [row]);
  assert.deepEqual(normalizeFundingCatalogRows([row, row], 'simulator'), [row]);
  assert.deepEqual(normalizeFundingCatalogRows([row, conflicting], 'loan-form'), [{...row, source_id: null, available: null, selectable: false}]);
  assert.deepEqual(normalizeFundingCatalogRows([row, conflicting], 'simulator'), [{...row, available: null, selectable: false}]);
  assert.deepEqual(normalizeFundingCatalogRows([row, denied], 'loan-form'), [row]);
  assert.deepEqual(normalizeFundingCatalogRows([row, denied], 'simulator'), [{...row, available: null, selectable: false}]);
  assert.deepEqual(normalizeFundingCatalogRows([origin({ origin_id: 'invalid' })], 'simulator'), []);
  assert.deepEqual(normalizeFundingCatalogRows([origin({ available: 0 }), origin({ kind: 'CARD', available: -5 })], 'simulator').map(o=>o.available), [0,-5]);
  assert.deepEqual(resolveMirroredAccountIds([{id: ID,capital_source_id:'source-a'},{id:'inactive',capital_source_id:'archived'}], new Set(['source-a']), false), new Set([ID]));
  assert.equal(resolveMirroredAccountIds([], new Set(), true), null);
  assert.deepEqual(resolveMirroredAccountIds(null, new Set(), false), new Set());
});

test('rascunho de captação sincroniza campos sem sobrescrever o campo editado', async () => {
 const {synchronizeFundingValues,getFundingSourceValue,parseFundingInput}=await import('../../features/loans/domain/loanFundingDraft');
 const base={principal:'1000',fundingInstallmentsCount:'10',fundingTotalPayable:'1200',fundingInstallmentValue:'120',fundingMonthlyRate:'4',notes:'fixture'};
 const total=synchronizeFundingValues(base,'TOTAL','1200');
 assert.equal(total.fundingTotalPayable,'1200');
 assert.equal(total.fundingInstallmentValue,'120.00');
 assert.equal(total.notes,'fixture');
 assert.equal(getFundingSourceValue(total,'INSTALLMENT'),'120.00');
 assert.equal(synchronizeFundingValues(base,'TOTAL','').fundingInstallmentValue,'120');
 assert.equal(synchronizeFundingValues(base,'TOTAL','').fundingTotalPayable,'');
 assert.equal(parseFundingInput('0,05'),0.05);
 assert.equal(base.fundingInstallmentValue,'120');
});

test('prévia do formulário conserva as regras de repasse, absorção e isenção de juros', async () => {
 const {calculateLoanFundingDisplay}=await import('../../features/loans/domain/loanFundingDraft');
 const base={principal:'1000',fundingInstallmentsCount:'10',fundingTotalPayable:'1200',fundingMonthlyRate:'0',fundingInstallmentValue:'120',customerMarginPercent:'30',fundingCalculationMode:'TOTAL' as const};
 const card=calculateLoanFundingDisplay(base,'CREDIT_CARD',false);
 assert.equal(card.bankTotal,1200);
 assert.equal(card.customerTotal,1560);
 assert.equal(card.profit,360);
 const absorbed=calculateLoanFundingDisplay({...base,fundingOperatorAbsorbsInterest:true},'CREDIT_CARD',false);
 assert.equal(absorbed.customerTotal,1300);
 assert.equal(absorbed.profit,100);
 const free=calculateLoanFundingDisplay(base,'CREDIT_CARD',true);
 assert.equal(free.customerTotal,1000);
 assert.equal(free.profit,-200);
 const debit=calculateLoanFundingDisplay(base,'BANK_ACCOUNT_DEBIT',false);
 assert.equal(debit.customerTotal,1300);
 assert.equal(debit.bankTotal,1000);
 assert.equal(debit.profit,300);
});
