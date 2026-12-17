import { icon } from './icons.js';
import { escape } from './views.js';

const price = new Intl.NumberFormat('fr-FR');
const date = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'Africa/Porto-Novo' });
const xof = (amount) => price.format(amount) + ' FCFA';
const day = (instant) => instant ? date.format(new Date(instant)) : '—';
const statusLabels = { pending: 'En attente', approved: 'Confirmé', declined: 'Refusé', canceled: 'Annulé', refunded: 'Remboursé' };

export function subscriptionView(billing, message = '') {
  const { state, monthly, annual, available, payments = [] } = billing;
  const status = {
    trial: ['Essai gratuit', 'Ton essai se termine le ' + day(billing.trialUntil) + '.' + (billing.paidUntil ? ' Accès prépayé jusqu’au ' + day(billing.paidUntil) + '.' : '')],
    paid: ['Abonnement actif', 'Ton accès est actif jusqu’au ' + day(billing.paidUntil) + '.'],
    expired: ['Accès comptable suspendu', 'Choisis une formule pour rouvrir ton dossier.'],
  }[state];
  const plan = (key, name, amount, suffix, detail) => `
    <article class="card billing-plan ${key === 'annual' ? 'annual-plan' : ''}">
      <div class="plan-heading"><h2>${name}</h2>${key === 'annual' ? '<span class="badge paid">2 mois offerts</span>' : ''}</div>
      <p class="plan-amount">${xof(amount)} <span>${suffix}</span></p>
      <p>${detail}</p>
      <button type="button" class="${key === 'annual' ? 'primary' : 'secondary'}" data-action="checkout" data-plan="${key}" data-amount="${amount}" ${available ? '' : 'disabled'}>Choisir ${key === 'annual' ? 'l’année' : 'le mois'}</button>
    </article>`;
  return `<section class="card subscription-status"><span class="tile peach">${icon('wallet', 19)}</span><div>
      <h2>${status[0]}</h2><p>${status[1]}</p>
    </div></section>
    ${billing.mode === 'sandbox' && available ? '<p class="strip">Mode test FedaPay · Paiements de simulation.</p>' : ''}
    ${!available ? '<p class="strip">Le paiement en ligne sera disponible dès que FedaPay aura été configuré.</p>' : ''}
    <p class="billing-message" id="billing-message" role="status" ${message ? '' : 'hidden'}>${escape(message)}</p>
    <div class="billing-plans">
      ${plan('monthly', 'Mensuel', monthly, '/ mois', 'Un paiement couvre un mois.')}
      ${plan('annual', 'Annuel', annual, '/ an', `Douze mois d’accès et ${xof(monthly * 2)} économisés.`)}
    </div>
    ${payments.length ? `<section class="card payment-history">
      <header class="card-head"><h2>Historique des paiements</h2></header>
      <div class="table-scroll"><table><thead><tr><th>Formule</th><th>Date</th><th>Montant</th><th>Statut</th><th><span class="visually-hidden">Action</span></th></tr></thead>
        <tbody>${payments.map((pay) => `<tr><td>${pay.plan === 'annual' ? 'Annuel' : 'Mensuel'}</td><td>${day(pay.created_at)}</td><td>${xof(pay.amount_xof)}</td>
          <td>${escape(statusLabels[pay.status] ?? pay.status)}</td>
          <td>${pay.status === 'pending' && available ? `<button class="secondary" data-action="verify-payment" data-payment="${escape(pay.id)}">Vérifier</button>` : ''}</td></tr>`).join('')}</tbody></table></div>
    </section>` : ''}`;
}

export function pricingView(billing, message = '') {
  return `<section class="card pricing-card"><header class="card-head"><div><h2>Tarif de référence</h2>
    <p>Le tarif annuel est égal à dix mensualités. Les périodes déjà payées conservent leurs dates.</p></div></header>
    <form data-pricing>
      <label for="monthly-price">Tarif mensuel en FCFA</label>
      <input id="monthly-price" name="monthly" type="number" min="1" max="10000000" step="1" value="${billing.monthly}" required>
      <p>Tarif annuel calculé <strong id="annual-price">${xof(billing.annual)}</strong></p>
      <button class="primary">Enregistrer le tarif</button>
      <p id="billing-message" class="billing-message" role="status" ${message ? '' : 'hidden'}>${escape(message)}</p>
    </form></section>`;
}

export function displayAnnual(value) {
  return Number.isInteger(value) && value > 0 && value <= 10000000 ? xof(value * 10) : '—';
}
