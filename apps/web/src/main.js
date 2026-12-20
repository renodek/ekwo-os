import './style.css';
import logo from '../../../docs/brand/easy-compta.png';
import { icon } from './icons.js';
import { helpButton } from './help.js';
import { demoBackend, demoToday, documentState } from './data.js';
import { pageSize, today } from './shared.js';
import { integrationResult, integrationsView } from './integrations.js';
import { displayAnnual, pricingView, subscriptionView } from './subscription.js';
import { fiscalChoices, mecefPanel, paymentRow } from './mecef.js';
import { getStatus, getSession, login, signup, remote } from './api.js';
import { escape, shortDate, monthName, sections, label, badge, dashboard, table, empty, money } from './views.js';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const helpDialog = document.querySelector('#help-dialog');
const live = document.querySelector('#announcement');
const demo = demoBackend();
const periodEnd = (date) => {
  const [year, month] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
};
const periods = (date) => ({
  normal: { from: date.slice(0, 4) + '-01-01', to: date },
  tax: { from: date.slice(0, 7) + '-01', to: periodEnd(date) },
});
const state = {
  api: demo, live: false, companies: await demo.companies(), company: null,
  page: 'dashboard', range: periods(demoToday), filter: '', offset: 0, data: null,
  request: 0, error: '', menu: false, email: '',
};
state.company = state.companies[0];
const billingPage = (page) => ['subscription', 'pricing'].includes(page);
const allowedPage = (page) => {
  if (page === 'pricing' && !state.billing?.admin) return state.live ? 'subscription' : 'dashboard';
  if (page === 'subscription' && !state.live) return 'dashboard';
  return state.live && !state.billing?.access && !billingPage(page) ? 'subscription' : page;
};
const callbackPayment = new URL(location.href).searchParams.get('paiement');
let billingMessage = '';
let billingTimer;
function watchExpiry() {
  clearTimeout(billingTimer);
  if (!state.live || !state.billing?.accessUntil || !state.billing.access) return;
  const wait = Math.max(500, Math.min(86400000, Date.parse(state.billing.accessUntil) - Date.now() + 500));
  billingTimer = setTimeout(async () => {
    const email = state.email;
    try {
      const billing = await remote.subscription();
      if (!state.live || state.email !== email) return;
      const expired = state.billing.access && !billing.access;
      state.billing = billing;
      if (expired) {
        if (dialog.open) dialog.close();
        route('subscription');
      } else watchExpiry();
    } catch { /* The server still checks access on the next request. */ }
  }, wait);
}
const contextGroups = [['PILOTAGE', ['dashboard']], ['GESTION', ['sales', 'purchases', 'bank', 'contacts']], ['COMPTABILITÉ', ['ledger', 'tax', 'reports']], ['SERVICES', ['integrations']]];
const pageFilters = {
  sales: [['', 'Tous les documents'], ['draft', 'Brouillons'], ['paid', 'Payés'], ['overdue', 'En retard']],
  purchases: [['', 'Tous les documents'], ['draft', 'Brouillons'], ['paid', 'Payés'], ['overdue', 'En retard']],
  bank: [['', 'Toutes les opérations'], ['pending', 'À rapprocher'], ['reconciled', 'Rapprochées']],
};
const asOf = () => state.live ? today() : demoToday;
const range = () => state.range[state.page === 'tax' ? 'tax' : 'normal'];
const safeMoney = (amount, currency = state.company?.currency_code) => escape(money(amount, currency));
const link = (page) => `#${page}`;
const currentPage = () => Object.hasOwn(sections, location.hash.slice(1)) ? location.hash.slice(1) : 'dashboard';
const plain = (value) => escape(value ?? '—');
const toast = (text) => {
  live.textContent = text;
  live.classList.add('visible');
  clearTimeout(toast.timeout);
  toast.timeout = setTimeout(() => live.classList.remove('visible'), 4500);
};
const letters = (name) => name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase();

