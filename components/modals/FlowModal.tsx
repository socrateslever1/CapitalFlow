import React from 'react';
import { ExtratoPage } from '../../features/finance/extrato/pages/ExtratoPage';
import type { Loan } from '../../types';

export const FlowModal = ({ loans }: { loans: Loan[] }) => {
  return <ExtratoPage loans={loans} />;
};
