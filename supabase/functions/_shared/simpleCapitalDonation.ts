export type DonationRecipient = { profileId: string; phone: string | null; handle?: string };

export type VerifiedDonation = {
  success: boolean;
  paid: boolean;
  amount: number;
};

export async function donationNotificationId(profileId: string, transactionNsu: string): Promise<string> {
  const input = new TextEncoder().encode(`capitalflow:simplecapital-donation:${profileId}:${transactionNsu}`);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', input)).slice(0, 16);
  digest[6] = (digest[6] & 0x0f) | 0x80;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export async function processSimpleCapitalDonation(
  input: { orderNsu: string; transactionNsu: string; invoiceSlug: string },
  dependencies: {
    resolveRecipient(): Promise<DonationRecipient>;
    verifyPayment(input: { orderNsu: string; transactionNsu: string; invoiceSlug: string }, recipient: DonationRecipient): Promise<VerifiedDonation>;
    saveNotification(row: { id: string; profileId: string; transactionNsu: string; orderNsu: string; amount: number }): Promise<void>;
    queueWhatsApp(row: { profileId: string; phone: string; transactionNsu: string; amount: number }): Promise<void>;
  },
): Promise<'pending' | 'processed'> {
  const recipient = await dependencies.resolveRecipient();
  const payment = await dependencies.verifyPayment(input, recipient);
  if (!payment.success) throw new Error('InfinitePay payment verification failed');
  if (!payment.paid) return 'pending';
  if (!Number.isSafeInteger(payment.amount) || payment.amount <= 0) {
    throw new Error('InfinitePay returned an invalid confirmed amount');
  }

  const amount = payment.amount / 100;
  const id = await donationNotificationId(recipient.profileId, input.transactionNsu);
  await dependencies.saveNotification({
    id,
    profileId: recipient.profileId,
    transactionNsu: input.transactionNsu,
    orderNsu: input.orderNsu,
    amount,
  });
  if (recipient.phone) {
    await dependencies.queueWhatsApp({
      profileId: recipient.profileId,
      phone: recipient.phone,
      transactionNsu: input.transactionNsu,
      amount,
    });
  }
  return 'processed';
}
