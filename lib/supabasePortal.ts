import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { fetchWithRetry } from '../utils/fetchWithRetry';
import { resolveServerConfig } from './serverConfig';

/**
 * Cliente Supabase “portal/público”.
 *
 * Mantém o MESMO projeto do Supabase principal.
 * Se você quiser separar projetos no futuro, crie variáveis próprias.
 */

type EnvLike = Record<string, any>;

function readEnv(): EnvLike {
  try {
    const meta = import.meta as any;
    if (meta?.env) return meta.env as EnvLike;
  } catch {
    // ignore
  }
  try {
    // @ts-ignore
    if (typeof process !== 'undefined' && (process as any)?.env) return (process as any).env as EnvLike;
  } catch {
    // ignore
  }
  return {};
}

function requireEnv(key: string): string {
  const env = readEnv();
  const val = String(env?.[key] ?? '').trim();
  const isInvalid =
    !val ||
    val === 'undefined' ||
    val === 'null' ||
    val.startsWith('cole_') ||
    val.startsWith('SEU_') ||
    val.includes('placeholder') ||
    val.includes('sua_chave') ||
    (key === 'VITE_SUPABASE_ANON_KEY' && !(val.startsWith('sb_publishable_') || (val.startsWith('eyJ') && val.includes('.'))));

  if (isInvalid) {
    if (key === 'VITE_SUPABASE_URL') return 'https://hzchchbxkhryextaymkn.supabase.co';
    if (key === 'VITE_SUPABASE_ANON_KEY') return 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imh6Y2hjaGJ4a2hyeWV4dGF5bWtuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Njc3NTk2ODcsImV4cCI6MjA4MzMzNTY4N30.kX6FlTuPkl7XfycwVuZN2mI6e3ed8NaDUoyAHy9L3nc';

    console.warn(`[ENV] Variável obrigatória ausente ou inválida: ${key}. Usando valor de fallback.`);
    return 'placeholder-key';
  }
  return val;
}

const serverConfig = import.meta.env?.MODE === 'homedroid'
  ? resolveServerConfig(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY)
  : null;
const SUPABASE_URL = serverConfig?.url ?? requireEnv('VITE_SUPABASE_URL');
const SUPABASE_ANON_KEY = serverConfig?.key ?? requireEnv('VITE_SUPABASE_ANON_KEY');

// @ts-ignore
if (typeof window !== 'undefined' && (window as any).localStorage?.getItem('debug_supabase')) {
  console.log('[SUPABASE_PORTAL] URL:', SUPABASE_URL);
}

const globalSupabasePortal = globalThis as typeof globalThis & {
  __capitalFlowSupabasePortal?: SupabaseClient<any>;
};

const createPortalClient = () => createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: false,
    autoRefreshToken: false,
    detectSessionInUrl: false,
    storageKey: serverConfig ? serverConfig.storageKey + '_portal' : 'cm_portal_anonymous',
  },
  global: {
    fetch: fetchWithRetry as any
  }
});

export const supabasePortal = globalSupabasePortal.__capitalFlowSupabasePortal ?? createPortalClient();
globalSupabasePortal.__capitalFlowSupabasePortal = supabasePortal;
