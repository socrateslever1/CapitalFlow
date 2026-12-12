import { AppIcon } from '../../../icons/AppIcons';
import React from 'react';
import { Lock, RefreshCcw } from 'lucide-react';
import { Loan, Installment } from '../../../../types';
import { CalculationResult } from '../../../../domain/finance/modalities/types';
import { isInstallmentPaidOrSettled } from '../../../../utils/loanStatus';
import { isLoanArchived } from '../../../../utils/loanFilterResolver';

interface InstallmentCardActionProps {
    isDisabled: boolean;
    isFullyFinalized: boolean;
    loan: Loan;
    originalInst: Installment;
    debt: CalculationResult;
    inlinePaymentEnabled?: boolean;
    onPayInstallment?: (loan: Loan, inst: Installment, debt: CalculationResult) => void;
    onReverseInstallment?: (loan: Loan, inst: Installment) => void;
    onPaymentOffer?: (loan: Loan, inst: Installment) => void;
    onOpenPix?: (loan: Loan, inst: Installment, debt: CalculationResult) => void;
    onNavigate?: () => void;
}

export const InstallmentCardAction: React.FC<InstallmentCardActionProps> = ({
    isDisabled,
    isFullyFinalized,
    loan,
    originalInst,
    debt,
    inlinePaymentEnabled,
    onPayInstallment,
    onReverseInstallment,
    onPaymentOffer,
    onOpenPix,
    onNavigate
}) => {
    const actionContentClass = 'inline-flex min-h-9 min-w-0 items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-[9px] font-black uppercase leading-none text-center transition-colors focus-visible:outline-2 focus-visible:outline-blue-400';
    const isRenegotiated = originalInst.status === 'RENEGOCIADO';
    const isArchived = isLoanArchived(loan);

    if (!isDisabled) {
        const handleReceive = (e: React.MouseEvent) => {
            e.stopPropagation();
            if (inlinePaymentEnabled && onPayInstallment) {
                onPayInstallment(loan, originalInst, debt);
                return;
            }
            onNavigate?.();
        };

        const handleOpen = (e: React.MouseEvent) => {
            e.stopPropagation();
            onNavigate?.();
        };

        if (inlinePaymentEnabled && onPayInstallment) {
            return (
                <div className="grid w-full min-w-0 grid-cols-2 gap-2 sm:grid-cols-4">
                    {onOpenPix && (
                        <button type="button"
                            onClick={(event) => {
                                event.stopPropagation();
                                onOpenPix(loan, originalInst, debt);
                            }}
                            className={actionContentClass + ' border-cyan-500/30 bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500 hover:text-slate-950'}
                            title="Gerar QR Code Pix desta parcela"
                        >
                            <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center"><AppIcon name="pix" size={16} /></span><span className="min-w-0 leading-none">Pix</span>
                        </button>
                    )}
                    {onPaymentOffer && (
                        <button type="button"
                            onClick={(event) => {
                                event.stopPropagation();
                                onPaymentOffer(loan, originalInst);
                            }}
                            className={actionContentClass + ' border-amber-500/30 bg-amber-500/10 text-amber-400 hover:bg-amber-500 hover:text-slate-950'}
                            title="Criar ou alterar condição especial de pagamento"
                        >
                            <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center"><AppIcon name="offer" size={16} /></span><span className="min-w-0 leading-none">Condição</span>
                        </button>
                    )}
                    <button type="button"
                        onClick={handleReceive}
                        className={actionContentClass + ' bg-emerald-600/20 text-emerald-400 border-emerald-500/30 hover:bg-emerald-600 hover:text-white'}
                        title="Registrar recebimento da parcela"
                    >
                        <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center"><AppIcon name="receive" size={16} /></span><span className="min-w-0 leading-none">Receber</span>
                    </button>
                    <button type="button"
                        onClick={handleOpen}
                        className={actionContentClass + ' bg-blue-600/20 text-blue-400 border-blue-500/30 hover:bg-blue-600 hover:text-white'}
                        title={['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(loan.billingCycle) ? "Detalhes da parcela" : "Abrir contrato"}
                    >
                        <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center"><AppIcon name="details" size={16} /></span><span className="min-w-0 leading-none">{['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(loan.billingCycle) ? 'Detalhes' : 'Abrir'}</span>
                    </button>
                </div>
            );
        }

        return (
            <div className="flex items-center gap-1.5">
                {onOpenPix && (
                    <button type="button"
                        onClick={(event) => {
                            event.stopPropagation();
                            onOpenPix(loan, originalInst, debt);
                        }}
                        className={actionContentClass + ' border-cyan-500/30 bg-cyan-500/10 text-cyan-400 hover:bg-cyan-500 hover:text-slate-950'}
                        title="Gerar QR Code Pix desta parcela"
                    >
                        <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center"><AppIcon name="pix" size={16} /></span><span className="min-w-0 leading-none">Pix</span>
                    </button>
                )}
                <button type="button"
                    onClick={handleReceive}
                    className={actionContentClass + ' bg-blue-600/20 text-blue-400 border-blue-500/30 hover:bg-blue-600 hover:text-white'}
                    title={['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(loan.billingCycle) ? "Detalhes da parcela" : "Abrir contrato"}
                >
                    <span aria-hidden="true" className="inline-flex size-4 shrink-0 items-center justify-center"><AppIcon name="details" size={16} /></span><span className="min-w-0 leading-none">{['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(loan.billingCycle) ? 'Detalhes' : 'Abrir'}</span>
                </button>
            </div>
        );
    }

    const isInstPaid = isInstallmentPaidOrSettled(originalInst);
    const canReverse = inlinePaymentEnabled && !isArchived && !isFullyFinalized && !isRenegotiated && isInstPaid && onReverseInstallment;

    if (canReverse) {
        return (
            <div className="flex flex-col items-end">
                <span className="text-[9px] font-black uppercase flex items-center gap-1 text-emerald-500">
                    <Lock size={10} /> Pago
                </span>
                <button type="button"
                    onClick={(e) => {
                        e.stopPropagation();
                        onReverseInstallment?.(loan, originalInst);
                    }}
                    className="text-[8px] font-black uppercase text-rose-500/60 hover:text-rose-500 transition-colors mt-0.5 flex items-center gap-1"
                    title="Estornar pagamento desta parcela"
                >
                    <RefreshCcw size={9} /> Estornar
                </button>
            </div>
        );
    }

    const isArchivedOpen = isArchived && !isInstPaid && !isFullyFinalized && !isRenegotiated;

    return (
        <div
            onClick={(e) => {
                e.stopPropagation();
                onNavigate?.();
            }}
            className="flex flex-col items-end cursor-pointer group"
        >
            <span className={`text-[9px] font-black uppercase flex items-center gap-1 ${isArchivedOpen ? 'text-amber-400' : 'text-emerald-500'}`}>
                <Lock size={10} className="group-hover:opacity-70 transition-opacity" />
                {isFullyFinalized ? 'Finalizado' : isRenegotiated ? 'Renegociado' : isArchivedOpen ? 'Arquivado' : 'Pago'}
            </span>
        </div>
    );
};
