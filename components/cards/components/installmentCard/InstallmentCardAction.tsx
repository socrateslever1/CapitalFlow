import { AppIcon } from '../../../icons/AppIcons';
import React from 'react';
import { Lock, RefreshCcw } from 'lucide-react';
import { contractActionGrid, contractActionNeutral, contractActionReceive } from '../../contractActionStyles';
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
                <div className={contractActionGrid}>
                    {onOpenPix && (
                        <button type="button"
                            onClick={(event) => {
                                event.stopPropagation();
                                onOpenPix(loan, originalInst, debt);
                            }}
                            className={contractActionNeutral}
                            title="Gerar QR Code Pix desta parcela"
                        >
                            <span className="shrink-0"><AppIcon name="pix" size={16} /></span><span>Pix</span>
                        </button>
                    )}
                    {onPaymentOffer && (
                        <button type="button"
                            onClick={(event) => {
                                event.stopPropagation();
                                onPaymentOffer(loan, originalInst);
                            }}
                            className={contractActionNeutral}
                            title="Criar ou alterar condição especial de pagamento"
                        >
                            <span className="shrink-0"><AppIcon name="offer" size={16} /></span><span>Condição</span>
                        </button>
                    )}
                    <button type="button"
                        onClick={handleReceive}
                        className={contractActionReceive}
                        title="Registrar recebimento da parcela"
                    >
                        <span className="shrink-0"><AppIcon name="receive" size={16} /></span><span>Receber</span>
                    </button>
                    <button type="button"
                        onClick={handleOpen}
                        className={contractActionNeutral}
                        title={['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(loan.billingCycle) ? "Detalhes da parcela" : "Abrir contrato"}
                    >
                        <span className="shrink-0"><AppIcon name="details" size={16} /></span><span>{['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(loan.billingCycle) ? 'Detalhes' : 'Abrir'}</span>
                    </button>
                </div>
            );
        }

        return (
            <div className={contractActionGrid}>
                {onOpenPix && (
                    <button type="button"
                        onClick={(event) => {
                            event.stopPropagation();
                            onOpenPix(loan, originalInst, debt);
                        }}
                        className={contractActionNeutral}
                        title="Gerar QR Code Pix desta parcela"
                    >
                        <span className="shrink-0"><AppIcon name="pix" size={16} /></span><span>Pix</span>
                    </button>
                )}
                <button type="button"
                    onClick={handleReceive}
                    className={contractActionNeutral}
                    title={['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(loan.billingCycle) ? "Detalhes da parcela" : "Abrir contrato"}
                >
                    <span className="shrink-0"><AppIcon name="details" size={16} /></span><span>{['MONTHLY', 'BIWEEKLY', 'WEEKLY'].includes(loan.billingCycle) ? 'Detalhes' : 'Abrir'}</span>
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
