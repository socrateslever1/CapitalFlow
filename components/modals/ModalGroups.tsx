
import React from 'react';
import { useContactPicker } from '../../features/clients/useContactPicker';
import { walletRepository } from '../../features/wallet/services/walletRepository';
import type { PersonalWalletAccount } from '../../services/personalWallet.service';
import { useModal } from '../../contexts/ModalContext';
import { Modal, modalPrimaryActionClass } from '../ui/Modal';
import { PaymentManagerModal } from './PaymentManagerModal';
import { CalculatorModal } from './CalculatorModal';
import { FlowModal } from './FlowModal';
import { ReceiptModal } from './ReceiptModal';
import { MessageHubModal } from './MessageHubModal';
import { AIAssistantModal } from './AIAssistantModal';
import { NoteWrapper } from './ModalWrappers';
import { Copy, KeyRound, User, Camera, ShieldCheck, MapPin, Mail, Hash, Loader2, CalendarX, Sparkles, ContactRound } from 'lucide-react';
import { maskPhone, maskDocument, capitalizeName } from '../../utils/formatters';
import { resolveProfitBalance } from '../../utils/profitBalance';
import { findBankBrand, resolveBankLogo } from '../../utils/bankLogoRegistry';
import { BankLogo } from '../wallet/BankLogo';
import { SelectOptionList } from '../ui/SelectOptionList';
import { SourceOptionLogo, WalletOptionGlyph, walletOriginOptions } from '../wallet/WalletAccountLogo';

