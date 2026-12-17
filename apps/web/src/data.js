export const demoToday = '2026-06-30';
const demoCompany = { id: 'atelier', name: 'Atelier Junot', currency_code: 'EUR', country: 'FR' };
const contacts = [
  ['studio', 'Studio Nord', 'customer', 'bonjour@studio-nord.example'],
  ['maison', 'Maison Rivage', 'customer', 'contact@maison-rivage.example'],
  ['cafe', 'Café des Arts', 'customer', 'compta@cafedesarts.example'],
  ['papier', 'Papeterie Lafayette', 'supplier', 'factures@papeterie.example'],
  ['bureau', 'Les Bureaux du Canal', 'supplier', 'contact@bureaux.example'],
].map(([id, name, contact_type, email]) => ({ id, name, contact_type, email }));
const documents = [
  ['d1', 'FAC-2026-048', 'studio', '2026-06-28', '2026-07-28', 'sale_invoice', 'posted', 'paid', '3840.00'],
  ['d2', 'FAC-2026-047', 'maison', '2026-06-25', '2026-07-25', 'sale_invoice', 'posted', 'not_paid', '2160.00'],
  ['d3', null, 'cafe', '2026-06-24', null, 'sale_invoice', 'draft', 'not_paid', '960.00'],
  ['d4', 'RE-602', 'papier', '2026-06-22', '2026-07-10', 'purchase_invoice', 'posted', 'paid', '428.40'],
  ['d5', 'FAC-2026-041', 'studio', '2026-06-04', '2026-06-24', 'sale_invoice', 'posted', 'not_paid', '3120.00'],
  ['d6', 'CAN-0601', 'bureau', '2026-06-02', '2026-07-02', 'purchase_invoice', 'posted', 'not_paid', '1440.00'],
  ['d7', 'FAC-2026-038', 'maison', '2026-06-01', '2026-06-27', 'sale_invoice', 'posted', 'not_paid', '1680.00'],
].map(([id, number, contact_id, document_date, due_date, doc_type, state, payment_state, amount_total]) => ({
  id, number, contact_id, document_date, due_date, doc_type, state, payment_state, amount_total, currency_code: 'EUR',
  contact_name: contacts.find((contact) => contact.id === contact_id).name,
}));
const sampleMonths = [
  ['01', 14800, 5100], ['02', 16500, 6900], ['03', 15700, 6200],
  ['04', 21500, 9700], ['05', 22450, 10600], ['06', 24850, 12170],
].flatMap(([month, revenue, net_result]) => Object.entries({ revenue, net_result }).map(([aggregate, amount]) => ({
  month: `2026-${month}-01`, aggregate, amount,
})));
const sampleBank = [
  ['2026-06-29', 'Virement Studio Nord', 3840, 'reconciled'],
  ['2026-06-26', 'Abonnement logiciel', -89, 'pending'],
  ['2026-06-24', 'Papeterie Lafayette', -428.40, 'reconciled'],
  ['2026-06-22', 'Virement reçu', 1250, 'pending'],
  ['2026-06-20', 'Frais de tenue de compte', -24.50, 'pending'],
].map(([transaction_date, description, amount, state]) => ({ transaction_date, description, amount, state, currency_code: 'EUR' }));
const sampleAccounts = [
  { id: 'sale', code: '706', name: 'Prestations de services', internal_group: 'income' },
  { id: 'buy', code: '606', name: 'Achats non stockés', internal_group: 'expense' },
];
const sampleTaxes = [
  { id: 'vat-sale', code: 'FR20', name: 'TVA 20 % — ventes', applies_to: 'sale', amount: 20 },
  { id: 'vat-buy', code: 'FR20A', name: 'TVA 20 % — achats', applies_to: 'purchase', amount: 20 },
];

