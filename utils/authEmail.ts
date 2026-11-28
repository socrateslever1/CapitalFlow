export const normalizeEmailAddress = (value: string) =>
  String(value || '')
    .normalize('NFKC')
    .replace(/^mailto:/i, '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\s+/g, '')
    .replace(/^[<>"'`]+|[<>"'`]+$/g, '')
    .trim()
    .toLowerCase();

export const isEmailAddressValid = (value: string) =>
  /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(
    value
  );
