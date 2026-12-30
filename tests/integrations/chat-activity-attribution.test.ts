import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveIntegrationAuditConnectionName, resolveIntegrationLastUsedAt } from '../../features/wallet/domain/integrationActivity';

test('último uso deriva da auditoria quando o token ainda está sem last_used_at', () => {
  const lastUsedAt = resolveIntegrationLastUsedAt({ last_used_at: null }, [
    { id: 1, token_id: 'token-a', tool: 'tools/list', ok: true, message: null, created_at: '2026-12-08T12:00:00.000Z' },
    { id: 2, token_id: 'token-a', tool: 'listar_contas', ok: true, message: null, created_at: '2026-12-04T12:00:00.000Z' },
  ]);
  assert.equal(lastUsedAt, '2026-12-08T12:00:00.000Z');
});

test('atividade identifica a conexão sem expor token ou credencial', () => {
  assert.equal(
    resolveIntegrationAuditConnectionName({ token_id: 'token-a' }, [{ id: 'token-a', name: 'Claude no celular' }]),
    'Claude no celular',
  );
  assert.equal(
    resolveIntegrationAuditConnectionName({ token_id: null }, []),
    'Conexão anterior não identificada',
  );
});

test('última chamada da chave: ferramenta e resultado mais recentes', async () => {
  const { resolveLatestIntegrationCall } = await import('../../features/wallet/domain/integrationActivity');
  const audit = [
    { id: 1, token_id: 'token-a', tool: 'listar_contas', ok: true, message: null, created_at: '2026-12-04T12:00:00.000Z' },
    { id: 2, token_id: 'token-a', tool: 'transferir', ok: false, message: null, created_at: '2026-12-08T12:00:00.000Z' },
    { id: 3, token_id: 'token-a', tool: 'resumo_carteira', ok: true, message: null, created_at: 'invalida' },
  ];
  const last = resolveLatestIntegrationCall(audit);
  assert.equal(last?.tool, 'transferir');
  assert.equal(last?.ok, false);
  assert.equal(resolveLatestIntegrationCall([]), null);
});
