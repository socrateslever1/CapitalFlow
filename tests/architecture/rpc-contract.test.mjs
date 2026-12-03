import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const walk = (dir, out = []) => {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (['node_modules', 'dist', 'tests', 'scripts', '.git', 'android', 'supabase'].includes(entry.name) || entry.name.startsWith('.')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/supabase_types/.test(entry.name)) out.push(full);
  }
  return out;
};

test('toda função do banco chamada pelo app existe em alguma migration do repositório', () => {
  const migrations = fs.readdirSync('supabase/migrations').filter(f => f.endsWith('.sql')).map(f => fs.readFileSync(path.join('supabase/migrations', f), 'utf8')).join('\n');
  const defined = new Set([...migrations.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?([a-z0-9_]+)"?/gi)].map(m => m[1].toLowerCase()));
  const used = new Map();
  for (const file of walk('.')) {
    const source = fs.readFileSync(file, 'utf8');
    for (const m of source.matchAll(/\.rpc\(\s*['"]([a-z0-9_]+)['"]/g)) used.set(m[1], [...(used.get(m[1]) || []), file]);
  }
  // Funções que o app ainda chama mas que nunca foram criadas por migration (dívida conhecida, a resolver):
  // Já existem em produção (criadas fora das migrations: deriva conhecida do repositório). Nenhuma nova entra sem migration.
  const knownMissing = new Set([
    'increment_profile_access', 'get_documento_assinaturas_by_view_token', 'create_documento_juridico_by_loan',
    'rpc_register_operator_portal_file', 'rpc_save_whatsapp_config',
  ]);
  const missing = [...used.keys()].filter(name => !defined.has(name.toLowerCase()) && !knownMissing.has(name));
  assert.deepEqual(missing.map(name => `${name} <- ${used.get(name)[0]}`), []);
});
