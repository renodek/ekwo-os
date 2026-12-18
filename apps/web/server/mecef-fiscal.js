export const mecefProblem = (status, message) => Object.assign(new Error(message), { status });
export const groups = ['A', 'B', 'C', 'D', 'E', 'F'];
export const paymentTypes = ['ESPECES', 'VIREMENT', 'CARTEBANCAIRE', 'MOBILEMONEY', 'CHEQUES', 'CREDIT', 'AUTRE'];
const defaults = { 'BJ-S-18': 'B', 'BJ-S-18-SRV': 'B', 'BJ-S-EXO': 'A', 'BJ-S-EXP': 'C' };
const ifuPattern = /^\d{13}$/;
const byGroup = Object.fromEntries(groups.map((group) => [group, 'ta' + group.toLowerCase()]));
const bad = (message) => mecefProblem(422, message);
const round = (n, d) => (n + d / 2n) / d;

function exactAmount(value, label) {
  const text = String(value ?? '');
  if (!/^\d+(?:\.0+)?$/.test(text) || !Number.isSafeInteger(Number(text))) {
    throw bad(label + ' doit être un montant positif ou nul en francs CFA entiers.');
  }
  return Number(text);
}

function quantityRatio(value, label) {
  const match = /^(\d{1,10})(?:\.(\d{1,6}))?$/.exec(String(value ?? ''));
  if (!match || Number(value) <= 0) throw bad(label + ' a une quantité non représentable.');
  const decimals = match[2] ?? '';
  return { n: BigInt(match[1] + decimals), d: 10n ** BigInt(decimals.length) };
}

function unitPrice(total, ratio, label) {
  const price = round(BigInt(total) * ratio.d, ratio.n);
  if (price > BigInt(Number.MAX_SAFE_INTEGER) || round(price * ratio.n, ratio.d) !== BigInt(total)) {
    throw bad(label + ' : le total TTC comptabilisé ne correspond à aucun prix unitaire entier accepté par e-MECeF.');
  }
  return Number(price);
}

const taxKey = (row) => [row.tax_id, row.vat_category, Number(row.vat_rate ?? row.tax_rate ?? 0)].join(':');

export function fiscalLines(document) {
  const taxGroups = new Map(document.taxes.map((tax) => [taxKey(tax), {
    code: tax.tax_code, base: exactAmount(tax.base_amount, 'Assiette comptable'),
    charged: exactAmount(tax.tax_charged ?? tax.tax_amount, 'TVA facturée'),
    assignedBase: 0, assignedTax: 0,
  }]));
  return document.lines.filter((line) => line.line_type === 'product').map((line) => {
    const group = taxGroups.get(taxKey(line));
    const base = exactAmount(line.amount_untaxed, line.item_name ?? 'Montant HT');
    let total = base;
    if (group?.charged && group.base) {
      // Allocate the ledger's rounded group VAT in line order and conserve its exact total.
      group.assignedBase += base;
      const allocated = Number(round(BigInt(group.assignedBase) * BigInt(group.charged), BigInt(group.base)));
      total += allocated - group.assignedTax;
      group.assignedTax = allocated;
    }
    if (line.unit_price_includes_tax && line.amount_incl_tax != null) {
      total = exactAmount(line.amount_incl_tax, line.item_name ?? 'Montant TTC');
    }
    return {
      id: line.document_line_id, name: line.item_name, code: line.seller_item_identifier,
      quantity: line.quantity, total, taxRate: line.vat_rate,
      suggestedGroup: defaults[group?.code] ?? '',
    };
  });
}

