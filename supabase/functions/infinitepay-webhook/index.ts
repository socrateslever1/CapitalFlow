import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { businessDateInManaus } from "../_shared/businessDate.ts";
import { processSimpleCapitalDonation } from "../_shared/simpleCapitalDonation.ts";

declare const Deno: any;

const PAYMENT_CHECK_URL = "https://api.checkout.infinitepay.io/payment_check";

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function round(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function normalize(value: string | null | undefined) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function centsToMoney(value: unknown) {
  const numeric = Number(value || 0);
  if (!Number.isFinite(numeric) || numeric <= 0) return 0;
  return round(numeric / 100);
}

function allocatePaymentAmount(
  amount: number,
  balances: { principal: number; interest: number; lateFee: number },
) {
  let remaining = round(amount);
  const interestPaid = Math.min(remaining, round(Math.max(0, balances.interest)));
  remaining = round(remaining - interestPaid);
  const lateFeePaid = Math.min(remaining, round(Math.max(0, balances.lateFee)));
  remaining = round(remaining - lateFeePaid);
  const principalPaid = Math.min(remaining, round(Math.max(0, balances.principal)));
  remaining = round(remaining - principalPaid);

  return {
    principalPaid: round(principalPaid),
    interestPaid: round(interestPaid),
    lateFeePaid: round(lateFeePaid),
    overpayment: round(Math.max(0, remaining)),
  };
}

async function resolveCaixaLivreId(supabase: any, profileId: string) {
  const { data, error } = await supabase
    .from("fontes")
    .select("id,name")
    .eq("profile_id", profileId)
    .limit(50);

  if (error || !data) return null;

  const found = data.find((item: any) => {
    const name = normalize(item?.name);
    return name.includes("caixa livre") || name.includes("lucro") || name.includes("disponivel") || name.includes("balance");
  });

  return found?.id || null;
}

function mapPaymentMethod(captureMethod: string | null | undefined) {
  const method = normalize(captureMethod);
  if (method.includes("pix")) return "PIX";
  if (method.includes("boleto")) return "BOLETO";
  return "CREDIT_CARD";
}

const digits = (value: unknown) => String(value || "").replace(/\D/g, "");
const money = (value: number) => new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
}).format(value);

type PaymentTarget = {
  loan_id?: string;
  installment_id?: string;
  amount?: number;
};

async function queuePaymentNotifications(
  supabase: any,
  charge: any,
  approvedAmount: number,
  receiptUrl: string | null,
) {
  const payload = charge.provider_payload || {};
  const storedTargets: PaymentTarget[] = Array.isArray(payload.installments) ? payload.installments : [];
  const targets = storedTargets.length > 0
    ? storedTargets
    : [{ loan_id: charge.loan_id, installment_id: charge.installment_id, amount: approvedAmount }];
  const loanIds = [...new Set(targets.map((target) => String(target.loan_id || charge.loan_id || "")).filter(Boolean))];
  if (!loanIds.length) return;

  const { data: contracts, error: contractError } = await supabase
    .from("contratos")
    .select("id,owner_id,profile_id,client_id,debtor_name,debtor_phone,portal_token,portal_shortcode")
    .in("id", loanIds);
  if (contractError) throw contractError;
  if (!contracts?.length) return;

  const profileId = String(contracts[0].profile_id || contracts[0].owner_id || "");
  if (!profileId) return;
  const contractById = new Map(contracts.map((contract: any) => [String(contract.id), contract]));
  const clients = new Map<string, { name: string; phone: string; amount: number; loanId: string; portalLink: string | null }>();

  targets.forEach((target) => {
    const loanId = String(target.loan_id || charge.loan_id || "");
    const contract: any = contractById.get(loanId);
    if (!contract) return;
    const phone = digits(contract.debtor_phone);
    if (phone.length < 10) return;
    const key = String(contract.client_id || phone);
    const current = clients.get(key);
    const targetAmount = Number(target.amount || (targets.length === 1 ? approvedAmount : 0));
    const portalLink = contract.portal_token && contract.portal_shortcode
      ? `https://capitalflow.app/?portal=${encodeURIComponent(contract.portal_token)}&portal_code=${encodeURIComponent(contract.portal_shortcode)}`
      : null;
    clients.set(key, {
      name: String(contract.debtor_name || current?.name || "Cliente").trim(),
      phone,
      amount: round(Number(current?.amount || 0) + targetAmount),
      loanId: current?.loanId || loanId,
      portalLink: current?.portalLink || portalLink,
    });
  });

  if (clients.size === 1) {
    const [clientKey, client] = [...clients.entries()][0];
    clients.set(clientKey, { ...client, amount: round(approvedAmount) });
  }

  const queueRows: Record<string, unknown>[] = [];
  for (const [clientKey, client] of clients) {
    const firstName = client.name.split(/\s+/)[0] || "Cliente";
    const receiptLine = receiptUrl
      ? `\n\nComprovante: ${receiptUrl}`
      : client.portalLink
        ? `\n\nSeu recibo e o saldo atualizado estão no portal: ${client.portalLink}`
        : "";
    queueRows.push({
      profile_id: profileId,
      phone: client.phone,
      message: `[[CF_CUSTOM]]\nOlá, ${firstName}. Confirmamos o seu pagamento de ${money(client.amount)} pela InfinitePay. O valor já foi baixado no CapitalFlow.${receiptLine}`,
      status: "PENDING",
      loan_id: client.loanId,
      category: "CONFIRMACAO",
      dedupe_key: `infinitepay:${charge.id}:client:${clientKey}`,
    });
  }

  const { data: profile, error: profileError } = await supabase
    .from("perfis")
    .select("*")
    .eq("id", profileId)
    .maybeSingle();
  if (profileError) throw profileError;
  const operatorPhone = digits(
    profile?.contato_whatsapp ||
    profile?.support_phone ||
    profile?.telefone ||
    profile?.phone ||
    profile?.whatsapp,
  );
  if (operatorPhone.length >= 10) {
    const names = [...clients.values()].map((client) => client.name).filter(Boolean);
    const payer = names.length === 1 ? names[0] : names.length > 1 ? names.join(", ") : "Cliente";
    queueRows.push({
      profile_id: profileId,
      phone: operatorPhone,
      message: `[[CF_CUSTOM]]\n${payer} pagou ${money(approvedAmount)} pela InfinitePay. O pagamento foi baixado automaticamente no CapitalFlow.`,
      status: "PENDING",
      loan_id: loanIds[0],
      category: "AVISO",
      dedupe_key: `infinitepay:${charge.id}:operator`,
    });
  }

  if (!queueRows.length) return;
  const { error: queueError } = await supabase
    .from("whatsapp_queue")
    .upsert(queueRows, { onConflict: "dedupe_key", ignoreDuplicates: true });
  if (queueError) throw queueError;
}

