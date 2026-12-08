import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('field validation stays beside the related control',()=>{
 const pix=readFileSync('components/wallet/WalletPixCharge.tsx','utf8');
 assert.match(pix,/aria-invalid=\{Boolean\(fieldErrors.amount\)\}/);
 assert.match(pix,/FieldError id=\{fieldId\+'-amount'\} message=\{fieldErrors.amount\}/);
 assert.match(pix,/if \(Object.keys\(errors\).length\)/);
 assert.match(pix,/amountRef.current\?\.focus\(\)/);
 const calc=readFileSync('components/forms/FinancialCalculatorInput.tsx','utf8');
 assert.match(calc,/visibleError = error \|\| fieldError/);
 assert.match(calc,/aria-describedby=/);
 assert.match(readFileSync('components/wallet/AccountMovementModal.tsx','utf8'),/fieldError=\{amountError\}/);
});

test('expense, invoice and ordinary receipts use field feedback',()=>{
 const expense=readFileSync('components/wallet/QuickExpenseModal.tsx','utf8');assert.match(expense,/fieldError=\{amountError\}/);assert.match(expense,/message=\{descriptionError\}/);
 const invoice=readFileSync('components/wallet/PayInvoiceModal.tsx','utf8');assert.match(invoice,/message=\{amountError\}/);assert.match(invoice,/message=\{planError\}/);
 const receipt=readFileSync('features/wallet/components/QuickIncomeModal.tsx','utf8');assert.match(receipt,/cause instanceof ManualIncomeValidationError/);assert.match(receipt,/fieldError=\{message\('amount'\)\}/);
});
