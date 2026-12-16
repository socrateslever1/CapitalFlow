import assert from 'node:assert/strict';
import test from 'node:test';
import { canApplyAuditResult, canStartAudit } from '../../features/dashboard/auditPrivacy';

test('modo sigiloso não inicia nem renderiza o Auditor IA', () => {
  assert.equal(canStartAudit(true), false);
  assert.equal(canStartAudit(false), true);
  assert.equal(canApplyAuditResult(1, 1, true), false);
});

test('resposta antiga do Auditor IA é descartada quando há uma requisição mais nova', () => {
  assert.equal(canApplyAuditResult(1, 2, false), false);
  assert.equal(canApplyAuditResult(2, 2, false), true);
});
