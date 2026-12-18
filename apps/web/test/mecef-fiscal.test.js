import assert from 'node:assert/strict';
import test from 'node:test';
import { fiscalDifferences, fiscalLines, makeFiscalInvoice } from '../server/mecef-fiscal.js';

const config = { ifu: '9999900000001', operator: 'Recette' };
const refs = {
  taxGroups: { a: 0, b: 18, c: 0, d: 18, e: 0, f: 0, aibA: 1, aibB: 5 },
  invoiceTypes: ['FV', 'FA', 'EV', 'EA'].map((type) => ({ type })),
  paymentTypes: ['CREDIT', 'ESPECES'].map((type) => ({ type })),
};
const header = { country: 'BJ', currency_code: 'XOF', state: 'posted', doc_type: 'sale_invoice',
  seller_vat_number: config.ifu, buyer_name: 'Client', buyer_vat_number: '9999900000002' };
const line = (id, base, quantity, vat = 0) => ({
  document_line_id: id, item_name: id, line_type: 'product', tax_id: vat ? 'tva' : 'zero',
  amount_untaxed: String(base), quantity: String(quantity), vat_rate: String(vat),
});
const tax = (base, charged, rate = 18) => ({
  tax_id: 'tva', tax_code: 'BJ-S-18', base_amount: String(base), tax_amount: String(charged),
  tax_charged: String(charged), tax_rate: String(rate),
});
const options = (total, lines, extras = {}) => ({ lines, payments: [{ name: 'CREDIT', amount: total }], ...extras });
const item = (id, group, role = 'item') => ({ id, group, role });
const totals = (values) => ({ taa: 0, tab: 0, tac: 0, tad: 0, tae: 0, taf: 0, vab: 0, vad: 0, aib: 0, ts: 0, ...values });

test('TTC par ligne depuis la TVA facturée, quantité fractionnaire et concordance de A/B', () => {
  const document = {
    header: { ...header, amount_total: '1480' },
    lines: [line('biens', 1000, 1, 18), line('exonéré', 300, 1.5)],
    taxes: [tax(1000, 180)],
  };
  const result = makeFiscalInvoice(document, options(1480, [item('biens', 'B'), item('exonéré', 'A')]), config, refs);
  assert.deepEqual(result.payload.items, [
    { name: 'biens', price: 1180, quantity: 1, taxGroup: 'B' },
    { name: 'exonéré', price: 200, quantity: 1.5, taxGroup: 'A' },
  ]);
  assert.deepEqual(fiscalDifferences(result.expected, totals({ total: 1480, taa: 300, tab: 1180, vab: 180 })), []);
  assert.equal(fiscalDifferences(result.expected, totals({ total: 1479, taa: 300, tab: 1180, vab: 180 }))[0].label, 'Total TTC');
});

test('groupe D, AIB selon le référentiel, taxe spécifique et taxe de séjour sur lignes comptabilisées', () => {
  const document = {
    header: { ...header, amount_total: '1270' },
    lines: [line('Article', 1000, 1, 18), line('Taxe spécifique', 30, 1), line('AIB', 50, 1), line('Taxe de séjour', 10, 1)],
    taxes: [tax(1000, 180)],
  };
  const settings = options(1270, [
    item('Article', 'D'), { ...item('Taxe spécifique', '', 'specific'), target: 'Article' },
    item('AIB', '', 'aib'), item('Taxe de séjour', 'A', 'stay'),
  ], { aib: 'B' });
  const result = makeFiscalInvoice(document, settings, config, refs);
  assert.equal(result.payload.items[0].taxSpecific, 30);
  assert.equal(result.payload.items[1].name, 'Taxe de séjour');
  assert.equal(result.aibRate, 5);
  assert.equal(result.payload.aib, 'B');
  assert.deepEqual(fiscalDifferences(result.expected, totals({ total: 1270, vad: 180, aib: 50, ts: 30 })), []);
  const latest = makeFiscalInvoice(document, settings, config, { ...refs, taxGroups: { ...refs.taxGroups, aibB: 3 } });
  assert.equal(latest.aibRate, 3);
});

test('exportation C/E/F et références pour avoirs FA et EA', () => {
  const document = { header: { ...header, amount_total: '600' }, lines: [
    line('C', 100, 1), line('E', 200, 1), line('F', 300, 1),
  ], taxes: [] };
  const chosen = options(600, [item('C', 'C'), item('E', 'E'), item('F', 'F')], { export: true });
  const exported = makeFiscalInvoice(document, chosen, config, refs);
  assert.equal(exported.payload.type, 'EV');
  const note = { ...document, header: { ...document.header, doc_type: 'sale_credit_note' } };
  const original = { request: { type: 'EV' }, security: { codeMECeFDGI: 'ABCD-EFGH-IJKL-MNOP-QRST-UVWX' } };
  const refund = makeFiscalInvoice(note, chosen, config, refs, original);
  assert.equal(refund.payload.type, 'EA');
  assert.equal(refund.payload.reference, 'ABCDEFGHIJKLMNOPQRSTUVWX');
  assert.equal(makeFiscalInvoice(note, { ...chosen, lines: [item('C', 'A'), item('E', 'E'), item('F', 'F')] }, config, refs,
    { ...original, request: { type: 'FV' } }).payload.type, 'FA');
  assert.throws(() => makeFiscalInvoice(note, chosen, config, refs), /facture d’origine/);
});

test('un groupe incohérent, une somme différente ou un prix impossible sont refusés', () => {
  const document = { header: { ...header, amount_total: '100' }, lines: [line('Article', 100, 3)], taxes: [] };
  assert.throws(() => makeFiscalInvoice(document, options(100, [item('Article', 'A')]), config, refs), /prix unitaire entier/);
  assert.throws(() => makeFiscalInvoice(document, options(100, [item('Article', 'B')]), config, refs), /taux comptable/);
  const one = { ...document, lines: [line('Article', 100, 1)] };
  assert.throws(() => makeFiscalInvoice(one, options(99, [item('Article', 'A')]), config, refs), /paiements/);
});

test('la répartition de TVA du groupe conserve le total arrondi du journal', () => {
  const document = { lines: [line('a', 3, 1, 18), line('b', 3, 1, 18)], taxes: [tax(6, 1)] };
  assert.deepEqual(fiscalLines(document).map((entry) => entry.total), [4, 3]);
});
