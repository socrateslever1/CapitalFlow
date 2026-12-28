import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = path => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');
const sheet = read('features/wallet/components/BankNoticeAutoSheet.tsx');
const shared = read('features/wallet/components/BankNoticeSuggestion.tsx');
const page = read('features/wallet/pages/WalletBankNotificationsPage.tsx');
const shell = read('layout/AppShell.tsx');
const app = read('App.tsx');

test('folha automática é mobile-only: bridge, matchMedia <lg e lg:hidden', () => {
  assert.match(sheet, /bankNotificationsSupported\(\)/);
  assert.match(sheet, /matchMedia\(`\(max-width: \$\{BANK_NOTICE_MOBILE_MAX_WIDTH\}px\)`\)/);
  assert.match(sheet, /window\.innerWidth > BANK_NOTICE_MOBILE_MAX_WIDTH/);
  assert.match(sheet, /lg:hidden/);
  assert.match(sheet, /shouldOpenBankNoticeSheet\(/);
});

test('não abre sobre modal: AppShell bloqueia activeModal, termos, lembretes e overlay', () => {
  assert.match(shell, /<BankNoticeAutoSheet/);
  assert.match(shell, /blocked=\{!!activeModal \|\| termsPending \|\| remindersState\.isManagerOpen/);
  assert.match(shell, /remindersState\.isFormOpen \|\| !!remindersState\.activeAlertReminder \|\| !!overlayOpen/);
  // Uma interrupção só: lembrete já reivindicou a abertura, sugestões esperam.
  assert.match(shell, /!openingInterruptionAllows\(openingClaim, 'bank'\)\}/);
  assert.match(app, /overlayOpen=\{ui\.showAppMenu \|\| showExitConfirm\}/);
  // Com modal aberto a folha nem renderiza; na página do radar é suprimida.
  assert.match(sheet, /open && !blocked && !review/);
  assert.match(shell, /suppressed=\{location\.pathname === '\/carteira\/notificacoes'\}/);
});

test('não repete no dia: ids mostrados persistidos por usuário em localStorage', () => {
  assert.match(sheet, /bankNoticeShownStorageKey\(userId\)/);
  assert.match(sheet, /localStorage\.setItem/);
  assert.match(sheet, /businessDateInManaus\(\)/);
  assert.match(sheet, /markBankNoticesShown\(record, pending\.map/);
});

test('ignorar tudo e ignorar/vincular registram estado no histórico; nada lança sozinho', () => {
  assert.match(sheet, /Ignorar tudo/);
  assert.match(sheet, /ignoreAllBankNotices\(items\.map\(i => i\.id\), dismissBankNotice\)/);
  assert.match(sheet, /await resolveBankNotice\(item\.id, status\)/);
  assert.match(sheet, /Possíveis gastos e ganhos/);
  // Ligável nas configurações (padrão ligada) e só itens recentes (7 dias).
  assert.match(sheet, /parseBankNoticeAutoSheetEnabled/);
  assert.match(sheet, /recentBankNotices\(await listBankNotices\(\)\)/);
  assert.match(sheet, /nada lança sozinho/);
  // A folha não escreve lançamento: só a conferência compartilhada confirma.
  assert.doesNotMatch(sheet, /QuickExpenseModal|QuickIncomeModal/);
  assert.match(sheet, /<BankNoticeReview/);
});

test('página do radar e folha compartilham lista densa, veredito e conferência', () => {
  for (const source of [page, sheet]) {
    assert.match(source, /BankNoticeList/);
    assert.match(source, /BankNoticeReview/);
  }
  assert.match(page, /useBankNoticeVerdicts\(items, snapshot\)/);
  assert.match(shared, /useBankNoticeVerdicts/);
  assert.match(shared, /findBankNoticeDuplicate/);
  assert.match(shared, /findCrossSourceDuplicate/);
  assert.match(shared, /Já existe lançamento igual/);
  assert.match(shared, /Provável duplicidade/);
  // Tocar na linha abre a conferência (sem botão Conferir gigante repetido).
  assert.match(shared, /aria-label=\{duplicate/);
  assert.match(shared, /Conferir: \$\{title\}/);
  assert.match(shared, /Lançar mesmo assim: \$\{title\}/);
  assert.match(shared, /Vincular ao existente/);
  assert.match(shared, /\/>Ignorar/);
  // Regra de veredito não duplicada na página nem na folha.
  assert.doesNotMatch(page, /findBankNoticeDuplicate|findCrossSourceDuplicate/);
  assert.doesNotMatch(sheet, /findBankNoticeDuplicate|findCrossSourceDuplicate/);
});

test('bandeja e escolha de conta usam o modal comum e escolher não grava', () => {
  const income = read('features/wallet/components/QuickIncomeModal.tsx');
  assert.match(sheet, /<Modal[^>]*variant="wallet"/);
  assert.match(sheet, /footerMode="custom"/);
  assert.doesNotMatch(sheet, /fixed inset-0|overflow-y-auto/);
  assert.match(income, /<form id=\"wallet-quick-income-form\" noValidate /);
  // Sem conta: erro visível e campo destacado antes de gravar (25/12/2026),
  // sem abrir o seletor por cima do aviso; escolher continua sem gravar.
  assert.match(income, /if \(!selectedAccount\) \{[\s\S]*?ManualIncomeValidationError\('account',[\s\S]*?return;\s*\}\s*try \{\s*const operation = prepareManualIncome/);
  assert.match(income, /<ReceiptAccountDestinationList requiredSelection/);
  assert.match(income, /onChange=\{next => \{ setAccountId\(next\); clear\('account'\); setChoosingAccount\(false\); \}\}/);
  assert.match(income, /<Modal onClose=\{\(\) => setChoosingAccount\(false\)\}/);
});

test('radar mostra a instituição pelo ícone temático da fonte, sem consultar a rede no aparelho', () => {
  assert.match(shared, /<BankNoticeSourceIcon institution=\{item\.institution\}/);
  const icon = read('components/wallet/BankNoticeSourceIcon.tsx');
  // Samsung Pay/Uber/99 corridas têm desenho próprio, sem selo de iniciais.
  for (const label of ['Samsung Pay', 'Uber', '99 (corridas)']) assert.ok(icon.includes(label), label);
  assert.match(icon, /<BankLogo name=\{bankName\}/);
  assert.doesNotMatch(icon, /fetch\(|https?:\/\//);
  assert.doesNotMatch(read('utils/bankLogoRegistry.ts'), /fetch\(|https?:\/\//);
  assert.match(read('vite.config.ts'), /collectBankIcons\(BANK_CATALOG\)/);
});
