import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const header = readFileSync('layout/HeaderBar.tsx', 'utf8');
const overview = readFileSync('features/wallet/pages/WalletOverviewPage.tsx', 'utf8');

test('chrome compartilhado mantém estados ativos sólidos e metadados legíveis', () => {
  assert.doesNotMatch(header, /from-indigo-600|to-violet-700|linear-gradient\(135deg/);
  assert.doesNotMatch(header, /shadow-\[0_0_20px|0_0_30px_rgba/);
  assert.doesNotMatch(header, /boxShadow:/);
  assert.doesNotMatch(header, /text-\[(?:7|8|9)px\]|animate-pulse|id="user-greeting"/);
  assert.match(header, /text-xs font-medium transition-colors flex items-center/);
  assert.match(header, /backgroundColor: isActive \? primaryColor : 'transparent'/);
  assert.match(header, /alertBadgeCount > 99 \? '99\+' : alertBadgeCount/);
});

test('Visão geral oferece recuperação repetível e respeita movimento reduzido', () => {
  assert.equal((overview.match(/onClick=\{\(\) => void retry\(\)\}/g) || []).length, 2);
  assert.match(overview, /disabled=\{refreshing\}/);
  assert.match(overview, /Atualizando…/);
  assert.match(overview, /motion-reduce:animate-none/);
});

test('FAB independente conserva callbacks, contadores e retorno antes da navegação', () => {
  const shell = readFileSync('layout/AppShell.tsx', 'utf8');
  const fab = readFileSync('layout/QuickActionsFab.tsx', 'utf8');
  assert.match(shell, /<QuickActionsFab/);
  assert.match(shell, /onNewLoan=\{onNewLoan\}/);
  assert.match(shell, /onReminders=\{\(\) => remindersState.setIsManagerOpen\(true\)\}/);
  assert.match(shell, /onSupport=\{onOpenSupport\}/);
  for (const label of ['Novo Contrato', 'Atendimento Online']) assert.ok(fab.includes(label));
  assert.match(fab, /<ReminderFAB/);
  assert.match(fab, /aria-expanded=\{!fabCollapsed\}/);
  assert.match(fab, /event.preventDefault\(\)/);
  assert.match(fab, /addEventListener\('capitalflow:back'/);
  assert.match(fab, /removeEventListener\('capitalflow:back'/);
  assert.match(fab, /dueCount=\{remindersCount\}/);
  assert.match(fab, /overdueCount=\{overdueCount\}/);
  assert.match(fab, /unreadCount > 0/);
  assert.match(shell, /remindersCount=\{remindersState.dueCount \+ remindersState.overdueCount\}/);
});

test('FAB restaura o conjunto circular anterior e deixa apenas o pequeno mais quando recolhido', () => {
  const shell = readFileSync('layout/AppShell.tsx', 'utf8');
  const fab = readFileSync('layout/QuickActionsFab.tsx', 'utf8');
  // Maturação SC 28/12/2026: recolhido por padrão, nada cobre conteúdo.
  assert.match(shell, /const \[fabCollapsed, setFabCollapsed\] = useState\(true\)/);
  assert.match(shell, /fabCollapsed=\{fabCollapsed\}/);
  assert.match(fab, /w-\[28px\] h-\[28px\] rounded-full bg-slate-900\/85/);
  assert.match(fab, /\{fabCollapsed \? <Plus size=\{14\} \/> : <X size=\{12\} \/>\}/);
  assert.match(fab, /\{!fabCollapsed && \(/);
  const conditional = fab.slice(fab.indexOf('{!fabCollapsed && ('));
  for (const action of ['onClick={onNewLoan}', '<ReminderFAB', 'onClick={onSupport}']) assert.ok(conditional.includes(action), action);
  assert.doesNotMatch(fab, /<section|<span>\{expanded|Cadastrar um empréstimo|ChevronRight/);
  assert.match(fab, /setFabCollapsed\(true\)/);
  assert.match(shell, /!activeModal && !isSupportOpen && !walletModuleRoute && !isSimulator/);
});
test('importação de WhatsApp reconecta cadastro e contrato à seleção explícita', () => {
  const controller = readFileSync('hooks/controllers/useClientController.ts', 'utf8');
  const modal = readFileSync('components/modals/ModalGroups.tsx', 'utf8');
  const loan = readFileSync('features/loans/hooks/useLoanForm.ts', 'utf8');
  const picker = readFileSync('utils/contactPicker.ts', 'utf8');
  const native = readFileSync('native/android/ContactPickerPlugin.java', 'utf8');
  const activity = readFileSync('native/android/MainActivity.java', 'utf8');
  const build = readFileSync('scripts/android/apply-native-shell.py', 'utf8');
  assert.match(controller, /return\s*\{\s*openClientModal,\s*handlePickContact,/);
  assert.match(modal, /onClick=\{clientCtrl.handlePickContact\}/);
  assert.match(loan, /await pickPhoneContact\(\)/);
  assert.match(picker, /contacts.select\(\['name', 'tel'\], \{ multiple: false \}\)/);
  assert.match(picker, /finally\s*\{\s*pending = false/);
  assert.match(native, /Intent.ACTION_PICK/);
  assert.match(native, /ContactsContract.CommonDataKinds.Phone.CONTENT_URI/);
  assert.doesNotMatch(native, /READ_CONTACTS/);
  assert.match(activity, /registerPlugin\(ContactPickerPlugin.class\)/);
  assert.ok(build.includes('ContactPickerPlugin.java'));
});

test('seleção pendente não cruza perfil, formulário ou desmontagem', () => {
  const client = readFileSync('hooks/controllers/useClientController.ts', 'utf8');
  const loan = readFileSync('features/loans/hooks/useLoanForm.ts', 'utf8');
  const scope = readFileSync('hooks/useContactSelectionScope.ts', 'utf8');
  assert.match(client, /JSON.stringify\(\[activeUser.id, activeUser.supervisor_id/);
  assert.match(client, /latestContactScope.current !== token/);
  assert.match(client, /latestContactScope.current === token/);
  assert.match(loan, /userProfile\?\.id.*userProfile\?\.supervisor_id.*initialData\?\.id/);
  assert.match(loan, /scope !== contactFormScope.current/);
  assert.match(loan, /scope === contactFormScope.current/);
  assert.match(scope, /useLayoutEffect/);
  assert.match(scope, /return \(\) => \{ token.current = Symbol\(\); \}/);
  assert.match(scope, /\[key\]/);
});

test('detalhes do contrato hierarquizam o saldo sem alterar sua fonte ou privacidade', () => {
  const page = readFileSync('pages/ContractDetailsPage.tsx', 'utf8');
  assert.ok(page.includes('data-contract-balance-total'));
  assert.ok(page.indexOf('data-contract-balance-total') < page.indexOf('Principal restante'));
  for (const field of ['totalRemaining', 'principalRemaining', 'interestRemaining', 'lateFeeRemaining']) {
    assert.ok(page.includes('formatMoney(summaryBalance.' + field + ', isStealthMode)'));
  }
  assert.ok(page.includes("!isStealthMode && summaryBalance.lateFeeRemaining > 0 ? 'text-rose-400' : 'text-slate-200'"));
  assert.match(page, /<dl className="mt-2 divide-y divide-slate-800"/);
  assert.match(page, /\{delayDetails && \(/);
});
test('ações rápidas do contrato preservam os quatro callbacks e estados indisponíveis', () => {
  const page = readFileSync('pages/ContractDetailsPage.tsx', 'utf8');
  assert.match(page, /data-contract-quick-actions/);
  assert.match(page, /label="Cobrar" tone="collection" disabled=\{!data\} onClick=\{\(\) => onOpenMessage\(loan\)\}/);
  assert.match(page, /label="Pix" tone="pix" disabled=\{!data\} onClick=\{\(\) => setIsPixModalOpen\(true\)\}/);
  assert.match(page, /label="Editar" tone="edit" onClick=\{\(\) => onEdit\(loan\)\}/);
  assert.match(page, /label="Extrato" tone="statement" onClick=\{\(\) => onExportExtrato\(loan\)\}/);
  assert.match(page, /type="button" disabled=\{disabled\} onClick=\{onClick\}/);
  assert.match(page, /min-h-14/);
  assert.match(page, /focus-visible:ring-2/);
  assert.match(page, /disabled:opacity-50/);
  assert.match(page, /motion-reduce:transition-none/);
});

test('FAB não consome Escape nem muda o foco enquanto um diálogo está sobreposto', () => {
  const shell = readFileSync('layout/AppShell.tsx', 'utf8');
  const fab = readFileSync('layout/QuickActionsFab.tsx', 'utf8');
  assert.match(shell, /suspended=\{remindersState.isManagerOpen \|\| remindersState.isFormOpen \|\| !!remindersState.activeAlertReminder\}/);
  assert.match(fab, /if \(fabCollapsed \|\| suspended\) return;/);
  assert.match(fab, /if \(event.defaultPrevented \|\| document.body.hasAttribute\('data-hide-fab'\)/);
  assert.ok(fab.includes('document.body.querySelector(\'[role="dialog"], [data-modal-open="true"]\')'));
  assert.match(fab, /!trigger.current\?\.getClientRects\(\).length\) return;\s*event.preventDefault\(\);\s*setFabCollapsed\(true\)/);
  assert.match(fab, /\[fabCollapsed, suspended, setFabCollapsed\]/);
});

test('recebimento do contrato usa máscara canônica, opções selecionáveis e dispensa compartilhada', () => {
  const form = readFileSync('pages/ContractDetails/PaymentRegistrationForm.tsx', 'utf8');
  const waiver = readFileSync('components/modals/payment/LateFeeWaiverOptions.tsx', 'utf8');
  assert.match(form, /data-receipt-registration/);
  assert.match(form, /<BrazilianCentsInput[\s\S]*?onValueChange=\{next => \{\s*setAvAmount\(next\);\s*setAutoFillMode\('NONE'\);/);
  assert.match(form, /aria-pressed=\{autoFillMode === 'INTEREST'\}/);
  assert.match(form, /onClick=\{handleConfirm\}/);
  assert.match(form, /<LateFeeWaiverOptions[\s\S]*?setLateFeeForgiven\(amount\)/);
  assert.match(waiver, /aria-pressed=\{Math.abs\(value - amount\) <= ZERO_BALANCE_THRESHOLD\}/);
  assert.match(waiver, /onClick=\{\(\) => onChange\(amount\)\}/);
  assert.match(waiver, /formatMoney\(amount, isStealthMode\)/);
  assert.match(waiver, /calculateTotalDue\(loan, installment, cutoff\)/);
});

test('portal selection shares prefix, refresh and checkout validation',()=>{
 const view=readFileSync('containers/ClientPortal/ClientPortalView.tsx','utf8');
 for(const name of ['togglePortalInstallmentPrefix','replacePortalInstallmentSelection','togglePortalNormalSelection','refreshPortalPaymentSelections','validatePortalCheckout']) assert.ok(view.includes(name+'('),name);
 assert.ok(view.includes('verified.map((selection) => ({'));
});
