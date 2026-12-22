import assert from 'node:assert/strict';
import test from 'node:test';
import { formatContractSaveError } from '../../features/loans/domain/contractSaveError';

test('informa erro de referência sem revelar estrutura do banco', () => {
  const result = formatContractSaveError({ code: '23503', message: 'violates foreign key constraint' });
  assert.match(result, /cliente ou a fonte de capital/i);
  assert.doesNotMatch(result, /constraint|23503/i);
});

test('diferencia duplicidade de falha de conexão', () => {
  assert.match(formatContractSaveError({ code: '23505', message: 'duplicate key' }), /já existe/i);
  assert.match(formatContractSaveError(new TypeError('Failed to fetch')), /conexão/i);
});

test('conserva a validação de fonte de capital em português', () => {
  const message = 'Selecione uma fonte de capital para emitir o contrato.';
  assert.equal(formatContractSaveError(new Error(message)), message);
});

test('não revela mensagens SQL não reconhecidas ou CPF', () => {
  const result = formatContractSaveError(new Error('insert failed: CPF 123.456.789-00'));
  assert.doesNotMatch(result, /123|insert failed/i);
  assert.match(result, /Não foi possível emitir/i);
});

test('preserva alerta de registro financeiro parcialmente concluído', () => {
  const message = 'O contrato pode ter sido gravado, mas a movimentação inicial falhou. Confira o contrato e a fonte de capital antes de tentar novamente.';
  assert.equal(formatContractSaveError(new Error(message)), message);
});


test('emissão barrada por saldo/limite mostra a mensagem do servidor como está', () => {
  const fonte = 'Saldo insuficiente na fonte de capital para emitir este contrato. Saldo disponível: R$ 0,00. Principal: R$ 100,00. Aporte saldo na fonte ou escolha outra origem.';
  assert.equal(formatContractSaveError(new Error(fonte)), fonte);
  const conta = 'Saldo insuficiente na conta para emitir este contrato. Saldo disponível: R$ 50,00. Principal: R$ 100,00. Escolha outra conta ou outra origem.';
  assert.equal(formatContractSaveError(new Error(conta)), conta);
  const cartao = 'Limite disponível do cartão insuficiente para emitir este contrato. Limite disponível: R$ 90,00. Total no cartão: R$ 110,00. Escolha outro cartão ou outra origem.';
  assert.equal(formatContractSaveError(new Error(cartao)), cartao);
});

test('diferencia erro de ajuste e saldo negativo de erro de emissão', () => {
  assert.match(formatContractSaveError(new Error('Saldo insuficiente na fonte de capital.'), true), /saldo negativo/i);
  assert.match(formatContractSaveError(new Error('Confirme o saldo negativo da fonte antes de continuar.'), true), /confirme/i);
  assert.match(formatContractSaveError(new Error('O capital mudou desde a abertura.'), true), /atualize/i);
  assert.match(formatContractSaveError(new Error('O ciclo tem juros parcialmente liquidados ou ajustados.'), true), /parcialmente pagos/i);
  assert.match(formatContractSaveError(new Error('unknown error'), true), /salvar o ajuste/i);
  assert.match(formatContractSaveError({code:'PGRST202',message:'Could not find the function public.process_contract_capital_edit_v1'}, true), /indisponível/i);
});
