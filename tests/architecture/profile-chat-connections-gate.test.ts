import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  checkProfileChatConnectionsSession,
  type ProfileChatConnectionsAuthClient,
} from '../../features/profile/components/profileChatConnectionsGate';

const read = (path: string) => readFileSync(path, 'utf8');

const authWith = (
  getUser: ProfileChatConnectionsAuthClient['getUser'],
  getSession: ProfileChatConnectionsAuthClient['getSession'] = async () => ({ data: { session: null } }),
): ProfileChatConnectionsAuthClient => ({ getUser, getSession });

test('sessão autenticada abre Conexões com IA sem depender do módulo Carteira nem de perfis.id', async () => {
  // O gate não recebe estado do módulo Carteira nem o id do perfil
  // (perfis.id difere do auth.uid()): só a sessão decide.
  const gate = await checkProfileChatConnectionsSession(authWith(
    async () => ({ data: { user: { id: 'auth-user-1' } }, error: null }),
  ));
  assert.deepEqual(gate, { status: 'authenticated', userId: 'auth-user-1' });

  const component = read('features/profile/components/ProfileChatConnections.tsx');
  const gateSource = read('features/profile/components/profileChatConnectionsGate.ts');
  for (const source of [component, gateSource]) {
    assert.doesNotMatch(source, /useWalletAccess|walletRepository|user_modulos/);
  }
  assert.doesNotMatch(component, /access\.userId === userId/);
  assert.match(component, /gate\.status === 'authenticated'/);
  assert.match(component, /<Connections key=\{gate\.userId\}/);
  // Refresh de token recheca em silêncio, sem desmontar a tela aberta.
  assert.match(component, /void check\(true\)/);
});

test('erro de rede mostra estado de erro e tentar novamente pode recuperar', async () => {
  let attempt = 0;
  const auth = authWith(async () => {
    attempt++;
    if (attempt === 1) return { data: { user: null }, error: new TypeError('Failed to fetch') };
    return { data: { user: { id: 'auth-user-1' } }, error: null };
  });

  const failed = await checkProfileChatConnectionsSession(auth);
  assert.equal(failed.status, 'error');
  assert.match(failed.status === 'error' ? failed.message : '', /tente novamente/i);

  // Mesmo caminho do botão "Tentar novamente": nova verificação da sessão.
  const recovered = await checkProfileChatConnectionsSession(auth);
  assert.deepEqual(recovered, { status: 'authenticated', userId: 'auth-user-1' });

  const component = read('features/profile/components/ProfileChatConnections.tsx');
  assert.match(component, /Tentar novamente/);
  assert.match(component, /gate\.status !== 'loading'/);
  assert.match(component, /Verificando sessão…/);
});

test('falha de rede com sessão local válida mantém o dono nas conexões', async () => {
  const gate = await checkProfileChatConnectionsSession(authWith(
    async () => ({ data: { user: null }, error: new TypeError('Failed to fetch') }),
    async () => ({ data: { session: { user: { id: 'auth-user-1' } } } }),
  ));
  assert.deepEqual(gate, { status: 'authenticated', userId: 'auth-user-1' });
});

test('sem sessão não quebra: mensagem clara de sessão inativa', async () => {
  const missing = await checkProfileChatConnectionsSession(authWith(
    async () => ({ data: { user: null }, error: new Error('Auth session missing!') }),
  ));
  assert.equal(missing.status, 'unauthenticated');
  assert.match(missing.status === 'unauthenticated' ? missing.message : '', /sessão não está ativa/i);

  const empty = await checkProfileChatConnectionsSession(authWith(
    async () => ({ data: { user: null }, error: null }),
  ));
  assert.equal(empty.status, 'unauthenticated');
});
