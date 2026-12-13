import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { LoanStatus, type Installment, type Loan } from '../types';
import { calculatePaymentOfferPreview, isPaymentOfferActive } from './paymentOffers.service';
import { businessDateInManaus } from '../utils/businessDate';

// O motor conta o atraso pelo dia civil de Manaus; a referência do teste usa a mesma regra.
// (Com o relógio local, a suíte falhava entre 20h e 24h de Manaus em máquinas UTC.)
const localDueDate = (() => {
  const [year, month, day] = businessDateInManaus().split('-').map(Number);
  const due = new Date(Date.UTC(year, month - 1, day - 3));
  return due.toISOString().slice(0, 10);
})();

const installment = {
  id: 'installment',
  // Três dias de atraso: multa 2% + juros diários 1% × 3 = 5% de encargos.
  // Referência relativa evita que a suíte mude de resultado com o calendário.
  dueDate: localDueDate,
  amount: 1300,
  scheduledPrincipal: 1000,
  scheduledInterest: 300,
  principalRemaining: 1000,
  interestRemaining: 300,
  lateFeeAccrued: 20,
  paidTotal: 0,
  paidPrincipal: 0,
  paidInterest: 0,
  paidLateFee: 0,
  status: LoanStatus.PENDING,
} as Installment;

const loan = {
  id: 'loan',
  billingCycle: 'MONTHLY',
  principal: 1000,
  totalToReceive: 1300,
  interestRate: 30,
  finePercent: 2,
  dailyInterestPercent: 1,
  installments: [installment],
  status: LoanStatus.ATIVO,
} as Loan;

test('interest-renewal offer charges interest and fees without principal', () => {
  const preview = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'INTEREST_RENEWAL',
    discountMode: 'NONE',
    discount: 0,
    waiveFine: false,
    waiveDailyInterest: false,
  });

  assert.equal(preview.finalAmount, 365);
  assert.equal(installment.principalRemaining, 1000);
});

test('interest-renewal offer can waive only the fine', () => {
  const fullCharges = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'INTEREST_RENEWAL', discountMode: 'NONE', discount: 0,
    waiveFine: false, waiveDailyInterest: false,
  });
  const preview = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'INTEREST_RENEWAL',
    discountMode: 'NONE',
    discount: 0,
    waiveFine: true,
    waiveDailyInterest: false,
  });

  assert.equal(preview.finalAmount, fullCharges.finalAmount - fullCharges.fine);
  assert.equal(preview.chargesForgiven, fullCharges.fine);
});

test('interest-renewal offer can waive only daily interest', () => {
  const fullCharges = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'INTEREST_RENEWAL', discountMode: 'NONE', discount: 0,
    waiveFine: false, waiveDailyInterest: false,
  });
  const preview = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'INTEREST_RENEWAL',
    discountMode: 'NONE',
    discount: 0,
    waiveFine: false,
    waiveDailyInterest: true,
  });

  assert.equal(preview.finalAmount, fullCharges.finalAmount - fullCharges.dailyInterest);
  assert.equal(preview.chargesForgiven, fullCharges.dailyInterest);
});

test('interest-renewal offer can waive both late charges', () => {
  const preview = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'INTEREST_RENEWAL',
    discountMode: 'NONE',
    discount: 0,
    waiveFine: true,
    waiveDailyInterest: true,
  });

  assert.equal(preview.finalAmount, 300);
  assert.equal(preview.chargesForgiven, 65);
});

test('settlement offer continues to include the principal', () => {
  const preview = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'SETTLEMENT',
    discountMode: 'NONE',
    discount: 0,
    waiveFine: false,
    waiveDailyInterest: false,
  });

  assert.equal(preview.finalAmount, 1365);
});

test('interest-renewal offer still includes overdue charges when current interest is zero', () => {
  const preview = calculatePaymentOfferPreview(loan, {
    ...installment,
    interestRemaining: 0,
    lateFeeAccrued: 0,
  }, {
    offerType: 'INTEREST_RENEWAL',
    discountMode: 'NONE',
    discount: 0,
    waiveFine: false,
    waiveDailyInterest: false,
  });

  assert.equal(preview.finalAmount, 65);
});

test('99% on settlement reduces the whole payable balance including unwaived late charges', () => {
  const preview = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'SETTLEMENT', discountMode: 'PERCENT', discount: 99,
    waiveFine: false, waiveDailyInterest: false,
  });
  assert.equal(preview.originalAmount, 1365);
  assert.equal(preview.discountApplied, 1351.35);
  assert.equal(preview.finalAmount, 13.65);
});

