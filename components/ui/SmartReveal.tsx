import React, { useId, useState } from 'react';

/** Optional contextual explanation. Never conceal balances, errors or required decisions. */
export function SmartReveal({ title, children, level = 2, className = '', trailing }: {
  title: string; children: React.ReactNode; level?: 2 | 3 | 4; className?: string; trailing?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const Heading = level === 4 ? 'h4' : level === 3 ? 'h3' : 'h2';
  return (
    <div data-smart-reveal="" data-open={open}>
      <div className="flex items-center justify-between gap-2">
        <Heading className={`min-w-0 flex-1 ${className}`}>
          <button type="button" aria-expanded={open} aria-controls={id}
            onClick={() => setOpen(value => !value)}
            className="flex min-h-11 w-full items-center gap-2 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-400">
            <span>{title}</span>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="12" height="12" fill="currentColor"
              className={`shrink-0 transition-[color,transform,filter] duration-500 motion-reduce:transition-none motion-reduce:transform-none ${open ? 'rotate-90 scale-110 text-teal-300 drop-shadow-[0_0_5px_rgba(45,212,191,0.7)]' : 'text-slate-400'}`}>
              <path d="M12 1c0 7-4 11-11 11 7 0 11 4 11 11 0-7 4-11 11-11-7 0-11-4-11-11Z"/>
            </svg>
          </button>
        </Heading>
        {trailing}
      </div>
      <div id={id} aria-hidden={!open} inert={!open}
        className={`grid transition-[grid-template-rows,opacity] duration-[480ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none ${open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
        <div className="min-h-0 overflow-hidden">
          <div className={`pb-2 pt-1 text-xs leading-relaxed text-slate-400 transition-[transform,filter] duration-[450ms] motion-reduce:transition-none motion-reduce:transform-none motion-reduce:blur-none ${open ? 'translate-y-0 blur-none' : '-translate-y-2 blur-sm'}`}>{children}</div>
        </div>
      </div>
    </div>
  );
}
