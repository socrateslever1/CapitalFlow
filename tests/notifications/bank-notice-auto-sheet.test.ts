import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BANK_NOTICE_MOBILE_MAX_WIDTH, bankNoticeShownStorageKey, claimOpeningInterruption,
  ignoreAllBankNotices, markBankNoticesShown, openingInterruptionAllows,
  parseBankNoticeShownRecord, shouldOpenBankNoticeSheet, unseenBankNoticeIds,
} from '../../features/wallet/domain/bankNoticeAutoSheet';

// Ids fictícios; dia civil de Manaus fictício.
const TODAY = '2026-12-23';
const base = {
  supported: true,
  userId: 'user-exemplo',
  viewportWidth: 390,
  blocked: false,
  pendingIds: ['aaa', 'bbb'],
  shownRecord: { date: TODAY, ids: [] as string[] },
  today: TODAY,
};

test('mobile com bridge, logado e sugestão nova: abre', () => {
  assert.equal(shouldOpenBankNoticeSheet(base), true);
  assert.equal(shouldOpenBankNoticeSheet({ ...base, viewportWidth: BANK_NOTICE_MOBILE_MAX_WIDTH }), true);
});

test('mobile-only: desktop (>= lg) nunca abre', () => {
  assert.equal(shouldOpenBankNoticeSheet({ ...base, viewportWidth: 1024 }), false);
  assert.equal(shouldOpenBankNoticeSheet({ ...base, viewportWidth: 1440 }), false);
});

test('web/desktop sem bridge nativa nunca abre, nem deslogado', () => {
  assert.equal(shouldOpenBankNoticeSheet({ ...base, supported: false }), false);
  assert.equal(shouldOpenBankNoticeSheet({ ...base, userId: null }), false);
  assert.equal(shouldOpenBankNoticeSheet({ ...base, userId: '' }), false);
});

test('não abre sobre outro modal/folha', () => {
  assert.equal(shouldOpenBankNoticeSheet({ ...base, blocked: true }), false);
});

test('sem sugestão pendente não abre', () => {
  assert.equal(shouldOpenBankNoticeSheet({ ...base, pendingIds: [] }), false);
});

test('dispensar sem tratar não repete no mesmo dia para os mesmos itens', () => {
  const shown = markBankNoticesShown(base.shownRecord, ['aaa', 'bbb'], TODAY);
  assert.equal(shouldOpenBankNoticeSheet({ ...base, shownRecord: shown }), false);
  assert.deepEqual(unseenBankNoticeIds(['aaa', 'bbb'], shown, TODAY), []);
});

test('item novo depois de dispensar pode aparecer', () => {
  const shown = markBankNoticesShown(base.shownRecord, ['aaa', 'bbb'], TODAY);
  assert.deepEqual(unseenBankNoticeIds(['aaa', 'ccc'], shown, TODAY), ['ccc']);
  assert.equal(shouldOpenBankNoticeSheet({
    ...base, pendingIds: ['aaa', 'ccc'], shownRecord: shown,
  }), true);
});

test('no dia seguinte (Manaus) pendente não tratado pode reaparecer', () => {
  const shown = markBankNoticesShown(base.shownRecord, ['aaa'], TODAY);
  assert.equal(shouldOpenBankNoticeSheet({
    ...base, pendingIds: ['aaa'], shownRecord: shown, today: '2026-12-24',
  }), true);
  // Registro de ontem lido do localStorage vale como vazio hoje.
  const parsed = parseBankNoticeShownRecord(
    JSON.stringify({ date: TODAY, ids: ['aaa'] }), '2026-12-24');
  assert.deepEqual(parsed, { date: '2026-12-24', ids: [] });
});

test('registro mostrado: parse tolerante e chave por usuário', () => {
  assert.deepEqual(parseBankNoticeShownRecord(null, TODAY), { date: TODAY, ids: [] });
  assert.deepEqual(parseBankNoticeShownRecord('lixo', TODAY), { date: TODAY, ids: [] });
  assert.deepEqual(
    parseBankNoticeShownRecord(JSON.stringify({ date: TODAY, ids: ['aaa', 'aaa', 1, ''] }), TODAY),
    { date: TODAY, ids: ['aaa'] });
  assert.notEqual(bankNoticeShownStorageKey('u1'), bankNoticeShownStorageKey('u2'));
  assert.match(bankNoticeShownStorageKey('u1'), /u1$/);
});

test('marcar mostrado acumula no dia e reinicia em outro dia', () => {
  const first = markBankNoticesShown({ date: TODAY, ids: ['aaa'] }, ['bbb', 'aaa'], TODAY);
  assert.deepEqual(first, { date: TODAY, ids: ['aaa', 'bbb'] });
  const nextDay = markBankNoticesShown(first, ['ccc'], '2026-12-24');
  assert.deepEqual(nextDay, { date: '2026-12-24', ids: ['ccc'] });
});

test('ignorar tudo dispensa cada item exibido pelo dismiss individual', async () => {
  const dismissed: string[] = [];
  const result = await ignoreAllBankNotices(['aaa', 'bbb', 'ccc'], async id => {
    dismissed.push(id);
  });
  assert.deepEqual(dismissed, ['aaa', 'bbb', 'ccc']);
  assert.deepEqual(result, ['aaa', 'bbb', 'ccc']);
});

test('ignorar tudo: falha num item não impede os demais', async () => {
  const result = await ignoreAllBankNotices(['aaa', 'bbb', 'ccc'], async id => {
    if (id === 'bbb') throw new Error('bridge indisponível');
  });
  assert.deepEqual(result, ['aaa', 'ccc']);
});

test('uma interrupção só ao abrir: sugestões primeiro, lembrete espera', () => {
  // Janela de decisão: lembrete não sobe, sugestões podem.
  assert.equal(openingInterruptionAllows('pending', 'reminder'), false);
  assert.equal(openingInterruptionAllows('pending', 'bank'), true);
  // Sugestões abriram: lembrete fica para a próxima abertura.
  const bank = claimOpeningInterruption('pending', 'bank');
  assert.equal(bank, 'bank');
  assert.equal(openingInterruptionAllows(bank, 'reminder'), false);
  assert.equal(claimOpeningInterruption(bank, 'reminder'), 'bank');
  // Nada abriu na janela: lembrete pode, e aí as sugestões esperam.
  assert.equal(openingInterruptionAllows('', 'reminder'), true);
  const reminder = claimOpeningInterruption('', 'reminder');
  assert.equal(openingInterruptionAllows(reminder, 'bank'), false);
  assert.equal(claimOpeningInterruption(reminder, 'bank'), 'reminder');
});
