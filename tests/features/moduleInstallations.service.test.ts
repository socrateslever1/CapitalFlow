import assert from 'node:assert/strict';
import test from 'node:test';
import { createModuleInstallationsService } from '../../features/modules/moduleInstallations.service';

const makeService = ({ rows = [], userId = 'auth-user', walletActive = true, failure = null } = {}) => {
  const writes = [];
  const adapter = {
    getUser: async () => ({ id: userId }),
    list: async () => { if (failure) throw failure; return rows; },
    upsert: async (row) => { if (failure) throw failure; writes.push(row); },
    walletAccess: async () => ({ active: walletActive }),
  };
  return { service: createModuleInstallationsService(adapter), writes };
};

test('missing rows mean no optional modules are installed', async () => {
  const { service } = makeService();
  assert.deepEqual(await service.listOwnModuleInstallations(), new Set());
});

test('reads installed modules from the authenticated user preference rows', async () => {
  const { service } = makeService({ rows: [{ module_key: 'legal', installed: true }, { module_key: 'chat', installed: false }] });
  assert.deepEqual(await service.listOwnModuleInstallations(), new Set(['legal']));
});

test('install and uninstall write only the authenticated identity and requested key', async () => {
  const { service, writes } = makeService();
  await service.setOwnModuleInstalled('legal', true);
  await service.setOwnModuleInstalled('legal', false);
  assert.deepEqual(writes.map(({ user_id, module_key, installed }) => ({ user_id, module_key, installed })), [
    { user_id: 'auth-user', module_key: 'legal', installed: true },
    { user_id: 'auth-user', module_key: 'legal', installed: false },
  ]);
});

test('service propagates network and authorization failures', async () => {
  const failure = new Error('network unavailable');
  const { service } = makeService({ failure });
  await assert.rejects(service.listOwnModuleInstallations(), /network unavailable/);
  await assert.rejects(service.setOwnModuleInstalled('legal', true), /network unavailable/);
});

test('wallet cannot be installed when its administrative access is denied', async () => {
  const { service, writes } = makeService({ walletActive: false });
  await assert.rejects(service.setOwnModuleInstalled('wallet', true), /not authorized/i);
  assert.equal(writes.length, 0);
});
