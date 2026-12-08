import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('trilha jurídica: o app lê e grava só colunas que existem em logs_assinatura e escreve pela função segura', () => {
  const docs = fs.readFileSync('features/legal/services/legalDocuments.service.ts', 'utf8');
  const service = fs.readFileSync('features/legal/services/legalService.ts', 'utf8');
  const validity = fs.readFileSync('features/legal/services/legalValidity.service.ts', 'utf8');
  const migration = fs.readFileSync('supabase/migrations/20261203000400_fix_legal_log_rpc.sql', 'utf8');
  // Gravação: sem insert direto (a tabela não tem política de INSERT) e sem colunas inexistentes.
  assert.doesNotMatch(docs, /from\('logs_assinatura'\)\s*\.insert/);
  assert.match(docs, /rpc\('registrar_log_juridico'/);
  assert.doesNotMatch(validity.slice(validity.indexOf("rpc('registrar_log_juridico'")), /p_profile_id/);
  // Leitura: documento_id e timestamp_assinatura (document_id e timestamp não existem na tabela).
  assert.match(service, /from\('logs_assinatura'\)\.select\('\*'\)\.eq\('documento_id', doc\.id\)\.order\('timestamp_assinatura'/);
  // Banco: o perfil vem da sessão e a versão forjável fica só para o service_role.
  assert.match(migration, /v_user uuid := auth\.uid\(\)/);
  assert.match(migration, /revoke all on function public\.registrar_log_juridico\(uuid, uuid, text, text, text, text\) from public, anon, authenticated;/);
});
