import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import { useFinancialPrivacy } from '../../contexts/FinancialPrivacyContext';
import { FieldError, scrollFieldIntoView, useFieldErrorId } from '../forms/FieldError';

export interface SelectOptionItem {
  value: string;
  label: string;
  subtitle?: string;
  rightValue?: string;
  rightTone?: 'emerald' | 'slate' | 'rose';
  group?: string;
  disabled?: boolean;
  icon?: React.ReactNode;
}

interface SelectOptionListProps {
  ariaLabel: string;
  value: string;
  options: SelectOptionItem[];
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  clearable?: boolean;
  emptyHint?: string;
  triggerIcon?: React.ReactNode;
  /** Mantém a validação nativa do formulário (campo obrigatório) sem usar <select>. */
  required?: boolean;
  name?: string;
  /**
   * Erro de validação do campo (ex.: salvar sem conta/cartão): borda
   * vermelha no gatilho, mensagem abaixo e rolagem até o campo — o
   * mesmo padrão em todas as folhas, nunca silêncio (25/12/2026).
   */
  error?: string;
}

/**
 * Seletor padronizado do CapitalFlow para substituir <select> nativo no mobile/APK
 * sem criar rolagem aninhada presa dentro de modais.
 */
export const SelectOptionList: React.FC<SelectOptionListProps> = ({
  ariaLabel,
  value,
  options,
  onChange,
  placeholder = 'Selecione',
  disabled = false,
  clearable = false,
  emptyHint,
  triggerIcon,
  required = false,
  name,
  error,
}) => {
  const errorId = useFieldErrorId() + '-select-error';
  const [open, setOpen] = useState(false);
  const privacyHidden = useFinancialPrivacy();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const selectedOption = options.find((item) => item.value === value);
  const displayRightValue = (rightValue: string) => privacyHidden && /R\$/.test(rightValue) ? 'R$ ••••' : rightValue;
  const rightValueTone = (option: SelectOptionItem) => privacyHidden || option.rightTone === 'slate' ? 'text-slate-300' : option.rightTone === 'rose' ? 'text-rose-300' : 'text-emerald-300';

  // Erro novo: traz o campo faltante para a vista dentro da folha.
  useEffect(() => {
    if (error) scrollFieldIntoView(rootRef.current);
  }, [error]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  return (
    <div ref={rootRef} className="min-w-0 w-full space-y-1.5" onKeyDown={(event) => {
      if (open && event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }}>
      <div className="relative flex items-center gap-1.5">
        {(required || name) && (
          <input
            tabIndex={-1}
            aria-hidden="true"
            name={name}
            required={required}
            disabled={disabled}
            autoComplete="off"
            value={value}
            onChange={() => {}}
            onFocus={() => triggerRef.current?.focus()}
            className="pointer-events-none absolute bottom-0 left-4 h-px w-px opacity-0"
          />
        )}
        <button
          ref={triggerRef}
          type="button"
          disabled={disabled}
          aria-expanded={open}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          aria-label={`${ariaLabel}: ${selectedOption?.label || placeholder}`}
          data-dirty-key={`select:${ariaLabel}`}
          data-dirty-value={value}
          onClick={() => setOpen((current) => !current)}
          className={`flex min-h-12 w-full min-w-0 items-center justify-between gap-2 rounded-lg border bg-slate-950 px-3 py-2 text-left text-sm font-semibold text-slate-100 transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50 ${error ? 'border-rose-500 ring-1 ring-rose-500/50' : 'border-slate-700 hover:border-slate-600'}`}
        >
          <span className="flex min-w-0 items-center gap-2">
            {selectedOption?.icon ?? triggerIcon}
            <span className="min-w-0">
              <span className="block break-words">{selectedOption?.label || placeholder}</span>
              {/* Nome em cima, valor embaixo (27/12/2026): o valor não fica
                  mais ao lado do nome disputando a largura do botão. */}
              {(selectedOption?.subtitle || selectedOption?.rightValue) && (
                <span className="block text-[11px] font-medium text-slate-400">
                  {selectedOption.subtitle}
                  {selectedOption.subtitle && selectedOption.rightValue ? ' · ' : ''}
                  {selectedOption.rightValue && (
                    <span className={`font-semibold tabular-nums ${rightValueTone(selectedOption)}`}>
                      {displayRightValue(selectedOption.rightValue)}
                    </span>
                  )}
                </span>
              )}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-2">
            <ChevronDown
              size={16}
              className={`text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        {clearable && value && (
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onChange('');
              setOpen(false);
            }}
            className="inline-flex min-h-12 shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-950 px-2.5 text-xs font-semibold text-blue-300 hover:bg-blue-500/10 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50"
          >
            <RotateCcw size={13} /> Limpar
          </button>
        )}
      </div>

      {!value && emptyHint && !error && (
        <p className="text-[11px] text-slate-400">{emptyHint}</p>
      )}
      <FieldError id={errorId} message={error}/>

      {open && (
        <div
          role="radiogroup"
          aria-label={ariaLabel}
          className="grid gap-1.5 rounded-xl border border-slate-700 bg-slate-900 p-2"
        >
          {options.map((option, index) => {
            const selected = option.value === value;
            return (
              <React.Fragment key={option.value}>
                {option.group && option.group !== options[index - 1]?.group && <div className="px-2 pt-2 pb-1 text-[11px] font-semibold text-slate-400">{option.group}</div>}
              <button
                type="button"
                role="radio"
                aria-checked={selected}
                data-dirty-ignore
                disabled={disabled || option.disabled}
                onClick={() => {
                  onChange(option.value);
                  setOpen(false);
                }}
                className={`flex min-h-11 w-full items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50 ${
                  selected
                    ? 'border-blue-500/70 bg-blue-500/15 text-white'
                    : 'border-slate-800 bg-slate-950 text-slate-200 hover:border-slate-600'
                }`}
              >
                {option.icon && <span className="shrink-0">{option.icon}</span>}
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-xs font-semibold">{option.label}</span>
                  {(option.subtitle || option.rightValue) && (
                    <span className="block text-[11px] text-slate-400">
                      {option.subtitle}
                      {option.subtitle && option.rightValue ? ' · ' : ''}
                      {option.rightValue && (
                        <span className={`font-semibold tabular-nums ${rightValueTone(option)}`}>
                          {displayRightValue(option.rightValue)}
                        </span>
                      )}
                    </span>
                  )}
                </span>
                {selected && <Check size={15} className="shrink-0 text-blue-300" />}
              </button>
              </React.Fragment>
            );
          })}
        </div>
      )}
    </div>
  );
};
