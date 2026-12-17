import { icon } from './icons.js';

export const escape = (value) => String(value ?? '').replace(/[&<>"']/g, (ch) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[ch]);
const yearMonth = new Intl.DateTimeFormat('fr-FR', { month: 'short', timeZone: 'UTC' });
const dayMonth = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const fullMonth = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const formatDate = (date, formatter) => {
  if (!date) return '—';
  const day = new Date(date.slice(0, 10) + 'T00:00:00Z');
  return Number.isNaN(day.valueOf()) ? '—' : formatter.format(day);
};
export const shortDate = (date) => formatDate(date, dayMonth);
export const monthName = (date) => formatDate(date, fullMonth);
export const money = (amount, currency = 'EUR', whole = false) => {
  if (amount == null || amount === '') return '—';
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency', currency: currency || 'EUR',
    ...(whole ? { maximumFractionDigits: 0 } : {}),
  }).format(amount);
};
export const label = {
  draft: 'Brouillon', posted: 'Comptabilisé', paid: 'Payé', not_paid: 'À encaisser', partially_paid: 'Partiel',
  overdue: 'En retard', overpaid: 'Trop-perçu', reversed: 'Extourné', cancelled: 'Annulé',
  pending: 'À rapprocher', reconciled: 'Rapproché', ignored: 'Ignoré',
  customer: 'Client', supplier: 'Fournisseur', both: 'Client et fournisseur', employee: 'Salarié', other: 'Autre',
  sale_invoice: 'Facture de vente', purchase_invoice: 'Facture fournisseur', sale_credit_note: 'Avoir client',
  purchase_credit_note: 'Avoir fournisseur', sale_quote: 'Devis', purchase_order: 'Commande fournisseur',
};
export const badge = (key) => `<span class="badge ${escape(key)}"><i></i>${escape(label[key] ?? key ?? '—')}</span>`;

export const sections = {
  dashboard: ['Vue d’ensemble', 'grid', 'Les chiffres clés et les priorités de ton dossier.'],
  sales: ['Ventes', 'file', 'Factures clients, avoirs et devis.'],
  purchases: ['Achats', 'bag', 'Factures fournisseurs, avoirs et commandes.'],
  bank: ['Banque', 'bank', 'Consulte tes comptes et les opérations importées.'],
  contacts: ['Contacts', 'users', 'Retrouve les clients et fournisseurs de ce dossier.'],
  ledger: ['Journal', 'book', 'Consulte les lignes des écritures comptabilisées.'],
  tax: ['Fiscalité', 'tax', 'Lis les cases calculées par le moteur à partir du journal.'],
  reports: ['Balance', 'chart', 'Vérifie les mouvements et soldes par compte.'],
  subscription: ['Abonnement', 'wallet', 'Gère ton accès à Easy Compta et retrouve tes paiements.'],
  pricing: ['Tarification', 'settings', 'Définis le prix des nouvelles souscriptions.'],
  integrations: ['Intégrations', 'settings', 'Synchronise les relevés, transmets les documents et interroge les chiffres.'],
};

export function dashboard(data, company, documentTable) {
  const currency = company.currency_code;
  const find = (key) => data.analysis?.find((row) => row.aggregate === key)?.amount;
  const owed = data.owed?.filter((row) => row.side === 'sale') ?? [];
  const homeDebt = owed.find((row) => row.currency_code === currency)?.owed;
  const foreignDebt = owed.filter((row) => row.currency_code !== currency).length;
  const kpis = [
    ['wallet', 'Trésorerie', find('cash'), 'Solde comptable en fin de période', 'teal'],
    ['chart', 'Chiffre d’affaires', find('revenue'), 'Produits de la période', 'sand'],
    ['file', 'Créances clients', homeDebt ?? (data.owed ? 0 : null), foreignDebt ? `+${foreignDebt} autre(s) devise(s)` : 'Factures ouvertes à ce jour', 'peach'],
    ['northeast', 'Résultat net', find('net_result'), 'Résultat de la période', 'sage'],
  ];
  return `
    <div class="metrics">${kpis.map(([symbol, title, value, hint, tone]) => `
      <article class="metric card">
        <div class="metric-top"><span class="tile ${tone}">${icon(symbol, 18)}</span><span>${title}</span></div>
        <strong>${escape(money(value, currency))}</strong><small>${hint}</small>
      </article>`).join('')}</div>
    <div class="dashboard-grid">
      <section class="card chart-card">
        <header class="card-head"><div><h2>Activité financière</h2><p>Chiffre d’affaires et résultat net par mois</p></div><span class="currency">${escape(currency)}</span></header>
        ${chart(data.monthly, currency)}
      </section>
      <section class="card priorities">
        <header class="card-head"><div><h2>À traiter</h2><p>Accès rapide aux contrôles du dossier</p></div></header>
        ${priority('file', 'peach', 'Factures à relire', 'Vérifier les brouillons avant de comptabiliser', 'sales', 'draft', data.counts?.drafts)}
        ${priority('bank', 'sage', 'Opérations à rapprocher', 'Consulter les mouvements bancaires en attente', 'bank', 'pending', data.counts?.pending)}
        ${priority('clock', 'sand', 'Créances échues', 'Contrôler les factures clients en retard', 'sales', 'overdue', data.counts?.overdue)}
      </section>
    </div>
    <section class="card activity">
      <header class="card-head"><div><h2>Documents récents</h2><p>Derniers documents de la période</p></div><button class="secondary" data-route="sales">Voir les ventes ${icon('right', 16)}</button></header>
      ${data.documents ? documentTable(data.documents) : empty('Documents indisponibles pour ce dossier.')}
    </section>`;
}

