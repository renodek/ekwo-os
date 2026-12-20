import { escape, table, money } from './views.js';
import { helpButton } from './help.js';

const fiscalGroups = [
  ['A', 'A · Exonéré'], ['B', 'B · Taxable'], ['C', 'C · Exportation'],
  ['D', 'D · Régime d’exception'], ['E', 'E · TPS'], ['F', 'F · Réservé'],
];
const paymentTypes = [
  ['CREDIT', 'Crédit'], ['ESPECES', 'Espèces'], ['VIREMENT', 'Virement'], ['CARTEBANCAIRE', 'Carte bancaire'],
  ['MOBILEMONEY', 'Mobile Money'], ['CHEQUES', 'Chèque'], ['AUTRE', 'Autre'],
];
const states = {
  submitting: 'Demande en cours', pending: 'En attente de confirmation',
  confirming: 'Confirmation en cours', canceling: 'Annulation en cours',
  certified: 'Certifiée par la machine de test', canceled: 'Demande annulée',
  rejected: 'Demande refusée', uncertain: 'Résultat à rapprocher avec la DGI',
};

const option = ([value, label], selected) => `<option value="${escape(value)}" ${value === selected ? 'selected' : ''}>${escape(label)}</option>`;
const amount = (value) => escape(money(value, 'XOF'));
const command = (action, label, primary = false) =>
  `<button class="${primary ? 'primary' : 'secondary'}" data-action="mecef-command" data-mecef-command="${action}">${label}</button>`;
export const mecefMessage = '<p class="form-error" data-mecef-error role="alert" hidden></p>';

function preparation(context) {
  return `<form data-form="mecef">
    <p>Les montants sont repris de la facture comptabilisée. Rattache les lignes d’AIB et de taxe spécifique déjà comptabilisées.</p>
    ${helpButton('mecef-tax', 'Aide · Choisir la TVA, le groupe de taxation et l’AIB')}
    <div class="form-grid">
      ${context.credit ? '<p>L’origine certifiée détermine si l’avoir est de type FA ou EA.</p>'
        : '<label>Type de vente<select name="type"><option value="FV">Vente locale (FV)</option><option value="EV">Exportation (EV)</option></select></label>'}
      <label>AIB<select name="aib"><option value="">Aucun</option><option value="A">Groupe AIB A</option><option value="B">Groupe AIB B</option></select></label>
    </div>
    ${context.lines.map((line) => `<fieldset class="invoice-line mecef-line" data-line="${escape(line.id)}">
      <legend>${escape(line.name)} · ${amount(line.total)} · quantité ${escape(line.quantity)}</legend>
      <label>Traitement<select name="role"><option value="item">Article</option><option value="stay">Taxe de séjour facturée en article</option><option value="aib">Ligne d’AIB</option><option value="specific">Taxe spécifique d’un article</option></select></label>
      <label>Groupe de taxation<select name="group"><option value="">Choisir…</option>${fiscalGroups.map((item) => option(item, line.suggestedGroup)).join('')}</select></label>
      <label hidden>Article auquel rattacher la taxe<select name="target"><option value="">Choisir…</option>${context.lines.filter((item) => item.id !== line.id).map((item) => option([item.id, item.name])).join('')}</select></label>
    </fieldset>`).join('')}
    <p>Total comptabilisé <strong>${amount(context.total)}</strong></p>
    <div data-mecef-payments>${paymentRow(context.total, context.paymentState === 'paid' ? '' : 'CREDIT')}</div>
    <button type="button" class="secondary" data-action="mecef-add-payment">Ajouter un mode de paiement</button>
    ${mecefMessage}<div class="dialog-footer"><button class="primary">Demander les totaux à e-MECeF</button></div>
  </form>`;
}

