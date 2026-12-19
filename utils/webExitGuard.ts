// One-shot, short-lived permission for explicit app exit / update only.
// Do not disable independent unsaved-document guards.
let permitUntil = 0;
export function allowNextDocumentExit(now = Date.now()): void {
  permitUntil = now + 1500;
}
export function handleDocumentExit(event: BeforeUnloadEvent, now = Date.now()): void {
  const permitted = permitUntil > 0 && now <= permitUntil;
  permitUntil = 0;
  if (permitted) return;
  event.preventDefault();
  event.returnValue = '';
}