function shell() {
  const [title, , description] = sections[state.page];
  const date = range();
  const period = date.from.slice(0, 7) === date.to.slice(0, 7)
    ? monthName(date.to)
    : `${shortDate(date.from)} – ${shortDate(date.to)} ${date.to.slice(0, 4)}`;
  const isDocumentPage = ['sales', 'purchases'].includes(state.page);
  const companyNavigation = state.live && !state.billing?.access ? [] : contextGroups;
  const groups = state.live ? [...companyNavigation, ['COMPTE', ['subscription', ...(state.billing?.admin ? ['pricing'] : [])]]] : contextGroups;
  app.innerHTML = `
    <a href="#content" class="skip">Aller au contenu</a>
    <aside class="sidebar ${state.menu ? 'expanded' : ''}">
      <a class="brand" href="#dashboard" aria-label="Easy Compta, accueil"><img src="${logo}" alt=""><span>Easy <b>Compta</b></span></a>
      <label class="workspace"><span class="workspace-avatar">${escape(letters(state.company?.name ?? 'EC'))}</span>
        <span><small>Dossier comptable</small><select id="company" aria-label="Dossier comptable">
          ${state.companies.length ? state.companies.map((company) => `<option value="${escape(company.id)}" ${company.id === state.company?.id ? 'selected' : ''}>${escape(company.name)}</option>`).join('') : '<option>Aucun dossier</option>'}
        </select></span>${icon('chevron', 15)}
      </label>
      <nav aria-label="Navigation principale">${groups.map(([group, routes]) => `
        <div class="nav-group"><p>${group}</p>${routes.map((route) => `<a href="${link(route)}" data-route="${route}" ${route === state.page ? 'aria-current="page"' : ''}>${icon(sections[route][1], 18)}<span>${sections[route][0]}</span></a>`).join('')}</div>`).join('')}</nav>
      <div class="sidebar-bottom">
        <button data-action="connection" class="settings">${icon('settings', 18)} Connexion et compte</button>
        <div class="profile"><span class="user-avatar">${state.live ? escape(letters(state.email)) : 'EC'}</span><div><strong>${state.live ? escape(state.email) : 'Espace de démonstration'}</strong><small>${state.live ? 'PostgreSQL · connecté' : 'Données fictives'}</small></div></div>
      </div>
    </aside>
    <div class="main-shell">
      <header class="topbar">
        <button class="icon-btn menu-button" data-action="menu" aria-label="Navigation" aria-expanded="${state.menu}">${icon('menu')}</button>
        <div class="breadcrumbs"><span>Espace comptable</span><span class="slash">/</span><strong>${title}</strong></div>
        <div class="top-actions">${!state.live || state.billing?.access ? `<button class="search" data-action="search">${icon('search', 17)}<span>Rechercher une rubrique</span><kbd>/</kbd></button>` : ''}
        ${helpButton(state.page)}
        ${state.live ? '<span class="environment live"><i></i> PostgreSQL</span>' : '<button class="environment" data-action="connection"><i></i> Démonstration</button>'}</div>
      </header>
      <main id="content" tabindex="-1">
        <section class="page-head">
          <div><p class="context">${escape(state.company?.name ?? 'Easy Compta')} <span></span> ${escape(state.company?.currency_code ?? '')}</p><h1>${title}</h1><p>${description}</p></div>
          <div class="page-actions">
            ${state.page === 'contacts' || billingPage(state.page) ? '' : `<button class="secondary date-btn" data-action="period">${icon('calendar', 17)} ${escape(period)} ${icon('chevron', 15)}</button>`}
            ${state.page === 'contacts' && state.company ? `<button class="primary" data-action="contact">${icon('plus', 19)} Nouveau contact</button>` : ''}
            ${state.page === 'dashboard' || isDocumentPage ? `<button class="primary" data-action="draft" ${state.company ? '' : 'disabled'}>${icon('plus', 19)} ${state.page === 'purchases' ? 'Facture fournisseur' : 'Nouvelle facture'}</button>` : ''}
          </div>
        </section>
        <div id="view" aria-busy="true"><div class="card loading" role="status">Chargement du dossier…</div></div>
      </main>
    </div>`;
}

function documentsTable(rows) {
  return table(['Document', 'Tiers', 'Date', 'Échéance', 'Statut', 'Montant TTC'], rows.map((row) => {
    const status = documentState(row, asOf());
    const statusCell = status === 'not_paid' && row.doc_type === 'purchase_invoice' ? '<span class="badge not_paid"><i></i>À régler</span>' : badge(status);
    return [
      `<button class="doc-link" data-document="${escape(row.id)}"><span class="file-icon">${icon('file', 16)}</span><span><strong>${plain(row.number ?? row.supplier_reference ?? 'Sans numéro')}</strong><small>${escape(label[row.doc_type] ?? row.doc_type)}</small></span></button>`,
      plain(row.contact_name), plain(shortDate(row.document_date)), plain(shortDate(row.due_date)), statusCell,
      `<strong class="amount">${safeMoney(row.amount_total, row.currency_code)}</strong>`,
    ];
  }));
}

function listTable(rows) {
  if (['sales', 'purchases'].includes(state.page)) return documentsTable(rows);
  if (state.page === 'contacts') return table(['Nom', 'Type', 'E-mail', 'Téléphone'], rows.map((row) => [
    `<strong>${plain(row.name)}</strong>`, plain(label[row.contact_type] ?? row.contact_type), plain(row.email), plain(row.phone),
  ]));
  if (state.page === 'bank') return table(['Date', 'Libellé', 'Statut', 'Montant'], rows.map((row) => [
    plain(shortDate(row.transaction_date)), plain(row.description), badge(row.state), `<strong class="amount">${safeMoney(row.amount, row.currency_code)}</strong>`,
  ]));
  if (state.page === 'tax') return table(['Case', 'Libellé', 'Montant'], rows.map((row) => [
    plain(row.box), `${plain(row.name)} ${row.computed ? '<small class="calculated">Calculée</small>' : ''}`, `<strong class="amount">${safeMoney(row.amount)}</strong>`,
  ]));
  if (state.page === 'ledger') return table(['Date', 'Journal', 'Compte', 'Libellé', 'Débit', 'Crédit'], rows.map((row) => [
    plain(shortDate(row.entry_date)), plain(row.journal_code), plain(row.account_code), plain(row.line_name ?? row.account_name), safeMoney(row.debit), safeMoney(row.credit),
  ]));
  return table(['Compte', 'Libellé', 'Débit', 'Crédit', 'Solde de clôture'], rows.map((row) => [
    plain(row.account_code), plain(row.account_name), safeMoney(row.debit), safeMoney(row.credit), safeMoney(row.closing_balance),
  ]));
}

