import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

test('ConfissaoDividaView lista somente contratos ativos e não inventa clientes sem contrato', () => {
  const view = read('features/legal/components/ConfissaoDividaView.tsx');
  assert.doesNotMatch(view, /from\('clientes'\)|virtual-confissao-|SEM CONTRATO/);
  assert.match(view, /resolveLoanVisualClassification\(loan\)/);
  assert.match(view, /classification === 'QUITADO' \|\| classification === 'ARQUIVADO' \|\| classification === 'IGNORAR'/);
});

test('migration de isolamento remove bypass de super-admin em get_accessible_ids()', () => {
  const migration = read(
    'supabase/migrations/20261209193000_restrict_get_accessible_ids_to_own_tenant.sql',
  );
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.get_accessible_ids\(\)/);
  assert.doesNotMatch(migration, /is_platform_super_admin\(\)/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.get_accessible_ids\(\) FROM anon/);
  assert.match(migration, /GRANT EXECUTE ON FUNCTION public\.get_accessible_ids\(\) TO authenticated/);
});

test('nota promissória não inventa cidade/UF e exige os dados jurídicos do credor', () => {
  const service = read('features/legal/services/legalService.ts');
  const view = read('features/legal/components/NotaPromissoriaView.tsx');
  assert.doesNotMatch(service, /activeUser\.city\s*\|\|\s*'Manaus'|activeUser\.state\s*\|\|\s*'AM'/);
  assert.match(service, /type === 'PROMISSORIA'[\s\S]{0,180}params\.city[\s\S]{0,100}params\.state/);
  assert.match(view, /missingFields\.push\('Cidade do credor'\)/);
  assert.match(view, /missingFields\.push\('UF do credor'\)/);
  assert.match(view, /disabled=\{!selectedLoanId \|\| generating \|\| Boolean\(selectedPreview\?\.missingFields\.length\)\}/);
});
