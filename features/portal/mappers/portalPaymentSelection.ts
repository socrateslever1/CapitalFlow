import { isPortalInstallmentPaid, resolvePaymentOptions } from './portalDebtRules';
export type PortalPaymentSelection = {loan: any; installmentIds: string[]; amount: number; mode: 'NORMAL'|'INSTALLMENT'};
const agreementActive = (loan: any) => ['ACTIVE','ATIVO'].includes(String(loan.activeAgreement?.status || '').toUpperCase());
export const openPortalInstallments = (loan: any): any[] => (agreementActive(loan) ? loan.activeAgreement.installments || [] : loan.installments || []).filter((item: any) => !isPortalInstallmentPaid(item));
const sum = (loan: any, items: any[]) => Math.round(items.reduce((total,item)=>total+resolvePaymentOptions(loan,item).totalToPay,0)*100)/100;
export function togglePortalInstallmentPrefix(loan: any, selected: string[], id: string) {
 const open = openPortalInstallments(loan);
 const index = open.findIndex(item=>String(item.id)===id);
 if(index<0) return null;
 const items=open.slice(0,index+(selected.includes(id)?0:1));
 return {installmentIds:items.map(item=>String(item.id)),amount:sum(loan,items)};
}
export function replacePortalInstallmentSelection(loan:any, installmentIds:string[], amount:number):PortalPaymentSelection[] {
 return installmentIds.length ? refreshPortalPaymentSelections([loan],[{loan,installmentIds,amount,mode:'INSTALLMENT'}]) : [];
}
export function togglePortalNormalSelection(current:PortalPaymentSelection[],loan:any,installmentId:string,amount:number):PortalPaymentSelection[] {
 const normals=current.filter(selection=>selection.mode==='NORMAL');
 if(normals.some(selection=>selection.loan.id===loan.id)) return normals.filter(selection=>selection.loan.id!==loan.id);
 const next=refreshPortalPaymentSelections([loan],[{loan,installmentIds:[installmentId],amount,mode:'NORMAL'}]);
 return next.length ? [...normals,...next] : normals;
}
export function refreshPortalPaymentSelections(contracts:any[],current:PortalPaymentSelection[]):PortalPaymentSelection[] {
 return current.flatMap(selection=>{
  const loan=contracts.find(contract=>contract.id===selection.loan.id);
  if(!loan) return [];
  const mode=loan.billingCycle==='INSTALLMENT_FIXED'||agreementActive(loan)?'INSTALLMENT':'NORMAL';
  if(mode!==selection.mode || !selection.installmentIds.length || (mode==='NORMAL'&&selection.installmentIds.length!==1)) return [];
  const items=openPortalInstallments(loan).slice(0,selection.installmentIds.length);
  if(items.length!==selection.installmentIds.length || items.some((item,index)=>String(item.id)!==selection.installmentIds[index])) return [];
  const amount=sum(loan,items);
  return Number.isFinite(amount)&&amount>0.05 ? [{...selection,loan,amount}] : [];
 });
}
export function validatePortalCheckout(contracts:any[], selections:PortalPaymentSelection[]):PortalPaymentSelection[]|null {
 const refreshed=refreshPortalPaymentSelections(contracts,selections);
 if(!refreshed.length || refreshed.length!==selections.length || refreshed.some((selection,index)=>Math.round(selection.amount*100)!==Math.round(selections[index].amount*100))) return null;
 return refreshed;
}
