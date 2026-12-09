import React from 'react';
import { TrendingUp } from 'lucide-react';
import { PageHeader } from '../../../../components/ui/PageHeader';
import { AppIcon } from '../../../../components/icons/AppIcons';

export const ExtratoHeader = ({ onOpenAi }: { onOpenAi: () => void }) => (
  <PageHeader
    icon={<AppIcon name="statement" size={26} />}
    iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30"
    title={
      <>
        DRE <span className="text-blue-400">Financeiro</span>
      </>
    }
    subtitle="Resultado real das operações no período"
    actions={
      <button
        type="button"
        onClick={onOpenAi}
        className="cf-motion-press inline-flex min-h-10 items-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500"
      >
        <TrendingUp size={15} />
        <span>Analisar período com IA</span>
      </button>
    }
  />
);
