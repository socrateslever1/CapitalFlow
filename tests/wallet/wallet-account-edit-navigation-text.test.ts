import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildAccountStatementEntries, normalizeWalletStatementDescription, resolveStatementOrigin } from '../../components/wallet/accountStatementDomain';

const repoFile = (path: string) => readFileSync(path,'utf8');

test('Voltar de conta preserva o nível da Carteira sem saltar para o Painel', () => {
  const page=repoFile('features/wallet/pages/WalletAccountsPage.tsx');
  const close=page.slice(page.indexOf('const closeAccount ='),page.indexOf('useEffect(() => {',page.indexOf('const closeAccount =')));
  assert.match(close,/walletDetailFromOverview \|\| location\.state\?\.walletAccountFromList/);
  assert.match(close,/navigate\(-1\)/, 'retorna à lista quando a origem está documentada');
  assert.match(close,/navigate\('\/carteira\/contas', \{ replace: true \}\)/,
    'links diretos sem histórico retornam à lista de contas');
  assert.doesNotMatch(close,/navigate\('\/'/);
  assert.match(page,/onBack=\{closeAccount\}/);
});
test('descrição de empréstimo é normalizada mantendo nome e valor corretos', () => {
  assert.equal(normalizeWalletStatementDescription('EmprÃ©stimo concedido Â· Pessoa Exemplo'),'Empréstimo · Pessoa Exemplo');
  assert.equal(normalizeWalletStatementDescription('Empréstimo concedido · Pessoa Exemplo'),'Empréstimo · Pessoa Exemplo');
  assert.equal(normalizeWalletStatementDescription('Empréstimo · Pessoa Exemplo'),'Empréstimo · Pessoa Exemplo');
  const entry = buildAccountStatementEntries({
    accountId:'acc1',accounts:[{id:'acc1',nickname:'Banco'}],
    operations:[{
      id:'loan1',request_id:'loan1',operation_type:'LOAN_DISBURSEMENT',
      from_account_id:'acc1',to_account_id:null,amount:200,
      description:'EmprÃ©stimo concedido Â· Pessoa Exemplo',category:'EmprÃ©stimo concedido',
      contract_id:'contract1',operation_date:'2026-11-17',created_at:'2026-11-17T13:00:00Z',
    }],
    expenses:[],invoicePayments:[],statementRows:[],
  });
  assert.equal(entry.length,1);
  assert.equal(entry[0].label,'Empréstimo · Pessoa Exemplo');
  assert.equal(entry[0].tag,'Empréstimo concedido · retornável');
  assert.equal(entry[0].category,'A receber de cliente (volta com juros)');
  assert.equal(entry[0].amount,-200);
});
test('edição manual exposta somente para operações elegíveis, com calculadora e auditoria', () => {
  const ui=repoFile('components/wallet/AccountActivityPanel.tsx');
  const service=repoFile('services/personalWallet.service.ts');
  const sql=repoFile('supabase/migrations/20261120215500_wallet_manual_edit_description_cleanup.sql');
  assert.match(ui,/personalWalletService\.editManualAccountOperation/);
  assert.match(ui,/personalWalletService\.deleteWrongAccountOperation/);
  assert.match(ui,/onSaved\(\)/);
  assert.match(ui,/<FinancialCalculatorInput required className=\{input\} value=\{editAmount\}/);
  assert.match(ui,/Editar movimentação/);
  assert.match(ui,/Excluir lançamento/);
  assert.match(ui,/operation\.contract_id \|\| operation\.installment_id \|\| operation\.charge_id/);
  assert.match(service,/personal_wallet_edit_manual_operation/);
  assert.match(sql,/pg_advisory_xact_lock/);
  assert.match(sql,/FOR UPDATE/);
  assert.match(sql,/v_delta:=CASE WHEN v_row.operation_type='EXPENSE'/);
  assert.match(sql,/UPDATE public\.personal_wallet_accounts SET balance=v_new_balance/);
  assert.match(sql,/personal_wallet_manual_operation_revisions/);
  assert.match(sql,/owner_user_id=v_user/);
  assert.match(sql,/v_row\.contract_id IS NOT NULL/);
  assert.match(sql,/v_row\.charge_id IS NOT NULL/);
  assert.doesNotMatch(sql,/DELETE FROM public\.personal_wallet_account_operations/i);
  assert.doesNotMatch(sql,/UPDATE public\.contratos/i);
});
test('extrato diferencia resultado das movimentações de saldo da conta', () => {
  const ui=repoFile('components/wallet/AccountActivityPanel.tsx');
  assert.match(ui,/Resultado das movimentações/);
  assert.doesNotMatch(ui,/Total do extrato/);
});

test('extrato resolve dívida e fatura apenas por identificadores e mesma conta', () => {
  const payment = {id:'p',request_id:'req',payable_id:'debt',account_id:'acc'};
  const invoice = {id:'i',request_id:'invoice-req',card_id:'card',due_month:'2026-12-01',account_id:'acc',amount:12.34,source:'ACCOUNT',created_at:'2026-12-01'};
  const operation = {request_id:'req',operation_type:'PAYMENT',from_account_id:'acc'};
  assert.equal(resolveStatementOrigin('op',operation,[payment],[invoice],'acc')?.path,'/carteira/dividas?divida=debt');
  assert.equal(resolveStatementOrigin('op',{...operation,request_id:'invoice-req'},[payment],[invoice],'acc')?.path,'/carteira/cartoes?card=card&mes=2026-12');
  assert.equal(resolveStatementOrigin('card-payment-i',undefined,[],[invoice],'acc')?.kind,'INVOICE');
  assert.equal(resolveStatementOrigin('op',operation,[payment],[invoice],'other'),null);
  assert.equal(resolveStatementOrigin('op',operation,[payment,{...payment,id:'p2',payable_id:'other'}],[],'acc'),null);
  assert.equal(resolveStatementOrigin('op',{...operation,request_id:'unknown'},[payment],[invoice],'acc'),null);
  assert.equal(resolveStatementOrigin('op',{...operation,contract_id:'loan'},[],[],'acc')?.path,'/contrato/loan');
});

test('pagamento de compromisso não é exibido como fatura de cartão', () => {
  const entries=buildAccountStatementEntries({accountId:'acc',accounts:[],expenses:[],invoicePayments:[],statementRows:[],operations:[{
    id:'op',operation_type:'PAYMENT',from_account_id:'acc',to_account_id:null,amount:17.35,
    description:'Pagamento: Credor',category:'Contas a pagar',operation_date:'2026-12-03',created_at:'2026-12-03'
  }]});
  assert.equal(entries[0].tag,'Pagamento de dívida');
  assert.equal(entries[0].amount,-17.35);
});

test('origem dividida exige vínculo persistido com a movimentação e pagamento ativo', () => {
  const payment={id:'pay',payable_id:'debt',account_id:null,request_id:'group'};
  const op={request_id:'leg',operation_type:'PAYMENT',from_account_id:'acc'};
  const source={payment_id:'pay',account_operation_id:'op',source_kind:'ACCOUNT',account_id:'acc'};
  assert.equal(resolveStatementOrigin('op',op,[payment],[],'acc',[source])?.kind,'PAYABLE');
  assert.equal(resolveStatementOrigin('different',op,[payment],[],'acc',[source]),null);
  assert.equal(resolveStatementOrigin('op',op,[{...payment,reversed_at:'2026-12-05'}],[],'acc',[source]),null);
  assert.equal(resolveStatementOrigin('op',op,[payment],[],'acc',[{...source,account_id:'another'}]),null);
});
test('ações de estorno ligadas usam RPC transacional e confirmação do pagamento inteiro', () => {
  const ui=repoFile('components/wallet/AccountActivityPanel.tsx');
  const history=repoFile('components/wallet/WalletPayablesPanel.tsx');
  const service=repoFile('services/personalWallet.service.ts');
  const sql=repoFile('supabase/migrations/20261205205237_wallet_statement_linked_reversals.sql');
  assert.match(ui,/personalWalletService\.reverseStatementOperation/);
  assert.match(ui,/Estornar o pagamento inteiro/);
  assert.match(history,/Ver pagamentos/);
  assert.match(history,/payment\.reversed_at/);
  assert.match(service,/personal_wallet_reverse_statement_operation/);
  assert.match(service,/personal_wallet_reverse_payable_payment/);
  assert.match(sql,/pg_advisory_xact_lock/);
  assert.match(sql,/owner_user_id=v_owner/);
  assert.match(sql,/account_operation_id/);
  assert.match(sql,/voids_operation_id/);
  assert.match(sql,/reversed_at=now\(\)/);
  assert.doesNotMatch(sql,/DELETE FROM public\.personal_wallet_account_operations/i);
});

test('receita recorrente confirmada não permite estorno manual pelo extrato', () => {
  const ui=repoFile('components/wallet/AccountActivityPanel.tsx');
  const details=repoFile('components/wallet/AccountDetailsPage.tsx');
  assert.match(ui,/recurringReceipts\?\.some\(receipt => receipt\.operation_id === operation\.id\)/);
  assert.match(details,/recurringReceipts=\{recurringReceipts\}/);
});
