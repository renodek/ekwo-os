import { trialBalance } from '../../../packages/core/src/books/reports.ts';
import { taxReturn } from '../../../packages/core/src/books/declarations.ts';
import { financialAnalysis } from '../../../packages/core/src/books/financial-statements.ts';
import { createContact } from '../../../packages/core/src/books/contacts.ts';
import { today, pageSize } from '../src/shared.js';

const docColumns = ['id', 'client_ref', 'doc_type', 'number', 'supplier_reference', 'contact_id', 'document_date', 'due_date', 'state', 'payment_state', 'currency_code', 'amount_total::text'];
const scoped = (id) => ({ column: 'company_id', op: 'eq', value: id });
const eq = (column, value) => ({ column, op: 'eq', value });
const between = (column, range) => [
  { column, op: 'gte', value: range.from }, { column, op: 'lte', value: range.to },
];
const saleTypes = ['sale_invoice', 'sale_credit_note', 'sale_quote'];
const purchaseTypes = ['purchase_invoice', 'purchase_credit_note', 'purchase_order'];

export function postgresBooks(backend) {
  const read = (table, columns, where, options = {}) => backend.select({ table, columns, where, ...options });
  const rpc = (name, args) => backend.rpc(name, args);
  const dates = (company, range) => ({ p_company_id: company.id, p_from: range.from, p_to: range.to });
  const companyRows = () => read('companies', ['id', 'name', 'currency_code', 'country'], [], { order: [{ column: 'name' }] });
  const nameDocuments = async (company, rows) => {
    const ids = [...new Set(rows.map((row) => row.contact_id).filter(Boolean))];
    if (!ids.length) return rows;
    const people = await read('contacts', ['id', 'name'], [scoped(company.id), { column: 'id', op: 'in', value: ids }]);
    const names = new Map(people.map((person) => [person.id, person.name]));
    return rows.map((row) => ({ ...row, contact_name: names.get(row.contact_id) }));
  };
  const pageRead = async (table, columns, where, order, offset) => {
    const rows = await read(table, columns, where, { order, offset, limit: pageSize + 1 });
    return { rows: rows.slice(0, pageSize), more: rows.length > pageSize };
  };
  const descending = (column) => [{ column, ascending: false }, { column: 'id' }];
  const readDocs = async (company, range, offset, filters = []) => {
    const page = await pageRead('documents', docColumns,
      [scoped(company.id), ...between('document_date', range), ...filters], descending('document_date'), offset);
    return { ...page, rows: await nameDocuments(company, page.rows) };
  };

  const api = {
    companies: companyRows,
    documents: readDocs,
    async createContact(company, input) {
      const args = { ...input, company_id: company.id };
      try {
        return await backend.isolated((isolated) => createContact(isolated, args));
      } catch (error) {
        if (error.code !== '23505') throw error;
        const [existing] = await read('contacts', ['id'], [scoped(company.id), eq('client_ref', args.client_ref)]);
        if (!existing) throw error;
        return { contact: existing, replayed: true };
      }
    },
    async load(page, company, range, offset, filter) {
      const tenant = scoped(company.id);
      const args = { company_id: company.id, ...range };
      if (page === 'dashboard') {
        const reads = [
          (scopedBackend) => postgresBooks(scopedBackend).documents(company, range, 0),
          (scopedBackend) => financialAnalysis(scopedBackend, args),
          (scopedBackend) => scopedBackend.rpc('financial_analysis_by_month', dates(company, range)),
          (scopedBackend) => scopedBackend.rpc('owed_on_documents', { p_company_id: company.id, p_on: today() }),
        ];
        const parts = [];
        const errors = [];
        for (const readPart of reads) {
          try { parts.push(await backend.isolated(readPart)); }
          catch (error) { errors.push(error); parts.push(null); }
        }
        if (errors.length === reads.length) throw errors[0];
        const [docs, analysis, monthly, owed] = parts;
        return { documents: docs?.rows.slice(0, 5), analysis: analysis?.aggregates, monthly, owed };
      }
      if (page === 'sales' || page === 'purchases') {
        const filters = [{ column: 'doc_type', op: 'in', value: page === 'sales' ? saleTypes : purchaseTypes }];
        if (filter === 'draft') filters.push(eq('state', 'draft'));
        if (filter === 'overdue') filters.push(eq('state', 'posted'), eq('doc_type', page === 'sales' ? 'sale_invoice' : 'purchase_invoice'),
          { column: 'payment_state', op: 'in', value: ['not_paid', 'partially_paid'] }, { column: 'effective_due_date', op: 'lt', value: today() });
        if (filter === 'paid') filters.push(eq('state', 'posted'), eq('payment_state', 'paid'));
        return readDocs(company, range, offset, filters);
      }
      if (page === 'contacts') return pageRead('contacts', ['id', 'name', 'contact_type', 'email', 'phone'], [tenant, { column: 'merged_into', op: 'is', value: null }], [{ column: 'name' }, { column: 'id' }], offset);
      if (page === 'bank') {
        const [transactions, accounts] = await Promise.all([
          pageRead('bank_transactions', ['id', 'transaction_date', 'description', 'amount::text', 'currency_code', 'state'], [tenant, ...between('transaction_date', range), ...(filter ? [eq('state', filter)] : [])], descending('transaction_date'), offset),
          read('bank_accounts', ['name', 'bank_name', 'currency_code'], [tenant, eq('active', true)], { order: [{ column: 'name' }] }),
        ]);
        return { ...transactions, accounts };
      }
      if (page === 'tax') {
        const result = await taxReturn(backend, args);
        return { rows: result.boxes.filter((row) => !row.hidden).sort((a, b) => a.print_sequence - b.print_sequence), report: result.report_code, filing: result.filing };
      }
      if (page === 'ledger') {
        const { rows } = await backend.rpcPage('journal_book', { ...dates(company, range), p_journal_ids: null }, undefined, { offset, limit: pageSize + 1 });
        return { rows: rows.slice(0, pageSize), more: rows.length > pageSize };
      }
      const result = await trialBalance(backend, args);
      return { rows: result.accounts, totals: result.totals };
    },
    async options(company) {
      const scope = scoped(company.id);
      const [contacts, accounts, taxes] = await Promise.all([
        read('contacts', ['id', 'name', 'contact_type'], [scope, eq('active', true), { column: 'merged_into', op: 'is', value: null }], { order: [{ column: 'name' }] }),
        read('accounts', ['id', 'code', 'name', 'internal_group', 'account_type'], [scope, eq('deprecated', false)], { order: [{ column: 'code' }] }),
        read('taxes', ['id', 'code', 'name', 'applies_to'], [scope, eq('active', true)], { order: [{ column: 'code' }] }),
      ]);
      return { contacts, accounts, taxes };
    },
    async detail(company, id) {
      const [headers, lines] = await Promise.all([
        read('documents', docColumns, [scoped(company.id), eq('id', id)]),
        read('document_lines', ['name', 'quantity::text', 'unit_price::text'], [scoped(company.id), eq('document_id', id)], { order: [{ column: 'sequence' }] }),
      ]);
      const [doc] = await nameDocuments(company, headers);
      if (!doc) throw new Error('Document introuvable dans ce dossier.');
      return { doc, lines };
    },
    async create(company, draft) {
      const key = [scoped(company.id), eq('client_ref', draft.client_ref)];
      const existing = await read('documents', ['id'], key);
      if (existing.length) return existing[0].id;
      try {
        const [id] = await backend.isolated((isolated) =>
          isolated.rpc('create_document', { p_document: { ...draft.header, client_ref: draft.client_ref }, p_lines: draft.lines }));
        if (!id) throw new Error('Le moteur n’a renvoyé aucun identifiant de document.');
        return id;
      } catch (error) {
        const replay = await read('documents', ['id'], key).catch(() => []);
        if (replay.length) return replay[0].id;
        throw error;
      }
    },
    async rehearse(company, id) {
      await api.detail(company, id);
      const [result] = await rpc('rehearse_post_document', { p_document_id: id });
      return result;
    },
    async post(company, id) {
      await api.detail(company, id);
      await rpc('post_document', { p_document_id: id });
    },
  };

  return api;
}
