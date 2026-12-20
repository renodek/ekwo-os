import { topics } from './help-content.js';
import { icon } from './icons.js';
import { escape } from './views.js';

const dialog = document.querySelector('#help-dialog');
const search = dialog.querySelector('input');
const status = dialog.querySelector('#help-search-status');
const content = dialog.querySelector('#help-content');
const all = dialog.querySelector('[data-help-index]');
const groups = [
  ['Premiers pas', ['dashboard', 'account', 'period']],
  ['Factures et comptabilité', ['contacts', 'sales', 'purchases', 'draft', 'posting', 'bank', 'ledger', 'reports', 'tax']],
  ['Intégrations', ['integrations', 'bank-sync', 'e-invoice', 'tax-filing', 'assistant']],
  ['Facturation normalisée au Bénin', ['mecef', 'mecef-tax', 'mecef-check', 'mecef-certified']],
  ['Abonnement', ['subscription', 'pricing']],
];

export function helpButton(id, label = 'Aide') {
  return `<button type="button" class="secondary help-trigger" data-help-open="${id}" aria-haspopup="dialog" aria-label="${escape(label)}">${icon('help', 17)}<span>Aide</span></button>`;
}

const normalize = (value) => value.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
const links = (ids) => `<ul class="help-links">${ids.map((id) => `<li><button type="button" data-help-read="${id}">${escape(topics[id].title)} ${icon('right', 16)}</button></li>`).join('')}</ul>`;

function showIndex() {
  all.hidden = true;
  status.textContent = '';
  const words = normalize(search.value).trim().split(/\s+/).filter(Boolean);
  if (words.length) {
    const matches = Object.keys(topics).filter((id) => {
      const { title, intro, steps } = topics[id];
      const text = normalize([title, intro, ...steps].join(' '));
      return words.every((word) => text.includes(word));
    });
    content.innerHTML = matches.length ? links(matches) : '<p>Aucun guide trouvé. Essaie un autre mot-clé.</p>';
    status.textContent = matches.length ? `${matches.length} guide${matches.length === 1 ? '' : 's'}` : 'Aucun guide trouvé.';
    return;
  }
  content.innerHTML = groups.map(([title, ids]) => `<section><h3>${title}</h3>${links(ids)}</section>`).join('');
}

function showTopic(id) {
  const { title, intro, steps, related } = topics[id];
  all.hidden = false;
  search.value = '';
  status.textContent = '';
  content.innerHTML = `<article><h3 tabindex="-1">${escape(title)}</h3>
    ${intro ? `<p class="strip">${escape(intro)}</p>` : ''}
    <ol>${steps.map((step) => `<li>${escape(step)}</li>`).join('')}</ol>
    ${related?.length ? `<section><h4>À lire aussi</h4>${links(related)}</section>` : ''}</article>`;
}

document.addEventListener('click', (event) => {
  const button = event.target.closest('[data-help-open]');
  if (!button) return;
  showTopic(button.dataset.helpOpen);
  dialog.showModal();
  dialog.scrollTop = 0;
  content.querySelector('h3').focus({ preventScroll: true });
});

dialog.addEventListener('click', (event) => {
  if (event.target.closest('[data-help-close]')) return dialog.close();
  if (event.target.closest('[data-help-index]')) {
    showIndex();
    search.focus();
    return;
  }
  const article = event.target.closest('[data-help-read]');
  if (article) {
    showTopic(article.dataset.helpRead);
    dialog.scrollTop = 0;
    content.querySelector('h3').focus({ preventScroll: true });
  }
});
search.addEventListener('input', showIndex);
