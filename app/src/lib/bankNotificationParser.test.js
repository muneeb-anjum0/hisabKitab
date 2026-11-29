import { describe, expect, it } from 'vitest';
import { parseBankNotification, NAYAPAY_PROFILE } from './bankNotificationParser';

// Synthetic examples exercise the parser; they are not real bank formats.
const profiles = [
  {
    name: 'Example',
    packageName: 'example.bank',
    rules: [
      {
        type: 'expense',
        pattern: /^Paid PKR (?<amount>[\d,.]+) to (?<description>[^;]+); ref (?<reference>\w+)$/,
      },
      {
        type: 'income',
        pattern:
          /^Received PKR (?<amount>[\d,.]+) from (?<description>[^;]+); ref (?<reference>\w+)$/,
      },
    ],
  },
];

describe('bank notification parsing', () => {
  it('extracts a verified synthetic transaction without retaining the original text', () => {
    expect(
      parseBankNotification(
        { packageName: 'example.bank', text: 'Paid PKR 1,250.50 to Shop; ref ABC123' },
        profiles,
      ),
    ).toEqual({
      provider: 'Example',
      type: 'expense',
      amount: 1250.5,
      description: 'Shop',
      reference: 'ABC123',
    });
  });
  it('ignores unverified packages and messages', () => {
    expect(
      parseBankNotification(
        { packageName: 'unknown.bank', text: 'Paid PKR 1,250 to Shop; ref ABC123' },
        profiles,
      ),
    ).toBeNull();
    expect(
      parseBankNotification({ packageName: 'example.bank', text: 'Balance PKR 1,250' }, profiles),
    ).toBeNull();
  });
  it('rejects authentication, failed and pending messages even if a rule would match', () => {
    expect(
      parseBankNotification(
        { packageName: 'example.bank', text: 'Paid PKR 500 to Shop; ref OTP' },
        profiles,
      ),
    ).toBeNull();
    expect(
      parseBankNotification(
        { packageName: 'example.bank', text: 'Paid PKR 500 to pending; ref A1' },
        profiles,
      ),
    ).toBeNull();
  });
  it('rejects malformed and zero amounts', () => {
    expect(
      parseBankNotification(
        { packageName: 'example.bank', text: 'Paid PKR 1,,25 to Shop; ref A1' },
        profiles,
      ),
    ).toBeNull();
    expect(
      parseBankNotification(
        { packageName: 'example.bank', text: 'Paid PKR 0 to Shop; ref A1' },
        profiles,
      ),
    ).toBeNull();
    expect(
      parseBankNotification(
        { packageName: 'example.bank', text: 'Paid PKR 1.234 to Shop; ref A1' },
        profiles,
      ),
    ).toBeNull();
  });
});

describe('provided NayaPay examples', () => {
  const parse = (text) =>
    parseBankNotification({ packageName: 'com.nayapay.app', text }, [NAYAPAY_PROFILE]);
  it('parses a sent-money notification', () => {
    expect(parse('Rs.1 sent to Muneeb Anjum. Your Wallet has seen better days.')).toMatchObject({
      type: 'expense',
      amount: 1,
      description: 'Muneeb Anjum',
      reference: null,
    });
  });
  it('accepts a different closing sentence without relying on it', () => {
    expect(parse('Rs.1 sent to NAME. Your wallet’s seen better days.')).toMatchObject({
      type: 'expense',
      amount: 1,
      description: 'NAME',
    });
  });
  it('parses the illustrated received-money template', () => {
    expect(
      parse('Rs 1,000 received from Sender. Just the kind of notification we like.'),
    ).toMatchObject({ type: 'income', amount: 1000, description: 'Sender', reference: null });
  });
  it('accepts South Asian digit grouping', () => {
    expect(parse('Rs.1,50,000 sent to Ali.')).toMatchObject({ amount: 150000 });
  });
  it('does not mistake OTPs or unrelated updates for payments', () => {
    expect(parse('Your OTP is 1234.')).toBeNull();
    expect(parse('Rs.1 sent to Alice. Your transfer failed.')).toBeNull();
  });
});

describe('actual NayaPay notification formats', () => {
  it.each([
    [
      'Cha-Ching! 🤑',
      'Rs. 4 received from Muneeb Anjum. Just the kind of notification we like.',
      'income',
      4,
    ],
    ['Off it goes 💸', "Rs. 1 sent to Muneeb Anjum. Your wallet's seen better days.", 'expense', 1],
  ])('reads the message body for %s', (title, text, type, amount) => {
    expect(
      parseBankNotification({ packageName: 'com.nayapay.app', title, text }, [NAYAPAY_PROFILE]),
    ).toMatchObject({ type, amount, description: 'Muneeb Anjum' });
  });
});