export const ClientModals = () => {
    const { activeModal, closeModal, ui, clientCtrl, activeUser } = useModal();
    const { clientForm, editingClient } = ui;
    const {pickContact,isPicking,contactError}=useContactPicker(
      [activeUser?.id,activeUser?.supervisor_id,activeModal?.type,editingClient?.id,ui.clientDraftAccessCode].join(':'),
      contact=>ui.setClientForm((prev: typeof clientForm)=>({...prev,name:prev.name||(!editingClient?contact.name:''),phone:contact.phone})),
    );

    if (activeModal?.type !== 'CLIENT_FORM') return null;

    // Recupera códigos (Edição ou Rascunho gerado pelo controller)
    const accessCode = editingClient?.access_code || ui.clientDraftAccessCode;
    const clientNumber = editingClient?.client_number || ui.clientDraftNumber;

    return (
       <Modal onClose={closeModal} title={editingClient ? 'Editar Cadastro' : 'Novo Cadastro'} busy={ui.isSaving} size="lg" icon={<User size={22} />} footer={<button
                onClick={clientCtrl.handleSaveClient}
                disabled={ui.isSaving}
                className={modalPrimaryActionClass}
               >
                   {ui.isSaving ? <Loader2 className="animate-spin" size={16}/> : <ShieldCheck size={16}/>}
                   {ui.isSaving ? 'Processando...' : 'Finalizar Cadastro'}
               </button>}>
           <div className="space-y-6 pb-4">
               {/* Header Section: Avatar + Credentials */}
               <div className="flex flex-col sm:flex-row items-center gap-6 bg-slate-950/40 p-5 rounded-lg border border-slate-800/50">
                    <div className="flex flex-col items-center gap-2 shrink-0">
                        <div className="relative w-20 h-20 rounded-lg bg-slate-900 border border-slate-800 flex items-center justify-center overflow-hidden cursor-pointer group" onClick={() => editingClient && ui.clientAvatarInputRef.current?.click()}>
                            {clientForm.fotoUrl ? <img src={clientForm.fotoUrl} alt="Avatar" className="w-full h-full object-cover" /> : <User size={32} className="text-slate-600" />}
                            {editingClient && <div className="absolute inset-0 bg-blue-600/20 backdrop-blur-sm flex items-center justify-center opacity-0 group-hover:opacity-100 transition-all"><Camera className="text-white" size={18} /></div>}
                        </div>
                        {editingClient && <span className="text-[8px] text-slate-500 font-black uppercase tracking-widest">Alterar Foto</span>}
                        {!editingClient && <span className="text-[8px] text-slate-500 font-black uppercase tracking-widest">Foto via Edição</span>}
                    </div>

                    <div className="flex-1 w-full space-y-3">
                        <div className="flex justify-between items-center bg-slate-900/50 px-4 py-2.5 rounded-lg border border-slate-800/30">
                            <span className="text-[9px] uppercase text-slate-500 font-black tracking-widest">Acesso</span>
                            <span className="text-sm font-black text-white tracking-widest font-mono">{accessCode || '----'}</span>
                        </div>
                        <div className="flex justify-between items-center bg-slate-900/50 px-4 py-2.5 rounded-lg border border-slate-800/30">
                            <span className="text-[9px] uppercase text-slate-500 font-black tracking-widest">Nº Cliente</span>
                            <span className="text-sm font-black text-blue-500 font-mono">{clientNumber || '----'}</span>
                        </div>
                        {editingClient?.createdAt && (
                           <div className="flex justify-between items-center bg-slate-900/50 px-4 py-2.5 rounded-lg border border-slate-800/30">
                               <span className="text-[9px] uppercase text-slate-500 font-black tracking-widest">Cadastro</span>
                               <span className="text-[10px] font-black text-slate-400 font-mono">{new Date(editingClient.createdAt).toLocaleDateString('pt-BR')}</span>
                           </div>
                        )}
                    </div>
               </div>

               <input type="file" ref={ui.clientAvatarInputRef} className="hidden" accept="image/*" onChange={clientCtrl.handleAvatarUpload}/>

               <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-5">
                    <div className="sm:col-span-2">
                        <label className="text-[10px] uppercase text-slate-500 font-black ml-2 mb-1.5 block tracking-wider">Nome Completo</label>
                        <input
                            type="text"
                            className="w-full bg-slate-950/50 p-3.5 rounded-lg border border-slate-800/80 text-white outline-none text-sm focus:border-blue-500/50 focus:bg-slate-900 transition-all placeholder:text-slate-700"
                            value={clientForm.name || ''}
                            onChange={e => ui.setClientForm({...clientForm, name: e.target.value})}
                            onBlur={e => ui.setClientForm({...clientForm, name: capitalizeName(e.target.value)})}
                            placeholder="Nome do cliente"
                        />
                    </div>

                    <div>
                        <label className="text-[10px] uppercase text-slate-500 font-black ml-2 mb-1.5 block tracking-wider">WhatsApp</label>
                        <div className="flex gap-2">
                            <input type="tel" className="w-full bg-slate-950/50 p-3.5 rounded-lg border border-slate-800/80 text-white outline-none text-sm focus:border-blue-500/50 focus:bg-slate-900 transition-all placeholder:text-slate-700" value={clientForm.phone || ''} onChange={e => ui.setClientForm({...clientForm, phone: maskPhone(e.target.value)})} placeholder="(00) 00000-0000"/>
                            <button type="button" aria-label="Selecionar telefone da agenda" title="Selecionar telefone da agenda" disabled={isPicking} onClick={pickContact} className="min-h-11 min-w-11 flex shrink-0 items-center justify-center bg-slate-950/50 border border-slate-800 rounded-lg text-blue-400 hover:bg-blue-600/10 focus-visible:outline-2 focus-visible:outline-blue-400 disabled:opacity-50"><ContactRound size={20}/></button>
                        </div>
                        {contactError && <p role="alert" className="mt-1 text-xs text-rose-300">{contactError}</p>}
                    </div>

                    <div>
                        <label className="text-[10px] uppercase text-slate-500 font-black ml-2 mb-1.5 block tracking-wider">CPF / CNPJ</label>
                        <input type="text" className="w-full bg-slate-950/50 p-3.5 rounded-lg border border-slate-800/80 text-white outline-none text-sm focus:border-blue-500/50 focus:bg-slate-900 transition-all placeholder:text-slate-700" value={clientForm.document || ''} onChange={e => ui.setClientForm({...clientForm, document: maskDocument(e.target.value)})} placeholder="000.000.000-00"/>
                    </div>

                    <div className="sm:col-span-2">
                        <label className="text-[10px] uppercase text-slate-500 font-black ml-2 mb-1.5 block tracking-wider flex items-center gap-1.5"><Mail size={12} className="text-blue-500"/> E-mail</label>
                        <input type="email" className="w-full bg-slate-950/50 p-3.5 rounded-lg border border-slate-800/80 text-white outline-none text-sm focus:border-blue-500/50 focus:bg-slate-900 transition-all placeholder:text-slate-700" value={clientForm.email || ''} onChange={e => ui.setClientForm({...clientForm, email: e.target.value})} placeholder="email@exemplo.com"/>
                    </div>

                    <div className="sm:col-span-2">
                        <label className="text-[10px] uppercase text-slate-500 font-black ml-2 mb-1.5 block tracking-wider flex items-center gap-1.5"><MapPin size={12} className="text-blue-500"/> Endereço</label>
                        <div className="space-y-3">
                            <input type="text" className="w-full bg-slate-950/50 p-3.5 rounded-lg border border-slate-800/80 text-white outline-none text-sm focus:border-blue-500/50 focus:bg-slate-900 transition-all placeholder:text-slate-700" value={clientForm.address || ''} onChange={e => ui.setClientForm({...clientForm, address: e.target.value})} placeholder="Rua, nº, bairro"/>
                            <div className="grid grid-cols-3 gap-3">
                                <input type="text" className="col-span-2 bg-slate-950/50 p-3.5 rounded-lg border border-slate-800/80 text-white outline-none text-sm focus:border-blue-500/50 focus:bg-slate-900 transition-all placeholder:text-slate-700" value={clientForm.city || ''} onChange={e => ui.setClientForm({...clientForm, city: e.target.value})} placeholder="Cidade"/>
                                <input type="text" className="bg-slate-950/50 p-3.5 rounded-lg border border-slate-800/80 text-white outline-none text-sm text-center focus:border-blue-500/50 focus:bg-slate-900 transition-all placeholder:text-slate-700" value={clientForm.state || ''} onChange={e => ui.setClientForm({...clientForm, state: e.target.value.toUpperCase()})} maxLength={2} placeholder="UF"/>
                            </div>
                        </div>
                    </div>
               </div>

               <div className="space-y-2 rounded-lg border border-slate-800/70 bg-slate-950/30 p-2.5">
                   <div className="flex items-center gap-1.5 px-0.5">
                       <CalendarX size={13} className="text-blue-400" />
                       <label className="text-[9px] font-black tracking-wide text-slate-300">Receber em</label>
                   </div>
                   <div className="grid grid-cols-3 gap-1.5">
                       {[
                         { value: 'ALL_DAYS', label: 'Todos os dias', detail: 'Seg–Dom' },
                         { value: 'SKIP_SUNDAY', label: 'Seg. a sábado', detail: 'Domingo livre' },
                         { value: 'SKIP_WEEKEND', label: 'Seg. a sexta', detail: 'Fim de semana livre' },
                       ].map(({ value, label, detail }) => {
                         const selected = (clientForm.collectionDaysMode || 'ALL_DAYS') === value;
                         return (
                           <button
                             key={value}
                             type="button"
                             aria-pressed={selected}
                             onClick={() => ui.setClientForm({ ...clientForm, collectionDaysMode: value })}
                             className={`flex h-[52px] min-h-0 flex-col items-center justify-center rounded-md border px-1.5 text-center transition-all ${selected ? 'border-blue-400/60 bg-blue-500/15 text-white ring-1 ring-blue-400/10' : 'border-slate-800 bg-slate-950/50 text-slate-400 hover:border-slate-700 hover:bg-slate-900/60'}`}
                           >
                             <span className="text-[9px] font-black leading-tight">{label}</span>
                             <span className={`mt-0.5 text-[7px] font-bold leading-tight ${selected ? 'text-blue-200' : 'text-slate-600'}`}>{detail}</span>
                           </button>
                         );
                       })}
                   </div>
                   <p className="px-0.5 text-[8px] leading-tight text-slate-600">Padrão para novos contratos diários e semanais.</p>
               </div>

               <div className="space-y-2">
                   <label className="text-[10px] uppercase text-slate-500 font-black ml-2 block tracking-wider">Observações Internas</label>
                   <textarea placeholder="Notas sobre o perfil..." className="w-full bg-slate-950/50 p-4 rounded-lg border border-slate-800/80 text-white outline-none h-24 text-sm resize-none focus:border-blue-500/50 focus:bg-slate-900 transition-all placeholder:text-slate-700" value={clientForm.notes || ''} onChange={e => ui.setClientForm({...clientForm, notes: e.target.value})} />
               </div>


           </div>
       </Modal>
    );
};