function renderView() {
  const view = app.querySelector('#view');
  if (!view) return;
  view.setAttribute('aria-busy', 'false');
  if (billingPage(state.page) && !state.error) {
    view.innerHTML = state.page === 'pricing' ? pricingView(state.billing, billingMessage) : subscriptionView(state.billing, billingMessage);
    return;
  }
  if (!state.company && !state.error) {
    view.innerHTML = `<section class="card">${empty('Aucun dossier accessible à ce compte.')}</section>`;
    return;
  }
  if (state.error) {
    view.innerHTML = `<section class="card error-panel" role="alert"><strong>Impossible de charger cette vue.</strong><p>${escape(state.error)}</p><button class="secondary" data-action="reload">Réessayer</button></section>`;
    return;
  }
  const data = state.data;
  if (state.page === 'integrations') {
    view.innerHTML = integrationsView(data, state.range, state.live);
    return;
  }
  if (state.page === 'dashboard') {
    view.innerHTML = dashboard(data, state.company, documentsTable);
    return;
  }
  const optionList = pageFilters[state.page];
  const heading = ({ sales: 'Documents de vente', purchases: 'Documents d’achat', contacts: 'Répertoire', bank: 'Mouvements bancaires', ledger: 'Écritures comptabilisées', tax: 'Cases de la déclaration', reports: 'Balance générale' })[state.page];
  view.innerHTML = `
    ${data.accounts?.length ? `<section class="account-list">${data.accounts.map((row) => `<article class="card bank-account"><span class="tile teal">${icon('bank')}</span><div><strong>${plain(row.name)}</strong><small>${plain(row.bank_name)} · ${plain(row.currency_code)}</small></div></article>`).join('')}</section>` : ''}
    <section class="card listing">
      <header class="card-head"><div><h2>${heading}</h2><p>${data.report ? escape(data.report) : `${data.rows.length} ligne(s) affichée(s)`}</p></div>
        <div class="list-actions">${optionList ? `<label class="secondary filter">${icon('filter', 17)}<select id="filter" aria-label="Filtrer la liste">${optionList.map(([key, name]) => `<option value="${key}" ${key === state.filter ? 'selected' : ''}>${name}</option>`).join('')}</select></label>` : ''}
        ${data.rows.length ? `<button class="secondary" data-action="export">${icon('download', 17)} CSV de la vue</button>` : ''}</div></header>
      ${data.filing ? `<p class="strip">État du dépôt enregistré · ${plain(data.filing.state)}${data.filing.drifted ? ' · Écart avec le journal actuel' : ''}</p>` : ''}
      ${listTable(data.rows)}
      ${data.totals ? `<p class="strip">Total débit <strong>${safeMoney(data.totals.debit)}</strong> · Total crédit <strong>${safeMoney(data.totals.credit)}</strong></p>` : ''}
      ${state.offset || data.more ? `<div class="pager"><button class="secondary" data-action="prev" ${state.offset ? '' : 'disabled'}>Précédent</button><span>Page ${state.offset / pageSize + 1}</span><button class="secondary" data-action="next" ${data.more ? '' : 'disabled'}>Suivant</button></div>` : ''}
    </section>`;
}

async function load() {
  const request = ++state.request;
  state.data = null;
  state.error = '';
  shell();
  if (!state.company && !billingPage(state.page)) return renderView();
  try {
    if (billingPage(state.page)) {
      const billing = await remote.subscription();
      if (request !== state.request) return;
      state.billing = billing;
      watchExpiry();
      shell();
      return renderView();
    }
    const result = state.page === 'integrations'
      ? state.live ? await remote.integrations(state.company, range()) : {}
      : await state.api.load(state.page, state.company, range(), state.offset, state.filter);
    if (request !== state.request) return;
    state.data = result;
  } catch (error) {
    if (request !== state.request) return;
    state.error = error.message;
  }
  if (request === state.request) renderView();
}

function route(page, filter = '', currentWork = false) {
  if (currentWork) state.range.normal = periods(asOf()).normal;
  state.page = allowedPage(page);
  page = state.page;
  state.filter = filter;
  state.offset = 0;
  state.menu = false;
  if (location.hash !== link(page)) history.pushState(null, '', link(page));
  return load();
}

function modal(title, contents, topic = state.page) {
  dialog.innerHTML = `<div class="dialog-head"><h2>${title}</h2><div class="dialog-actions">${helpButton(topic)}<button class="icon-btn" type="button" data-action="close" aria-label="Fermer">${icon('close', 20)}</button></div></div>${contents}`;
  if (!dialog.open) dialog.showModal();
}
const errorLine = '<p class="form-error" role="alert" hidden></p>';
function formError(form, message) {
  const line = form.querySelector('.form-error');
  line.textContent = message;
  line.hidden = false;
}
const fields = (form) => Object.fromEntries(new FormData(form));
const setBusy = (form, busy) => {
  form.querySelectorAll('button').forEach((button) => { button.disabled = busy; });
  form.setAttribute('aria-busy', String(busy));
};
const changeSession = ({ api, companies, email, billing, live: isLive }, page = 'dashboard') => {
  state.api = api;
  state.companies = companies;
  state.company = companies[0] ?? null;
  state.live = isLive;
  state.email = email;
  state.billing = billing;
  billingMessage = '';
  state.range = periods(asOf());
  watchExpiry();
  return route(page);
};

