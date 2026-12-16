import React from 'react';
import { BadgePercent, HandCoins, ShieldCheck } from 'lucide-react';
import { Modal, modalPrimaryActionClass } from './ui/Modal';

const ANNOUNCEMENT_ID = '2026-12-16-negociacao-e-resiliencia';

interface ReleaseAnnouncementProps {
  profileId: string | null;
}

export const ReleaseAnnouncement: React.FC<ReleaseAnnouncementProps> = ({ profileId }) => {
  const [open, setOpen] = React.useState(false);

  React.useEffect(() => {
    if (!profileId) {
      setOpen(false);
      return;
    }
    try {
      setOpen(localStorage.getItem(`cf_release_seen:${profileId}:${ANNOUNCEMENT_ID}`) !== '1');
    } catch {
      setOpen(true);
    }
  }, [profileId]);

  const dismiss = () => {
    if (profileId) {
      try {
        localStorage.setItem(`cf_release_seen:${profileId}:${ANNOUNCEMENT_ID}`, '1');
      } catch {
        // O aviso continua descartável mesmo quando o armazenamento está indisponível.
      }
    }
    setOpen(false);
  };

  if (!open) return null;

  return (
    <Modal
      onClose={dismiss}
      title="Novidades do CapitalFlow"
      subtitle="Alguns fluxos foram reorganizados para deixar as ações mais claras."
      icon={<ShieldCheck size={21} />}
      size="md"
      variant="wallet"
      footerMode="custom"
      footer={<button type="button" onClick={dismiss} className={modalPrimaryActionClass}>Entendi</button>}
    >
      <div className="space-y-3">
        <div className="flex items-start gap-3 rounded-xl border border-indigo-500/25 bg-indigo-500/[0.08] p-3">
          <HandCoins className="mt-0.5 shrink-0 text-indigo-300" size={19} />
          <p className="text-sm leading-relaxed text-slate-200"><strong>Negociação:</strong> renegociação, prazo extra, condição de recebimento e recebimento só do capital agora ficam no botão <strong>Renegociar</strong>.</p>
        </div>
        <div className="flex items-start gap-3 rounded-xl border border-amber-500/25 bg-amber-500/[0.08] p-3">
          <BadgePercent className="mt-0.5 shrink-0 text-amber-300" size={19} />
          <p className="text-sm leading-relaxed text-slate-200"><strong>Condição:</strong> ela continua com as mesmas regras, mas é aberta dentro de Negociação para não deixar botões soltos em cada parcela.</p>
        </div>
        <p className="text-xs leading-relaxed text-slate-400">Se a conexão com o servidor falhar, a sessão local e os módulos confirmados são preservados; basta tentar novamente quando a rede voltar.</p>
      </div>
    </Modal>
  );
};