export const FinanceModals = () => {
    const { activeModal, closeModal, ui, sourceCtrl, paymentCtrl, activeUser, sources, showToast } = useModal();
    const staffMembers = ui.staffMembers || [];
    const [financeBusy, setFinanceBusy] = React.useState(false);
    const [withdrawAccountId, setWithdrawAccountId] = React.useState('');
    const [withdrawWalletAccounts, setWithdrawWalletAccounts] = React.useState<PersonalWalletAccount[]>([]);
    const [withdrawWalletMaster, setWithdrawWalletMaster] = React.useState(false);
    const [withdrawWalletError, setWithdrawWalletError] = React.useState('');
    React.useEffect(() => {
        let active = true;
        setWithdrawAccountId('');
        setWithdrawWalletAccounts([]);
        setWithdrawWalletMaster(false);
        setWithdrawWalletError('');
        if (activeModal?.type !== 'WITHDRAW') return () => { active = false; };
        setWithdrawWalletMaster(true);
        void walletRepository.loadOverview().then(overview => {
            if (active) setWithdrawWalletAccounts(overview.accounts.filter(a => !a.archived_at));
        }).catch(() => {
            if (active) setWithdrawWalletError('Contas indisponíveis. O saque padrão continua disponível.');
        });
        return () => { active = false; };
    }, [activeModal?.type]);
    const financeLock = React.useRef(false);
    const runFinanceAction = async (action: () => Promise<void>) => {
        if (financeLock.current) return;
        financeLock.current = true;
        setFinanceBusy(true);
        try { await action(); }
        catch { showToast('Não foi possível concluir a operação. Confira o saldo antes de tentar novamente.', 'error'); }
        finally { financeLock.current = false; setFinanceBusy(false); }
    };

    return (
        <>
            {activeModal?.type === 'SOURCE_FORM' && (() => {
                const detectedBrand = findBankBrand(ui.sourceForm.name);
                const detectedLogo = resolveBankLogo(ui.sourceForm.name);
                return (
                <Modal onClose={closeModal} title="Configuração de Fundo" busy={ui.isSaving} footer={<button onClick={sourceCtrl.handleSaveSource} disabled={ui.isSaving} className={modalPrimaryActionClass}>{ui.isSaving ? 'Sincronizando...' : 'Salvar Fonte'}</button>}>
                    <div className="space-y-5">
                        <div>
                            <label className="text-[10px] uppercase text-slate-500 font-black ml-1 mb-2 block">Identificação</label>
                            <input
                                type="text"
                                placeholder="Ex: Nubank, Itaú, Banco Inter, Bradesco..."
                                className="w-full bg-slate-950 p-4 rounded-lg text-white outline-none border border-slate-800 focus:border-blue-500 transition-all"
                                value={ui.sourceForm.name || ''}
                                onChange={e => {
                                    const nextName = e.target.value;
                                    const autoBrand = findBankBrand(nextName);
                                    ui.setSourceForm({
                                        ...ui.sourceForm,
                                        name: nextName,
                                        ...(autoBrand ? { type: 'BANK' } : {}),
                                    });
                                }}
                            />
                        </div>

                        {detectedBrand && (
                            <div className="flex items-center gap-3 rounded-xl border border-blue-500/30 bg-blue-950/20 p-3">
                                <BankLogo name={detectedBrand.name} size="md" />
                                <div className="flex-1 min-w-0">
                                    <div className="flex items-center gap-1.5">
                                        <Sparkles size={13} className="text-blue-400" />
                                        <span className="text-xs font-bold text-white">Banco identificado: {detectedBrand.name}</span>
                                    </div>
                                    <p className="text-[11px] text-slate-400">O ícone oficial deste banco será aplicado automaticamente na fonte.</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => {
                                        ui.setSourceForm({
                                            ...ui.sourceForm,
                                            name: detectedBrand.name,
                                            type: 'BANK',
                                        });
                                    }}
                                    className="shrink-0 rounded-lg border border-blue-500/40 bg-blue-600/30 px-3 py-1.5 text-xs font-bold text-blue-200 transition hover:bg-blue-600/50"
                                >
                                    Usar {detectedBrand.name}
                                </button>
                            </div>
                        )}

                        <div className="grid grid-cols-2 gap-4">
                            <div>
                                <label className="text-[10px] uppercase text-slate-500 font-black ml-1 mb-2 block">Tipo</label>
                                <SelectOptionList ariaLabel="Tipo da fonte" value={ui.sourceForm.type || 'BANK'} onChange={value => ui.setSourceForm({...ui.sourceForm, type: value})}
                                    options={[
                                        { value: 'BANK', label: 'Banco / Digital', icon: <WalletOptionGlyph name="bank" /> },
                                        { value: 'CASH', label: 'Espécie', icon: <WalletOptionGlyph name="banknote" /> },
                                        { value: 'WALLET', label: 'Carteira', icon: <WalletOptionGlyph name="walletGreen" /> },
                                        { value: 'CARD', label: 'Cartão', icon: <WalletOptionGlyph name="wallet" /> },
                                    ]} />
                            </div>
                            <div>
                                <label className="text-[10px] uppercase text-slate-500 font-black ml-1 mb-2 block">Saldo Inicial</label>
                                <input type="text" inputMode="decimal" placeholder="R$ 0,00" className="w-full bg-slate-950 p-4 rounded-lg text-white outline-none border border-slate-800" value={ui.sourceForm.balance || ''} onChange={e => ui.setSourceForm({...ui.sourceForm, balance: e.target.value.replace(/[^0-9.,]/g, '')})} />
                            </div>
                        </div>

                        <div>
                            <label className="text-[10px] uppercase text-slate-500 font-black ml-1 mb-2 block">Ícone / Logo da Carteira</label>
                            <div className="flex items-center gap-3">
                                <BankLogo name={ui.sourceForm.name} customImage={ui.sourceForm.logo_url || undefined} size="md" />
                                <div className="flex-1">
                                    <input
                                        type="text"
                                        placeholder={detectedBrand ? `Ícone oficial do ${detectedBrand.name} ativo (ou informe URL HTTPS)` : "https://... (opcional)"}
                                        className="w-full bg-slate-950 p-3.5 rounded-lg text-white outline-none border border-slate-800 focus:border-blue-500 transition-all text-xs"
                                        value={ui.sourceForm.logo_url || ''}
                                        onChange={e => ui.setSourceForm({...ui.sourceForm, logo_url: e.target.value})}
                                    />
                                </div>
                            </div>
                        </div>

                        {/* NOVO: DESIGNAR CARTEIRA A OPERADOR (EXCLUSIVIDADE) */}
                        {activeUser?.accessLevel === 'ADMIN' && staffMembers.length > 0 && (
                            <div className="bg-indigo-950/20 border border-indigo-500/20 p-5 rounded-lg space-y-3">
                                <div className="flex items-center gap-2 text-indigo-400">
                                    <ShieldCheck size={18}/>
                                    <span className="text-[10px] font-black uppercase tracking-widest">Acesso Privado</span>
                                </div>
                                <p className="text-[10px] text-slate-400 leading-tight">Ao selecionar um colaborador, esta carteira só poderá ser usada por ele e pelo administrador.</p>
                                <SelectOptionList ariaLabel="Acesso à carteira"
                                    value={ui.sourceForm.operador_permitido_id || ''}
                                    placeholder="Carteira Pública (Todos)"
                                    clearable
                                    triggerIcon={<WalletOptionGlyph name="clients" />}
                                    onChange={value => ui.setSourceForm({...ui.sourceForm, operador_permitido_id: value || null})}
                                    options={staffMembers.map((s: any) => ({ value: s.id, label: s.name, subtitle: 'Acesso exclusivo', icon: <WalletOptionGlyph name="profile" /> }))} />
                            </div>
                        )}


                    </div>
                </Modal>
                );
            })()}

            {activeModal?.type === 'ADD_FUNDS' && (
                <Modal onClose={closeModal} title={`Aporte: ${activeModal.payload.name}`} busy={financeBusy} footer={<button onClick={() => runFinanceAction(sourceCtrl.handleAddFunds)} disabled={financeBusy} className={modalPrimaryActionClass}>Confirmar Aporte</button>}>
                    <div className="space-y-4">
                        <input type="text" inputMode="decimal" placeholder="Valor (R$)" className="w-full bg-slate-950 p-4 rounded-full text-white text-xl font-bold outline-none border border-slate-800" value={ui.addFundsValue || ''} onChange={e => ui.setAddFundsValue(e.target.value.replace(/[^0-9.,]/g, ''))} autoFocus />

                    </div>
                </Modal>
            )}

            {activeModal?.type === 'PAYMENT' && ui.paymentModal && (
                <PaymentManagerModal data={ui.paymentModal} onClose={closeModal} isProcessing={ui.isProcessingPayment} paymentType={ui.paymentType} setPaymentType={ui.setPaymentType} avAmount={ui.avAmount} setAvAmount={ui.setAvAmount} onConfirm={paymentCtrl.handlePayment} onOpenMessage={(l: any) => { ui.setMessageModalLoan(l); ui.openModal('MESSAGE_HUB'); }} />
            )}

            {activeModal?.type === 'WITHDRAW' && (
                <Modal onClose={closeModal} title="Resgatar Lucros" busy={financeBusy} footer={<button
                            onClick={() => runFinanceAction(() => sourceCtrl.handleWithdrawProfit(withdrawAccountId || null))} disabled={financeBusy}
                            className={modalPrimaryActionClass}
                        >
                            Confirmar Resgate
                        </button>}>
                    <div className="space-y-6 pb-2">
                        <div className="bg-slate-950/50 p-6 rounded-lg border border-slate-800/50 text-center shadow-inner relative overflow-hidden group">
                            <div className="absolute inset-0 bg-emerald-500/5 opacity-0 group-hover:opacity-100 transition-opacity" />
                            <p className="text-[10px] text-slate-500 uppercase font-black tracking-widest mb-1">Disponível para Saque</p>
                            <p className="text-3xl font-black text-emerald-400 tracking-tight">
                                R$ {resolveProfitBalance(sources || [], activeUser).balance.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}
                            </p>
                        </div>

                        <div className="space-y-4">
                            <div>
                                <label className="text-[10px] uppercase text-slate-500 font-black ml-2 mb-1.5 block tracking-wider">Valor do Resgate</label>
                                <input
                                    type="text"
                                    inputMode="decimal"
                                    placeholder="R$ 0,00"
                                    className="w-full bg-slate-950/50 p-4 rounded-lg text-white font-bold outline-none border border-slate-800 focus:border-emerald-500/50 focus:bg-slate-900 transition-all placeholder:text-slate-700"
                                    value={ui.withdrawValue || ''}
                                    onChange={e => ui.setWithdrawValue(e.target.value.replace(/[^0-9.,]/g, ''))}
                                />
                            </div>

                            <div>
                                <label className="text-[10px] uppercase text-slate-500 font-black ml-2 mb-1.5 block tracking-wider">Destino do Capital</label>
                                <SelectOptionList ariaLabel="Destino do capital"
                                    value={ui.withdrawSourceId || ''}
                                    placeholder="Selecione o destino..."
                                    onChange={value => { ui.setWithdrawSourceId(value); if (value) setWithdrawAccountId(''); }}
                                    options={[
                                        { value: 'EXTERNAL_WITHDRAWAL', label: 'Saque Externo', subtitle: 'Dinheiro ou PIX', icon: <WalletOptionGlyph name="export" /> },
                                        ...sources.map((s: any) => ({ value: s.id, label: s.name, subtitle: 'Reinvestir nesta fonte', group: 'Reinvestir em', icon: <SourceOptionLogo name={s.name} type={s.type} /> })),
                                    ]} />
                            </div>
                            {withdrawWalletMaster && (
                                <div className="space-y-2">
                                    <span className="block text-sm font-semibold text-white">Enviar para conta da Minha Carteira (opcional)</span>
                                    <SelectOptionList ariaLabel="Enviar para conta da Minha Carteira" value={withdrawAccountId}
                                        placeholder="Padrão · não enviar para conta"
                                        clearable
                                        disabled={financeBusy}
                                        onChange={value => { setWithdrawAccountId(value); if (value) ui.setWithdrawSourceId(''); }}
                                        options={walletOriginOptions({ accounts: withdrawWalletAccounts, accountValue: account => account.id })} />
                                    <p id="withdraw-wallet-destination-help" className="text-xs leading-relaxed text-slate-300">A conta escolhida recebe o valor integral. Sem seleção, o resgate mantém o destino padrão definido acima.</p>
                                    {withdrawWalletError && <p role="status" className="text-xs text-amber-300">{withdrawWalletError}</p>}
                                </div>
                            )}
                        </div>


                    </div>
                </Modal>
            )}
        </>
    );
};