async function connection() {
  modal('Connexion et compte', '<p>Chargement des paramètres…</p>', 'account');
  const current = dialog.firstElementChild;
  if (state.live) {
    modal('Connexion et compte', `<p>Dossier PostgreSQL connecté en tant que <strong>${escape(state.email)}</strong>.</p><button class="secondary" data-action="logout">Se déconnecter</button>`, 'account');
    return;
  }
  const status = await getStatus().catch(() => ({ configured: false }));
  if (!dialog.open || dialog.firstElementChild !== current) return;
  if (!status.configured) {
    modal('Connexion PostgreSQL', '<p>Cette instance affiche le dossier de démonstration. La connexion à ton VPS se configure sur le serveur Easy Compta.</p><div class="dialog-footer"><button class="primary" data-action="close">Revenir au dossier</button></div>', 'account');
    return;
  }
  modal('Connexion PostgreSQL', `<form data-form="login">
    <p>Connecte-toi pour retrouver ton entreprise et ton abonnement.</p>
    <label>Adresse e-mail<input name="email" type="email" autocomplete="username" required></label>
    <label>Mot de passe<input name="password" type="password" autocomplete="current-password" maxlength="512" required></label>
    ${errorLine}<div class="dialog-footer"><button type="button" class="secondary" data-action="signup">Créer un compte</button><button class="primary">Se connecter</button></div></form>`, 'account');
}

function registration() {
  modal('Créer ton compte', `<form data-form="signup">
    <p>Crée ton dossier au Bénin et essaie Easy Compta gratuitement pendant 14 jours.</p>
    <label>Nom de l’entreprise<input name="company" required minlength="2" maxlength="120" autocomplete="organization"></label>
    <label>Adresse e-mail<input name="email" type="email" maxlength="254" autocomplete="email" required></label>
    <label>Mot de passe<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="512" required></label>
    ${errorLine}<div class="dialog-footer"><button type="button" class="secondary" data-action="connection">J’ai déjà un compte</button><button class="primary">Démarrer l’essai</button></div>
  </form>`, 'account');
}

function periodDialog() {
  const dates = range();
  modal('Choisir la période', `<form data-form="period"><div class="form-grid">
    <label>Du<input name="from" type="date" required value="${dates.from}"></label>
    <label>Au<input name="to" type="date" required value="${dates.to}"></label></div>
    ${state.page === 'tax' ? '<p class="muted">Sélectionne la cadence de déclaration prévue dans le dossier.</p>' : ''}
    ${errorLine}<div class="dialog-footer"><button class="primary">Appliquer</button></div></form>`, 'period');
}

function searchDialog() {
  modal('Rechercher une rubrique', `<label class="visually-hidden" for="search-routes">Rubrique</label><input type="search" id="search-routes" placeholder="Ex. Factures, journal, TVA…" autocomplete="off">
    <div id="search-results" class="search-results"></div>`);
  const input = dialog.querySelector('#search-routes');
  const keywords = { sales: 'factures clients devis avoirs', purchases: 'fournisseurs dépenses', bank: 'relevés rapprochement trésorerie', tax: 'TVA impôts déclaration', ledger: 'écritures grand livre', reports: 'balance rapports' };
  const normalize = (value) => value.toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '');
  const populate = () => {
    const entries = Object.entries(sections).filter(([key, [title]]) => allowedPage(key) === key && normalize(title + ' ' + (keywords[key] ?? '')).includes(normalize(input.value.trim())));
    dialog.querySelector('#search-results').innerHTML = entries.map(([key, [title, symbol]]) => `<button data-route="${key}">${icon(symbol, 18)} ${title} ${icon('right', 16)}</button>`).join('') || '<p>Aucune rubrique trouvée.</p>';
  };
  input.addEventListener('input', populate);
  populate();
  input.focus();
}

function contactDialog() {
  modal('Nouveau contact', `<form data-form="contact">
    <input type="hidden" name="client_ref" value="${crypto.randomUUID()}">
    <div class="form-grid">
      <label>Nom<input name="name" maxlength="160" required></label>
      <label>Type<select name="contact_type">${['customer', 'supplier', 'both', 'other'].map((type) => option(type, label[type])).join('')}</select></label>
      <label>Adresse e-mail<input name="email" type="email" maxlength="254"></label>
      <label>Téléphone<input name="phone" type="tel" maxlength="50"></label>
      <label>Identifiant fiscal<input name="tax_number" maxlength="40"></label>
      <label>Adresse<input name="address_line1" maxlength="160" autocomplete="address-line1"></label>
      <label>Code postal<input name="postal_code" maxlength="24" autocomplete="postal-code"></label>
      <label>Ville<input name="city" maxlength="100" autocomplete="address-level2"></label>
      <label>Code pays (ISO)<input name="country" maxlength="2" pattern="[A-Za-z]{2}" value="${escape(state.company?.country ?? '')}" autocomplete="country"></label>
    </div>${errorLine}<div class="dialog-footer"><button class="primary">Enregistrer le contact</button></div>
  </form>`, 'contacts');
}