serve(async (req) => {
  try {
    if (req.method !== "POST") return json({ success: false, message: "Method Not Allowed" }, 405);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      return json({ success: false, message: "Missing env vars" }, 500);
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const body = await req.json();

    const orderNsu = String(body?.order_nsu || "").trim();
    const transactionNsu = String(body?.transaction_nsu || "").trim();
    const invoiceSlug = String(body?.invoice_slug || body?.slug || "").trim();
    const receiptUrl = body?.receipt_url || null;

    if (!orderNsu || !transactionNsu || !invoiceSlug) {
      return json({ success: false, message: "Payload InfinitePay incompleto." }, 400);
    }

    // Doações SimpleCapital: apenas o valor confirmado pelo payment_check pode gerar notificações.
    if (orderNsu.startsWith("sc-doacao-")) {
      const donationStatus = await processSimpleCapitalDonation(
        { orderNsu, transactionNsu, invoiceSlug },
        {
          resolveRecipient: async () => {
            const configuredMasterId = String(Deno.env.get("MASTER_PROFILE_ID") || "").trim();
            const { data: configs, error: configError } = await supabase
              .from("perfis_config_infinitepay")
              .select("profile_id, infinitepay_handle")
              .not("infinitepay_handle", "is", null)
              .limit(101);
            if (configError) throw new Error("Could not resolve configured donation recipient");
            if (!configs?.length || configs.length > 100) throw new Error("Donation recipient is ambiguous");

            const profileIds = [...new Set(configs.map((row: any) => String(row.profile_id || "")).filter(Boolean))];
            const { data: profiles, error: profileError } = await supabase
              .from("perfis")
              .select("id, access_level, contato_whatsapp, phone")
              .in("id", profileIds);
            if (profileError) throw new Error("Could not validate donation recipient");

            const eligible = (profiles || []).filter((profile: any) => Number(profile.access_level) === 1);
            const selected = configuredMasterId
              ? eligible.filter((profile: any) => String(profile.id) === configuredMasterId)
              : eligible;
            if (selected.length !== 1) throw new Error("Donation recipient is not uniquely configured");
            const profile = selected[0];
            const config = configs.find((row: any) => String(row.profile_id) === String(profile.id));
            const envHandle = String(Deno.env.get("INFINITEPAY_HANDLE") || "").trim();
            const configuredHandle = String(config?.infinitepay_handle || "").trim();
            if (envHandle && configuredHandle && envHandle.replace(/^[@$]+/, "").toLowerCase() !== configuredHandle.replace(/^[@$]+/, "").toLowerCase()) {
              throw new Error("Configured donation handles do not match");
            }
            const handle = (envHandle || configuredHandle).replace(/^[@$]+/, "");
            if (!handle) throw new Error("Donation recipient has no payment handle");
            const phone = digits(profile.contato_whatsapp || profile.phone);
            return { profileId: String(profile.id), phone: phone.length >= 10 ? phone : null, handle };
          },
          verifyPayment: async ({ orderNsu: verifiedOrder, transactionNsu: verifiedTransaction, invoiceSlug: verifiedSlug }, recipient) => {
            const response = await fetch(PAYMENT_CHECK_URL, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ handle: recipient.handle, order_nsu: verifiedOrder, transaction_nsu: verifiedTransaction, slug: verifiedSlug }),
            });
            const data = await response.json().catch(() => ({}));
            if (!response.ok || data?.success !== true) throw new Error("InfinitePay payment verification failed");
            return { success: true, paid: data?.paid === true, amount: Number(data?.amount) };
          },
          saveNotification: async ({ id, profileId, transactionNsu: confirmedTransaction, orderNsu: confirmedOrder, amount }) => {
            const { error } = await supabase.from("notificacoes").upsert({
              id,
              profile_id: profileId,
              titulo: "Nova doação SimpleCapital",
              mensagem: `Você recebeu uma doação de ${money(amount)} via InfinitePay.`,
              item_type: "doacao",
              item_id: confirmedTransaction,
              metadata: { amount, order_nsu: confirmedOrder, transaction_nsu: confirmedTransaction, provider: "INFINITEPAY", source: "simplecapital", urgent: true },
            }, { onConflict: "id", ignoreDuplicates: true });
            if (error) throw new Error("Could not save donation notification");
          },
          queueWhatsApp: async ({ profileId, phone, transactionNsu: confirmedTransaction, amount }) => {
            const { error } = await supabase.from("whatsapp_queue").upsert([{
              profile_id: profileId,
              phone,
              message: `[[CF_CUSTOM]]\nNova doação no SimpleCapital! Você recebeu ${money(amount)} via InfinitePay.`,
              status: "PENDING",
              category: "AVISO",
              dedupe_key: `sc-doacao:${confirmedTransaction}`,
            }], { onConflict: "dedupe_key", ignoreDuplicates: true });
            if (error) throw new Error("Could not queue donation notification");
          },
        },
      );
      if (donationStatus === "pending") {
        return json({ success: false, message: "Pagamento ainda não confirmado." }, 503);
      }
      return json({ success: true, message: null });
    }

    const { data: charge, error: chargeErr } = await supabase
      .from("payment_charges")
      .select("id, loan_id, installment_id, amount, status, provider_payload")
      .eq("provider", "INFINITEPAY")
      .eq("external_reference", orderNsu)
      .maybeSingle();

    if (chargeErr || !charge?.id) {
      return json({ success: false, message: "Cobranca nao encontrada." }, 400);
    }

    const payload = charge.provider_payload || {};
    const handle = String(payload?.handle || "").trim();
    if (!handle) return json({ success: false, message: "Handle InfinitePay ausente." }, 400);

    const updateCharge = async (patch: Record<string, unknown>) => {
      await supabase
        .from("payment_charges")
        .update({
          ...patch,
          provider_payment_id: transactionNsu,
          provider_payload: {
            ...payload,
            webhook_payload: body,
            transaction_nsu: transactionNsu,
            invoice_slug: invoiceSlug,
            receipt_url: receiptUrl,
          },
          updated_at: new Date().toISOString(),
        })
        .eq("id", charge.id);
    };

    if (String(charge.status || "").toUpperCase() === "PAID") {
      await updateCharge({ status: "PAID", paid_at: charge.paid_at || new Date().toISOString(), provider_status: "PAID" });
      await queuePaymentNotifications(
        supabase,
        charge,
        Number(charge.amount || 0),
        receiptUrl || payload?.receipt_url || payload?.webhook_payload?.receipt_url || null,
      );
      return json({ success: true, message: null });
    }

    const checkRes = await fetch(PAYMENT_CHECK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        handle,
        order_nsu: orderNsu,
        transaction_nsu: transactionNsu,
        slug: invoiceSlug,
      }),
    });

    const checkData = await checkRes.json().catch(() => ({}));
    if (!checkRes.ok || checkData?.success === false) {
      await updateCharge({ status: "PENDING", provider_status: "CHECK_FAILED" });
      return json({ success: false, message: "Falha ao revalidar pagamento InfinitePay." }, 400);
    }

    if (checkData?.paid !== true) {
      await updateCharge({ status: "PENDING", provider_status: "PENDING" });
      return json({ success: true, message: null });
    }

    const expectedChargeAmount = Number(charge.amount || 0);
    const approvedAmount = centsToMoney(checkData?.amount) || expectedChargeAmount;
    if (!Number.isFinite(approvedAmount) || approvedAmount <= 0 ||
        (expectedChargeAmount > 0 && approvedAmount + 0.05 < expectedChargeAmount)) {
      await updateCharge({ status: "PENDING", provider_status: "INVALID_AMOUNT" });
      return json({ success: false, message: "Valor pago invalido ou inferior ao esperado." }, 400);
    }

    const storedTargets = Array.isArray(payload?.installments) ? payload.installments : [];
    const targets = storedTargets.length > 0
      ? storedTargets
      : [{
          loan_id: charge.loan_id,
          installment_id: charge.installment_id,
          idempotency_key: charge.id,
          amount: approvedAmount,
          offer_active: payload?.offer_active === true,
        }];
    if (
      targets.length === 0
      || targets.some((target: any) => !(target?.loan_id || charge.loan_id) || !target?.installment_id)
    ) {
      await updateCharge({ status: "PENDING", provider_status: "MISSING_TARGET" });
      return json({ success: false, message: "Cobranca sem contrato ou parcela." }, 400);
    }
    const expectedAmount = targets.reduce((sum: number, target: any) => sum + Number(target.amount || 0), 0);
    if (Math.abs(expectedAmount - approvedAmount) > 0.05) {
      await updateCharge({ status: "PENDING", provider_status: "AMOUNT_MISMATCH" });
      return json({ success: false, message: "Valor pago diverge das parcelas selecionadas." }, 400);
    }

    const paidInstallmentIds: string[] = [];
    const paidLoanIds = new Set<string>();
    const contractCache = new Map<string, any>();
    const caixaLivreCache = new Map<string, string>();
    let ownerProfileId = "";
    for (const target of targets) {
      const loanId = String(target.loan_id || charge.loan_id || "");
      let contract = contractCache.get(loanId);
      if (!contract) {
        const { data } = await supabase
          .from("contratos")
          .select("id, owner_id, profile_id, source_id, client_id")
          .eq("id", loanId)
          .maybeSingle();
        contract = data;
        if (contract?.id) contractCache.set(loanId, contract);
      }
      if (!contract?.id) {
        await updateCharge({ status: "PENDING", provider_status: "CONTRACT_NOT_FOUND" });
        return json({ success: false, message: "Um contrato da cobranca nao foi encontrado." }, 400);
      }
      const targetProfileId = String(contract.profile_id || contract.owner_id || "");
      const sourceId = contract.source_id;
      if (!targetProfileId || !sourceId || (ownerProfileId && ownerProfileId !== targetProfileId)) {
        await updateCharge({ status: "PENDING", provider_status: "MISSING_OWNER_OR_SOURCE" });
        return json({ success: false, message: "Contratos com perfil ou fonte inconsistentes." }, 400);
      }
      ownerProfileId = targetProfileId;
      let caixaLivreId = caixaLivreCache.get(targetProfileId);
      if (!caixaLivreId) {
        caixaLivreId = await resolveCaixaLivreId(supabase, targetProfileId);
        if (caixaLivreId) caixaLivreCache.set(targetProfileId, caixaLivreId);
      }
      if (!caixaLivreId) {
        await updateCharge({ status: "PENDING", provider_status: "CAIXA_LIVRE_NOT_FOUND" });
        return json({ success: false, message: "Caixa Livre nao encontrado." }, 400);
      }
      const installmentId = String(target.installment_id);
      const { data: installment } = await supabase
        .from("parcelas")
        .select("id, loan_id, status, principal_remaining, interest_remaining, late_fee_accrued,payment_offer_type")
        .eq("id", installmentId)
        .maybeSingle();
      if (!installment?.id || installment.loan_id !== loanId) {
        await updateCharge({ status: "PENDING", provider_status: "INSTALLMENT_NOT_FOUND" });
        return json({ success: false, message: "Uma parcela da cobranca nao foi encontrada." }, 400);
      }
      const totalOpen = Number(installment.principal_remaining || 0) +
        Number(installment.interest_remaining || 0) + Number(installment.late_fee_accrued || 0);
      if (String(installment.status || "").toUpperCase() === "PAID" || totalOpen <= 0.05) {
        paidInstallmentIds.push(installmentId);
        paidLoanIds.add(loanId);
        continue;
      }

      const idempotencyKey = String(target.idempotency_key || charge.id);
      let rpcError: any = null;
      if (target.offer_active === true) {
        const offerRpc = String(target.offer_type || installment.payment_offer_type || "SETTLEMENT").toUpperCase() === "INTEREST_RENEWAL"
          ? "process_interest_renewal_payment_offer"
          : "process_installment_payment_offer";
        const result = await supabase.rpc(offerRpc, {
          p_idempotency_key: idempotencyKey,
          p_loan_id: loanId,
          p_installment_id: installmentId,
          p_profile_id: ownerProfileId,
          p_operator_id: ownerProfileId,
          p_amount_paid: Number(target.amount || 0),
          p_payment_date: businessDateInManaus(),
          p_source_id: sourceId,
          p_caixa_livre_id: caixaLivreId,
        });
        rpcError = result.error;
      } else {
        const allocation = allocatePaymentAmount(Number(target.amount || 0), {
          principal: Number(installment.principal_remaining || 0),
          interest: Number(installment.interest_remaining || 0),
          lateFee: Number(installment.late_fee_accrued || 0),
        });
        if (allocation.overpayment > 0.05) {
          await updateCharge({ status: "PENDING", provider_status: "OVERPAYMENT" });
          return json({ success: false, message: "Valor maior que o saldo de uma parcela." }, 400);
        }
        const result = await supabase.rpc("process_payment_v3_selective", {
          p_idempotency_key: idempotencyKey,
          p_loan_id: loanId,
          p_installment_id: installmentId,
          p_profile_id: ownerProfileId,
          p_operator_id: ownerProfileId,
          p_principal_paid: allocation.principalPaid,
          p_interest_paid: allocation.interestPaid,
          p_late_fee_paid: allocation.lateFeePaid,
          p_late_fee_forgiven: 0,
          p_interest_forgiven: 0,
          p_payment_date: businessDateInManaus(),
          p_capitalize_remaining: false,
          p_source_id: sourceId,
          p_caixa_livre_id: caixaLivreId,
        });
        rpcError = result.error;
      }
      if (rpcError && !rpcError.message?.includes("quitada") && !rpcError.message?.includes("paga")) {
        await updateCharge({ status: "PENDING", provider_status: "RPC_ERROR" });
        return json({ success: false, message: rpcError.message }, 400);
      }
      paidInstallmentIds.push(installmentId);
      paidLoanIds.add(loanId);
    }

    await updateCharge({
      status: "PAID",
      paid_at: new Date().toISOString(),
      provider_status: "PAID",
    });

    const readAt = new Date().toISOString();
    await supabase
      .from("notificacoes")
      .update({ read_at: readAt })
      .eq("profile_id", ownerProfileId)
      .eq("item_type", "parcela")
      .in("item_id", paidInstallmentIds)
      .is("read_at", null);
    for (const paidInstallmentId of paidInstallmentIds) {
      await supabase
        .from("notificacoes")
        .update({ read_at: readAt })
        .eq("profile_id", ownerProfileId)
        .eq("item_type", "parcela")
        .like("item_id", `${paidInstallmentId}:%`)
        .is("read_at", null);
    }

    for (const loanId of paidLoanIds) {
      const contract = contractCache.get(loanId);
      if (contract?.client_id) {
        await supabase.from("payment_intents").insert({
          client_id: contract.client_id,
          loan_id: loanId,
          profile_id: ownerProfileId,
          tipo: "INFINITEPAY",
          status: "APPROVED",
          comprovante_url: receiptUrl,
          method: mapPaymentMethod(checkData?.capture_method || body?.capture_method),
        });
      }
    }

    await supabase.from("notificacoes").insert({
      profile_id: ownerProfileId,
      titulo: "Pagamento InfinitePay recebido",
      mensagem: "URGENTE: pagamento de R$ " + approvedAmount.toFixed(2).replace(".", ",") + " confirmado pelo portal e baixado automaticamente.",
      item_type: "pagamento",
      item_id: transactionNsu || charge.id,
      metadata: {
        loan_ids: Array.from(paidLoanIds),
        installment_ids: paidInstallmentIds,
        payment_id: transactionNsu,
        provider: "INFINITEPAY",
        urgent: true,
      },
    });

    await queuePaymentNotifications(supabase, charge, approvedAmount, receiptUrl);

    return json({ success: true, message: null });
  } catch (err: any) {
    return json({ success: false, message: err?.message || "Internal error" }, 500);
  }
});
