import React from 'react';

interface PageHeaderProps {
  icon: React.ReactNode;
  title: React.ReactNode;
  titleId?: string;
  subtitle?: string;
  actions?: React.ReactNode;
  actionsInline?: boolean;
  stackActionsUntilLg?: boolean;
  className?: string;
  iconClassName?: string;
}

export const HeaderIcon: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className = 'border-slate-700/70 bg-slate-900 shadow-black/30' }) => (
  <div aria-hidden="true" data-cf-icon-active="true" className={`page-header-icon cf-icon-header-in flex shrink-0 items-center justify-center rounded-full border shadow-lg ${className}`}>
    {children}
  </div>
);

export const PageHeader: React.FC<PageHeaderProps> = ({
  icon,
  title,
  titleId,
  subtitle,
  actions,
  actionsInline = false,
  stackActionsUntilLg = false,
  className = '',
  iconClassName = 'border-blue-500/30 bg-blue-600 text-white shadow-blue-950/30',
}) => (
  <header className={`grid w-full items-center gap-x-3 gap-y-4 border-b border-slate-800/70 pb-4 ${stackActionsUntilLg ? 'grid-cols-[3rem_minmax(0,1fr)] lg:grid-cols-[3rem_minmax(0,1fr)_auto]' : actionsInline ? 'grid-cols-[3rem_minmax(0,1fr)_auto]' : 'grid-cols-[3rem_minmax(0,1fr)] sm:grid-cols-[3rem_minmax(0,1fr)_auto]'} ${className}`}>
    <HeaderIcon className={iconClassName}>{icon}</HeaderIcon>
    <div className="min-w-0">
      <h1 id={titleId} className="page-header-title uppercase text-white">
        {title}
      </h1>
      {subtitle && <p className="page-header-subtitle text-slate-400">{subtitle}</p>}
    </div>
    {actions && <div className={stackActionsUntilLg ? 'col-span-2 w-full lg:col-span-1 lg:w-auto' : actionsInline ? 'w-auto' : 'col-span-2 w-full sm:col-span-1 sm:w-auto'}>{actions}</div>}
  </header>
);