export function demoBackend() {
  return {
    companies: async () => [demoCompany],
    async load(page, company, range, offset, filter) {
      const inPeriod = (date) => date >= range.from && date <= range.to;
      const rows = documents.filter((doc) => inPeriod(doc.document_date));
      const monthly = sampleMonths.filter((row) => (row.month.slice(0, 7) >= range.from.slice(0, 7) && row.month <= range.to));
      const sum = (key) => monthly.filter((row) => row.aggregate === key).reduce((total, row) => total + row.amount, 0);
      const overlap = monthly.length > 0;
      if (page === 'dashboard') return {
        documents: rows.slice(0, 5), monthly, analysis: [
          { aggregate: 'revenue', amount: overlap ? sum('revenue') : 0 },
          { aggregate: 'net_result', amount: overlap ? sum('net_result') : 0 },
          { aggregate: 'cash', amount: overlap ? 38240 : 0 },
        ],
        owed: [{ side: 'sale', currency_code: 'EUR', owed: '6960', overdue: '4800' }],
        counts: { drafts: documents.filter((doc) => doc.state === 'draft').length, pending: 3, overdue: 2 },
      };
      if (page === 'sales' || page === 'purchases') return {
        rows: rows.filter((doc) => doc.doc_type.startsWith(page === 'sales' ? 'sale' : 'purchase') && (!filter || documentState(doc) === filter)),
      };
      if (page === 'bank') return { rows: sampleBank.filter((row) => inPeriod(row.transaction_date) && (!filter || row.state === filter)), accounts: [{ name: 'Compte professionnel', bank_name: 'Banque du Canal', currency_code: 'EUR' }] };
      if (page === 'contacts') return { rows: contacts };
      if (page === 'ledger') return { rows: overlap ? [
        { entry_date: '2026-06-28', journal_code: 'VE', account_code: '411', account_name: 'Clients', debit: '3840', credit: '0' },
        { entry_date: '2026-06-28', journal_code: 'VE', account_code: '706', account_name: 'Prestations', debit: '0', credit: '3200' },
        { entry_date: '2026-06-28', journal_code: 'VE', account_code: '44571', account_name: 'TVA collectée', debit: '0', credit: '640' },
      ].filter((row) => inPeriod(row.entry_date)) : [] };
      if (page === 'tax') return { rows: overlap ? [
        { box: '01', name: 'Ventes et prestations de services', amount: 24850 },
        { box: '08', name: 'Base au taux normal', amount: 24850 },
        { box: '16', name: 'Total TVA brute', amount: 4970, computed: true },
        { box: '20', name: 'TVA déductible sur autres biens et services', amount: 2230 },
        { box: '28', name: 'TVA nette due', amount: 2740, computed: true },
      ] : [], report: 'CA3 · Exemples de cases' };
      return { rows: overlap ? [
        { account_code: '411', account_name: 'Clients', debit: '12000', credit: '5040', closing_balance: '6960' },
        { account_code: '512', account_name: 'Banque', debit: '42540', credit: '4300', closing_balance: '38240' },
        { account_code: '706', account_name: 'Prestations de services', debit: '0', credit: '24850', closing_balance: '-24850' },
      ] : [], analysis: [{ aggregate: 'revenue', amount: sum('revenue') }, { aggregate: 'net_result', amount: sum('net_result') }] };
    },
    async createContact(company, input) {
      if (!contacts.some((contact) => contact.id === input.client_ref)) {
        contacts.push({ ...input, id: input.client_ref });
      }
    },
    options: async () => ({ contacts, accounts: sampleAccounts, taxes: sampleTaxes }),
    async detail(company, id) {
      const doc = documents.find((row) => row.id === id);
      return { doc, lines: doc.lines ?? [] };
    },
    async create(company, draft) {
      if (documents.some((row) => row.id === draft.client_ref)) return draft.client_ref;
      const { header, lines } = draft;
      const cents = lines.reduce((sum, line) => {
        const net = Math.round(Number(line.unit_price) * Number(line.quantity) * 100);
        const tax = sampleTaxes.find((item) => item.id === line.tax_id)?.amount ?? 0;
        return sum + net + Math.round(net * tax / 100);
      }, 0);
      documents.unshift({
        ...header, id: draft.client_ref, state: 'draft', payment_state: 'not_paid', amount_total: (cents / 100).toFixed(2),
        contact_name: contacts.find((contact) => contact.id === header.contact_id)?.name, lines,
      });
      return draft.client_ref;
    },
    async rehearse() { return { entry_lines: [] }; },
    async post(company, id) {
      const doc = documents.find((row) => row.id === id);
      doc.state = 'posted';
      doc.number ??= `DEMO-${String(documents.indexOf(doc) + 1).padStart(3, '0')}`;
    },
  };
}

export function documentState(doc, asOf = demoToday) {
  if (doc.state !== 'posted') return doc.state;
  if (!['sale_invoice', 'purchase_invoice'].includes(doc.doc_type)) return 'posted';
  if (['paid', 'overpaid', 'reversed'].includes(doc.payment_state)) return doc.payment_state;
  if ((doc.due_date ?? doc.document_date) < asOf) return 'overdue';
  return doc.payment_state;
}

