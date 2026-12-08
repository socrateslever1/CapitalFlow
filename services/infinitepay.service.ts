import { supabase } from '../lib/supabase';

export interface InfinitePayCheckoutInput {
  handle?: string;
  profile_id?: string;
  loan_id?: string;
  installment_id?: string;
  installment_ids?: string[];
  amount: number;
  payer_name?: string;
  payer_email?: string;
  payer_doc?: string;
  payer_phone?: string;
  return_url?: string;
  portal_token?: string;
  portal_code?: string;
}

export interface InfinitePayCheckoutResponse {
  ok: boolean;
  checkout_url?: string;
  charge_id?: string;
  external_reference?: string;
  error?: string;
  code?: string;
}

/**
 * Cria um link de checkout da InfinitePay.
 * 1. Tenta a Edge Function Supabase (infinitepay-create-checkout).
 * Sem fallback direto ao provedor: uma resposta perdida pode ocultar cobrança já criada.
 * O servidor autoritativo valida perfil, parcelas e configuração de recebimento.
 */
async function getFreshAccessToken(forceRefresh = false): Promise<string | null> {
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const session = sessionData?.session;
    const nowSec = Math.floor(Date.now() / 1000);
    const expiresSoon = !session?.expires_at || session.expires_at - nowSec < 60;

    if (!forceRefresh && session?.access_token && !expiresSoon) {
      return session.access_token;
    }

    const { data: refreshed } = await supabase.auth.refreshSession();
    return refreshed?.session?.access_token || session?.access_token || null;
  } catch {
    return null;
  }
}

export async function createInfinitePayCheckout(
  input: InfinitePayCheckoutInput
): Promise<InfinitePayCheckoutResponse> {
  // 1. Tentar Edge Function Supabase (com token de sessão fresco e 1 retry automático em UNAUTHORIZED)
  try {
    const isPortalCall = Boolean(input.portal_token && input.portal_code);
    const body = {
      loan_id: input.loan_id,
      installment_id: input.installment_id,
      installment_ids: input.installment_ids || (input.installment_id ? [input.installment_id] : []),
      amount: input.amount,
      payer_name: input.payer_name,
      payer_email: input.payer_email || 'cliente@capitalflow.app',
      payer_doc: input.payer_doc,
      payer_phone: input.payer_phone,
      portal_token: input.portal_token,
      portal_code: input.portal_code,
      return_url: input.return_url || (typeof window !== 'undefined' ? window.location.href : undefined),
    };

    const invokeOnce = async (forceRefresh: boolean) => {
      const accessToken = isPortalCall ? null : await getFreshAccessToken(forceRefresh);
      return supabase.functions.invoke('infinitepay-create-checkout', {
        body,
        ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
      });
    };

    let { data, error } = await invokeOnce(false);
    const isAuthFailure =
      !isPortalCall &&
      (data?.code === 'UNAUTHORIZED' ||
        /unauthorized|invalid token|jwt/i.test(String(data?.error || error?.message || '')));

    if (isAuthFailure) {
      ({ data, error } = await invokeOnce(true));
    }

    if (!error && data?.ok && data?.checkout_url) {
      return {
        ok: true,
        checkout_url: data.checkout_url,
        charge_id: data.charge_id,
        external_reference: data.external_reference,
      };
    }

    // Never retry a financial mutation through a second backend after an ambiguous failure.
    const response = (error as {context?: Response}|null)?.context;
    let failure = data;
    if (response && typeof response.clone === 'function') {
      try { failure = await response.clone().json(); } catch { /* preserve original error */ }
    }
    if (failure?.code === 'UNAUTHORIZED' || /unauthorized|invalid token|jwt/i.test(String(failure?.error || error?.message || ''))) {
      return {ok:false,error:'Sessão expirada. Entre novamente para gerar a cobrança.',code:'UNAUTHORIZED'};
    }
    if (failure?.error) return {ok:false,error:failure.error,code:failure.code};
    return {ok:false,error:'Não foi possível confirmar a cobrança. Confira o histórico antes de tentar novamente.',code:'CHECKOUT_UNCONFIRMED'};
  } catch {
    return {ok:false,error:'Não foi possível confirmar a cobrança. Confira o histórico antes de tentar novamente.',code:'CHECKOUT_UNCONFIRMED'};
  }
}
