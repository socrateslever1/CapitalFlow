export type FrameScheduler = (callback: FrameRequestCallback) => number;

/** Restore focus after a dialog has unmounted its menu-item trigger. */
export const restoreQuickActionFocusAfterDialog = (
  scheduleFrame: FrameScheduler,
  getButton: () => HTMLButtonElement | null,
): void => {
  scheduleFrame(() => getButton()?.focus());
};
