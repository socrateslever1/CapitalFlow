import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const page = readFileSync('pages/PersonalWalletPage.tsx', 'utf8');
const stack = readFileSync('components/wallet/BankStack.tsx', 'utf8');
const accountStack = readFileSync('components/wallet/AccountCardStack.tsx', 'utf8');
const overview = readFileSync('features/wallet/pages/WalletOverviewPage.tsx', 'utf8');
const accountsPage = readFileSync('features/wallet/pages/WalletAccountsPage.tsx', 'utf8');
const virtualCard = readFileSync('components/wallet/VirtualCreditCard.tsx', 'utf8');
const accountActivity = readFileSync('components/wallet/AccountActivityPanel.tsx', 'utf8');
const accountDetails = readFileSync('components/wallet/AccountDetailsPage.tsx', 'utf8');
const selectOption = readFileSync('components/ui/SelectOptionList.tsx', 'utf8');

test('a página não mantém aba ou lista redundante de cartões', () => {
  assert.doesNotMatch(page, /activeTab === ['"]CARDS['"]/);
  assert.doesNotMatch(page, /type WalletTab = [^\n]*CARDS/);
});

test('a carteira usa uma pilha física absoluta e gira o cartão sem painel intermediário', () => {
  assert.match(stack, /absolute inset-x-0/);
  assert.match(stack, /isFlipped/);
  assert.match(stack, /rotateY\(180deg\)/);
  assert.match(stack, /backfaceVisibility/);
  assert.match(stack, /•••• •••• ••••/);
  assert.doesNotMatch(stack, /WalletCardsSheet/);
  assert.doesNotMatch(stack, /ChevronUp|ChevronDown|expanded|accordion/i);
});

test('a pilha preserva o alternador por setas e gesto horizontal sem cartão sintético CapitalFlow', () => {
  assert.match(stack, /aria-label="Cartão anterior"/);
  assert.match(stack, /aria-label="Próximo cartão"/);
  assert.match(stack, /onPointerDown/);
  assert.match(stack, /onPointerUp/);
  assert.doesNotMatch(stack, />CapitalFlow</);
});

test('o verso usa elementos físicos de cartão em vez de uma grade técnica', () => {
  assert.match(stack, /Assinatura autorizada/i);
  assert.match(stack, /Código de segurança/i);
  assert.match(stack, /bg-black\/90/);
  assert.doesNotMatch(stack, /grid flex-1 grid-cols-2/);
});

// A frente mostra número, limite e medidor; titular e validade ficam no verso, com botões de copiar.
test('número na frente; titular e validade no verso, com cópia', () => {
  assert.match(stack, /data-card-section="number"/);
  assert.match(stack, /data-card-section="holder"/);
  assert.match(stack, /data-card-section="expiry"/);
  assert.match(stack, /aria-label="Copiar titular do cartão"/);
  assert.match(stack, /aria-label="Copiar validade do cartão"/);
});

test('o cartão não recupera número completo nem CVC de anotações livres', () => {
  assert.doesNotMatch(virtualCard, /parsedMeta\.card_number/);
  assert.doesNotMatch(virtualCard, /parsedMeta\.(?:cvc|cvv)/);
});

test('as contas usam linhas compactas com a identidade visual da instituição', () => {
  assert.match(accountStack, /BankLogo/);
  assert.match(accountStack, /divide-y divide-slate-800/);
  assert.match(accountStack, /px-2.5 py-2.5/);
  assert.match(accountStack, /min-h-12 items-center justify-between/);
  assert.match(accountStack, /walletAccountTypeLabel\(account\.account_type\)/);
  assert.match(accountStack, /Saldo disponível/);
});

test('a visão geral preserva a mesma largura interna das demais páginas da carteira', () => {
  assert.match(overview, /w-full min-w-0 space-y-4 pb-24/);
  assert.doesNotMatch(overview, /max-w-\[1500px\].*px-/);
  const frame=readFileSync('features/wallet/components/WalletPageFrame.tsx','utf8');
  assert.match(frame,/w-full min-w-0 space-y-3 sm:space-y-5/);
});

test('o detalhe da conta usa a mesma largura do frame da Carteira', () => {
  assert.match(accountDetails, /<section className="w-full min-w-0 space-y-4 pb-32/);
  assert.doesNotMatch(accountDetails, /<section className="mx-auto max-w-4xl/);
});

test('resumo de contas e cartões mantém simetria vertical no desktop', () => {
  const summary = readFileSync('features/wallet/components/WalletOverviewSummary.tsx', 'utf8');
  assert.match(summary, /xl:items-stretch xl:grid-cols-12/);
  assert.match(summary, /flex min-w-0 flex-col rounded-xl/);
  assert.match(summary, /focus-visible:ring-2 focus-visible:ring-blue-400 xl:mt-auto/);
});

test('contas e extrato se dividem somente quando existem lançamentos', () => {
  assert.match(accountsPage, /generalStatement\.length > 0/);
  assert.match(accountsPage, /lg:grid-cols-\[minmax\(0,1\.15fr\)_minmax\(22rem,0\.85fr\)\]/);
  assert.match(accountsPage, /splitLayout=\{splitStatementLayout\}/);
  assert.match(accountsPage, /lg:max-h-\[34rem\] lg:overflow-y-auto/);
});

test('a página da carteira possui somente pilha, balanço e base operacional por quatro abas', () => {
  assert.match(page, /type ActiveTab = 'extrato' \| 'contas' \| 'dividas' \| 'receitas'/);
  assert.match(page, /lg:grid-cols-12/);
  assert.match(page, /lg:col-span-5/);
  assert.match(page, /lg:col-span-7/);
  assert.match(page, /lg:sticky lg:top-6/);
  assert.match(page, /Extrato do Cartão/);
  assert.match(page, /Contas Bancárias & PIX/);
  assert.match(page, /Dívidas & A Pagar/);
  assert.match(page, /Receitas Fixas/);
  assert.doesNotMatch(page, /Liquidez e compromissos/);
  assert.doesNotMatch(page, /Cartão selecionado/);
  assert.doesNotMatch(page, /Contas e passivos/);
  assert.doesNotMatch(page, />Em contas</);
});

test('a transferência mostra ícones das contas na origem, destino e após seleção', () => {
  assert.match(accountActivity, /const AccountOptionIcon:/);
  assert.match(accountActivity, /<BankLogo name=\{account\.bank_name \|\| account\.institution_key\}/);
  assert.match(accountActivity, /customImage=\{account\.image_url\}/);
  assert.match(accountActivity, /account\.account_type === 'CASH'/);
  assert.match(accountActivity, /<AccountOptionIcon account=\{account\}/);
  assert.match(accountActivity, /icon: <AccountOptionIcon account=\{item\}/);
  assert.match(selectOption, /selectedOption\?\.icon \?\? triggerIcon/);
  assert.match(selectOption, /option\.icon &&/);
});

test('modais da conta exibem contexto unificado, ícone e prévia em todos os fluxos',()=>{
  assert.match(accountActivity,/icon=\{<AccountOptionIcon account=\{account\} \/>\}/);
  assert.match(accountActivity,/Saldo disponível na conta/);
  assert.match(accountActivity,/Registrado no CapitalFlow/);
  assert.match(accountActivity,/Saldo após \{labels\[action\]/);
  assert.match(accountActivity,/onDraftChange=\{setOperationDraft\}/);
  assert.match(accountActivity,/isDebit && \(balancePreview\.balanceCents===null/);
});

test('lançamento rápido exibe a instituição vinculada ao cartão selecionado', () => {
  const quick = readFileSync('components/wallet/QuickExpenseModal.tsx', 'utf8');
  assert.ok(quick.includes('const QuickCardLogo:'));
  assert.ok(quick.includes('card.institution_key || linkedAccount?.bank_name || card.issuer'));
  assert.ok(quick.includes('paymentMode === \'CARD\' && selectedCard'));
  assert.ok(quick.includes('<QuickCardLogo card={selectedCard} accounts={accounts} />'));
  assert.ok(quick.includes('icon: <QuickCardLogo card={card} accounts={accounts} />'));
  assert.ok(quick.includes('<QuickAccountLogo account={selectedAccount} />'));
  assert.ok(quick.includes('icon: <QuickAccountLogo account={acc} />'));
  assert.ok(!quick.includes('customImage={card.image_url}'), 'não expor imagem sensível do cartão');
});

test('fonte de capital do contrato mostra logotipo correspondente ao vínculo e atualização no seletor',()=>{
  const src = readFileSync('components/forms/LoanFormFinancialSection.tsx', 'utf8');
  assert.match(src, /import \{ BankLogo \} from '\.\.\/wallet\/BankLogo'/);
  assert.match(src, /sourceLinks\.length === 1 && sourceLinks\[0\]\.target_kind === 'CARD'/);
  assert.match(src, /linkedCard\.institution_key \|\| linkedCard\.issuer \|\| linkedCard\.nickname/);
  assert.match(src, /name=\{linkedIdentity\?\.institution \|\| source\.name\}/);
  assert.match(src, /customImage=\{source\.logo_url \|\| null\}/);
  assert.match(src, /icon: source\.type === 'CASH'/);
  const select = readFileSync('components/ui/SelectOptionList.tsx','utf8');
  assert.match(select, /selectedOption\?\.icon \?\? triggerIcon/);
});

test('cartão mantém resumo enxuto, explicações opcionais e alertas somente quando necessários',()=>{
  const statement = readFileSync('components/wallet/CardInvoiceStatement.tsx', 'utf8');
  const cards = readFileSync('features/wallet/pages/WalletCardsPage.tsx', 'utf8');
  assert.doesNotMatch(statement, /Demais gastos da carga inicial/);
  assert.doesNotMatch(statement, /O valor da abertura é histórico e não muda/);
  assert.doesNotMatch(cards, /em gastos iniciais ainda sem detalhamento/);
  assert.doesNotMatch(cards, /Saldo de fatura registrado/);
  assert.doesNotMatch(cards, /<WalletMetricStrip/);
  assert.match(statement, /aria-expanded=\{showInitialDetails\}/);
  assert.match(statement, /showInitialDetails && \(openingBreakdown \|\| openingBalance > 0\)/);
  assert.match(statement, /getInvoiceOpeningBreakdown/);
  assert.match(cards, /aria-label="Outros valores do cartão"/);
  assert.match(cards, /<details className="rounded-lg border border-slate-800/);
  assert.match(cards, /sem contar compras lançadas depois/);
  assert.match(cards, /invoiceTotalDifferenceCents !== 0/);
  assert.match(cards, /Math\.max\(Number\(selected\.initial_future_installments_balance/);
  assert.match(cards, /onCancelConsolidation=/);
});

test('cartão não apresenta cálculo como limite real e separa referência bancária autenticada',()=>{
  const cards = readFileSync('features/wallet/pages/WalletCardsPage.tsx','utf8');
  const bank = readFileSync('components/wallet/BankStack.tsx','utf8');
  assert.match(bank, /bankLimitReference\?: \{ cardId: string; amount: number; updatedAt: string; usageSinceReference\?: number \}/);
  assert.match(bank, /const hasBankLimit = Boolean/);
  assert.match(bank, /formatCardAvailableOrigin/);
  const presentation = readFileSync('features/wallet/domain/cardAvailablePresentation.ts','utf8');
  assert.match(presentation, /Disponível \(estimado\)/);
  assert.match(presentation, /Disponível · banco /);
  assert.match(cards, /const registeredInvoiceTotalCents = Math\.round\(Number\(selectedCycle\?\.amount \|\| 0\) \* 100\)/);
  assert.match(cards, /saveObservedBankAvailable/);
  assert.match(cards, /personalWalletService\.saveCardInvoiceFacts/);
  assert.match(cards, /sourceType: 'MANUAL'/);
  assert.match(cards, /canCorrectBankReference && editingBankAvailable/);
  assert.match(cards, /bankFactLastUpdate/);
  assert.match(cards, /bankAvailableRequest\.current\.signature !== signature/);
  // "Limite disponível" só para valor informado pelo banco; estimativa continua identificada como tal.
  assert.doesNotMatch(bank, />Limite disponível<\/small>/);
  assert.match(bank, /CardLimitValues limit=\{Number\(selected\.credit_limit\)\}.*origin=\{availableLabel\}/);
  assert.match(bank, /CardLimitValues limit=\{Number\(card\.credit_limit\)\}.*origin=\{availability\.label\}/);
});

test('fatura do cartão: gastos por categoria em lista e Próximas faturas fecha com o limite utilizado', () => {
  const page = readFileSync('features/wallet/pages/WalletCardsPage.tsx', 'utf8');
  assert.match(page, /title="Gastos da fatura por categoria" breakdown=\{breakdown\} layout="list"/);
  // O limite utilizado soma as parcelas futuras da abertura; o quadro precisa exibi-las, só na fatura atual.
  assert.match(page, /initial_future_installments_balance/);
  assert.match(page, /knownFutureCommitments \+ openingFutureInstallments/);
  assert.match(page, /parcelas futuras informadas na abertura do cartão/);
  const domain = readFileSync('components/wallet/invoiceStatementDomain.ts', 'utf8');
  assert.match(domain, /futureCommitments = money\(knownFutureCommitments \+ initialFuture\)/);
});
