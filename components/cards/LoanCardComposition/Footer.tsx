import React from 'react';
import { Upload, FileEdit, Handshake, Archive, RotateCcw, Trash2 } from 'lucide-react';
import { Loan } from '../../../types';
import { isCapitalOnlyRecoveryLoan } from '../../../utils/capitalOnlyRecovery';
import { isLoanArchived } from '../../../utils/loanFilterResolver';
import { contractActionArchive, contractActionDelete, contractActionGrid, contractActionNeutral, contractActionRestore } from '../contractActionStyles';

interface FooterProps {
    loan: Loan;
    isFullyFinalized: boolean;
    hasActiveAgreement: boolean;
    isLate: boolean;
    onNewAporte?: (loan: Loan) => void;
    onToggleCapitalOnly?: (loan: Loan) => void;
    onEdit: (e: React.MouseEvent) => void;
    onRenegotiate: (loan: Loan) => void;
    onActivate: (loan: Loan) => void;
    onArchive: () => void;
    onRestore: () => void;
    onDelete: () => void;
    onExtraTerm?: () => void;
}

export const Footer: React.FC<FooterProps> = ({
    loan, isFullyFinalized, hasActiveAgreement, isLate,
    onNewAporte, onToggleCapitalOnly, onEdit, onRenegotiate, onActivate, onArchive, onRestore, onDelete, onExtraTerm
}) => {
    const isCapitalOnlyRecovery = isCapitalOnlyRecoveryLoan(loan);
    const isArchived = isLoanArchived(loan);
    // Permanent deletion can destroy transactions, receipts, agreements and
    // audit references. Offer recoverable archiving instead when history exists.
    const hasFinancialHistory = (loan.ledger?.length || 0) > 0
      || !!loan.activeAgreement || (loan.pastAgreements?.length || 0) > 0
      || (loan.installments || []).some((i) => Number(i.paidAmount || 0) > 0);


    const showActivate = isFullyFinalized && !isArchived;
    const showNewAporte = !isArchived && !isFullyFinalized && !hasActiveAgreement && !isCapitalOnlyRecovery && Boolean(onNewAporte);
    const showEdit = !isArchived && !isFullyFinalized && !hasActiveAgreement;
    const showRenegotiate = !isArchived && !isFullyFinalized && !hasActiveAgreement && isLate;
    const showCapitalOnly = !isArchived && !isFullyFinalized && !hasActiveAgreement && Boolean(onToggleCapitalOnly);
    const showExtraTerm = !isArchived && !isFullyFinalized && Boolean(onExtraTerm);

    const actionBtn = contractActionNeutral;

    // Todas as ações (inclusive Arquivar/Restaurar/Excluir) vivem na mesma
    // grade simétrica: Arquivar não é mais uma faixa de largura total sob o
    // botão flutuante, e nenhuma linha termina com vão vazio.
    return (
        <div className="border-t border-slate-800/60 pt-3">
            <div className={contractActionGrid}>
                {showActivate && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onActivate(loan); }} className={actionBtn}>
                        <RotateCcw size={14} className="shrink-0 text-emerald-400" />
                        <span>Ativar contrato</span>
                    </button>
                )}
                {showNewAporte && onNewAporte && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onNewAporte(loan); }} className={actionBtn}>
                        <Upload size={14} className="shrink-0 text-blue-400" />
                        <span>Novo aporte</span>
                    </button>
                )}
                {showEdit && (
                    <button type="button" onClick={onEdit} className={actionBtn}>
                        <FileEdit size={14} className="shrink-0 text-slate-400" />
                        <span>Editar</span>
                    </button>
                )}
                {(showRenegotiate || showCapitalOnly || showExtraTerm) && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onRenegotiate(loan); }} className={actionBtn}>
                        <Handshake size={14} className="shrink-0 text-indigo-400" />
                        <span>Renegociar</span>
                    </button>
                )}
                {!isArchived ? (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onArchive(); }}
                        aria-label="Arquivar contrato" title="Arquivar contrato sem apagar o histórico."
                        className={contractActionArchive}>
                        <Archive size={14} aria-hidden="true" className="shrink-0 text-amber-400" />
                        <span>Arquivar</span>
                    </button>
                ) : (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onRestore(); }}
                        aria-label="Restaurar contrato arquivado" title="Restaurar contrato arquivado"
                        className={contractActionRestore}>
                        <RotateCcw size={14} aria-hidden="true" className="shrink-0 text-emerald-400" />
                        <span>Restaurar</span>
                    </button>
                )}
                {isArchived && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onArchive(); }} className={actionBtn}>
                        <FileEdit size={14} aria-hidden="true" className="shrink-0 text-slate-400" />
                        <span>Classificar</span>
                    </button>
                )}
                {!hasFinancialHistory && (
                    <button type="button" onClick={(e) => { e.stopPropagation(); onDelete(); }}
                        aria-label="Excluir contrato sem histórico" title="Excluir definitivamente contrato sem movimentações"
                        className={contractActionDelete}>
                        <Trash2 size={14} aria-hidden="true" className="shrink-0 text-rose-400" />
                        <span>Excluir</span>
                    </button>
                )}
            </div>
        </div>
    );
};
