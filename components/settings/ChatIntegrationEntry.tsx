import React from 'react';
import { useNavigate } from 'react-router-dom';
import { MessageSquare } from 'lucide-react';
import { CHAT_INTEGRATION_ENABLED } from '../../src/constants/featureFlags';

/** Porta de entrada para conectar o CapitalFlow ao Claude e ao ChatGPT. */
export const ChatIntegrationEntry: React.FC = () => {
  const navigate = useNavigate();
  if (!CHAT_INTEGRATION_ENABLED) return null;
  return (
    <div aria-labelledby="chat-integration-heading" className="px-3.5 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          <MessageSquare size={16} strokeWidth={1.75} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
          <div className="min-w-0">
            <h4 id="chat-integration-heading" className="text-sm font-medium text-slate-100">Claude e ChatGPT</h4>
            <p className="mt-0.5 text-xs text-slate-400">Consulte e lance movimentações por chat com links revogáveis</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('/carteira/integracoes')}
          className="inline-flex h-8 shrink-0 items-center rounded-lg border border-slate-700 bg-slate-900 px-3 text-xs font-medium text-slate-100 transition-colors hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
        >
          Conectar
        </button>
      </div>
    </div>
  );
};
