
import React, { useState, useRef, useEffect, useMemo } from 'react';
import { Users, Phone, FileText, Search, ChevronDown, UserPlus, User, X } from 'lucide-react';
import { Client } from '../../types';
import { maskPhone, maskDocument, capitalizeName } from '../../utils/formatters';

interface LoanFormClientSectionProps {
  clients: Client[];
  formData: any;
  setFormData: any;
  handleClientSelect: (id: string) => void;
  handlePickContact: () => void;
}

export const LoanFormClientSection: React.FC<LoanFormClientSectionProps> = ({
  clients, formData, setFormData, handleClientSelect, handlePickContact
}) => {
  const [showSuggestions, setShowSuggestions] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setShowSuggestions(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const sortedClients = useMemo(
    () => [...clients].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
    [clients],
  );
  const searchTerm = (formData.debtorName || '').trim().toLowerCase();
  const filteredClients = useMemo(() => {
    if (!searchTerm || formData.clientId) return sortedClients;
    return sortedClients.filter(
      (c) =>
        c.name.toLowerCase().includes(searchTerm) ||
        (c.phone || '').replace(/\D/g, '').includes(searchTerm.replace(/\D/g, '')) && searchTerm.replace(/\D/g, '').length >= 3,
    );
  }, [sortedClients, searchTerm, formData.clientId]);

  const inputClass = "block w-full min-w-0 h-14 bg-slate-950/50 border border-slate-800/80 rounded-lg px-4 sm:px-5 pl-11 text-white text-sm leading-none outline-none focus:border-blue-500/50 focus:ring-4 focus:ring-blue-500/10 transition-all";
  const iconPosition = "absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none group-hover:text-blue-500 transition-colors";

  return (
    <div className="space-y-4 sm:space-y-6">
      <h3 className="text-[10px] font-black uppercase tracking-widest text-blue-500 flex items-center gap-2.5"><Users className="w-4 h-4" /> Devedor</h3>
      <div className="space-y-4">

        {/* Campo unificado: digitar nome novo ou selecionar cliente cadastrado */}
        <div className="relative group" ref={containerRef}>
          <User className={iconPosition} size={16} />
          <input
            ref={inputRef}
            required
            type="text"
            role="combobox"
            aria-expanded={showSuggestions}
            aria-autocomplete="list"
            value={formData.debtorName || ''}
            onChange={e => {
              const debtorName = e.target.value;
              setFormData((prev: any) => ({ ...prev, debtorName, clientId: '' }));
              setShowSuggestions(true);
            }}
            onFocus={() => setShowSuggestions(true)}
            onKeyDown={e => { if (e.key === 'Escape') setShowSuggestions(false); }}
            onBlur={e => {
              // Sair do nome fecha a sugestão: ela cobria telefone/CPF e o
              // toque caía nela, perdendo o digitado (reteste full 28/12).
              // Selecionar cliente usa onMouseDown+preventDefault, sem blur antes.
              setShowSuggestions(false);
              const raw = e.target.value;
              setFormData((prev: any) => ({ ...prev, debtorName: capitalizeName(raw) }));
            }}
            className={`${inputClass} ${formData.debtorName ? 'pr-20' : 'pr-12'}`}
            placeholder="Nome do cliente"
            autoComplete="off"
          />

          <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {formData.debtorName && (
              <button
                type="button"
                aria-label="Limpar cliente"
                onClick={() => {
                  setFormData((prev: any) => ({ ...prev, debtorName: '', clientId: '' }));
                  setShowSuggestions(true);
                  inputRef.current?.focus();
                }}
                className="flex h-8 w-8 items-center justify-center rounded-md text-slate-500 hover:bg-slate-800 hover:text-white transition-colors"
              >
                <X size={14} />
              </button>
            )}
            <button
              type="button"
              aria-label={showSuggestions ? 'Fechar lista de clientes' : 'Abrir lista de clientes'}
              onClick={() => setShowSuggestions((open) => !open)}
              className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-800 hover:text-blue-400 transition-colors"
            >
              <ChevronDown size={17} className={`transition-transform duration-150 ${showSuggestions ? 'rotate-180' : ''}`} />
            </button>
          </div>

          {showSuggestions && (
            <div className={filteredClients.length > 0
              ? "absolute z-[100] w-full mt-2 bg-slate-900 border border-slate-700/60 rounded-xl shadow-2xl max-h-60 overflow-y-auto custom-scrollbar backdrop-blur-xl"
              : "relative w-full mt-2 bg-slate-900 border border-slate-700/60 rounded-xl shadow-2xl"}>
              <div className="flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider px-4 py-2 border-b border-slate-800/60 bg-slate-900/95 sticky top-0">
                <span>
                  {filteredClients.length > 0
                    ? `Clientes cadastrados (${filteredClients.length})`
                    : 'Novo cliente'}
                </span>
                {formData.clientId && (
                  <span className="text-emerald-400 normal-case font-semibold">Selecionado</span>
                )}
              </div>
              {filteredClients.length > 0 ? (
                filteredClients.map(c => {
                  const selected = formData.clientId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={`w-full text-left px-4 py-3 hover:bg-blue-600/10 cursor-pointer text-sm border-b border-slate-800/50 last:border-0 transition-colors flex items-center justify-between group ${
                        selected ? 'bg-blue-600/15 text-blue-100' : 'text-slate-200'
                      }`}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        handleClientSelect(c.id);
                        setShowSuggestions(false);
                      }}
                    >
                      <div className="min-w-0">
                        <div className="font-bold truncate group-hover:text-blue-400 transition-colors">{capitalizeName(c.name)}</div>
                        <div className="text-xs text-slate-500 mt-0.5 truncate">
                          {c.phone ? maskPhone(c.phone) : ''} {c.document ? `• ${maskDocument(c.document)}` : ''}
                        </div>
                      </div>
                      <UserPlus className="w-4 h-4 shrink-0 text-slate-600 group-hover:text-blue-500 transition-colors" />
                    </button>
                  );
                })
              ) : (
                <button
                  type="button"
                  className="w-full px-4 py-3 text-left text-xs text-slate-400 hover:bg-blue-600/10"
                  onMouseDown={(e) => { e.preventDefault(); setShowSuggestions(false); }}
                >
                  Nenhum cliente encontrado. Toque aqui para cadastrar <strong className="text-white">{capitalizeName(formData.debtorName || '')}</strong> como novo devedor e preencher telefone/CPF.
                </button>
              )}
            </div>
          )}
        </div>
        <p className="px-1 text-[11px] leading-snug text-slate-500">Digite para buscar um cliente cadastrado ou escreva o nome de um cliente novo.</p>
        <div className="grid grid-cols-[minmax(0,1fr)_56px] gap-2">
          <div className="relative group">
            <Phone className={iconPosition} size={16} />
            <input required type="tel" value={formData.debtorPhone || ''} onChange={e => { const debtorPhone = maskPhone(e.target.value); setFormData((prev: any) => ({ ...prev, debtorPhone })); }} className={inputClass} placeholder="WhatsApp" />
          </div>
          <button type="button" aria-label="Importar WhatsApp da agenda" title="Importar WhatsApp da agenda" onClick={handlePickContact} className="h-14 w-14 bg-slate-950/50 border border-slate-800/80 rounded-lg text-slate-400 hover:text-emerald-500 hover:bg-emerald-500/10 transition-all flex items-center justify-center"><Search className="w-5 h-5" /></button>
        </div>
        <div className="relative group">
          <FileText className={iconPosition} size={16} />
          <input type="text" value={formData.debtorDocument || ''} onChange={e => { const debtorDocument = maskDocument(e.target.value); setFormData((prev: any) => ({ ...prev, debtorDocument })); }} className={inputClass} placeholder="CPF/CNPJ" />
        </div>
      </div>
    </div>
  );
};