let composition = null;
const option = (id, name) => `<option value="${escape(id)}">${escape(name)}</option>`;
function lineEditor(config) {
  const side = config.type === 'sale_invoice' ? 'sale' : 'purchase';
  const accounts = config.options.accounts.filter((row) => row.internal_group === (side === 'sale' ? 'income' : 'expense')
    || (side === 'purchase' && row.internal_group === 'asset')
    || (side === 'sale' && config.company.country === 'BJ' && row.account_type === 'liability_current'));
  const taxes = config.options.taxes.filter((row) => [side, 'both'].includes(row.applies_to));
  return `<fieldset class="invoice-line"><legend>Ligne de facture</legend>
    <label class="line-title">Libellé<input name="name" required maxlength="256" placeholder="Prestation ou article"></label>
    <label>Quantité<input name="quantity" type="number" min="0.000001" step="0.000001" value="1" required></label>
    <label>Prix HT<input name="unit_price" type="number" min="0" step="0.000001" required></label>
    <label>Compte<select name="account_id" aria-label="Compte" required><option value="">Choisir…</option>${accounts.map((row) => option(row.id, row.code + ' · ' + row.name)).join('')}</select></label>
    <label>Taxe<select name="tax_id" aria-label="Taxe" required><option value="">Choisir…</option>${taxes.map((row) => option(row.id, row.code + ' · ' + row.name)).join('')}</select></label>
    <button class="icon-btn remove-line" type="button" aria-label="Retirer cette ligne" data-action="remove-line">${icon('close', 16)}</button>
  </fieldset>`;
}
function compositionFields(form) {
  const supplier = composition.type === 'purchase_invoice';
  const contact = form.querySelector('[name=contact_id]');
  contact.innerHTML = '<option value="">Choisir un contact</option>' + composition.options.contacts
    .filter((row) => [supplier ? 'supplier' : 'customer', 'both'].includes(row.contact_type)).map((row) => option(row.id, row.name)).join('');
  const ref = form.querySelector('[name=supplier_reference]');
  ref.required = supplier;
  ref.closest('label').hidden = !supplier;
  form.querySelector('#invoice-lines').innerHTML = lineEditor(composition);
}
async function draftDialog() {
  const company = state.company;
  if (!company) return;
  const api = state.api;
  modal('Nouvelle facture', '<p>Chargement des contacts et du plan de comptes…</p>', 'draft');
  const current = dialog.firstElementChild;
  try {
    const options = await api.options(company);
    if (!dialog.open || dialog.firstElementChild !== current) return;
    composition = { api, company, options, type: state.page === 'purchases' ? 'purchase_invoice' : 'sale_invoice', reference: crypto.randomUUID() };
    modal('Nouvelle facture', `<form data-form="draft">
      <p>Le moteur calcule les montants à l’enregistrement du brouillon.</p>
      <div class="form-grid">
        <label>Type<select name="type">${option('sale_invoice', 'Facture de vente')}${option('purchase_invoice', 'Facture fournisseur')}</select></label>
        <label>Tiers<select name="contact_id" aria-label="Tiers" required></select></label>
        <label>Date de facture<input name="document_date" type="date" value="${asOf()}" required></label>
        <label>Échéance<input name="due_date" type="date"></label>
        <label hidden>Référence fournisseur<input name="supplier_reference" maxlength="160"></label>
      </div><div id="invoice-lines"></div><button type="button" class="secondary" data-action="add-line">${icon('plus', 16)} Ajouter une ligne</button>
      ${errorLine}<div class="dialog-footer"><button class="primary">Enregistrer le brouillon</button></div></form>`, 'draft');
    const form = dialog.querySelector('form');
    form.elements.type.value = composition.type;
    compositionFields(form);
  } catch (error) {
    if (dialog.open && dialog.firstElementChild === current) modal('Nouvelle facture', `<p role="alert">${escape(error.message)}</p>`, 'draft');
  }
}

let detail = null;
async function showDocument(id) {
  const company = state.company;
  const api = state.api;
  modal('Détail de la facture', '<p>Chargement du document…</p>', 'posting');
  const current = dialog.firstElementChild;
  try {
    const result = await api.detail(company, id);
    if (!dialog.open || dialog.firstElementChild !== current) return;
    detail = { ...result, id, company, api };
    renderDetail();
  } catch (error) {
    if (dialog.open && dialog.firstElementChild === current) modal('Détail du document', `<p role="alert">${escape(error.message)}</p>`, 'posting');
  }
}

