import React from 'react';
import { Building, FileText, Lock, Mail, MapPin, Phone, CheckCircle2, AlertCircle, ArrowUpRight } from 'lucide-react';
import { SystemBackButton } from '../../../components/ui/SystemBackButton';
import { PageHeader } from '../../../components/ui/PageHeader';
import { AppIcon } from '../../../components/icons/AppIcons';
import { UserProfile } from '../../../types';

interface LegalProfileViewProps {
  activeUser: UserProfile | null;
  onBack: () => void;
  onOpenProfileSettings?: () => void;
}

const cleanValue = (value: unknown) => String(value || '').trim();

export const LegalProfileView: React.FC<LegalProfileViewProps> = ({ activeUser, onBack, onOpenProfileSettings }) => {
  if (!activeUser) return null;

  const fullAddress = [
    (activeUser as any).address,
    (activeUser as any).addressNumber,
    (activeUser as any).neighborhood,
    (activeUser as any).zipCode,
  ].map((value) => String(value || '').trim()).filter(Boolean).join(', ');

  const forumValue = [activeUser.city, activeUser.state].filter(Boolean).join(' - ');

  const fields = [
    {
      label: 'Nome jurídico / razão social',
      value: cleanValue(activeUser.fullName || activeUser.businessName || activeUser.name),
      icon: Building,
      required: true,
    },
    {
      label: 'CPF / CNPJ',
      value: cleanValue(activeUser.document),
      icon: Lock,
      required: true,
    },
    {
      label: 'Endereço do credor',
      value: fullAddress,
      icon: MapPin,
      required: true,
    },
    {
      label: 'Praça de pagamento / foro',
      value: forumValue,
      icon: FileText,
      required: true,
    },
    {
      label: 'Telefone / WhatsApp',
      value: cleanValue((activeUser as any).phone || (activeUser as any).whatsapp || (activeUser as any).contatoWhatsapp),
      icon: Phone,
      required: false,
    },
    {
      label: 'E-mail',
      value: cleanValue((activeUser as any).email || (activeUser as any).usuarioEmail),
      icon: Mail,
      required: false,
    },
  ];

  const filledCount = fields.filter((field) => Boolean(field.value)).length;
  const missingRequired = fields.filter((field) => field.required && !field.value);
  const isReady = missingRequired.length === 0;

  return (
    <div className="space-y-5 animate-in slide-in-from-right duration-300">
      <div className="space-y-3">
        <SystemBackButton onClick={onBack} />
        <PageHeader
          icon={<AppIcon name="legal" size={26} />}
          iconClassName="border-slate-700/70 bg-slate-900 shadow-black/30"
          title={<>Perfil <span className="text-blue-400">Jurídico</span></>}
          subtitle="Dados do credor usados nos documentos e termos"
          actions={
            onOpenProfileSettings ? (
              <button
                type="button"
                onClick={onOpenProfileSettings}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 hover:text-white transition-colors"
              >
                <span>Editar no Perfil</span>
                <ArrowUpRight size={14} />
              </button>
            ) : undefined
          }
        />
      </div>

      <div className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isReady
          ? 'border-emerald-500/30 bg-emerald-950/20'
          : 'border-amber-500/30 bg-amber-950/20'
      }`}>
        <div className="flex items-start gap-3">
          {isReady ? (
            <CheckCircle2 size={18} className="text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle size={18} className="text-amber-400 shrink-0 mt-0.5" />
          )}
          <div>
            <p className="text-sm font-semibold text-white">
              {isReady
                ? 'Cadastro pronto para emissão de documentos'
                : 'Complete os dados obrigatórios antes de emitir documentos'}
            </p>
            <p className="text-xs text-slate-300 mt-0.5">
              {isReady
                ? `${filledCount} de ${fields.length} campos preenchidos no perfil autenticado.`
                : `Pendentes: ${missingRequired.map((f) => f.label).join(', ')}.`}
            </p>
          </div>
        </div>
        <span className={`self-start sm:self-center shrink-0 rounded-lg px-2.5 py-1 text-xs font-semibold tabular-nums ${
          isReady ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
        }`}>
          {filledCount}/{fields.length}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-stretch">
        {fields.map(({ label, value, icon: Icon, required }) => {
          const isFilled = Boolean(value);
          return (
            <div key={label} className="flex h-full items-start gap-3.5 rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-300">
                <Icon size={16} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-medium text-slate-400">{label}</p>
                  <span className={`h-2 w-2 rounded-full shrink-0 ${
                    isFilled ? 'bg-emerald-500' : required ? 'bg-amber-400' : 'bg-slate-600'
                  }`} />
                </div>
                <p className={`mt-1 break-words text-sm font-semibold ${isFilled ? 'text-white' : 'text-slate-500'}`}>
                  {isFilled ? value : 'Não informado'}
                </p>
              </div>
            </div>
          );
        })}
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <p className="text-xs leading-relaxed text-slate-400">
          <strong className="text-slate-200">Origem dos dados:</strong> estas informações são carregadas do perfil autenticado na tabela <code className="text-slate-300">perfis</code>. Nome, CPF/CNPJ, endereço e foro devem estar preenchidos para validade dos instrumentos emitidos.
        </p>
      </div>
    </div>
  );
};
