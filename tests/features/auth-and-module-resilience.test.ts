import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import {
  isDefinitiveAuthSessionError,
  isTransientAuthInfrastructureError,
  isTransientConnectionMessage,
} from '../../features/auth/authResilience';
import { ptBR } from '../../i18n/locales/pt-BR';
import { en } from '../../i18n/locales/en';
import { es } from '../../i18n/locales/es';
import { translateServerMessage } from '../../i18n';

test('classifica erro real de refresh token por rede como falha transitória, nunca logout definitivo', () => {
  const networkRefreshError = new Error(
    'Failed to fetch (URL: https://example.supabase.co/auth/v1/token?grant_type=refresh_token)',
  );
  assert.equal(isDefinitiveAuthSessionError(networkRefreshError), false);
  assert.equal(isTransientAuthInfrastructureError(networkRefreshError), true);

  assert.equal(isDefinitiveAuthSessionError(new Error('Invalid Refresh Token: Refresh Token Not Found')), true);
  assert.equal(isTransientAuthInfrastructureError(new Error('Invalid Refresh Token: Refresh Token Not Found')), false);
  assert.equal(isDefinitiveAuthSessionError(new Error('JWT expired')), false);
  assert.equal(isTransientAuthInfrastructureError(new Error('JWT expired')), true);
  assert.equal(isDefinitiveAuthSessionError(new Error('Invalid JWT')), false);
  assert.equal(isTransientAuthInfrastructureError(new Error('Invalid JWT')), true);
});

test('sessão local e recuperação automática ficam protegidas contra falha de rede', () => {
  const auth = readFileSync('features/auth/useAuth.ts', 'utf8');
  const gate = readFileSync('components/AppGate.tsx', 'utf8');
  const supabase = readFileSync('lib/supabase.ts', 'utf8');
  assert.match(auth, /setActiveProfileId\(localProfileId\)/);
  assert.match(auth, /window\.addEventListener\('online', retry\)/);
  assert.match(auth, /window\.addEventListener\('focus', retryWithBackoff\)/);
  assert.match(auth, /delays = \[0, 1000, 3000, 10000, 30000\]/);
  assert.match(auth, /isDefinitiveAuthSessionError\(sessionError\)[\s\S]*?networkAvailable/);
  assert.match(gate, /if \(!activeUser && !activeProfileId\)/);
  assert.match(gate, /Sem conexão — sincronização pausada, dados de/);
  assert.match(supabase, /return \{ data: current\.data, error: refreshed\.error \|\| current\.error \}/);
});

test('AppGate reconhece todas as mensagens traduzidas de falha de servidor/conexão como transitórias', () => {
  const transientMessages = [
    ptBR['auth.err.authServer'],
    ptBR['auth.err.dataServer'],
    ptBR['auth.err.connection'],
    en['auth.err.authServer'],
    en['auth.err.dataServer'],
    en['auth.err.connection'],
    es['auth.err.authServer'],
    es['auth.err.dataServer'],
    es['auth.err.connection'],
    'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.',
    'Tempo limite de sincronização excedido. Verifique sua conexão ou tente reconectar.',
    'Failed to fetch (URL: https://example.supabase.co/auth/v1/token?grant_type=refresh_token)',
  ];

  for (const msg of transientMessages) {
    assert.equal(isTransientConnectionMessage(msg), true, `Esperava reconhecer como transitório: ${msg}`);
  }

  for (const blockingMsg of [
    null,
    undefined,
    '',
    'SESSAO_EXPIRADA',
    'Perfil não encontrado.',
    'Invalid Refresh Token',
    'Erro interno inesperado.',
  ]) {
    assert.equal(isTransientConnectionMessage(blockingMsg), false, `Não deveria tratar como transitório: ${blockingMsg}`);
  }
});

test('notificações de erro de rede saem sempre corretas e em português', () => {
  const networkCases = [
    'Failed to fetch (URL: https://example.supabase.co/auth/v1/token?grant_type=refresh_token)',
    'TypeError: fetch failed',
    'net::ERR_CONNECTION_TIMED_OUT',
    'ECONNREFUSED 127.0.0.1:5432',
  ];
  for (const raw of networkCases) {
    const translated = translateServerMessage(raw, 'pt-BR');
    assert.equal(translated, ptBR['errors.network'], `Esperava erro de rede em pt-BR para: ${raw}`);
    assert.doesNotMatch(translated, /https?:\/\//i);
  }

});