function renderDetail(confirmed = false) {
  const { doc, lines, preview } = detail;
  const rehearsal = Array.isArray(preview?.entry_lines) ? preview.entry_lines : [];
  const invoice = ['sale_invoice', 'purchase_invoice'].includes(doc.doc_type);
  modal(escape(doc.number ?? doc.supplier_reference ?? label[doc.doc_type] ?? 'Document'), `
    <div class="detail-summary"><div><strong>${plain(doc.contact_name)}</strong><p>${shortDate(doc.document_date)} · ${badge(documentState(doc, asOf()))}</p></div><strong>${safeMoney(doc.amount_total, doc.currency_code)}</strong></div>
    ${lines.length ? table(['Libellé', 'Quantité', 'Prix HT'], lines.map((row) => [plain(row.name), plain(row.quantity), safeMoney(row.unit_price, doc.currency_code)])) : ''}
    ${confirmed ? `<p class="strip">Simulation réussie. Confirme la comptabilisation de cette facture.</p>
      ${rehearsal.length ? table(['Compte', 'Débit', 'Crédit'], rehearsal.map((row) => [plain(row.account_code ?? row.account_id), safeMoney(row.debit), safeMoney(row.credit)])) : ''}` : ''}
    ${detail.mecef ? '<div class="dialog-footer"><button class="secondary" data-action="mecef-open">Facture normalisée e-MECeF</button></div>' : ''}
    ${errorLine}${invoice && doc.state === 'draft' ? `<div class="dialog-footer">
      <button class="primary" data-action="${confirmed ? 'post' : 'rehearse'}">${confirmed ? 'Confirmer la comptabilisation' : 'Simuler la comptabilisation'}</button></div>` : ''}`, 'posting');
}

let mecefView = null;
function renderMecef(context) {
  mecefView = context;
  const status = context.attempt?.state;
  let topic = 'mecef';
  if (status === 'certified') topic = 'mecef-certified';
  else if (status && !context.editable) topic = 'mecef-check';
  modal('Facture normalisée e-MECeF', mecefPanel(context, detail.doc, detail.api.mecefPdf(detail.company, detail.id)), topic);
}
async function showMecef() {
  const selected = detail;
  modal('Facture normalisée e-MECeF', '<p>Chargement de la demande…</p>', 'mecef');
  const current = dialog.firstElementChild;
  try {
    const context = await selected.api.mecef(selected.company, selected.id);
    if (dialog.open && dialog.firstElementChild === current) renderMecef(context);
  } catch (error) {
    if (dialog.open && dialog.firstElementChild === current) modal('Facture normalisée e-MECeF', `<p role="alert">${escape(error.message)}</p>`, 'mecef');
  }
}
async function runMecef(action, choices) {
  const confirmation = {
    submit: 'Envoyer cette demande à la machine e-MECeF de test ?',
    confirm: 'Confirmer définitivement cette facture sur la machine de test ?',
    cancel: 'Annuler cette demande de facture sur la machine de test ?',
    credit: 'Comptabiliser un avoir intégral dans le dossier ?',
  }[action];
  if (confirmation && !window.confirm(confirmation)) return;
  const current = dialog.firstElementChild;
  const selected = detail;
  setBusy(dialog, true);
  try {
    const result = await selected.api.mecef(selected.company, selected.id, { action, uid: action === 'recover' ? dialog.querySelector('[data-mecef-recover]')?.value : mecefView.attempt?.uid, choices });
    if (!dialog.open || dialog.firstElementChild !== current) return;
    if (action === 'credit') {
      toast('Avoir intégral comptabilisé.');
      await showDocument(result.documentId);
      return;
    }
    if (action === 'inspect') renderMecef({ ...mecefView, attempt: result });
    else await showMecef();
  } catch (error) {
    if (dialog.open && dialog.firstElementChild === current) {
      const output = dialog.querySelector('[data-mecef-error]');
      output.textContent = error.message;
      output.hidden = false;
    }
  } finally {
    if (dialog.firstElementChild === current) setBusy(dialog, false);
  }
}

