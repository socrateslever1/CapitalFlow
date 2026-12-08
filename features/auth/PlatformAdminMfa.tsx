import React, { useEffect, useRef, useState } from 'react';
import { supabase } from '../../lib/supabase';

type Status = { is_admin: boolean; required: boolean; verified: boolean; aal2: boolean };
type Pending = { id: string; secret?: string; qr?: string };
const readStatus = async (): Promise<Status> => {
  const { data, error } = await supabase.rpc('platform_admin_mfa_status_v1');
  if (error) throw error;
  const s = data as Status | null;
  if (!s || typeof s.is_admin !== 'boolean' || typeof s.required !== 'boolean' || typeof s.aal2 !== 'boolean') throw new Error('Não foi possível consultar a proteção da conta.');
  return s;
};
const verifiedFactor = async (): Promise<Pending | null> => {
  const { data, error } = await supabase.auth.mfa.listFactors();
  if (error) throw error;
  const factor = data.totp.find(f => f.status === 'verified');
  return factor ? { id: factor.id } : null;
};
const verify = async (factorId: string, code: string) => {
  if (!/^\d{6}$/.test(code)) throw new Error('Informe os seis dígitos do autenticador.');
  const { data, error } = await supabase.auth.mfa.challenge({ factorId });
  if (error) throw error;
  const result = await supabase.auth.mfa.verify({ factorId, challengeId: data.id, code });
  if (result.error) throw result.error;
  const s = await readStatus();
  if (!s.is_admin || !s.aal2) throw new Error('Não foi possível confirmar a segunda etapa.');
};

const CodeField = ({ code, setCode }: {code: string; setCode: (v:string)=>void}) => (
  <input className="w-full rounded-lg border border-slate-700 bg-slate-950 px-4 py-3 text-center text-xl tracking-widest text-white"
    aria-label="Código de seis dígitos" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
    value={code} onChange={e=>setCode(e.target.value.replace(/\D/g,'').slice(0,6))} />
);

export function PlatformAdminMfaEnrollment() {
  const [status,setStatus]=useState<Status|null>(null);
  const [pending,setPending]=useState<Pending|null>(null);
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const inFlight=useRef(false);
  useEffect(()=>{
    let current=true;
    void readStatus().then(s=>{if(current)setStatus(s);}).catch(()=>{if(current)setError('Não foi possível consultar a proteção. Atualize a página.');});
    return ()=>{current=false;};
  },[]);
  if(!status?.is_admin) return null;
  const begin=async()=>{
    if(inFlight.current)return;
    inFlight.current=true;setBusy(true);setError('');
    try {
      const fresh=await readStatus();
      if(!fresh.is_admin || fresh.required){setStatus(fresh);return;}
      const existing=await verifiedFactor();
      if(existing){setPending(existing);return;}
      const result=await supabase.auth.mfa.enroll({factorType:'totp',friendlyName:'CapitalFlow Master',issuer:'CapitalFlow'});
      if(result.error)throw result.error;
      setPending({id:result.data.id,secret:result.data.totp.secret,qr:result.data.totp.qr_code});
    }catch{setError('Não foi possível preparar o autenticador. Confira sua conexão e tente novamente.');}
    finally{inFlight.current=false;setBusy(false);}
  };
  const activate=async()=>{
    if(!pending || inFlight.current || !/^\d{6}$/.test(code))return;
    inFlight.current=true;setBusy(true);setError('');
    try {
      await verify(pending.id,code);
      const result=await supabase.rpc('activate_platform_admin_mfa_v1');
      if(result.error || result.data!==true)throw new Error('Ativação não confirmada.');
      const fresh=await readStatus();
      if(!fresh.required || !fresh.aal2)throw new Error('Ativação não confirmada.');
      setPending(null);setCode('');setStatus(fresh);
    }catch{setCode('');setError('Não foi possível ativar a proteção. Confira o código e tente novamente.');}
    finally{inFlight.current=false;setBusy(false);}
  };
  return <section className="rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3">
    <h2 className="font-bold text-white">Verificação em duas etapas</h2>
    <p className="text-sm text-slate-300">{status.required?'Proteção ativa para sua conta de administrador da plataforma.':'Proteja o acesso administrativo com um aplicativo autenticador. Os demais usuários não serão afetados.'}</p>
    {!status.required && !pending && <button type="button" disabled={busy} onClick={()=>void begin()} className="rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white disabled:opacity-50">Configurar autenticador</button>}
    {pending && !status.required && <div className="space-y-3">
      {pending.secret && <><p className="text-sm text-slate-300">Escaneie o código ou cadastre a chave no seu aplicativo autenticador. Guarde o acesso ao autenticador em local seguro.</p>
        {pending.qr?.startsWith('data:image/svg+xml') && <img src={pending.qr} alt="Código QR do autenticador" className="mx-auto w-40 rounded-lg bg-white p-2" />}
        <code className="block select-all break-all rounded-lg bg-slate-950 p-3 text-center text-white">{pending.secret}</code></>}
      <CodeField code={code} setCode={setCode} />
      <button type="button" disabled={busy || code.length!==6} onClick={()=>void activate()} className="rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white disabled:opacity-50">Verificar e ativar proteção</button>
    </div>}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
  </section>;
}

