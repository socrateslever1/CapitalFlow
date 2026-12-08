/**
 * Experimental self-hosted build configuration. The hosted build is unchanged.
 * Never fall back to a hosted project or accept a privileged key in this mode.
 * This module is also imported by the Vite build gate.
 */
export function resolveServerConfig(rawUrl: unknown, rawKey: unknown) {
  const value = String(rawUrl ?? '').trim();
  const key = String(rawKey ?? '').trim();
  let url: URL;
  try { url = new URL(value); } catch { throw new Error('CapitalFlow Server: endereço do backend local inválido ou ausente.'); }
  const host = url.hostname.toLowerCase();
  const loopback = host === 'localhost' || host === '127.0.0.1' || host === '[::1]';
  const privateV4 = /^(10|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(host) && /^\d+\.\d+\.\d+\.\d+$/.test(host);
  const privateDns = host.endsWith('.local') || host.endsWith('.ts.net') || host.endsWith('.internal');
  if (!(loopback || privateV4 || privateDns) || url.username || url.password || url.search || url.hash ||
      url.pathname !== '/' || !(url.protocol === 'https:' || (loopback && url.protocol === 'http:'))) {
    throw new Error('CapitalFlow Server: use HTTPS em rede privada ou HTTP exclusivamente no loopback.');
  }
  if (!key.startsWith('sb_publishable_')) {
    try {
      const parts = key.split('.');
      if (parts.length !== 3 || !parts.every(p => /^[A-Za-z0-9_-]+$/.test(p))) throw new Error();
      const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
      if (payload.role !== 'anon') throw new Error();
    } catch { throw new Error('CapitalFlow Server: configure somente uma chave pública anon ou publishable.'); }
  } else if (!/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(key)) {
    throw new Error('CapitalFlow Server: chave pública inválida.');
  }
  return { url: url.origin, key, storageKey: 'cf_server_auth_' + encodeURIComponent(url.origin) };
}