test('99% after waiving late charges applies to the reduced payable amount, without duplicating waivers', () => {
  const preview = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'SETTLEMENT', discountMode: 'PERCENT', discount: 99,
    waiveFine: true, waiveDailyInterest: true,
  });
  assert.equal(preview.chargesForgiven, 65);
  assert.equal(preview.discountApplied, 1287);
  assert.equal(preview.finalAmount, 13);
});

test('fixed settlement discount can reduce late charges without creating a negative offer', () => {
  const preview = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'SETTLEMENT', discountMode: 'VALUE', discount: 1340,
    waiveFine: false, waiveDailyInterest: false,
  });
  assert.equal(preview.discountApplied, 1340);
  assert.equal(preview.finalAmount, 25);
});

test('renewal terms ignore additional settlement discounts', () => {
  const preview = calculatePaymentOfferPreview(loan, installment, {
    offerType: 'INTEREST_RENEWAL', discountMode: 'PERCENT', discount: 99,
    waiveFine: false, waiveDailyInterest: false,
  });
  assert.equal(preview.finalAmount, 365);
});

test('SQL implementation preserves ledger authorization and blocks unsafe partial reductions on charges', () => {
  const sql = readFileSync('supabase/migrations/20261102160000_payment_offer_total_settlement_discount.sql','utf8');
  const service = readFileSync('services/paymentOffers.service.ts','utf8');
  assert.match(service, /supabase\.rpc\('set_installment_payment_offer_v4'/);
  assert.match(sql, /public\.set_installment_payment_offer_v3\(/);
  assert.match(sql, /v_discount_late\s*:=/);
  assert.match(sql, /payment_offer_discount_applied=v_discount_base/);
  assert.match(sql, /payment_offer_late_fee_forgiven=round\(v_waived_late\+v_discount_late,2\)/);
  assert.match(sql, /discount_total/);
  assert.match(sql, /payment_offer_late_fee_forgiven,0\),0\)/);
  assert.match(sql, /exige o pagamento integral do valor combinado/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.set_installment_payment_offer_v4/);
});

test('prazo de condição respeita o dia civil de Manaus antes da virada UTC', () => {
  const utcBeforeLocalMidnight = new Date('2026-11-03T02:59:59Z');
  const localMidnight = new Date('2026-11-03T04:00:00Z');
  assert.equal(businessDateInManaus(utcBeforeLocalMidnight), '2026-11-02');
  assert.equal(businessDateInManaus(localMidnight), '2026-11-03');
  const offer = { paymentOfferStatus: 'ACTIVE', paymentOfferValidUntil: '2026-11-02', paymentOfferAmount: 13.65 };
  assert.equal(isPaymentOfferActive(offer, businessDateInManaus(utcBeforeLocalMidnight)), true);
  assert.equal(isPaymentOfferActive(offer, businessDateInManaus(localMidnight)), false);
});
test('validade da condição atravessa viradas de mês e ano sem confundir UTC', () => {
  assert.equal(businessDateInManaus(new Date('2027-01-01T01:00:00Z')), '2026-12-31');
  assert.equal(businessDateInManaus(new Date('2027-01-01T04:00:00Z')), '2027-01-01');
  assert.throws(() => businessDateInManaus(new Date('inválido')), /Data de referência inválida/);
});
test('interface e backend possuem uma única regra de data civil para condições', () => {
  const modal = readFileSync('components/cards/components/PaymentOfferModal.tsx', 'utf8');
  const service = readFileSync('services/paymentOffers.service.ts', 'utf8');
  const migration = readFileSync('supabase/migrations/20261103090000_payment_offer_manaus_business_date.sql','utf8');
  assert.match(modal, /const today = businessDateInManaus\(\)/);
  assert.match(service, /referenceDate = businessDateInManaus\(\)/);
  assert.match(migration, /America\/Manaus/);
  assert.match(migration, /pg_get_functiondef/);
  assert.match(migration, /definition_md5/);
});

