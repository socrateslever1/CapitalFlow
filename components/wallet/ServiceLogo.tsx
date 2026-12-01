import React from 'react';
import { Building2, UserRound } from 'lucide-react';
import { BankLogo } from './BankLogo';
import { findService, type ServiceLogoKind } from '../../utils/serviceLogoRegistry';
import { findBankBrand } from '../../utils/bankLogoRegistry';

const sizes = { sm: 'h-8 w-8', md: 'h-9 w-9', lg: 'h-11 w-11' } as const;

export const ServiceLogo: React.FC<{ service: ServiceLogoKind; size?: keyof typeof sizes; className?: string }> = ({ service, size = 'md', className = '' }) => {
  const frame = `relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl shadow-sm ring-1 ring-black/5 ${sizes[size]} ${className}`;
  if (service.kind === 'monogram') {
    return <span role="img" aria-label={`Ícone de ${service.title}`} className={frame} style={{ backgroundColor: service.bg }}>
      <span className="text-[11px] font-black leading-none text-white">{service.text}</span>
    </span>;
  }
  if (service.kind === 'microsoft') {
    return <span role="img" aria-label="Ícone de Microsoft" className={`${frame} bg-white`}>
      <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true">
        <rect x="2" y="2" width="9.4" height="9.4" fill="#F25022" /><rect x="12.6" y="2" width="9.4" height="9.4" fill="#7FBA00" />
        <rect x="2" y="12.6" width="9.4" height="9.4" fill="#00A4EF" /><rect x="12.6" y="12.6" width="9.4" height="9.4" fill="#FFB900" />
      </svg>
    </span>;
  }
  return <span role="img" aria-label={`Ícone de ${service.title}`} className={`${frame} bg-white`}>
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden="true"><path d={service.path} fill={service.hex} /></svg>
  </span>;
};

/** Credor ou despesa: logo do banco, depois ícone do serviço (Netflix, Microsoft…), por fim o ícone genérico de pessoa/empresa. */
export const CreditorLogo: React.FC<{ name?: string | null; description?: string | null; type?: 'PERSON' | 'COMPANY'; size?: keyof typeof sizes }> = ({ name, description, type = 'COMPANY', size = 'md' }) => {
  if (findBankBrand(name) || findBankBrand(description)) return <BankLogo name={name} alternateName={description} size={size === 'lg' ? 'md' : 'sm'} />;
  const service = type === 'COMPANY' ? findService(name, description) : null;
  if (service) return <ServiceLogo service={service} size={size} />;
  return <span className={`flex shrink-0 items-center justify-center rounded-xl border border-slate-700/60 bg-slate-800 text-slate-300 ${sizes[size]}`} aria-hidden="true">
    {type === 'COMPANY' ? <Building2 size={18} /> : <UserRound size={18} />}
  </span>;
};
