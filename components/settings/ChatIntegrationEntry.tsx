import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AppIcon } from '../icons/AppIcons';
import { CHAT_INTEGRATION_ENABLED } from '../../src/constants/featureFlags';

/** Porta de entrada para conectar o CapitalFlow ao Claude e ao ChatGPT (tela da Carteira). */
export const ChatIntegrationEntry: React.FC = () => {
  const navigate = useNavigate();
  if (!CHAT_INTEGRATION_ENABLED) return null;
  return (
    <section aria-labelledby="chat-integration-heading" className="rounded-lg border border-slate-700/70 bg-slate-950/30 p-3 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3">
          <AppIcon name="ai" size={22} className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <h3 id="chat-integration-heading" className="text-sm font-semibold text-slate-100">Claude e ChatGPT</h3>
            <p className="mt-1 text-xs text-slate-400">Lance gastos e consulte a Carteira conversando, com links que você pode revogar.</p>
          </div>
        </div>
        <button type="button" onClick={() => navigate('/carteira/integracoes')}
          className="min-h-11 shrink-0 rounded-lg border border-slate-600 px-4 text-sm font-semibold text-white transition-colors hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-blue-400">
          Conectar
        </button>
      </div>
    </section>
  );
};
