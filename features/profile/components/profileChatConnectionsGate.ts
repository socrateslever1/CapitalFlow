/**
 * Gate das Conexões com IA no Perfil.
 *
 * Gerenciar conexões (listar, revogar, aprovar/recusar) é da conta
 * autenticada e já é protegido por RLS/RPC no backend
 * (integration_tokens, revoke_integration_token, integration_decide).
 * Por isso o gate é somente a sessão autenticada: não depende do módulo
 * Carteira nem compara com `perfis.id`, que é um
 * identificador diferente do `auth.uid()` da sessão.
 */
export type ProfileChatConnectionsGateState =
  | { status: 'loading' }
  | { status: 'authenticated'; userId: string }
  | { status: 'unauthenticated'; message: string }
  | { status: 'error'; message: string };

export interface ProfileChatConnectionsAuthClient {
  getUser(): Promise<{ data: { user: { id: string } | null }; error: unknown }>;
  getSession(): Promise<{ data: { session: { user: { id: string } } | null }; error?: unknown }>;
}

const SESSION_MISSING_MESSAGE = 'Sua sessão não está ativa. Entre novamente para gerenciar as conexões com IA.';
const NETWORK_MESSAGE = 'Não foi possível conectar ao servidor. Verifique sua internet e tente novamente.';

const isNetworkFailure = (reason: unknown): boolean =>
  reason instanceof TypeError ||
  (typeof navigator !== 'undefined' && navigator.onLine === false) ||
  /failed to fetch|network|networkerror|load failed|fetch failed|connection/i.test(
    String((reason as { message?: unknown } | null)?.message || reason || ''),
  );

export async function checkProfileChatConnectionsSession(
  auth: ProfileChatConnectionsAuthClient,
): Promise<Exclude<ProfileChatConnectionsGateState, { status: 'loading' }>> {
  let failure: unknown = null;
  try {
    const { data, error } = await auth.getUser();
    if (data.user?.id) return { status: 'authenticated', userId: data.user.id };
    failure = error;
  } catch (reason) {
    failure = reason;
  }

  if (failure && isNetworkFailure(failure)) {
    // Falha de rede ao validar no servidor: a sessão local ainda identifica
    // o dono; as leituras/escritas seguem protegidas por RLS/RPC.
    try {
      const { data } = await auth.getSession();
      if (data.session?.user?.id) return { status: 'authenticated', userId: data.session.user.id };
    } catch {
      // Sem sessão local utilizável: cai no estado de erro com retry abaixo.
    }
    return { status: 'error', message: NETWORK_MESSAGE };
  }

  return { status: 'unauthenticated', message: SESSION_MISSING_MESSAGE };
}
