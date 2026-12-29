import React, { useEffect, useState } from 'react';
import { KeyRound, Loader2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { serverErrorMessage } from '../i18n';

/**
 * Destino do link de recuperação de senha (resetPasswordForEmail com
 * redirectTo /reset-password). O Supabase entrega uma sessão temporária
 * de recuperação na URL; sem esta página o link caía no Painel/login e a
 * senha nunca podia ser trocada. Timeout explícito: nenhuma espera
 * infinita, e link expirado oferece pedir outro.
 */
export const ResetPasswordPage = () => {
  const [ready, setReady] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled && !ready) {
        setLinkError('O link de recuperação expirou ou já foi usado. Volte ao login e peça um novo link.');
      }
    }, 15_000);
    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (cancelled) return;
      if ((event === 'PASSWORD_RECOVERY' || event === 'SIGNED_IN') && session) {
        setReady(true);
        setLinkError(null);
      }
    });
    void supabase.auth.getSession().then(({ data }) => {
      if (!cancelled && data.session) {
        setReady(true);
        setLinkError(null);
      }
    }).catch(() => undefined);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      subscription.subscription.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 6) {
      setError('A nova senha precisa ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirm) {
      setError('A confirmação não confere com a nova senha.');
      return;
    }
    setSaving(true);
    try {
      const result = await Promise.race([
        supabase.auth.updateUser({ password }),
        new Promise<never>((_, reject) =>
          window.setTimeout(() => reject(new Error('Tempo limite excedido. Verifique sua conexão e tente de novo.')), 20_000)),
      ]);
      if (result.error) throw result.error;
      setDone(true);
      window.setTimeout(() => window.location.replace('/'), 1200);
    } catch (failure) {
      setError(serverErrorMessage(failure, 'Não foi possível trocar a senha. Tente de novo.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 text-white">
      <form onSubmit={submit} className="w-full max-w-sm rounded-2xl border border-slate-800 bg-slate-900/80 p-6 space-y-4">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-blue-500/15 text-blue-400">
            <KeyRound size={20} aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-base font-bold">Nova senha</h1>
            <p className="text-xs text-slate-400">Defina a nova senha da sua conta CapitalFlow.</p>
          </div>
        </div>
        {done ? (
          <p className="text-sm text-emerald-300" role="status">Senha atualizada. Entrando…</p>
        ) : linkError && !ready ? (
          <>
            <p className="text-sm text-amber-200" role="alert">{linkError}</p>
            <a href="/" className="inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-semibold hover:bg-blue-500">
              Voltar ao login
            </a>
          </>
        ) : !ready ? (
          <p className="flex items-center gap-2 text-sm text-slate-300" role="status">
            <Loader2 className="animate-spin" size={18} aria-hidden="true" /> Validando o link de recuperação…
          </p>
        ) : (
          <>
            <label className="block text-xs font-semibold text-slate-300">
              Nova senha
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white"
              />
            </label>
            <label className="block text-xs font-semibold text-slate-300">
              Confirmar nova senha
              <input
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 text-sm text-white"
              />
            </label>
            {error && <p className="text-sm text-rose-300" role="alert">{error}</p>}
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 text-sm font-semibold hover:bg-blue-500 disabled:opacity-60"
            >
              {saving && <Loader2 className="animate-spin" size={18} aria-hidden="true" />}
              Salvar nova senha
            </button>
          </>
        )}
      </form>
    </div>
  );
};
