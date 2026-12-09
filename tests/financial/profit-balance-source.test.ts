import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { resolveProfitBalance } from '../../utils/profitBalance';

describe('resolveProfitBalance', () => {
  it('does not expose the legacy profile aggregate when no active Caixa Livre exists', () => {
    const result = resolveProfitBalance([], { interestBalance: 12345.67 });

    assert.equal(result.balance, 0);
    assert.equal(result.primarySource, null);
    assert.equal(result.mode, 'EMPTY');
  });

  it('uses only the active canonical Caixa Livre source', () => {
    const result = resolveProfitBalance([
      { id: 'profit', name: 'Caixa Livre', balance: 125.4 },
      { id: 'other', name: 'Disponível', balance: 9000 },
      { id: 'archived', name: 'Caixa Livre', balance: 7000, archived_at: '2026-01-01' } as any,
    ]);

    assert.equal(result.balance, 125.4);
    assert.equal(result.primarySource?.id, 'profit');
    assert.equal(result.mode, 'SOURCE');
  });
});
