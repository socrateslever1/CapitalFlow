import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

test('CLAUDE.md e AGENTS.md compartilham uma única fonte de verdade e regras de isolamento', () => {
  const claude = readFileSync('CLAUDE.md', 'utf8');
  const agents = readFileSync('AGENTS.md', 'utf8');
  assert.match(claude, /AGENTS\.md/);
  assert.match(claude, /git worktree/);
  assert.match(agents, /git worktree/);
  assert.match(agents, /Compatibilidade banco ↔ frontend/);
  assert.match(agents, /Paridade Web ↔ Mobile/);
  assert.match(claude, /Paridade Web ↔ Mobile/);
});

test('docs/CARTEIRA_CONTINUIDADE.md permanece enxuto e lista migrations pendentes no topo', () => {
  const doc = readFileSync('docs/CARTEIRA_CONTINUIDADE.md', 'utf8');
  const lineCount = doc.split(/\r?\n/).length;
  assert.ok(lineCount <= 400, `CARTEIRA_CONTINUIDADE.md deve ficar abaixo de 400 linhas (atual: ${lineCount})`);
  assert.match(doc, /Estado atual e migrations pendentes no Supabase remoto/);
});

test('LoanFormFinancialSection separa Contas, Cartões de crédito e Fontes de capital independentes', () => {
  const src = readFileSync('components/forms/LoanFormFinancialSection.tsx', 'utf8');
  assert.match(src, /ACCOUNT:\s*'Contas'/);
  assert.match(src, /CARD:\s*'Cartões de crédito'/);
  assert.match(src, /SOURCE:\s*'Fontes de capital independentes'/);
  assert.match(src, /group:\s*groupLabel\[kind\]/);
  assert.match(src, /rightTone:\s*detail\.tone/);
  assert.match(src, /useContractFundingCatalog\(profileId, sources, 'loan-form'\)/);
  const catalogService = readFileSync('features/loans/services/contractFundingCatalog.service.ts', 'utf8');
  assert.match(catalogService, /contractsService\.listAporteOrigins\(profileId\)/);
  // Conta e cartão são selecionáveis e carregam o tipo no valor (ACCOUNT:/CARD:); nunca o id de uma fonte.
  assert.match(src, /value:\s*encodeWalletChoice\(kind, origin\.origin_id\)/);
  assert.match(src, /group:\s*groupLabel\[kind\], disabled: !selectable/);
  assert.match(src, /isWalletOriginSelectable\(origin, walletCatalog\.mirroredAccountIds\)/);
  assert.doesNotMatch(src, /somente consulta/);
  assert.doesNotMatch(src, /disabled: !legacyCard/);
  assert.match(src, /visibleLegacyCardIds/);
  assert.match(src, /if \(selectedId && !sources\.some\(source => source\.id === selectedId\)\) return/);
  assert.doesNotMatch(src, /classifySource/);
  assert.match(src, /const available = money\(origin\.available\)/);
});

test('NewAporteModal exibe erro fixo no rodapé, fecha imediatamente após RPC e não envia data de hoje como retroativa', () => {
  const modal = readFileSync('components/modals/NewAporteModal.tsx', 'utf8');
  assert.match(modal, /operationDate:\s*operationDate && operationDate !== todayManaus \? operationDate : undefined/);
  assert.match(modal, /footer=\{\s*<div className="w-full space-y-2">\s*\{err \?/);
  assert.doesNotMatch(modal, /disabled=\{loading \|\| originState !== 'ready' \|\| Boolean\(validationError\)\}/);
  assert.doesNotMatch(modal, /await onSuccess\?\.\(\)/);
});

test('contractsService.addAporte exige a assinatura atual em uma única chamada, inclusive para aporte simples', () => {
  const service = readFileSync('services/contracts.service.ts', 'utf8');
  const advance = service.slice(service.indexOf('async addAporte'), service.indexOf('async markAsBilled'));
  assert.equal((advance.match(/supabase\.rpc\(/g) || []).length, 1);
  assert.match(advance, /await supabase\.rpc\('process_wallet_capital_advance_v1',\s*routedParams\)/);
  assert.doesNotMatch(advance, /supabase\.rpc\('process_wallet_capital_advance_v1',\s*baseParams\)/);
  assert.match(advance, /p_operation_date: normalizedDate/);
  assert.match(advance, /p_card_installments: normalizedInstallments/);
  assert.match(advance, /p_pass_card_fee_to_client: normalizedPassFee/);
  assert.match(advance, /data\?\.success !== true/);
});

test('hook pre-commit existe e executa test:architecture', () => {
  const hook = readFileSync('.githooks/pre-commit', 'utf8');
  assert.match(hook, /npm run test:architecture/);
});

test('fluxos principais convertidos não voltam a usar <select> nativo', () => {
  const files = [
    'components/forms/LoanFormFinancialSection.tsx',
    'components/contracts/ArchiveReasonFields.tsx',
    'components/wallet/CardEditModal.tsx',
    'features/wallet/components/CardOpeningFields.tsx',
    'features/wallet/components/WalletCapitalLinks.tsx',
    'components/dashboard/DashboardControls.tsx',
    'components/modals/NewAporteModal.tsx',
  ];
  for (const file of files) {
    const content = readFileSync(file, 'utf8');
    assert.doesNotMatch(content, /<select\b/, `${file} deve usar SelectOptionList em vez de <select> nativo`);
  }
});


test('Novo contrato começa no Capital padrão e atualização de fontes não reinicia o formulário', () => {
  const form = readFileSync('features/loans/hooks/useLoanForm.ts', 'utf8');
  assert.match(form, /sourceId: '', principal: ''/);
  assert.match(form, /fundingAllocations: \[\{ sourceId: '', amount: '' \}\]/);
  assert.doesNotMatch(form, /sourceId: sources\[0\]/);
  assert.doesNotMatch(form, /\[initialData, sources\]/);
});

test('formulário e simulador utilizam um catálogo compartilhado, sem consultas diretas duplicadas', () => {
  for (const file of ['components/forms/LoanFormFinancialSection.tsx','features/simulator/SimulatorPanel.tsx']) {
    const src = readFileSync(file,'utf8');
    assert.match(src,/useContractFundingCatalog\(/);
    assert.doesNotMatch(src,/contractsService\.listAporteOrigins\(profileId\)/);
    assert.doesNotMatch(src,/\.from\('personal_wallet_accounts'\)\.select\('id, capital_source_id'\)/);
  }
  const hook = readFileSync('features/loans/hooks/useContractFundingCatalog.ts','utf8');
  assert.match(hook,/loadContractFundingCatalog\(/);
  const service = readFileSync('features/loans/services/contractFundingCatalog.service.ts','utf8');
  assert.match(service,/contractsService\.listAporteOrigins\(profileId\)/);
  assert.match(service,/normalizeFundingCatalogRows\(/);
  assert.match(service,/resolveMirroredAccountIds\(/);
});
