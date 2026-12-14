import React from 'react';
import { Check, Copy, LockKeyhole, Sparkles } from 'lucide-react';

const actionClass = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 disabled:opacity-50';

export type GeminiConnectionSectionProps = {
  /** Ligado só depois da correção do cadastro OAuth (DCR/https) validada no Gemini real. */
  enabled: boolean;
  /** Endereço específico do Gemini (URL do servidor), sem chave embutida. */
  address: string;
  /** Instruções para colar no Gemini depois de conectado, sem segredo. */
  instructions: string;
  copied: string;
  manualCopy: string;
  onCopy: (key: string, text: string) => void;
};

/**
 * "Conector do Gemini" em Conexões com IA, como outra opção ao lado do prompt de GPT/Claude/Muse: caminho próprio, explicado na
 * tela. O endereço não leva chave (a conta é ligada no consentimento) e as
 * instruções pós-conexão também não. Antes da ativação, mostra o estado
 * "ativação em andamento" sem prometer conexão.
 */
export const GeminiConnectionSection: React.FC<GeminiConnectionSectionProps> = ({ enabled, address, instructions, copied, manualCopy, onCopy }) => (
  <section aria-label="Conector do Gemini" data-gemini-connection className="min-w-0 rounded-xl border border-slate-800 bg-slate-900 px-3 py-4 sm:px-4">
    <h3 className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
      <Sparkles size={18} className="shrink-0 text-blue-400" aria-hidden="true" />Conector do Gemini
      {!enabled && <span className="rounded-md bg-amber-500/10 px-2 py-1 text-xs font-medium text-amber-200">Ativação em andamento</span>}
    </h3>
    {!enabled ? (
      <div className="mt-2 space-y-2 text-xs leading-relaxed text-slate-300">
        <p>O Gemini conecta por um caminho próprio, sem colar chave em conversa. O servidor novo já está no ar e o cadastro está em correção final; por enquanto, ainda não dá para conectar. Quando fechar, esta seção libera o passo a passo completo.</p>
        <p>O passo a passo vai ser: criar uma conexão aqui e guardar o link pessoal, abrir gemini.google.com/customize/connectors no navegador, tocar em + Personalizado, colar a URL do servidor e aprovar o consentimento com o link guardado.</p>
        <p className="text-slate-400">O cadastro é só pela web e a opção pode não aparecer conforme a conta, a região ou o idioma.</p>
      </div>
    ) : (
      <div className="mt-2 space-y-3 text-xs leading-relaxed text-slate-300">
        <ol className="list-decimal space-y-1.5 pl-5">
          <li>Antes de sair daqui: crie uma conexão acima e guarde o link pessoal que aparece — ele só é mostrado uma vez e é ele que você vai colar no consentimento. Se já guardou o prompt completo de outra conexão, serve também: o consentimento aceita a URL inteira.</li>
          <li>No navegador, abra <span className="font-semibold text-slate-100">gemini.google.com/customize/connectors</span> (cadastro só pela web; a opção pode não aparecer conforme a conta, a região ou o idioma).</li>
          <li>Toque em <span className="font-semibold text-slate-100">+ Personalizado</span>.</li>
          <li>No diálogo de conectar a um servidor que o Gemini abre, cole a URL do servidor abaixo e toque em <span className="font-semibold text-slate-100">Avançar</span>. A URL não contém chave nenhuma.</li>
          <li>Aprove o consentimento no CapitalFlow: cole o link pessoal que você guardou no primeiro passo e escolha as permissões.</li>
          <li>Depois de conectado, cole as instruções do Gemini na conversa para ele saber as regras.</li>
        </ol>
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <code className="min-w-0 flex-1 select-all break-all text-xs text-slate-300">{address}</code>
          <button type="button" onClick={() => onCopy('gemini-address', address)} className={`${actionClass} shrink-0 bg-blue-600 text-white hover:bg-blue-500`}>
            {copied === 'gemini-address' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied === 'gemini-address' ? 'URL copiada' : 'Copiar URL do servidor'}
          </button>
        </div>
        <button type="button" onClick={() => onCopy('gemini-instructions', instructions)} className={`${actionClass} w-full border border-slate-600 text-slate-100 hover:bg-slate-800`}>
          {copied === 'gemini-instructions' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{copied === 'gemini-instructions' ? 'Instruções copiadas' : 'Copiar instruções para o Gemini'}
        </button>
        {manualCopy === 'gemini-instructions' && (
          <label className="block text-xs text-slate-300">Cópia automática indisponível. Selecione e copie:
            <textarea readOnly autoComplete="off" spellCheck={false} className="mt-2 min-h-40 w-full select-all rounded-lg border border-slate-700 bg-slate-950 p-3 text-xs text-slate-200" value={instructions} onFocus={event => event.currentTarget.select()} />
          </label>
        )}
        <p className="flex items-start gap-2 text-slate-400"><LockKeyhole size={15} className="mt-0.5 shrink-0" aria-hidden="true" /><span>A URL do servidor e as instruções não contêm chave. O link pessoal, esse sim, trate como senha: ele só vai na página de consentimento.</span></p>
      </div>
    )}
  </section>
);
