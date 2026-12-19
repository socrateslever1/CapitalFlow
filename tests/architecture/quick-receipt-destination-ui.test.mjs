import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(path, 'utf8');

test('quick receipt offers optional destination and confirms actual account before submission', () => {
  const grid = read('components/cards/components/InstallmentGrid.tsx');
  const selector = read('components/wallet/ReceiptDestinationSelector.tsx');
  assert.match(grid, /setWalletReceiptAllowed\(true\)/);
  assert.match(grid, /walletRepository\.loadOverview\(\)/);
  assert.match(grid, /Conta que recebeu o pagamento \(opcional\)/);
  assert.match(grid, /Fonte de destino para recebimento \(opcional\)/);
  assert.match(selector, /Sem seleção: mantém as fontes originais/);
  assert.match(selector, /Sem seleção: nenhuma conta adicional/);
  assert.equal((selector.match(/onClick=\{\(\) => onChange\(''\)\}/g) || []).length, 2);
  assert.doesNotMatch(selector, /Padrão \(fontes originais\)/);
  assert.match(selector, /role="radiogroup"/);
  assert.match(selector, /BankLogo/);
  assert.match(grid, /receiptDestinationAccountId: walletReceiptAllowed/);
  assert.match(grid, /walletReceiptAccounts\.some\(account => account\.id === receiptDestinationAccountId\)/);
  assert.match(grid, /Destino do recebimento/);
  assert.match(grid, /Valor integral na conta:/);
  assert.match(grid, /\[selectedInst\?\.id, receiptAmount, paymentDateStr, quickMode, lateFeeForgiven, businessAction, receiptDestinationAccountId\]/);
  assert.doesNotMatch(grid, /required\s+value=\{receiptDestinationAccountId\}/);
});

test('payment destination propagates unchanged through typed quick-payment contract and dashboard', () => {
  const model = read('components/cards/components/InstallmentReceiptModel.ts');
  const dashboard = read('containers/DashboardContainer.tsx');
  const service = read('services/payments.service.ts');
  const engine = read('services/payments/paymentEngineV4.ts');
  assert.match(model, /receiptDestinationAccountId\?: string \| null/);
  assert.match(model, /receiptDestinationSourceId\?: string \| null/);
  assert.match(dashboard, /receiptDestinationAccountId: options\?\.receiptDestinationAccountId \|\| null/);
  assert.match(dashboard, /receiptDestinationSourceId: options\?\.receiptDestinationSourceId \|\| null/);
  assert.match(service, /receiptDestinationAccountId,/);
  assert.match(service, /receiptDestinationSourceId,/);
  assert.match(engine, /personal_wallet_set_receipt_destination/);
  assert.match(engine, /p_destination_source_id/);
  assert.match(dashboard, /capitalflow:wallet-updated/);
});

test('withdrawal and account access remain optional for authenticated wallet users', () => {
  const withdraw = read('components/modals/ModalGroups.tsx');
  const ctrl = read('hooks/controllers/useSourceController.ts');
  assert.match(withdraw, /Enviar para conta da Minha Carteira \(opcional\)/);
  assert.match(withdraw, /Padrão · não enviar para conta/);
  assert.match(withdraw, /walletRepository\.loadOverview\(\)/);
  assert.match(ctrl, /withdraw_profit_to_wallet_atomic/);
  assert.match(ctrl, /withdraw_profit_atomic_v2/);
});

test('zero card operator fees are optional in the production contract form', () => {
  const fields = read('components/forms/LoanFundingCostFields.tsx');
  const validator = read('features/loans/domain/loanForm.validators.ts');
  assert.match(fields, /Custo da operação \(R\$\) · opcional/);
  assert.doesNotMatch(fields, /required=\{required\}/);
  assert.doesNotMatch(validator, /Informe o custo do cartão/);
});

test('quick receipt uses cents mask in all monetary entries, without changing destination routing', () => {
  const screen=read('components/cards/components/InstallmentGrid.tsx');
  const input=read('components/forms/BrazilianCentsInput.tsx');
  assert.equal((screen.match(/<BrazilianCentsInput/g)||[]).length,3);
  assert.match(screen,/setReceiptAmount\(nextAmount\)/);
  assert.match(screen,/calculateReceiptForTargetBalance\(totalAmount, Number\(nextTarget\)\)/);
  assert.match(screen,/calculatePrincipalReductionForTarget\(principal, Number\(nextTarget\)\)/);
  assert.match(input,/resolveLiveBrazilianCentsChange/);
  assert.match(input,/formatPastedBrazilianMoney/);
  assert.match(screen,/receiptDestinationAccountId: walletReceiptAllowed/);
  assert.match(screen,/receiptDestinationSourceId: receiptDestinationSourceId \|\| null/);
});

test('agreement receipt uses the wallet design rather than the Android native select', () => {
  const picker = read('features/agreements/components/AgreementReceiptDestinationDialog.tsx');
  const view = read('features/agreements/components/AgreementView.tsx');
  const shared = read('components/wallet/ReceiptDestinationSelector.tsx');
  assert.doesNotMatch(picker, /<select\b|<option\b|<optgroup\b/);
  assert.match(picker, /<ReceiptAccountDestinationList/);
  assert.match(picker, /<ReceiptSourceDestinationList/);
  assert.match(picker, /<BankLogo name=\{selected.bank\}/);
  assert.match(picker, /aria-expanded=\{expanded\}/);
  assert.match(picker, /onChange\(next \? \{ kind: next.kind, id: next.id \} : null\)/);
  assert.match(picker, /list_agreement_receipt_destinations/);
  assert.match(shared, /!value && !requiredSelection/);
  assert.match(shared, /typeof account.balance === 'number'/);
  assert.match(shared, /typeof source.balance === 'number'/);
  assert.match(view, /<AgreementReceiptDestinationField/);
  assert.match(view, /!destination \|\| !Number.isFinite/);
  assert.match(view, /onPayment\(selectedInst, amount, forgiveLateFee, destination\)/);
});

