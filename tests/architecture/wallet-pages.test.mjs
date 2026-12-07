import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
const read=path=>readFileSync(path,'utf8');
const names=['WalletCardsPage','WalletAccountsPage','WalletPayablesPage','WalletIncomePage'];
test('physical pages no longer render the legacy wallet monolith',()=>{
 for(const name of names){
  const src=read('features/wallet/pages/'+name+'.tsx');
  assert.doesNotMatch(src,/PersonalWalletPage/);
  assert.match(src,/useWalletSnapshot/);
  assert.match(src,/WalletPageFrame/);
 }
});
test('pages use canonical RPC service, not direct financial mutations',()=>{
 const card=read('features/wallet/pages/WalletCardsPage.tsx');
 const debt=read('features/wallet/pages/WalletPayablesPage.tsx');
 assert.match(card,/payInvoicePartial/);
 assert.match(card,/createCompleteCard/);
 assert.match(debt,/payPayable/);
 for(const name of names) assert.doesNotMatch(read('features/wallet/pages/'+name+'.tsx'),/\.from\(['"]personal_wallet_/);
});
test('realtime correctly scopes income owner field',()=>{
 const src=read('features/wallet/hooks/useWalletRealtime.ts');
 assert.match(src,/personal_wallet_recurring_incomes/);
 assert.match(src,/personal_wallet_recurring_receipts/);
 assert.match(src,/\? 'user_id' : 'owner_user_id'/);
 assert.match(src,/removeChannel/);
});
test('module access remains admin-controlled',()=>{
 const sql=read('supabase/migrations/20261025201500_wallet_module_entitlements_hardening.sql');
 assert.match(sql,/REVOKE INSERT,UPDATE,DELETE ON public.user_modulos FROM authenticated/);
});

test('token refresh must not restart the full application bootstrap', () => {
 const src = read('features/auth/useAuth.ts');
 const eventCase = src.slice(src.indexOf("if (ev === 'SIGNED_IN' || ev === 'TOKEN_REFRESHED')"));
 assert.ok(eventCase.includes("ev === 'SIGNED_IN' && session?.user && !readLocalProfileId()"));
 assert.doesNotMatch(eventCase.slice(0,eventCase.indexOf("window.dispatchEvent(new Event('cm_auth_restored'))")),/if\s*\(session\?\.user\)\s*\{[\s\S]*?boot\(\)/);
});

test('accounts emphasize institution balances without misrepresenting credit', () => {
 const stack = read('components/wallet/AccountCardStack.tsx');
 assert.match(stack,/Saldo disponível/);
 assert.match(stack,/Saldo consolidado/);
 assert.match(stack,/BankLogo/);
 assert.match(stack,/account\.id/);
 assert.doesNotMatch(stack,/Limite disponível/);
});

test('card clipboard copies each field separately without exposing a synthetic full number or CVC', () => {
 const stack=read('components/wallet/BankStack.tsx');
 const invoice=read('features/wallet/pages/WalletCardsPage.tsx');
 assert.match(stack,/copyCardLastFourToClipboard/);
 assert.match(stack,/copyCardFieldToClipboard\('Titular'/);
 assert.match(stack,/copyCardFieldToClipboard\('Validade'/);
 assert.match(stack,/aria-label="Copiar titular do cartão"/);
 assert.match(stack,/aria-label="Copiar validade do cartão"/);
 assert.doesNotMatch(stack,/copyCardDataToClipboard|Copiar dados do cartão/);
 assert.doesNotMatch(invoice,/copyCardDataToClipboard|Copiar dados completos do cartão/);
 const detail=read('components/wallet/VirtualCreditCard.tsx');
 assert.match(detail,/copyCardLastFourToClipboard/);
 assert.match(detail,/aria-label="Copiar titular do cartão"/);
 assert.match(detail,/aria-label="Copiar validade do cartão"/);
 assert.doesNotMatch(detail,/navigator\.clipboard\.writeText\(text\.replace/);
 const form=read('components/wallet/CardEditModal.tsx');
 assert.match(form,/CardVaultModal/);
 assert.match(form,/Número completo e código de segurança/);
});

test('wallet mobile navigation renders four tabs and compact balance without horizontal scrolling', () => {
 const module=read('features/wallet/WalletModule.tsx');
 assert.match(module,/grid-cols-4/);
 assert.match(module,/<WalletBalanceDock inline \/>/);
 assert.match(module,/route !== 'visao-geral' && <div className="lg:hidden">\s*<WalletBalanceDock \/>/);
 assert.match(module,/sm:hidden/);
 assert.doesNotMatch(module,/overflow-x-auto/);
 assert.match(module,/PageHeader/);
 assert.match(module,/Minha <span/);
});

test('navegação de faturas apresenta linhas compactas e meses efetivamente registrados', () => {
  const page = read('features/wallet/pages/WalletCardsPage.tsx');
  assert.doesNotMatch(page, /ChevronLeft|ChevronRight|aria-label="Fatura anterior"|aria-label="Próxima fatura"/);
  assert.match(page, /getVisibleInvoiceCycles\(/);
  assert.match(page, /aria-label="Faturas registradas"/);
  assert.match(page, /aria-pressed={active}/);
  // Fatura identificada pelo mês de vencimento, como no banco.
  assert.match(page, /Fatura {dueLabel}/);
  assert.match(page, /'Fecha ' \+ closing \+ ' · vence ' \+ due/);
  assert.match(page, /hideFinancialValues \? 'Vencimento protegido'/);
  assert.match(page, /hideFinancialValues \? 'Situação protegida' : /);
  assert.match(page, /Adicionar fatura/);
  assert.match(page, /resolveInvoiceMonthSelection\(/);
  assert.match(page, /<CardInvoiceStatement cardId=\{selected\.id\} dueMonth=\{statementMonth\}/);
  assert.match(page, /getInvoiceCycleDates\(/);
});

test('a tela do cartão exibe uma fatura e consulta as demais por Ver mais', () => {
  const page = read('features/wallet/pages/WalletCardsPage.tsx');
  const statement = read('components/wallet/CardInvoiceStatement.tsx');
  assert.match(page, /invoiceCycles\.filter\(cycle => cycle\.dueMonth === statementMonth\)/);
  assert.match(page, /invoiceCycles\.length > 1 && <button/);
  assert.match(page, /Ver mais \(\{invoiceCycles\.length - 1\}\)/);
  assert.match(page, /setInvoiceHistoryOpen\(true\)/);
  assert.match(page, /aria-label="Consultar outras faturas"/);
  assert.match(page, /setStatementMonth\(cycle\.dueMonth\)/);
  assert.match(page, /setInvoiceHistoryOpen\(false\)/);
  assert.match(page, /<CardInvoiceStatement cardId=\{selected\.id\} dueMonth=\{statementMonth\}/);
  assert.match(statement, /flex min-w-0 items-start justify-between gap-3/);
  assert.doesNotMatch(statement, /<ShoppingBag/);
  assert.match(statement, /onSave=\{onEdit\}/);
  assert.match(statement, /onDelete\(expense\.id,\s*requestId\)/);
});

test('extrato do cartão acompanha o scroll da página e evita caixas redundantes', () => {
  const page = read('features/wallet/pages/WalletCardsPage.tsx');
  const statement = read('components/wallet/CardInvoiceStatement.tsx');
  assert.doesNotMatch(page, /min-w-0 rounded-2xl border border-slate-800 bg-slate-900 p-2\.5 sm:p-3\.5/);
  assert.match(page, /aria-label="Faturas registradas"/);
  assert.match(page, /aria-label="Consultar outras faturas"/);
  assert.doesNotMatch(statement, /max-h-56|overflow-y-auto|overscroll-contain/);
  assert.match(statement, /mt-2 divide-y divide-slate-800\/70/);
  assert.match(statement, /min-w-0 break-words/);
  assert.match(statement, /min-h-9 items-center justify-center/);
  assert.match(statement, /onClick=\{\(\) => setEditing\(expense\)\}/);
  assert.match(statement, /onClick=\{\(\) => \{ setConfirmingDelete\(expense\);/);
  assert.match(statement, /setAdvancingExpense\(expense\)/);
  assert.match(statement, /Number\(installment\.amount\) - Number\(installment\.paid_amount \|\| 0\)/);
  assert.match(statement, /PrivateMoney value=\{isCredit \? `− \$\{formatMoney\(remainingAmount\)\}` : formatMoney\(remainingAmount\)\}/);
});

test('bank credit limit does not flash estimate while per-card facts are unresolved', () => {
  const page = read('features/wallet/pages/WalletCardsPage.tsx');
  const stack = read('components/wallet/BankStack.tsx');
  assert.match(page, /resolveCardInvoiceFactsView/);
  assert.match(page, /data\?\.cardInvoiceFacts/);
  assert.match(page, /getCardAvailablePresentation\(selected, invoiceFacts, data \|\| undefined\)/);
  assert.match(page, /bankLimitStatus=\{bankLimitStatus\}/);
  assert.match(page, /bankAvailableReferences=\{data\.cardInvoiceFacts\}/);
  assert.doesNotMatch(page, /\[invoiceFacts, setInvoiceFacts\] = useState/);
  // Sem resposta do banco o cartão mostra '—' (CardLimitValues recebe null), nunca a estimativa provisória.
  assert.match(stack, /remaining=\{limitState === 'READY' \? available : null\}/);
  assert.match(stack, /remaining === null \? '—'/);
});

test('a slower manual fact refresh cannot replace the current card generation', () => {
  const cards = read('features/wallet/pages/WalletCardsPage.tsx');
  assert.match(cards, /const invoiceFactsRequestGeneration = useRef\(0\)/);
  assert.match(cards, /const generation = \+\+invoiceFactsRequestGeneration\.current/g);
  assert.match(cards, /generation === invoiceFactsRequestGeneration\.current/);
  assert.match(cards, /if \(generation !== invoiceFactsRequestGeneration\.current\) return/);
  const manualRefresh = cards.slice(cards.indexOf('const refreshInvoiceFacts = async'), cards.indexOf('const importedStatementRows ='));
  assert.match(manualRefresh, /catch \(cause\)/);
  assert.match(manualRefresh, /outcome: 'ERROR'/);
  assert.match(cards, /invoiceFactsRequestGeneration\.current \+= 1/);
});

test('Compromissos exibe a seção ativa em pílulas de linha única e mantém a geração de recorrentes na montagem', () => {
  const page = read('features/wallet/pages/WalletPayablesPage.tsx');
  const panel = read('components/wallet/WalletPayablesPanel.tsx');
  const recurring = read('components/wallet/RecurringObligationsPanel.tsx');
  const nav = page.match(/<nav aria-label="Seções de Compromissos"[\s\S]*?<\/nav>/)?.[0] ?? '';
  assert.doesNotMatch(nav, /grid-cols-2/);
  assert.doesNotMatch(page, /title="Compromissos"/);
  assert.doesNotMatch(page, /> Novo compromisso<\/button>/);
  assert.match(nav, /flex flex-nowrap items-center gap-2 overflow-x-auto/);
  assert.match(nav, /aria-\[current=page\]:bg-blue-600 aria-\[current=page\]:text-white/);
  assert.match(nav, /walletPayablesTabParams\(searchParams, tab.id\)/);
  assert.match(nav, /aria-current=\{activeTab === tab.id/);
  assert.match(nav, /walletPayablesTabParams\(searchParams, 'timeline'\)/);
  assert.match(nav, /aria-current=\{activeTab === 'timeline'/);
  assert.match(nav, /<Clock3 /);
  assert.match(page, /pb-10/);
  assert.doesNotMatch(page, /Faturas, contas a pagar e saídas pendentes do mês\./);
  assert.match(page, /activeTab === 'vencimentos' && [\s\S]*?<WalletMonthSelector/);
  assert.match(page, /activeTab === 'dividas' && \(\s*<WalletPayablesPanel highlightedPayableId=\{highlightedPayableId\}/);
  assert.match(page, /<RecurringObligationsPanel[^>]+visible=\{activeTab === 'recorrentes'\}/);
  assert.match(page, /activeTab === 'timeline' && \(/);
  assert.match(page, /limit: 15/);
  assert.match(page, /const payable = await personalWalletService.createPayable/);
  assert.match(page, /next.set\('divida', payable.id\)/);
  assert.match(page, /searchParams.get\('acao'\) !== 'novo-compromisso'/);
  assert.doesNotMatch(panel, /<WalletMetricStrip/);
  assert.doesNotMatch(panel, /Contas a pagar<\/h2>/);
  assert.match(panel, /Passivo aberto[\s\S]*Vencido/);
  assert.doesNotMatch(recurring, /Vencimentos mensais sem débito automático/);
  assert.doesNotMatch(recurring, /Cada recorrência gera uma conta a pagar por mês/);
  assert.match(recurring, /aria-label="Gerar vencimentos dos próximos 3 meses"[\s\S]*?<CalendarDays/);
  assert.match(recurring, /useEffect\(\(\)=>\{\s*if\(initialized.current[\s\S]+?generateRecurringObligations\(month\(\),3\)[\s\S]+?if\(!visible\)return null/);
});

test('o selo em Dívidas vem das issues e usa os mesmos parâmetros da navegação por abas', () => {
  const page = read('features/wallet/pages/WalletPayablesPage.tsx');
  const panel = read('components/wallet/WalletPayablesPanel.tsx');
  const service = read('services/personalWallet.service.ts');
  assert.match(service, /from\('personal_wallet_recurring_obligation_issues'\)\s*\.select\('obligation_id,payable_id,reference_month'\)\.order\('id'\)\.range\(from, to\)/);
  assert.match(service, /recurringObligationIssues: recurringObligationIssues\.data/);
  assert.match(page, /for \(const issue of data\?\.recurringObligationIssues \?\? \[\]\) \{\s*const obligation = byId\.get\(issue\.obligation_id\);\s*if \(obligation\) byPayable\.set\(issue\.payable_id, obligation\)/);
  assert.match(page, /<WalletPayablesPanel[^>]*payables=\{data\.payables\}[^>]*recurringObligationsByPayable=\{recurringObligationsByPayable\}[^>]*recurringTabSearch=\{[^}]*walletPayablesTabParams\(searchParams, 'recorrentes'\)/);
  assert.match(panel, /recurringObligationsByPayable\?\.get\(p\.id\)/);
});
