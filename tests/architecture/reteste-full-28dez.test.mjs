import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const read = (path) => readFileSync(path, 'utf8');

/**
 * Reteste full 28/12/2026 (CapitalFlow) + diálogos em português em
 * paridade com o SimpleCapital 1.5.64. Cada defeito fica travado aqui.
 */
test('diálogos: mensagem crua do servidor passa pelo tradutor com reserva', () => {
  const i18n = read('i18n/index.ts');
  assert.match(i18n, /export const serverErrorMessage/);
  assert.match(i18n, /password should be at least/);
  assert.match(i18n, /unable to validate email/);
  assert.match(i18n, /schema cache/);
  // Nenhum diálogo/aviso/campo de erro exibe `.message` cru com reserva.
  const offenders = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) { walk(path); continue; }
      if (!/\.(ts|tsx)$/.test(name) || name.includes('.test.')) continue;
      if (path.includes('/services/') || path.includes('/domain/')) continue;
      for (const line of read(path).split('\n')) {
        if (!/alert\(|toast\.error|set[A-Z]\w*Error|setError|setErr\b/.test(line)) continue;
        if (/\b(error|err|e|cause|reason|failure)\??\.message\s*\|\|/.test(line)) offenders.push(`${path}: ${line.trim()}`);
        if (/\b(error|err|e|cause|reason|failure) instanceof Error \? \1\.message/.test(line)) offenders.push(`${path}: ${line.trim()}`);
      }
    }
  };
  for (const dir of ['pages', 'components', 'containers', 'features']) walk(dir);
  assert.deepEqual(offenders, []);
});

test('modal Novo Contrato não fica órfão ao navegar', () => {
  const app = read('App.tsx');
  assert.match(app, /if \(resolvedTab !== activeTab\) \{\s+if \(ui\.activeModal\) ui\.closeModal\(\);/);
  assert.match(app, /else if \(ui\.activeModal\) return;/);
});

test('devedor novo: sugestão fecha ao sair do nome e não perde telefone/CPF', () => {
  const section = read('components/forms/LoanFormClientSection.tsx');
  assert.match(section, /onBlur=\{e => \{[\s\S]*?setShowSuggestions\(false\);/);
  assert.match(section, /debtorPhone = maskPhone\(e\.target\.value\); setFormData\(\(prev: any\)/);
  assert.match(section, /debtorDocument = maskDocument\(e\.target\.value\); setFormData\(\(prev: any\)/);
  assert.match(section, /como novo devedor e preencher telefone\/CPF/);
});

test('mês em português: nenhum input type=month nativo', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) { walk(path); continue; }
      if (!/\.(ts|tsx)$/.test(name)) continue;
      if (/type="month"/.test(read(path))) offenders.push(path);
    }
  };
  walk('pages'); walk('components');
  assert.deepEqual(offenders, []);
  assert.match(read('pages/FinancialStatementPage.tsx'), /<MonthSelectPt[\s\S]*?ariaLabel="Mês do extrato"/);
  assert.match(read('components/ui/MonthSelectPt.tsx'), /'dezembro'/);
});

test('juros previstos ao vivo e principal em inteiro (paridade SimpleCapital)', () => {
  const section = read('components/forms/LoanFormFinancialSection.tsx');
  assert.match(section, /onDraftChange=\{draft => \{[\s\S]*?parseWalletMoney\(draft, 'principal'\)/);
  assert.match(section, /parseWalletRate\(draft, 'juros'\)/);
  assert.match(section, /centsEntry=\{false\} currencyIndicator/);
  assert.match(read('features/simulator/SimulatorPanel.tsx'), /centsEntry=\{false\}/);
  assert.match(read('components/forms/LoanFormFinancialSection.preview.tsx'), /centsEntry=\{false\}/);
});

test('FAB recolhido menor na borda e some ao rolar; cabeçalho em px fixo', () => {
  const fab = read('layout/QuickActionsFab.tsx');
  assert.match(fab, /right-\[6px\]/);
  assert.match(fab, /w-\[28px\] h-\[28px\]/);
  assert.match(fab, /scrolling && fabCollapsed \? 'pointer-events-none opacity-0'/);
  const header = read('layout/HeaderBar.tsx');
  assert.match(header, /text-\[16px\] sm:text-\[20px\]/);
  assert.match(header, /h-\[44px\] w-\[44px\] shrink-0 flex items-center justify-center bg-slate-900/);
});

test('conteúdo centrado: sem calha direita assimétrica recuando a tela', () => {
  const shell = read('layout/AppShell.tsx');
  assert.match(shell, /max-w-\[93\.75rem\] mx-auto px-3 sm:px-6 lg:px-8/);
  assert.doesNotMatch(shell, /pr-\[44px\]/);
});

test('card mostra o nome completo, sem omitir o nome do meio', () => {
  assert.match(read('components/cards/LoanCardComposition/Header.tsx'), /\{capitalizeName\(debtorNameSafe\)\}/);
  assert.match(read('components/cards/ClientGroupCard.tsx'), /\{capitalizeName\(group\.clientName\)\}/);
  assert.doesNotMatch(read('components/cards/LoanCardComposition/Header.tsx'), /formatShortName\(debtorNameSafe\)/);
});
