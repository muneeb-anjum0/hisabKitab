import { monthlyBalances, monthlyTotals, transferDirection } from './calculations';

const MONEY = '"Rs." #,##0.00;[Red]("Rs." #,##0.00);"-"';
const INK = '#12110F';
const HEADER = '#F2F2F2';
const cell = (value, style = {}) => ({
  value,
  type: typeof value === 'number' ? Number : String,
  fontSize: 10,
  height: 14,
  alignVertical: 'center',
  ...style,
});
const moneyCell = (value, style = {}) => cell(value, { format: MONEY, align: 'right', ...style });
const formula = (value) => moneyCell(value, { type: 'Formula' });
const columnLetter = (index) => String.fromCharCode(65 + index);
const excelDate = (value) => {
  const [year, month, day] = String(value).slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day));
};

export function monthlyBookData({
  month,
  transactions,
  remittances,
  funds = [],
  categories = [],
  fundsEnabled = true,
}) {
  const fundNames = new Map(funds.map((item) => [item.id, item.name]));
  const categoryNames = new Map(categories.map((item) => [item.id, item.name]));
  const allTransactions = new Map(transactions.map((item) => [item.id, item]));
  const entries = remittances
    .filter((item) => String(item.receivedAt).startsWith(month))
    .map((item) => ({
      date: item.receivedAt,
      type: 'Money received',
      description: item.sender || 'Money received',
      incoming: Number(item.totalAmount),
      outgoing: 0,
      movement: 0,
      note: item.note || '',
      fund: '',
      category: '',
    }));
  for (const item of transactions) {
    if (
      !String(item.date).startsWith(month) ||
      !['expense', 'adjustment', 'transfer'].includes(item.type)
    )
      continue;
    const pair = item.counterpartyId && allTransactions.get(item.counterpartyId);
    if (
      item.type === 'transfer' &&
      pair?.type === 'transfer' &&
      pair.date === item.date &&
      Number(pair.amount) === -Number(item.amount)
    )
      continue;
    entries.push({
      date: item.date,
      type:
        item.type === 'expense'
          ? 'Expense'
          : item.type === 'transfer'
            ? `Transfer ${transferDirection(item)}`
            : 'Adjustment',
      description: item.description || item.note || item.type,
      fund: fundNames.get(item.fundId) || item.originalFundName || '',
      category:
        item.type === 'expense' ? categoryNames.get(item.categoryId) || 'Uncategorized' : '',
      incoming: 0,
      outgoing: item.type === 'expense' ? Number(item.amount) : 0,
      movement: item.type === 'expense' ? 0 : Number(item.amount),
      note: item.note || '',
    });
  }
  entries.sort((a, b) => String(a.date).localeCompare(String(b.date)));
  return {
    month,
    entries,
    fundsEnabled,
    hasCategories: categories.length > 0,
    ...monthlyTotals(month, transactions, remittances),
    ...monthlyBalances(month, transactions, remittances),
  };
}

