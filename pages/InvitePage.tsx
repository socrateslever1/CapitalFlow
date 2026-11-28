import React, { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { Loader2, ShieldCheck } from 'lucide-react';

export const InvitePage = () => {
  const [status, setStatus] = useState<'loading' | 'error' | 'success'>('loading');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');

    const validateInvite = async () => {
      if (!token) {
        setStatus('error');
        return;
      }

      const { data: member, error } = await supabase.rpc('validate_team_invite_v1', { p_token: token });

      if (error || !member) {
        setStatus('error');
        return;
      }

      // 2. Aqui simulamos o login automático
      // Em um sistema real, você usaria o token para criar uma sessão.
      // Por enquanto, vamos redirecionar ela para definir a senha.
      localStorage.setItem('cm_invite_token', token);
      setStatus('success');
      
      setTimeout(() => {
        window.location.href = '/setup-password?invite_token=' + encodeURIComponent(token); // Redirecionamento nativo
      }, 2000);
    };

    validateInvite();
  }, []);

  if (status === 'error') return <div className="text-white p-20 text-center font-bold">Link de convite inválido ou expirado.</div>;

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-6">
      <div className="text-center space-y-4">
        {status === 'loading' ? (
          <>
            <Loader2 className="animate-spin text-blue-500 mx-auto" size={48} />
            <p className="text-slate-400 font-bold uppercase text-xs tracking-widest">Validando seu convite...</p>
          </>
        ) : (
          <>
            <ShieldCheck className="text-emerald-500 mx-auto" size={48} />
            <p className="text-white font-bold uppercase text-lg">Convite Aceito!</p>
            <p className="text-slate-400 text-sm">Redirecionando para criar sua senha...</p>
          </>
        )}
      </div>
    </div>
  );
};