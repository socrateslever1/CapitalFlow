export const isDefinitiveAuthSessionError = (error: unknown): boolean => {
  const message = String((error as any)?.message || error || '').toLowerCase();
  return message.includes('refresh token not found')
    || message.includes('invalid refresh token')
    || message.includes('refresh token revoked')
    || message.includes('refresh token has been revoked');
};

export const isTransientAuthInfrastructureError = (error: unknown): boolean => {
  const message = String((error as any)?.message || error || '').toLowerCase();
  const status = Number((error as any)?.status ?? (error as any)?.code);
  return !isDefinitiveAuthSessionError(error) && (
    message.includes('failed to fetch')
    || message.includes('network')
    || message.includes('load failed')
    || message.includes('connection')
    || message.includes('timeout')
    || message.includes('timed out')
    || message.includes('service unavailable')
    || message.includes('/auth/v1/token')
    || message.includes('/rest/v1/')
    || message.includes('jwt expired')
    || message.includes('invalid jwt')
    || message.includes('status code 5')
    || message.includes('status: 5')
    || (Number.isFinite(status) && status >= 500 && status < 600)
  );
};

export const isTransientConnectionMessage = (error: string | null | undefined): boolean => {
  if (!error || error === 'SESSAO_EXPIRADA') return false;
  const message = String(error).toLowerCase();
  if (isDefinitiveAuthSessionError(message)) return false;

  return message.includes('conexão')
    || message.includes('conexao')
    || message.includes('conexión')
    || message.includes('connection')
    || message.includes('conectar ao servidor')
    || message.includes('connect to the server')
    || message.includes('servidor de autenticação')
    || message.includes('servidor de autenticacion')
    || message.includes('servidor de autenticación')
    || message.includes('authentication server')
    || message.includes('servidor de dados')
    || message.includes('servidor de datos')
    || message.includes('data server')
    || message.includes('verifique sua internet')
    || message.includes('check your internet')
    || message.includes('verifique su internet')
    || message.includes('tempo limite')
    || message.includes('network')
    || message.includes('failed to fetch')
    || message.includes('load failed')
    || message.includes('timeout')
    || message.includes('timed out')
    || message.includes('/auth/v1/token')
    || message.includes('/rest/v1/')
    || message.includes('jwt expired')
    || message.includes('invalid jwt')
    || message.includes('status code 5')
    || message.includes('status: 5');
};
