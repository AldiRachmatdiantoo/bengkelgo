import { calculateBill, DOKU_FEE_VAT, quoteMethods } from '../../src/features/payment/payment.fees';

describe('payment bill', () => {
  it('adds every line up to the total', () => {
    for (const amount of [1_000, 75_000, 97_999, 98_000, 100_000, 350_000, 5_000_000]) {
      for (const b of quoteMethods(amount)) {
        expect(b.amount + b.admin_fee + b.gateway_fee).toBe(b.total);
        expect(Number.isInteger(b.total)).toBe(true);
      }
    }
  });

  it('uses the flat VA price including VAT', () => {
    expect(calculateBill(150_000, 'VIRTUAL_ACCOUNT_BRI', 2_000)).toEqual({ amount: 150_000, admin_fee: 2_000, gateway_fee: 4_440, total: 156_440 });
    expect(calculateBill(150_000, 'VIRTUAL_ACCOUNT_BCA', 2_000).gateway_fee).toBe(4_995);
  });

  it('never charges less than DOKU will deduct from the total', () => {
    for (let amount = 90_000; amount <= 110_000; amount += 137) {
      const q = calculateBill(amount, 'QRIS', 2_000);
      const deducted = q.total > 100_000 ? q.total * 0.007 * (1 + DOKU_FEE_VAT) : 1_000 * (1 + DOKU_FEE_VAT);
      expect(q.gateway_fee).toBeGreaterThanOrEqual(Math.floor(deducted));
      const d = calculateBill(amount, 'EMONEY_DANA', 2_000);
      expect(d.gateway_fee).toBeGreaterThanOrEqual(Math.floor(d.total * 0.015 * (1 + DOKU_FEE_VAT)));
    }
  });

  it('uses the fixed QRIS fee for small payments', () => {
    expect(calculateBill(50_000, 'QRIS', 2_000).gateway_fee).toBe(1_110);
  });
});
