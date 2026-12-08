import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';

test('pagar conta a pagar com saldo de conta roda como security definer, filtrando pelo dono e respeitando a Carteira ativa', () => {
  const sql = fs.readFileSync('supabase/migrations/20261203000200_fix_pay_payable_security_definer.sql', 'utf8');
  assert.match(sql, /function public\.personal_wallet_pay_payable\(/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path TO 'public', 'pg_temp'/);
  assert.match(sql, /v_owner is null or not public\.can_access_personal_wallet\(\)/);
  assert.match(sql, /revoke all on function public\.personal_wallet_pay_payable\(uuid, numeric, uuid, text, uuid\) from public, anon;/);
  // Toda consulta e escrita da função continua filtrando pelo dono (a função agora ignora a RLS).
  const body = sql.slice(sql.indexOf('AS $function$'));
  for (const statement of body.match(/(?:from|update|into) public\.personal_wallet_\w+[^;]*?(?:where[^;]*|values)/gi) ?? []) {
    if (/insert/i.test(statement) || /values/i.test(statement)) continue;
    assert.match(statement, /owner_user_id = v_owner/, statement.slice(0, 90));
  }
});
