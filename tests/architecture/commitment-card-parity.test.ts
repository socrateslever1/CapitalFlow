import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
test('commitment cards share the same shell, amount row and accessible actions',()=>{
 const read=(name:string)=>readFileSync('components/wallet/'+name+'.tsx','utf8');
 const shared=read('CommitmentCard');
 for(const name of ['WalletPayablesPanel','RecurringObligationsPanel']){
   const s=read(name);
   assert.match(s,/import \{CommitmentCard\} from '\.\/CommitmentCard'/);
   assert.match(s,/<CommitmentCard/);
   assert.doesNotMatch(s,/mt-2 flex flex-wrap items-center gap-1 border-t border-slate-800 pt-1/);
 }
 assert.match(shared,/CreditorLogo size="sm"/);
 assert.match(shared,/amountLabel/);
 assert.match(shared,/min-h-11 min-w-11/);
 assert.match(shared,/aria-describedby=\{action.describedBy\}/);
 assert.match(shared,/disabled=\{action.disabled\}/);
 assert.match(shared,/<Pencil size=\{17\}/);
 assert.match(shared,/<Trash2 size=\{17\}/);
});