function exportCsv() {
  const tables = { sales: ['number', 'supplier_reference', 'contact_name', 'document_date', 'due_date', 'doc_type', 'state', 'payment_state', 'amount_total', 'currency_code'], purchases: ['number', 'supplier_reference', 'contact_name', 'document_date', 'due_date', 'doc_type', 'state', 'payment_state', 'amount_total', 'currency_code'], bank: ['transaction_date', 'description', 'state', 'amount', 'currency_code'], contacts: ['name', 'contact_type', 'email', 'phone'], ledger: ['entry_date', 'journal_code', 'account_code', 'line_name', 'debit', 'credit'], tax: ['box', 'name', 'amount'], reports: ['account_code', 'account_name', 'debit', 'credit', 'closing_balance'] };
  const columns = tables[state.page];
  const cell = (value) => {
    let text = String(value ?? '');
    if (/^[\s]*[+=@-]/.test(text) && !/^-\d+(\.\d+)?$/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  };
  const csv = [columns, ...state.data.rows.map((row) => columns.map((column) => row[column]))].map((row) => row.map(cell).join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const download = document.createElement('a');
  download.href = url;
  download.download = `easy-compta-${state.page}-page-${state.offset / pageSize + 1}.csv`;
  download.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

document.addEventListener('click', async (event) => {
  if (event.target.closest('.skip')) {
    event.preventDefault();
    app.querySelector('#content')?.focus();
    return;
  }
  const target = event.target.closest('[data-action],[data-route],[data-document]');
  if (!target) return;
  const { route: destination, filter, document: id, action, currentWork } = target.dataset;
  if (destination) {
    event.preventDefault();
    if (dialog.open) dialog.close();
    route(destination, filter, Boolean(currentWork));
    app.querySelector('#content')?.focus({ preventScroll: true });
    return;
  }
  if (id) return showDocument(id);
  if (action === 'close') return dialog.close();
  if (action === 'mecef-open') return showMecef();
  if (action === 'mecef-command') return runMecef(target.dataset.mecefCommand);
  if (action === 'mecef-add-payment') {
    const rows = dialog.querySelector('[data-mecef-payments]');
    if (rows.children.length < 10) rows.insertAdjacentHTML('beforeend', paymentRow('', '', true));
    return;
  }
  if (action === 'mecef-remove-payment') return target.closest('.mecef-payment').remove();
  if (action === 'period') return periodDialog();
  if (action === 'search') return searchDialog();
  if (action === 'connection') return connection();
  if (action === 'signup') return registration();
  if (action === 'checkout') return startCheckout(target);
  if (action === 'verify-payment') return verifyPayment(target.dataset.payment, target);
  if (action === 'draft') return draftDialog();
  if (action === 'contact') return contactDialog();
  if (action === 'export') return exportCsv();
  if (action === 'reload') return load();
  if (action === 'menu') {
    state.menu = !state.menu;
    app.querySelector('.sidebar').classList.toggle('expanded', state.menu);
    target.setAttribute('aria-expanded', state.menu);
    return;
  }
  if (action === 'prev' || action === 'next') {
    state.offset = Math.max(0, state.offset + (action === 'next' ? pageSize : -pageSize));
    return load();
  }
  if (action === 'add-line') {
    const lines = dialog.querySelector('#invoice-lines');
    if (lines.children.length < 50) {
      lines.insertAdjacentHTML('beforeend', lineEditor(composition));
      lines.lastElementChild.querySelector('input').focus();
    }
    return;
  }
  if (action === 'remove-line') {
    if (dialog.querySelectorAll('.invoice-line').length > 1) target.closest('.invoice-line').remove();
    return;
  }
  if (action === 'logout') {
    target.disabled = true;
    try {
      await remote.signOut();
      dialog.close();
      changeSession({ api: demo, companies: await demo.companies(), email: '', live: false });
    } catch (error) {
      toast(error.message);
      target.disabled = false;
    }
    return;
  }
  if (action === 'rehearse' || action === 'post') {
    const selected = detail;
    const current = dialog.firstElementChild;
    setBusy(dialog, true);
    try {
      if (action === 'rehearse') {
        selected.preview = await selected.api.rehearse(selected.company, selected.id);
        if (dialog.open && dialog.firstElementChild === current) renderDetail(true);
      } else {
        await selected.api.post(selected.company, selected.id);
        if (dialog.open && dialog.firstElementChild === current) dialog.close();
        toast('Facture comptabilisée.');
        await load();
      }
    } catch (error) {
      if (dialog.open && dialog.firstElementChild === current) formError(dialog, error.message);
    } finally {
      if (dialog.firstElementChild === current) setBusy(dialog, false);
    }
  }
});

app.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!form.matches('[data-integration]')) return;
  event.preventDefault();
  const action = event.submitter?.value;
  if (!action || !state.live) return;
  const confirmation = {
    'invoice-send': 'Transmettre cette facture au prestataire configuré ?',
    'tax-send': 'Déposer la déclaration préparée pour cette période ?',
  };
  if (confirmation[action] && !window.confirm(confirmation[action])) return;
  const { from, to, ...input } = fields(form);
  const company = state.company;
  const dates = from && to ? { from, to } : state.range.normal;
  const output = form.parentElement.querySelector('output');
  const enabled = [...form.querySelectorAll('button:not(:disabled)')];
  enabled.forEach((item) => { item.disabled = true; });
  output.textContent = 'Opération en cours…';
  try {
    output.textContent = integrationResult(action, await remote.integrate(company, dates, { ...input, action }));
  } catch (error) {
    output.textContent = error.message;
  } finally {
    enabled.forEach((item) => { item.disabled = false; });
  }
});

document.addEventListener('change', (event) => {
  const target = event.target;
  if (target.name === 'role' && target.form?.dataset.form === 'mecef') {
    const line = target.closest('.mecef-line');
    line.querySelector('[name=target]').closest('label').hidden = target.value !== 'specific';
    line.querySelector('[name=group]').closest('label').hidden = ['specific', 'aib'].includes(target.value);
  }
  if (target.id === 'company') {
    state.company = state.companies.find((company) => company.id === target.value);
    state.offset = 0;
    load();
  }
  if (target.id === 'filter') {
    state.filter = target.value;
    state.offset = 0;
    load();
  }
  if (target.name === 'type' && target.form?.dataset.form === 'draft') {
    composition.type = target.value;
    compositionFields(target.form);
  }
});

