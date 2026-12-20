import { icon } from './icons.js';
import { helpButton } from './help.js';
import { escape, label, shortDate } from './views.js';

function panel(topic, symbol, title, hint, ready, form) {
  return `<section class="card integration-panel"><header class="card-head"><span class="tile peach">${icon(symbol)}</span>
    <div><h2>${title}</h2><p>${hint}</p></div><span class="currency">${ready ? 'Connecteur configuré' : 'Connecteur à configurer'}</span></header>
    <div class="integration-body">${form}<output aria-live="polite"></output>${helpButton(topic, `Aide · ${title}`)}</div></section>`;
}

function button(action, title, disabled, primary = false) {
  return `<button class="${primary ? 'primary' : 'secondary'}" name="action" value="${action}" ${disabled ? 'disabled' : ''}>${title}</button>`;
}
function options(items, name) {
  return '<option value="">Choisir…</option>' + items.map((row) => `<option value="${escape(row.id)}">${escape(name(row))}</option>`).join('');
}

export function integrationsView(data, periods, live) {
  const { accounts = [], sales = [], availability = {}, moreSales, country } = data;
  const dateInputs = (period) => `<div class="form-grid"><label>Du<input name="from" type="date" value="${escape(period.from)}" required></label>
      <label>Au<input name="to" type="date" value="${escape(period.to)}" required></label></div>`;
  const form = (fields, actions) => `<form data-integration>${fields}<div class="integration-actions">${actions}</div></form>`;
  return `<div class="integration-grid">
    ${panel('bank-sync', 'bank', 'Synchronisation bancaire', 'Importer les relevés disponibles pour un compte.', availability.bank,
      form(`<label>Compte bancaire<select name="id" required>${options(accounts, (row) => row.name)}</select></label>` + dateInputs(periods.normal),
        button('bank-sync', 'Synchroniser', !availability.bank || !accounts.length, true)))}
    ${country === 'BJ' ? panel('mecef', 'file', 'Facturation normalisée e-MECeF', 'Bac à sable de la DGI du Bénin.', availability.mecef,
      '<button class="secondary" data-route="sales">' + icon('right', 16) + ' Ouvrir les ventes</button>') :
      panel('e-invoice', 'file', 'Facturation électronique', 'Générer le fichier réglementaire, le transmettre et suivre son statut.', availability.invoice,
      form(`<label>Facture de vente<select name="id" required>${options(sales, (row) =>
        (row.number ?? label[row.doc_type]) + ' · ' + (row.contact_name ?? shortDate(row.document_date)))}</select></label>
        ${moreSales ? '<p>Les 25 factures les plus récentes de la période sont proposées. Affine la période pour retrouver une facture plus ancienne.</p>' : ''}`,
        button('invoice-issue', 'Générer le fichier', !live || !sales.length) +
        button('invoice-send', 'Transmettre', !availability.invoice || !sales.length, true) +
        button('invoice-status', 'Actualiser le statut', !availability.invoice || !sales.length)))}
    ${panel('tax-filing', 'tax', 'Transmission des déclarations', 'Figer les cases de la déclaration puis consulter les réponses du service.', availability.tax,
      form(dateInputs(periods.tax), button('tax-prepare', 'Préparer', !live) +
        button('tax-send', 'Transmettre', !availability.tax, true) + button('tax-status', 'Actualiser le statut', !availability.tax)))}
    ${panel('assistant', 'chart', 'Assistant comptable IA', 'Interroger les agrégats et les cases de déclaration du dossier.', availability.ai,
      form(`<label>Question<textarea name="question" maxlength="2000" rows="4" required placeholder="Quels sont les chiffres clés de cette période ?"></textarea></label>
        <p>Période du tableau de bord. Le modèle configuré reçoit la question et les résultats des lectures qu’il demande.</p>`,
        button('assistant', 'Poser la question', !availability.ai, true)))}
  </div>`;
}

const states = {
  prepared: 'Préparé', ready: 'Prêt', draft: 'Brouillon', submitted: 'Remis au service',
  accepted_by_access_point: 'Accepté par le point d’accès', delivered: 'Livré',
  filed: 'Déposé', accepted: 'Accepté', rejected: 'Rejeté', paid: 'Payé', failed: 'Échec',
};
export function integrationResult(action, result) {
  if (action === 'assistant') return result.answer;
  if (action === 'bank-sync') {
    if (!result.imported.length) return 'Aucun relevé disponible sur cette période.';
    const lines = result.imported.flatMap((item) => item.statements.map((statement) => {
      const counts = `${statement.lines_imported ?? 0} ligne(s) importée(s) · ${statement.lines_known ?? 0} déjà connue(s)`;
      const warnings = (statement.warnings ?? []).map((warning) => warning.message ?? warning.code ?? String(warning));
      return [counts, ...warnings].join(' · ');
    }));
    if (result.openingImplied) lines.push('Le solde d’ouverture est déduit du solde Qonto actuel et des mouvements reçus.');
    return lines.join('\n');
  }
  if (action === 'invoice-issue') {
    if (typeof result.file === 'string' && result.issue?.filename) {
      const file = new Blob([result.file], { type: 'application/octet-stream' });
      const url = URL.createObjectURL(file);
      const link = document.createElement('a');
      link.href = url;
      link.download = result.issue.filename;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    return result.sendable ? 'Fichier généré.' : 'Fichier généré avec des anomalies : ' + result.violations.map((rule) => rule.message ?? rule.code ?? String(rule)).join(' · ');
  }
  const transmissions = result.transmissions;
  const record = result.filing ?? result.transmission ?? transmissions?.at(-1);
  if (!record) return result.violations?.length ? 'Document refusé par les contrôles du format.' : 'Aucun envoi enregistré.';
  return [states[record.state] ?? record.state, record.reference, record.message, result.refresh?.message].filter(Boolean).join(' · ');
}