export function makeFiscalInvoice(document, choices, config, references, original) {
  const { header } = document;
  if (header.state !== 'posted' || !['sale_invoice', 'sale_credit_note'].includes(header.doc_type)
      || header.country !== 'BJ' || header.currency_code !== 'XOF') {
    throw bad('Sélectionne une vente ou un avoir béninois comptabilisé en XOF.');
  }
  if (String(header.seller_vat_number ?? '').trim() !== config.ifu || !ifuPattern.test(config.ifu)) {
    throw bad('L’IFU du vendeur dans le dossier doit correspondre à celui de la machine e-MECeF.');
  }
  const credit = header.doc_type === 'sale_credit_note';
  const exported = credit ? original?.request?.type === 'EV' : choices.export === true;
  const type = credit ? (exported ? 'EA' : 'FA') : (exported ? 'EV' : 'FV');
  if (!references.invoiceTypes.some((item) => item?.type === type)) throw bad('Type de facture indisponible sur la machine e-MECeF.');
  const reference = credit ? original?.security?.codeMECeFDGI?.replaceAll('-', '') : undefined;
  if (credit && !/^[A-Za-z0-9]{24}$/.test(reference ?? '')) {
    throw bad('L’avoir requiert le code MECeF/DGI de la facture d’origine certifiée sur cette installation.');
  }

  const lines = fiscalLines(document);
  const settings = Array.isArray(choices.lines) ? choices.lines : [];
  const selected = new Map(settings.map((line) => [line?.id, line]));
  if (lines.length < 1 || lines.length > 100 || settings.length !== lines.length || selected.size !== lines.length
      || lines.some((line) => !selected.has(line.id))) throw bad('Choisis un traitement fiscal pour chaque ligne comptable.');
  const expected = { total: exactAmount(header.amount_total, 'Total TTC'), vat: 0, aib: 0, ts: 0, groups: Object.fromEntries(groups.map((g) => [g, 0])) };
  for (const tax of document.taxes) {
    const value = Number(tax.tax_amount ?? 0);
    if (!Number.isFinite(value) || value < 0) throw bad('Le détail des taxes comptabilisées est invalide.');
    if (value > 0) expected.vat += exactAmount(tax.tax_amount, 'Montant de TVA comptabilisé');
  }

  const items = [];
  const specific = [];
  let goods = 0;
  for (const line of lines) {
    const choice = selected.get(line.id);
    const label = line.name || 'Ligne comptable';
    const booked = exactAmount(line.total, label);
    const rate = Number(line.taxRate ?? 0);
    const role = choice.role;
    if (role === 'aib' || role === 'specific') {
      if (rate !== 0 || booked <= 0) throw bad(label + ' : une ligne dédiée à ce prélèvement doit avoir un montant positif et un taux de TVA nul.');
      if (role === 'aib') {
        expected.aib += booked;
      } else {
        specific.push({ target: choice.target, booked, label });
        expected.ts += booked;
      }
      continue;
    }
    if (role !== 'item' && role !== 'stay') throw bad(label + ' : traitement de ligne inconnu.');
    const group = choice.group;
    const groupRate = typeof group === 'string' ? references.taxGroups[group.toLowerCase()] : undefined;
    if (!groups.includes(group) || !Number.isFinite(groupRate) || !Number.isFinite(rate) || rate !== groupRate) {
      throw bad(label + ' : le groupe choisi et le taux comptable doivent correspondre au référentiel de la machine.');
    }
    if ((group === 'C' && !exported) || (exported && ['B', 'D'].includes(group))) {
      throw bad(label + ' : le groupe fiscal ne correspond pas au type de vente choisi.');
    }
    const ratio = quantityRatio(line.quantity, label);
    items.push({
      id: line.id,
      ...(line.code ? { code: line.code } : {}),
      name: label, price: unitPrice(booked, ratio, label), quantity: Number(line.quantity), taxGroup: group,
    });
    goods += booked;
    expected.groups[group] += booked;
  }
  for (const levy of specific) {
    const item = items.find((entry) => entry.id === levy.target);
    if (!item) throw bad(levy.label + ' : rattache la taxe spécifique à un article fiscal de cette facture.');
    item.taxSpecific = (item.taxSpecific ?? 0) + levy.booked;
  }
  if (!items.length || goods + expected.aib + expected.ts !== expected.total) {
    throw bad('La somme des articles et prélèvements doit correspondre exactement au total TTC comptabilisé.');
  }
  const aib = choices.aib || undefined;
  const aibRate = ['A', 'B'].includes(aib) ? references.taxGroups['aib' + aib] : undefined;
  if ((expected.aib > 0 && !(aibRate > 0)) || (aib && expected.aib === 0)) {
    throw bad('Le groupe AIB de la machine et une ligne d’AIB comptabilisée sont requis ensemble.');
  }
  const payment = Array.isArray(choices.payments) ? choices.payments : [];
  if (!payment.length || payment.length > 10 || payment.some((row) => !paymentTypes.includes(row?.name)
      || !references.paymentTypes.some((entry) => entry?.type === row.name))) throw bad('Choisis un mode de paiement autorisé par e-MECeF.');
  const splits = payment.map((row) => ({ name: row.name, amount: exactAmount(row.amount, 'Montant par mode de paiement') }));
  if (splits.reduce((sum, row) => sum + row.amount, 0) !== expected.total) throw bad('Les paiements doivent totaliser le montant TTC.');

  const buyerIfu = String(header.buyer_vat_number ?? '').trim();
  if (buyerIfu && !ifuPattern.test(buyerIfu)) throw bad('L’IFU du client doit comporter 13 chiffres.');
  const address = [header.buyer_address_line1, header.buyer_address_line2, header.buyer_postal_code, header.buyer_city].filter(Boolean).join(', ');
  const payload = {
    ifu: config.ifu, type, ...(aib ? { aib } : {}),
    items: items.map(({ id, ...item }) => item),
    client: {
      ...(buyerIfu ? { ifu: buyerIfu } : {}), ...(header.buyer_name ? { name: header.buyer_name } : {}),
      ...(header.buyer_email ? { contact: header.buyer_email } : {}), ...(address ? { address } : {}),
    },
    operator: { name: config.operator },
    payment: splits,
    ...(reference ? { reference } : {}),
  };
  const fiscalItems = Object.fromEntries(items.map(({ id, ...item }) => [id, item]));
  return { payload, expected, aibRate, fiscalItems };
}

export function fiscalDifferences(expected, totals) {
  const vat = Number.isSafeInteger(totals.vab) && Number.isSafeInteger(totals.vad) ? totals.vab + totals.vad : null;
  const values = [
    ['Total TTC', expected.total, totals.total],
    ['TVA B + D', expected.vat, vat],
    ['AIB', expected.aib, totals.aib],
    ['Taxe spécifique', expected.ts, totals.ts],
  ];
  // v1 does not say whether a specific levy is included in the group totals.
  if (expected.ts === 0) for (const group of groups) values.push(['Groupe ' + group, expected.groups[group], totals[byGroup[group]]]);
  return values.filter(([, books, dgi]) => books !== dgi)
    .map(([label, comptabilise, dgi]) => ({ label, comptabilise, dgi: Number.isSafeInteger(dgi) ? dgi : null }));
}