export async function buildMonthlyXlsxWorkbook(input) {
  const [
    { default: writeExcelFile },
    { getOrderOfSiblings, insertElementMarkupAccordingToOrderOfSiblings: insert },
  ] = await Promise.all([import('write-excel-file/browser'), import('write-excel-file/utility')]);
  const book = monthlyBookData(input);
  const columns = [
    { key: 'date', label: 'Date', width: 17 },
    { key: 'type', label: 'Type', width: 17 },
    { key: 'description', label: 'From / description', width: 32 },
    ...(book.fundsEnabled ? [{ key: 'fund', label: 'Fund', width: 21 }] : []),
    ...(book.hasCategories ? [{ key: 'category', label: 'Category', width: 21 }] : []),
    { key: 'incoming', label: 'Money in (PKR)', width: 19 },
    { key: 'outgoing', label: 'Money spent (PKR)', width: 19 },
    ...(book.entries.some((item) => item.movement)
      ? [{ key: 'movement', label: 'Other change (PKR)', width: 20 }]
      : []),
    { key: 'balance', label: 'Book balance (PKR)', width: 20 },
    { key: 'note', label: 'Note', width: 36 },
  ];
  const keyColumn = (key) => columnLetter(columns.findIndex((column) => column.key === key));
  const sumColumn = (key) =>
    book.entries.length
      ? `=SUM('Ledger'!${keyColumn(key)}2:${keyColumn(key)}${book.entries.length + 1})`
      : '=0';
  const summary = [
    [],
    [
      null,
      cell('HisabKitab monthly book', {
        fontSize: 14,
        height: 22,
        fontWeight: 'bold',
        bottomBorderColor: INK,
        bottomBorderStyle: 'thin',
      }),
      cell('', { bottomBorderColor: INK, bottomBorderStyle: 'thin' }),
    ],
    [
      null,
      cell('Summary'),
      cell(excelDate(`${book.month}-01`), { type: Date, format: 'mmmm yyyy' }),
    ],
    [],
    [
      null,
      cell('Book summary', { fontWeight: 'bold', backgroundColor: HEADER }),
      cell('Amount (PKR)', { fontWeight: 'bold', backgroundColor: HEADER, align: 'center' }),
    ],
    [null, cell('Carried forward / opening balance'), moneyCell(book.openingBalance)],
    [null, cell('Total money in'), formula(sumColumn('incoming'))],
    [null, cell('Total money spent'), formula(sumColumn('outgoing'))],
    [
      null,
      cell('Other balance changes'),
      columns.some((column) => column.key === 'movement')
        ? formula(sumColumn('movement'))
        : moneyCell(0),
    ],
    [
      null,
      cell('Closing balance', { fontWeight: 'bold', topBorderColor: INK, topBorderStyle: 'thin' }),
      {
        ...formula('=C6+C7-C8+C9'),
        fontWeight: 'bold',
        topBorderColor: INK,
        topBorderStyle: 'thin',
      },
    ],
    [],
    [
      null,
      cell('Opening balance includes all earlier recorded months.', { wrap: true, height: 30 }),
    ],
    [
      null,
      cell('Carry-forward is not new income. Internal transfers do not change the book total.', {
        wrap: true,
        height: 42,
      }),
    ],
    [
      null,
      cell(
        'Ledger amounts and dates are editable Excel values. Summary totals and book balances recalculate.',
        { wrap: true, height: 42 },
      ),
    ],
  ];
  const ledger = [
    columns.map((column) =>
      cell(column.label, {
        fontWeight: 'bold',
        textColor: '#FFFFFF',
        backgroundColor: INK,
        align: 'center',
        wrap: true,
        height: 28,
      }),
    ),
  ];
  book.entries.forEach((entry, index) => {
    const row = index + 2;
    const previous = index === 0 ? "'Summary'!$C$6" : `${keyColumn('balance')}${row - 1}`;
    const balance = `=${previous}+${keyColumn('incoming')}${row}-${keyColumn('outgoing')}${row}${columns.some((column) => column.key === 'movement') ? `+${keyColumn('movement')}${row}` : ''}`;
    const lines = Math.max(
      1,
      ...columns
        .filter((column) => ['description', 'note', 'fund', 'category'].includes(column.key))
        .map((column) =>
          String(entry[column.key] || '')
            .split('\n')
            .reduce(
              (total, line) =>
                total + Math.max(1, Math.ceil(line.length / Math.max(1, column.width - 3))),
              0,
            ),
        ),
    );
    ledger.push(
      columns.map((column) => {
        const style = {
          height: Math.max(14, lines * 14),
          backgroundColor: index % 2 ? '#F7F5EF' : '#FFFFFF',
        };
        if (column.key === 'balance') return { ...formula(balance), ...style, fontWeight: 'bold' };
        if (column.key === 'date')
          return cell(excelDate(entry.date), {
            ...style,
            type: Date,
            format: 'dd mmm yyyy',
            align: 'left',
          });
        if (['incoming', 'outgoing', 'movement'].includes(column.key))
          return moneyCell(entry[column.key] || 0, style);
        return cell(String(entry[column.key] || ''), { ...style, wrap: true, indent: 1 });
      }),
    );
  });
  const lastColumn = columnLetter(columns.length - 1);
  const lastRow = Math.max(1, ledger.length);
  const feature = {
    files: {
      transform: {
        'xl/worksheets/sheet{id}.xml': {
          transform(xml, options) {
            xml = xml.replace(/<f>=/g, '<f>');
            xml = insert(
              xml,
              '<sheetPr><pageSetUpPr fitToPage="1"/></sheetPr>',
              getOrderOfSiblings('xl/worksheets/sheet{id}.xml', 'worksheet'),
              'worksheet',
            );
            if (options.sheet === 'Ledger')
              xml = insert(
                xml,
                `<autoFilter ref="A1:${lastColumn}${lastRow}"/>`,
                getOrderOfSiblings('xl/worksheets/sheet{id}.xml', 'worksheet'),
                'worksheet',
              );
            return xml;
          },
          transformElementAttributes(tag, attrs) {
            if (tag === 'pageSetup')
              return { ...attrs, fitToWidth: 1, fitToHeight: 0, orientation: 'landscape' };
            if (tag === 'pageMargins')
              return { ...attrs, left: 0.25, right: 0.25, top: 0.25, bottom: 0.25 };
            return attrs;
          },
        },
        'xl/workbook.xml': {
          transform(xml) {
            const order = getOrderOfSiblings('xl/workbook.xml', 'workbook');
            xml = insert(
              xml,
              `<definedNames><definedName name="_xlnm.Print_Area" localSheetId="0">'Summary'!$B$2:$C$14</definedName><definedName name="_xlnm.Print_Area" localSheetId="1">'Ledger'!$A$1:$${lastColumn}$${lastRow}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="1">'Ledger'!$1:$1</definedName></definedNames>`,
              order,
              'workbook',
            );
            return insert(
              xml,
              '<calcPr calcMode="autoNoTable" fullCalcOnLoad="1" iterate="1" iterateCount="100" iterateDelta="0.001"/>',
              order,
              'workbook',
            );
          },
        },
      },
    },
  };
  return writeExcelFile(
    [
      {
        sheet: 'Summary',
        data: summary,
        columns: [{ width: 2 }, { width: 44 }, { width: 23 }],
        showGridLines: false,
        orientation: 'landscape',
      },
      {
        sheet: 'Ledger',
        data: ledger,
        columns: columns.map(({ width }) => ({ width })),
        stickyRowsCount: 1,
        stickyColumnsCount: 2,
        showGridLines: false,
        orientation: 'landscape',
      },
    ],
    { fontFamily: 'Helvetica Neue', fontSize: 10, features: [feature] },
  ).toBlob();
}