function priority(symbol, tone, title, text, route, filter, count) {
  return `<button class="priority" data-route="${route}" data-filter="${filter}" data-current-work="true">
    <span class="tile ${tone}">${icon(symbol, 17)}</span><span><strong>${title}</strong><small>${text}</small></span>
    ${count == null ? '' : `<span class="count">${count}</span>`}${icon('right', 16)}
  </button>`;
}

function chart(rows, currency) {
  if (!rows?.length) return empty(rows ? 'Aucune donnée d’analyse sur cette période.' : 'Analyse mensuelle indisponible pour ce dossier.');
  const groups = new Map();
  for (const row of rows) {
    if (!['revenue', 'net_result'].includes(row.aggregate) || row.amount == null) continue;
    if (!groups.has(row.month)) groups.set(row.month, {});
    groups.get(row.month)[row.aggregate] = row.amount;
  }
  const series = [...groups].sort(([a], [b]) => a.localeCompare(b));
  if (!series.length) return empty('Aucun agrégat disponible sur cette période.');
  const amounts = series.flatMap(([, group]) => Object.values(group).map(Number));
  const rawSpan = Math.max(0, ...amounts) - Math.min(0, ...amounts);
  const power = 10 ** Math.floor(Math.log10(rawSpan || 1));
  const step = Math.max(power / 4, Math.ceil(rawSpan / (4 * power / 4)) * power / 4);
  const max = Math.max(0, Math.ceil(Math.max(...amounts) / step) * step);
  const min = Math.min(0, Math.floor(Math.min(...amounts) / step) * step);
  const domain = max - min || 1;
  const zero = -min / domain * 100;
  const ticks = Array.from({ length: 5 }, (_, index) => max - domain * index / 4);
  return `<div class="chart-space" aria-label="Graphique mensuel">
    <div class="axis">${ticks.map((tick) => `<span>${escape(money(max === min ? 0 : tick, currency, true))}</span>`).join('')}</div>
    <div class="plot-wrap"><div class="plot" style="--months:${series.length}">
      ${series.map(([month, group]) => `<div class="bar-group">
        ${['revenue', 'net_result'].map((key) => {
          const amount = group[key];
          if (amount == null) return '<span class="bar-slot"></span>';
          const bottom = Math.min(zero, (Number(amount) - min) / domain * 100);
          const height = Math.abs(Number(amount)) / domain * 100;
          const caption = `${monthName(month)} · ${key === 'revenue' ? 'Chiffre d’affaires' : 'Résultat net'} · ${money(amount, currency)}`;
          return `<span class="bar-slot"><button class="bar ${key}" type="button" style="--bottom:${bottom}%;--height:${height}%" title="${escape(caption)}" aria-label="${escape(caption)}"><span>${escape(money(amount, currency))}</span></button></span>`;
        }).join('')}
      </div>`).join('')}
    </div><div class="months" style="--months:${series.length}">${series.map(([month]) => `<span>${escape(formatDate(month, yearMonth))}</span>`).join('')}</div></div>
  </div>
  <div class="legend"><span><i></i> Chiffre d’affaires</span><span><i></i> Résultat net</span></div>`;
}

export const empty = (text) => `<div class="empty">${icon('file', 25)}<p>${escape(text)}</p></div>`;

export function table(headers, rows) {
  if (!rows.length) return empty('Aucune donnée à afficher.');
  return `<div class="table-scroll"><table><thead><tr>${headers.map((header) => `<th scope="col">${escape(header)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${row.map((cell) => `<td>${cell}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