test('simulator uses authorized wallet origins and the standard selector for direct contract issuance', () => {
  const simulator = read('features/simulator/SimulatorPanel.tsx');
  assert.match(simulator, /useContractFundingCatalog\(profileId, sources, 'simulator', catalogAttempt\)/);
  assert.match(read('features/loans/services/contractFundingCatalog.service.ts'), /contractsService\.listAporteOrigins\(profileId\)/);
  assert.match(simulator, /isWalletOriginSelectable\(row,catalog.mirrored\)/);
  assert.match(simulator, /<SelectOptionList ariaLabel="Origem dos recursos"/);
  assert.match(simulator, /Cartões de crédito/);
  assert.match(simulator, /Contas bancárias/);
  assert.match(read('features/simulator/prepareSimulatorContract.ts'), /fundingOrigin,/);
  assert.match(simulator, /!originValid \|\| !cardTermsValid/);
  assert.match(read('features/simulator/calculateSimulatorQuote.ts'), /fundingTotalPayable: cashOrigin \? effectivePrincipal/);
  assert.match(read('features/simulator/prepareSimulatorContract.ts'), /fundingPaymentMethod: cardOrigin \? 'CREDIT_CARD' : 'BANK_ACCOUNT_DEBIT'/);
  assert.match(read('features/simulator/prepareSimulatorContract.ts'), /cardPurchaseInstallmentsCount: String\(actualCardCount\)/);
  assert.doesNotMatch(simulator, /<select\s+value=\{selectedSourceId\}/);
});

test('simulator delegates financial quotation to a React-independent function', () => {
  const panel=read('features/simulator/SimulatorPanel.tsx');
  const quote=read('features/simulator/calculateSimulatorQuote.ts');
  assert.match(panel,/useMemo\(\(\) => calculateSimulatorQuote\(/);
  assert.doesNotMatch(panel,/modalityRegistry\.get\(/);
  assert.doesNotMatch(quote,/from ['"]react['"]|supabase|contractsService/);
  assert.match(quote,/inspectSimulatorSchedule\(installmentList,effectivePrincipal,startDateStr\)/);
});

test('simulator delegates contract issuance without importing persistence into its visual panel', () => {
  const panel=read('features/simulator/SimulatorPanel.tsx');
  assert.match(panel,/useSimulatorContractIssuance\(/);
  assert.doesNotMatch(panel,/contractsService\.saveLoan\(|mapFormToLoan\(/);
  const hook=read('features/simulator/useSimulatorContractIssuance.ts');
  assert.match(hook,/prepareSimulatorContract\(/);
  assert.match(hook,/contractsService\.saveLoan\(/);
  assert.match(hook,/pendingIssue\.current\?\.loan \?\? candidate/);
  const prep=read('features/simulator/prepareSimulatorContract.ts');
  assert.match(prep,/mapFormToLoan\(/);
  assert.doesNotMatch(prep,/from ['"]react['"]|contractsService|supabase/);
});

test('negotiated receipt explicitly reviews SETTLE and confirms actual received amount',()=>{
 const grid=read('components/cards/components/InstallmentGrid.tsx');
 const model=read('components/cards/components/InstallmentReceiptModel.ts');
 assert.ok(grid.includes('Quitar por outro valor'));
 assert.ok(grid.includes("quickMode === 'NEGOTIATED_SETTLEMENT' ? 'SETTLE'"));
 assert.ok(grid.includes('expectedPreview: reviewPreview || undefined'));
 assert.ok(grid.includes('reviewPreview.after?.total'));
 assert.ok(model.includes("quickMode !== 'NEGOTIATED_SETTLEMENT'"));
});

test('quick receipt uses the floating dialog with fixed action footer, current Manaus date and single calendar icon', () => {
  const grid = read('components/cards/components/InstallmentGrid.tsx');
  assert.match(grid, /<Modal onClose=\{resetSelection\}[^\n]*variant="wallet" footerMode="custom" footer=\{receiptActions\} busy=\{isPreparingReview \|\| isSubmittingReceipt\}/);
  assert.match(grid, /const receiptActions = \(/);
  assert.match(grid, /setPaymentDateStr\(businessDateInManaus\(\)\)/);
  assert.match(grid, /<Calendar size=\{16\}/);
  assert.match(grid, /\[&::-webkit-calendar-picker-indicator\]:opacity-0/);
  assert.match(grid, /'NEGOTIATED_SETTLEMENT' \? 'Quitar por'/);
  assert.match(grid, /expectedPreview: reviewPreview \|\| undefined/);
});

test('agreement receipt uses floating modal and shared monetary mask with persistent action', () => {
  const view = read('features/agreements/components/AgreementView.tsx');
  assert.match(view, /variant="wallet" footerMode="custom" footer=\{receiptActions\}/);
  assert.match(view, /<BrazilianCentsInput/);
  assert.match(view, /Quitar parcela/);
  assert.match(view, /Receber outro valor/);
  assert.match(view, /onPayment\(selectedInst, amount, forgiveLateFee, destination\)/);
});
