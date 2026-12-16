export const canStartAudit = (isStealthMode: boolean): boolean => !isStealthMode;

export const canApplyAuditResult = (
  requestId: number,
  currentRequestId: number,
  isStealthMode: boolean,
): boolean => !isStealthMode && requestId === currentRequestId;