export function paymentRow(value = '', selected = '', removable = false) {
  return `<div class="form-grid mecef-payment">
    <label>Mode de paiement<select name="payment_type" required><option value="">Choisir…</option>${paymentTypes.map((item) => option(item, selected)).join('')}</select></label>
    <label>Montant en FCFA<input name="payment_amount" value="${escape(value === '' ? '' : Number(value))}" type="number" step="1" min="0" required></label>
    ${removable ? '<button type="button" class="secondary" data-action="mecef-remove-payment">Retirer ce paiement</button>' : ''}
  </div>`;
}

export function mecefPanel(context, doc, pdfUrl) {
  const row = context.attempt;
  return `<p class="strip">Bac à sable de la DGI · Factures de test uniquement</p>
    ${row ? `<section class="mecef-result"><h3>${escape(states[row.state] ?? row.state)}</h3>
      ${row.uid ? `<p>UID DGI <code>${escape(row.uid)}</code></p>` : ''}
      ${row.message ? `<p>${escape(row.message)}</p>` : ''}
      ${row.totals ? `<p>Total calculé par la DGI <strong>${amount(row.totals.total)}</strong> · TVA ${amount(Number(row.totals.vab) + Number(row.totals.vad))} · AIB ${row.aibRate ? '(' + escape(row.aibRate) + ' %) ' : ''}${amount(row.totals.aib)} · taxe spécifique ${amount(row.totals.ts)}</p>` : ''}
      ${row.differences?.length ? table(['Écart', 'Comptabilisé', 'DGI'], row.differences.map((item) =>
          [escape(item.label), amount(item.comptabilise), amount(item.dgi)])) : ''}
      ${row.security ? `<p>Code MECeF/DGI <strong>${escape(row.security.codeMECeFDGI)}</strong> · ${escape(row.security.dateTime)}</p>` : ''}
      ${row.candidates?.length && ['uncertain', 'submitting', 'confirming', 'canceling'].includes(row.state) ? `
        <label>Demande DGI à rapprocher <select data-mecef-recover>
          <option value="">Choisir un UID…</option>${row.candidates.map((item) => option([item.uid, item.uid])).join('')}
        </select></label>` : ''}
      ${Object.hasOwn(row, 'seenPending') ? `<p>${row.seenPending === true ? 'La demande figure parmi les demandes en attente.' : 'La machine ne confirme aucun état définitif depuis la liste des demandes en attente.'}</p>` : ''}
    </section>` : ''}
    ${context.editable ? preparation(context) : `${mecefMessage}<div class="dialog-footer">
      ${row?.state === 'pending' ? `${command('cancel', 'Annuler la demande')}${row.totals && !row.differences?.length ? command('confirm', 'Certifier la facture de test', true) : ''}` : ''}
      ${row && ['pending', 'submitting', 'confirming', 'canceling', 'uncertain'].includes(row.state) ? command('inspect', 'Vérifier auprès de la DGI') : ''}
      ${row?.candidates?.length && ['uncertain', 'submitting', 'confirming', 'canceling'].includes(row.state) ? command('recover', 'Rapprocher la demande') : ''}
      ${row?.state === 'certified' ? `<a class="primary" href="${escape(pdfUrl)}">Télécharger le PDF avec QR</a>${doc.doc_type === 'sale_invoice' && doc.state === 'posted' ? command('credit', 'Créer un avoir intégral') : ''}` : ''}
    </div>`}`;
}

export function fiscalChoices(form) {
  return {
    export: form.elements.type?.value === 'EV',
    aib: form.elements.aib.value,
    lines: [...form.querySelectorAll('.mecef-line')].map((line) => ({
      id: line.dataset.line,
      role: line.querySelector('[name=role]').value,
      group: line.querySelector('[name=group]').value,
      target: line.querySelector('[name=target]').value,
    })),
    payments: [...form.querySelectorAll('.mecef-payment')].map((row) => ({
      name: row.querySelector('[name=payment_type]').value,
      amount: row.querySelector('[name=payment_amount]').value,
    })),
  };
}
