import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

// Regressão dos 5 prints do proprietário (02/01/2027): calculadora inline
// empurrando o campo vizinho com ")" órfão, grade de ações com vão vazio,
// Arquivar em faixa total sob o botão flutuante e resumo denso.

const calc = readFileSync('components/forms/FinancialCalculatorInput.tsx', 'utf8');
const styles = readFileSync('components/cards/contractActionStyles.ts', 'utf8');
const footer = readFileSync('components/cards/LoanCardComposition/Footer.tsx', 'utf8');
const funding = readFileSync('components/forms/LoanFundingCostFields.tsx', 'utf8');

test('operadores são painel flutuante de uma linha só, sem empurrar vizinhos', () => {
  assert.match(calc, /createPortal\(/);
  assert.match(calc, /fixed z-\[2600\] grid grid-cols-7/);
  assert.doesNotMatch(calc, /flex flex-wrap items-center gap-1" aria-label="Operadores/);
  // posição presa à viewport: nunca estoura a borda direita nem a de baixo
  assert.match(calc, /Math\.min\(rect\.left, window\.innerWidth - width - 8\)/);
  assert.match(calc, /rect\.bottom \+ 6 \+ panelHeight <= window\.innerHeight/);
  // alvo de toque em px: fonte do sistema em 200% não infla o painel
  assert.match(calc, /h-\[44px\] min-w-0/);
  // alça ± afastada da borda do campo
  assert.match(calc, /absolute right-2 top-1\/2 flex h-\[32px\] w-\[36px\]/);
});

test('grade de ações do contrato é simétrica para 1 a 4+ ações', () => {
  assert.match(styles, /contractActionGrid = 'flex w-full min-w-0 flex-wrap gap-2'/);
  assert.match(styles, /flex-1 basis-\[calc\(50%-0\.25rem\)\] sm:basis-\[calc\(25%-0\.375rem\)\]/);
  assert.doesNotMatch(styles, /auto-fit/);
  // Arquivar/Restaurar/Excluir na mesma grade, sem faixa de largura total
  assert.match(footer, /className=\{contractActionArchive\}/);
  assert.match(footer, /className=\{contractActionRestore\}/);
  assert.match(footer, /className=\{contractActionDelete\}/);
  assert.doesNotMatch(footer, /w-full sm:w-auto/);
  assert.equal((footer.match(/contractActionGrid/g) || []).length, 2, 'uma grade só (import + uso)');
});

test('telas irmãs da mesma classe não deixam órfão com vão', () => {
  const quick = readFileSync('components/cards/LoanCardComposition/QuickActions.tsx', 'utf8');
  assert.match(quick, /flex flex-wrap gap-2/);
  assert.match(quick, /flex-1 basis-\[calc\(50%-0\.25rem\)\]/);
  const group = readFileSync('components/cards/ClientGroupCard.tsx', 'utf8');
  assert.doesNotMatch(group, /auto-fit/);
  assert.match(group, /flex-1 basis-\[calc\(25%-0\.375rem\)\]/);
  const installment = readFileSync('components/cards/components/installmentCard/InstallmentCardAction.tsx', 'utf8');
  assert.doesNotMatch(installment, /grid-cols-3/);
  assert.match(installment, /flex-1 basis-\[calc\(33\.333%-0\.375rem\)\]/);
});

test('resumo do custo no cartão é lista legível, sem remover conteúdo', () => {
  assert.match(funding, /<dl className="space-y-2">/);
  assert.match(funding, /Principal disponibilizado/);
  assert.match(funding, /Total da compra no cartão/);
  assert.match(funding, /Sem juros ou tarifa do cartão\? Deixe os campos vazios: o custo será R\$ 0,00\./);
  assert.match(funding, /reduz apenas a sua margem líquida/);
  assert.match(funding, /leading-relaxed/);
});