dialog.addEventListener('submit', async (event) => {
  const form = event.target;
  event.preventDefault();
  const input = fields(form);
  const kind = form.dataset.form;
  if (kind === 'mecef') return runMecef('submit', fiscalChoices(form));
  if (kind === 'period') {
    if (input.from > input.to || (Date.parse(input.to) - Date.parse(input.from)) / 86400000 > 1096) {
      return formError(form, 'Vérifie les dates. La période peut couvrir jusqu’à trois ans.');
    }
    state.range[state.page === 'tax' ? 'tax' : 'normal'] = input;
    state.offset = 0;
    dialog.close();
    return load();
  }
  setBusy(form, true);
  try {
    if (kind === 'login' || kind === 'signup') {
      await (kind === 'signup' ? signup(input) : login(input));
      await activateSession(await getSession(), 'dashboard');
      dialog.close();
      return;
    }
    if (kind === 'contact') {
      await state.api.createContact(state.company, input);
      dialog.close();
      toast('Contact enregistré.');
      route('contacts');
      return;
    }
    if (kind === 'draft') {
      const config = composition;
      const { company, api } = config;
      const lines = [...form.querySelectorAll('.invoice-line')].map((row) => Object.fromEntries([...row.querySelectorAll('input, select')].map((field) => [field.name, field.value])));
      if (input.due_date && input.due_date < input.document_date) throw new Error('L’échéance doit être postérieure ou égale à la date de facture.');
      const id = await api.create(company, {
        client_ref: config.reference,
        header: { company_id: company.id, currency_code: company.currency_code, doc_type: config.type,
          contact_id: input.contact_id, document_date: input.document_date, due_date: input.due_date || null,
          supplier_reference: config.type === 'purchase_invoice' ? input.supplier_reference : null },
        lines,
      });
      const selectedPage = config.type === 'purchase_invoice' ? 'purchases' : 'sales';
      const dates = state.range.normal;
      if (input.document_date < dates.from || input.document_date > dates.to) {
        state.range.normal = { from: input.document_date.slice(0, 7) + '-01', to: periodEnd(input.document_date) };
      }
      route(selectedPage);
      toast('Brouillon enregistré.');
      if (dialog.open && form.isConnected) await showDocument(id);
    }
  } catch (error) {
    if (form.isConnected) formError(form, error.message);
  } finally {
    if (form.isConnected) setBusy(form, false);
  }
});

function showBillingMessage(text) {
  billingMessage = text;
  const output = app.querySelector('#billing-message');
  if (output) {
    output.textContent = text;
    output.hidden = false;
  }
}

async function startCheckout(button) {
  button.disabled = true;
  try {
    const result = await remote.checkout(button.dataset.plan, Number(button.dataset.amount));
    location.assign(result.url);
  } catch (error) {
    if (error.status === 409) {
      billingMessage = error.message;
      await load();
    } else {
      showBillingMessage(error.message);
    }
    button.disabled = false;
  }
}

async function verifyPayment(id, button) {
  if (button) button.disabled = true;
  const email = state.email;
  try {
    const result = await remote.verifyPayment(id);
    if (state.email !== email || !state.live) return;
    state.billing = result.billing;
    watchExpiry();
    billingMessage = result.status === 'approved' ? 'Paiement confirmé. Ton accès est à jour.'
      : result.status === 'pending' ? 'Paiement en attente de confirmation par FedaPay.'
      : 'Le paiement est refusé, annulé ou remboursé. Tu peux choisir une autre formule ou réessayer.';
    if (state.page === 'subscription') {
      shell();
      renderView();
    }
  } catch (error) {
    if (state.email === email && state.page === 'subscription') showBillingMessage(error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

async function activateSession(sessionData, requestedPage) {
  const url = new URL(location.href);
  const returned = callbackPayment && url.searchParams.has('paiement');
  await changeSession({ ...sessionData, api: remote, live: true }, returned ? 'subscription' : requestedPage);
  if (returned) {
    url.searchParams.delete('paiement');
    url.searchParams.delete('id');
    url.searchParams.delete('status');
    url.hash = 'subscription';
    history.replaceState(null, '', url);
    await verifyPayment(callbackPayment);
  }
}

window.addEventListener('subscription-expired', () => {
  if (!state.live || !state.billing?.access) return;
  state.billing.access = false;
  state.billing.state = 'expired';
  if (dialog.open) dialog.close();
  route('subscription');
});
app.addEventListener('input', (event) => {
  if (event.target.id === 'monthly-price') app.querySelector('#annual-price').textContent = displayAnnual(Number(event.target.value));
});
app.addEventListener('submit', async (event) => {
  const form = event.target;
  if (!form.matches('[data-pricing]')) return;
  event.preventDefault();
  setBusy(form, true);
  try {
    state.billing = await remote.price(Number(fields(form).monthly));
    billingMessage = 'Tarifs mis à jour.';
    if (state.page === 'pricing') renderView();
  } catch (error) { showBillingMessage(error.message); }
  finally { if (form.isConnected) setBusy(form, false); }
});

document.addEventListener('keydown', (event) => {
  if (event.key === '/' && (!state.live || state.billing?.access) && !dialog.open && !helpDialog.open && !event.target.matches('input, textarea, select')) {
    event.preventDefault();
    searchDialog();
  }
});
window.addEventListener('hashchange', () => { if (currentPage() !== state.page) route(currentPage()); });
const requestedPage = currentPage();
state.page = allowedPage(requestedPage);
const status = await getStatus().catch(() => ({ configured: false }));
const session = status.configured ? await getSession().catch(() => null) : null;
if (session) await activateSession(session, requestedPage);
else await load();
