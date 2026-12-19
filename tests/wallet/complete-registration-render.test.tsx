import React from 'react';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { CreditCard } from 'lucide-react';
import { WalletPageFrame } from '../../features/wallet/components/WalletPageFrame';
import { PageHeader } from '../../components/ui/PageHeader';
import { Modal } from '../../components/ui/Modal';
import { CardProtectedFields, emptyProtectedCard } from '../../components/wallet/CardProtectedFields';
import { BankAccountDetailsFields, BankAccountDetailsSummary } from '../../components/wallet/BankAccountDetailsFields';
import { bankDetailsDraft, normalizeBankDetails } from '../../features/wallet/domain/bankAccountDetails';

test('wallet header uses the existing page title, round icon and subtitle pattern',()=>{
  const html=renderToStaticMarkup(<PageHeader icon={<CreditCard/>} title={<>Minha <span>Carteira</span></>} subtitle="Contas, cartões e compromissos"/>);
  for(const value of ['page-header-icon','rounded-full','page-header-title','page-header-subtitle','uppercase'])assert.ok(html.includes(value));
});
test('full card number is available and hidden by default, and no CVC field is ever rendered',()=>{
  const html=renderToStaticMarkup(<CardProtectedFields value={emptyProtectedCard()} onChange={()=>{}}/>);
  for(const value of ['Número completo','Senha para proteger','Confirmar senha','Mostrar número','CVC/CVV não é solicitado nem armazenado'])assert.ok(html.includes(value),value);
  assert.ok(!html.includes('Mostrar número e CVC'));
  assert.ok(!/Código de segurança|name="cvc"|autoComplete="cc-csc"|autocomplete="cc-csc"/i.test(html));
  assert.equal((html.match(/<input/g)||[]).length,3);
  assert.ok(html.includes('type="password"'));assert.ok(!html.includes('readOnly'));
  assert.doesNotMatch(html, /name=["'][^"']*(?:cvc|cvv)[^"']*["']/i);
});
test('shared modal preserves the save action and one header close without implicit footer cancellation',()=>{
  const props={title:'Novo cartão',onClose:()=>{},footer:<button type="submit" form="card-test">Salvar cartão</button>};
  const html=renderToStaticMarkup(<Modal {...props}><form id="card-test"/></Modal>);
  assert.equal((html.match(/aria-label="Fechar"/g)||[]).length,1);
  assert.equal((html.match(/Salvar cartão/g)||[]).length,1);
  assert.doesNotMatch(html,/Cancelar/);
  assert.ok(html.includes('form="card-test"'));
  assert.match(html,/data-modal-variant="wallet"/);
  assert.match(html,/page-header-icon cf-icon-header-in/);
  const explicit=renderToStaticMarkup(<Modal {...props} footerMode="default"><form id="card-test"/></Modal>);
  assert.equal((explicit.match(/Cancelar/g)||[]).length,1);
  assert.equal((explicit.match(/Salvar cartão/g)||[]).length,1);
  assert.ok(explicit.includes('form="card-test"'));
});
test('optional bank identity and products retain leading zeros and decimal cents',()=>{
  const draft={...bankDetailsDraft(),agency:'0012',account_number:'000123',has_credit_card:true,credit_card_limit:'1.500,75',has_overdraft:true,overdraft_limit:'500,50',has_loans:true,loan_balance:'10.000,25'};
  const normalized=normalizeBankDetails(draft);
  assert.equal(normalized.agency,'0012');assert.equal(normalized.account_number,'000123');assert.equal(normalized.credit_card_limit,1500.75);assert.equal(normalized.loan_balance,10000.25);
  const html=renderToStaticMarkup(<BankAccountDetailsFields value={draft} onChange={()=>{}}/>);
  for(const text of ['Nome do titular','Agência','Número da conta','cartão de crédito','cheque especial','empréstimos','não alteram o saldo'])assert.ok(html.includes(text),text);
  const createAccountDetails=renderToStaticMarkup(<BankAccountDetailsFields value={draft} onChange={()=>{}} showCreditCard={false}/>);
  assert.ok(!createAccountDetails.includes('Possui cartão de crédito'));
  assert.ok(!createAccountDetails.includes('Limite de crédito informado'));
  assert.ok(createAccountDetails.includes('Possui cheque especial'));
  assert.ok(createAccountDetails.includes('Possui limite de empréstimo'));
  const summary=renderToStaticMarkup(<BankAccountDetailsSummary details={normalized} linkedCards={2}/>);
  assert.ok(summary.includes('000123'));assert.ok(summary.includes('10.000,25'));
  assert.throws(()=>normalizeBankDetails({...draft,loan_balance:'-1'}),/válido/i);
});

test('wallet frame preserves responsive header actions and content',()=>{
  const html=renderToStaticMarkup(<WalletPageFrame title="Cartões" actions={<button type="button">Importar fatura</button>}><div>Lista de cartões</div></WalletPageFrame>);
  assert.match(html,/grid-cols-\[3rem_minmax\(0,1fr\)\]/);
  assert.match(html,/sm:grid-cols-\[3rem_minmax\(0,1fr\)_auto\]/);
  assert.match(html,/col-span-2 w-full sm:col-span-1 sm:w-auto/);
  assert.equal((html.match(/Importar fatura/g)||[]).length,1);
  assert.match(html,/Lista de cartões/);
  assert.match(html,/page-header-icon cf-icon-header-in/);
});
