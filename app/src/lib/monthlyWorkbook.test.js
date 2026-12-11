import { describe, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { monthlyBalances } from './calculations';
import { buildMonthlyXlsxWorkbook, monthlyBookData } from './monthlyWorkbook';

const input = {
  month: '2026-12',
  fundsEnabled: false,
  categories: [],
  funds: [],
  remittances: [
    { receivedAt: '2026-01-01', sender: 'Opening income', totalAmount: 10000 },
    { receivedAt: '2026-12-05', sender: '=Do not evaluate this', totalAmount: 2000 },
  ],
  transactions: [
    { id: 'old', type: 'expense', date: '2026-02-01', amount: 1000 },
    {
      id: 'expense',
      type: 'expense',
      date: '2026-12-06',
      amount: 500.25,
      description: 'Food & groceries',
      note: 'A long note with <special> characters.',
    },
    {
      id: 'adjustment',
      type: 'adjustment',
      date: '2026-12-07',
      amount: 50,
      description: 'Correction',
    },
    { id: 'out', counterpartyId: 'in', type: 'transfer', date: '2026-12-08', amount: -700 },
    { id: 'in', counterpartyId: 'out', type: 'transfer', date: '2026-12-08', amount: 700 },
  ],
};

describe('monthly book balances', () => {
  it('carries all older history forward without treating it as monthly income', () => {
    expect(monthlyBalances(input.month, input.transactions, input.remittances)).toEqual({
      openingBalance: 9000,
      adjustments: 50,
      closingBalance: 10549.75,
    });
    expect(monthlyBalances('2027-01', input.transactions, input.remittances).openingBalance).toBe(
      10549.75,
    );
  });
  it('preserves an opening shortfall and decimal amounts', () => {
    expect(
      monthlyBalances('2026-12', [{ type: 'expense', date: '2026-11-30', amount: 12.35 }], []),
    ).toEqual({ openingBalance: -12.35, adjustments: 0, closingBalance: -12.35 });
  });
  it('sorts detail chronologically and excludes both sides of internal transfers', () => {
    const book = monthlyBookData(input);
    expect(book.entries.map((entry) => entry.type)).toEqual([
      'Money received',
      'Expense',
      'Adjustment',
    ]);
    expect(book.received).toBe(2000);
    expect(book.spent).toBe(500.25);
  });
});

describe('monthly Excel book', () => {
  it('exports typed dates and amounts, formula balances, frozen/filterable detail, and a separate summary', async () => {
    const blob = await buildMonthlyXlsxWorkbook(input);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const summary = strFromU8(files['xl/worksheets/sheet1.xml']);
    const ledger = strFromU8(files['xl/worksheets/sheet2.xml']);
    const workbook = strFromU8(files['xl/workbook.xml']);
    const strings = strFromU8(files['xl/sharedStrings.xml']);
    const styles = strFromU8(files['xl/styles.xml']);
    expect(workbook).toContain('name="Summary"');
    expect(workbook).toContain('name="Ledger"');
    expect(workbook).toContain('calcMode="autoNoTable"');
    expect(summary).toContain('<v>9000</v>');
    expect(summary).toContain('C6+C7-C8+C9');
    expect(ledger).toContain('<autoFilter ref="A1:H4"');
    expect(ledger).toContain('state="frozen"');
    expect(ledger).toContain('xSplit="2"');
    expect(ledger).toMatch(/showGridLines="(?:false|0)"/);
    expect(ledger).toContain('fitToWidth="1"');
    expect(ledger).toContain('<v>500.25</v>');
    expect(styles).toContain('dd mmm yyyy');
    expect(strings).toContain('Food &amp; groceries');
    expect(strings).toContain('=Do not evaluate this');
    expect(ledger).not.toContain('<f>=Do not evaluate this');
    expect(strings).not.toContain('Give it a job');
    expect(strings).not.toContain('>Fund<');
    expect(strings).not.toContain('>Category<');
    expect(workbook).toContain('_xlnm.Print_Titles');
  });
  it('exports an empty month without invalid SUM ranges or a missing balance', async () => {
    const blob = await buildMonthlyXlsxWorkbook({ ...input, month: '2025-12' });
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const summary = strFromU8(files['xl/worksheets/sheet1.xml']);
    expect(summary).toContain('<f>0</f>');
    expect(summary).not.toContain('2:A1');
  });
});
