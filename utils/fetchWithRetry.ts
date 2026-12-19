
/**
 * Utilitário para realizar fetch com retentativas automáticas e backoff exponencial.
 * Útil para mitigar erros de rede temporários e limites de quota (429).
 */

interface FetchRetryOptions extends RequestInit {
  maxRetries?: number;
  initialDelay?: number;
  retryOnStatusCodes?: number[];
}

export async function fetchWithRetry(
  input: RequestInfo | URL,
  options: FetchRetryOptions = {}
): Promise<Response> {
  const {
    maxRetries = 1,
    initialDelay = 500,
    retryOnStatusCodes = [429, 500, 502, 503, 504],
    ...fetchOptions
  } = options;

  let lastError: any;

  for (let i = 0; i <= maxRetries; i++) {
    try {
      let requestInput: RequestInfo | URL = input;
      let currentOptions: RequestInit = { ...fetchOptions };

      if (input instanceof Request) {
        requestInput = input.clone();
        if (input.body !== null && currentOptions.body) {
          delete currentOptions.body;
        }
      }

      // A stalled read must not hold the startup gate indefinitely. Preserve
      // caller cancellation; do not introduce timeouts/retries for financial writes.
      const method = (currentOptions.method || (requestInput instanceof Request ? requestInput.method : 'GET')).toUpperCase();
      const readOnly = method === 'GET' || method === 'HEAD';
      const requestUrl = requestInput instanceof Request ? requestInput.url : String(requestInput);
      // Only authentication endpoints may also have a bounded POST; no financial RPC is affected.
      const authRequest = /\/auth\/v1\/(token|logout)(?:[/?#]|$)/.test(requestUrl);
      const callerSignal = currentOptions.signal ?? (requestInput instanceof Request ? requestInput.signal : undefined);
      let response: Response;
      if (readOnly || authRequest) {
        const controller = new AbortController();
        let timedOut = false;
        const cancel = () => controller.abort();
        if (callerSignal?.aborted) cancel();
        else callerSignal?.addEventListener('abort', cancel, { once: true });
        const timeout = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, 12_000);
        try {
          response = await fetch(requestInput, { ...currentOptions, signal: controller.signal });
        } catch (error) {
          if (timedOut && !callerSignal?.aborted) {
            // Do not replay a token exchange after a timeout: the server may have rotated it.
            if (!readOnly) throw new DOMException('Tempo limite da autenticação excedido. Tente novamente.', 'TimeoutError');
            throw new Error('NetworkError: tempo limite da consulta excedido.');
          }
          throw error;
        } finally {
          clearTimeout(timeout);
          callerSignal?.removeEventListener('abort', cancel);
        }
      } else {
        response = await fetch(requestInput, currentOptions);
      }

      if (response.ok) {
        return response;
      }

      if (retryOnStatusCodes.includes(response.status) && i < maxRetries) {
        const delay = initialDelay * Math.pow(2, i);
        console.warn(`Fetch falhou com status ${response.status}. Tentativa ${i + 1} de ${maxRetries}. Retentando em ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }

      return response;
    } catch (error: any) {
      lastError = error;
      const urlStr = typeof input === 'string'
        ? input
        : (input instanceof Request ? input.url : (input instanceof URL ? input.toString() : 'unknown'));

      const isAuthUrl = urlStr.includes('/auth/v1/');
      const currentMaxRetries = isAuthUrl ? Math.min(maxRetries, 2) : maxRetries;
      const currentInitialDelay = isAuthUrl ? initialDelay / 2 : initialDelay;

      const isNetworkError =
        error.message?.includes('Failed to fetch') ||
        error.message?.includes('NetworkError') ||
        error.name === 'TypeError'; // Fetch throws TypeError on network failure

      if (isNetworkError && i < currentMaxRetries) {
        const delay = currentInitialDelay * Math.pow(2, i);
        console.warn(`Erro de rede no fetch (${urlStr}). Tentativa ${i + 1} de ${currentMaxRetries}. Retentando em ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }

      // Adiciona o contexto da URL no erro se falhar permanentemente
      if (isNetworkError) {
        const enhancedError = new Error(`${error.message} (URL: ${urlStr})`);
        (enhancedError as any).name = error.name;
        (enhancedError as any).originalError = error;
        throw enhancedError;
      }

      throw error;
    }
  }

  throw lastError;
}
