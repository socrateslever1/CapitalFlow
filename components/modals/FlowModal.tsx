import React from 'react';
import { ExtratoPage } from '../../features/finance/extrato/pages/ExtratoPage';
import type { Loan } from '../../types';

export const FlowModal = ({
  loans,
  businessName,
}: {
  loans: Loan[];
  businessName?: string;
}) => {
  return <ExtratoPage loans={loans} businessName={businessName} />;
};