/** Mounted outside App so a challenged session can recover without administrative routes. */
export function PlatformAdminMfaGate({children}:{children:React.ReactNode}) {
  const [required,setRequired]=useState(false);
  const [code,setCode]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const inFlight=useRef(false);
  useEffect(()=>{
    let alive=true, revision=0, lastCheckedAt=0;
    let lastCheckedUserId: string | null = null;
    let lastIsAdmin: boolean | null = null;
    let timer: ReturnType<typeof setTimeout>|undefined;
    const FOCUS_COOLDOWN_MS = 5 * 60_000;
    const check=async(fromFocus=false)=>{
      const request=++revision;
      try {
        const {data,error:sessionError}=await supabase.auth.getSession();
        if(sessionError)throw sessionError;
        const userId = data.session?.user?.id || null;
        if(!userId){
          lastCheckedUserId=null; lastIsAdmin=null; lastCheckedAt=0;
          if(alive&&request===revision)setRequired(false);
          return;
        }
        if(fromFocus && lastCheckedUserId===userId && lastIsAdmin===false && Date.now()-lastCheckedAt<FOCUS_COOLDOWN_MS){
          return;
        }
        if(fromFocus && lastCheckedUserId===userId && Date.now()-lastCheckedAt<30_000){
          return;
        }
        const s=await readStatus();
        lastCheckedUserId=userId;
        lastIsAdmin=s.is_admin;
        lastCheckedAt=Date.now();
        if(alive&&request===revision)setRequired(s.is_admin && s.required && !s.aal2);
      }catch{ /* Server rejects privileged access without a verified session. Preserve current challenge on network error. */ }
    };
    const schedule=(fromFocus=false)=>{if(timer)clearTimeout(timer);timer=setTimeout(()=>void check(fromFocus),0);};
    const onAuth=()=>schedule(false);
    const onFocus=()=>schedule(true);
    const {data:{subscription}}=supabase.auth.onAuthStateChange(onAuth);
    window.addEventListener('focus',onFocus);
    window.addEventListener('online',onAuth);
    schedule(false);
    return()=>{alive=false;revision++;if(timer)clearTimeout(timer);subscription.unsubscribe();window.removeEventListener('focus',onFocus);window.removeEventListener('online',onAuth);};
  },[]);
  const submit=async()=>{
    if(inFlight.current || !/^\d{6}$/.test(code))return;
    inFlight.current=true;setBusy(true);setError('');
    try {
      const factor=await verifiedFactor();
      if(!factor){setError('Autenticador indisponível. Recupere o acesso com o responsável pela plataforma.');return;}
      await verify(factor.id,code);
      setCode('');
      // Reload access scope so cached non-administrative data is not reused.
      window.location.reload();
    }catch{setCode('');setError('Código inválido ou verificação indisponível. Tente novamente.');}
    finally{inFlight.current=false;setBusy(false);}
  };
  if(!required)return <>{children}</>;
  return <main className="min-h-dvh flex items-center justify-center bg-slate-950 p-5 text-white">
    <form className="w-full max-w-sm space-y-4 rounded-xl border border-slate-700 bg-slate-900 p-6" onSubmit={e=>{e.preventDefault();void submit();}}>
      <h1 className="text-xl font-bold">Confirme seu acesso</h1>
      <p className="text-sm text-slate-300">Digite o código do aplicativo autenticador vinculado à sua conta.</p>
      <CodeField code={code} setCode={setCode}/>
      {error&&<p role="alert" className="text-sm text-red-300">{error}</p>}
      <button type="submit" disabled={busy||code.length!==6} className="w-full rounded-lg bg-blue-600 py-3 font-semibold disabled:opacity-50">Confirmar acesso</button>
      <button type="button" disabled={busy} onClick={()=>{void supabase.auth.signOut().then(result=>{if(result.error)setError('Não foi possível sair. Tente novamente.');});}} className="w-full rounded-lg border border-slate-700 py-3">Sair</button>
    </form>
  </main>;
}