test('checked settlement RPC rolls back stale offers and their history', async () => {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  const loanId = '10000000-0000-4000-8000-000000000001';
  const installmentId = '20000000-0000-4000-8000-000000000001';
  try {
    // Disposable database. Real v4 and checked RPC; v3 is a minimal locked-write fixture.
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE TABLE public.parcelas (
        id uuid PRIMARY KEY, loan_id uuid NOT NULL, principal_remaining numeric,
        interest_remaining numeric, payment_offer_gross_amount numeric,
        payment_offer_discount_percent numeric, payment_offer_discount_value numeric,
        payment_offer_discount_applied numeric, payment_offer_late_fee_forgiven numeric,
        payment_offer_amount numeric, payment_offer_updated_at timestamptz
      );
      CREATE TABLE public.installment_payment_offer_history (
        id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, loan_id uuid, installment_id uuid,
        action text, created_at timestamptz DEFAULT now(), discount_percent numeric,
        discount_value numeric, discount_applied numeric, late_fee_forgiven numeric,
        gross_amount numeric, offered_amount numeric, metadata jsonb
      );
      INSERT INTO public.parcelas(id,loan_id,principal_remaining,interest_remaining)
        VALUES ('${installmentId}','${loanId}',900,100);
      CREATE FUNCTION public.set_installment_payment_offer_v3(
        uuid,uuid,date,date,numeric,numeric,boolean,boolean,text,text
      ) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
      AS $fixture$
      DECLARE subtotal numeric;
      BEGIN
        IF current_setting('test.authorized',true) IS DISTINCT FROM 'yes' THEN
          RAISE EXCEPTION 'Acesso negado';
        END IF;
        SELECT principal_remaining+interest_remaining INTO STRICT subtotal
          FROM public.parcelas WHERE loan_id=$1 AND id=$2 FOR UPDATE;
        UPDATE public.parcelas SET payment_offer_gross_amount=subtotal,
          payment_offer_amount=subtotal,payment_offer_late_fee_forgiven=0
          WHERE loan_id=$1 AND id=$2;
        INSERT INTO public.installment_payment_offer_history(loan_id,installment_id,action,gross_amount,offered_amount)
          VALUES($1,$2,'CREATED',subtotal,subtotal);
        RETURN jsonb_build_object('offered_amount',subtotal);
      END;
      $fixture$;
      SELECT set_config('test.authorized','yes',false);
    `);
    const v4 = readFileSync('supabase/migrations/20261102160000_payment_offer_total_settlement_discount.sql','utf8');
    await db.exec(v4.slice(0,v4.indexOf('-- Reutiliza a RPC histórica')));
    await db.exec(readFileSync('supabase/migrations/20261213203500_guard_negotiated_payment_offer.sql','utf8'));
    const invoke = (subtotal: number, amount: number, discount: number) =>
      db.query<{ offer: { offered_amount: number } }>(
        'SELECT public.set_installment_payment_offer_checked($1::uuid,$2::uuid,$3::date,$4::date,$5::numeric,false,false,NULL,$6::numeric,$7::numeric) AS offer',
        [loanId, installmentId,'2026-12-13','2026-12-14',discount,subtotal,amount]
      );
    const state = async () => (await db.query(`
      SELECT payment_offer_amount::float8 AS amount,
        (SELECT count(*)::int FROM public.installment_payment_offer_history) AS history
      FROM public.parcelas
    `)).rows[0];
    const success = await invoke(1000,800,200);
    assert.equal(Number(success.rows[0].offer.offered_amount),800);
    assert.deepEqual(await state(),{amount:800,history:1});
    // A committed receipt between the client's preview and submission changes the balance.
    await db.exec('UPDATE public.parcelas SET principal_remaining=800');
    await assert.rejects(invoke(1000,800,200), /Saldo alterado/);
    assert.deepEqual(await state(),{amount:800,history:1});
    await assert.rejects(invoke(900,800.001,99.999), /Valores negociados invalidos/);
    assert.deepEqual(await state(),{amount:800,history:1});
    await db.exec("SELECT set_config('test.authorized','no',false)");
    await assert.rejects(invoke(900,800,100), /Acesso negado/);
    assert.deepEqual(await state(),{amount:800,history:1});
    await db.exec("SELECT set_config('test.authorized','yes',false); SET ROLE anon");
    await assert.rejects(invoke(900,800,100), /permission denied/);
    await db.exec('RESET ROLE');
    assert.deepEqual(await state(),{amount:800,history:1});
    await db.exec('SET ROLE authenticated');
    const retry = await invoke(900,800,100);
    assert.equal(Number(retry.rows[0].offer.offered_amount),800);
    await db.exec('RESET ROLE');
    assert.deepEqual(await state(),{amount:800,history:2});
  } finally {
    await db.close();
  }
});
