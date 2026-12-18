import { createServer } from 'node:http';
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createBilling } from './billing.js';
import { fedaPay } from './fedapay.js';
import { makeMecefWorkflow, sandboxMecefSettings } from './mecef-workflow.js';
import { openPostgres } from './sql.js';
import { postgresBooks } from './books.js';
import { accountingAssistant, filingAction, integrationStatus, invoiceAction, syncBank } from './integrations.js';

const settings = process.env;
const dist = fileURLToPath(new URL('../dist', import.meta.url));
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const pages = new Set(['dashboard', 'sales', 'purchases', 'bank', 'contacts', 'ledger', 'tax', 'reports']);
const filters = new Set(['', 'draft', 'paid', 'overdue', 'pending', 'reconciled']);
const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const cookieName = 'easy_compta';
const sessionLife = 8 * 60 * 60 * 1000;
const sessions = new Map();
const attemptWindow = 15 * 60 * 1000;
const attempts = new Map();
let db;
let billing;
let mecef;
let account;
let origin;

if (settings.EASY_COMPTA_DATABASE_URL) {
  account = { id: settings.EASY_COMPTA_USER_ID, email: settings.EASY_COMPTA_USER_EMAIL?.trim().toLowerCase(),
    passwordHash: settings.EASY_COMPTA_PASSWORD_HASH };
  const [salt, hash, ...extra] = (settings.EASY_COMPTA_PASSWORD_HASH ?? '').split(':');
  origin = new URL(settings.EASY_COMPTA_ORIGIN);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if (!uuid.test(account.id ?? '') || !account.email || !/^[a-f0-9]{32}$/i.test(salt ?? '')
      || !/^[a-f0-9]{128}$/i.test(hash ?? '') || extra.length
      || (origin.protocol !== 'https:' && !(local && origin.protocol === 'http:'))
      || origin.href !== origin.origin + '/') {
    throw new Error('Paramètres de connexion Easy Compta incomplets ou invalides.');
  }
  const provider = fedaPay(settings);
  const mecefSettings = sandboxMecefSettings(settings);
  db = await openPostgres(settings.EASY_COMPTA_DATABASE_URL, settings.EASY_COMPTA_PG_TLS);
  mecef = makeMecefWorkflow(db, mecefSettings);
  billing = createBilling(db, provider, origin, account, settings.FEDAPAY_MODE || 'sandbox');
  try { await billing.ready(); } catch {
    await db.close();
    throw new Error('Prépare la facturation avec web:init-billing et accorde le rôle easy_compta_billing au serveur web.');
  }
}

const digest = (value) => createHash('sha256').update(value).digest('hex');
const problem = (status, message) => Object.assign(new Error(message), { status });
function respond(response, status, value, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  response.end(JSON.stringify(value));
}
function cookie(value, maxAge) {
  return `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${origin?.protocol === 'https:' ? '; Secure' : ''}`;
}
function requestToken(request) {
  const prefix = cookieName + '=';
  const value = (request.headers.cookie ?? '').split(';').map((part) => part.trim()).find((part) => part.startsWith(prefix))?.slice(prefix.length);
  return value && /^[a-f0-9]{64}$/.test(value) ? digest(value) : null;
}
async function rawBody(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 65536) throw problem(413, 'Requête trop volumineuse.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function body(request) {
  if (request.headers['content-type']?.split(';')[0] !== 'application/json') throw problem(415, 'Contenu JSON attendu.');
  const raw = await rawBody(request);
  try {
    const result = JSON.parse(raw);
    if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error();
    return result;
  } catch { throw problem(400, 'Requête invalide.'); }
}
function throttle(key, limit, now) {
  const current = attempts.get(key);
  if (current && now < current.reset) {
    if (++current.count > limit) throw problem(429, 'Trop de tentatives. Réessaie dans quelques minutes.');
    return;
  }
  if (attempts.size >= 4096) {
    for (const [name, entry] of attempts) if (entry.reset <= now) attempts.delete(name);
    if (attempts.size >= 4096) throw problem(429, 'Trop de tentatives. Réessaie dans quelques minutes.');
  }
  attempts.set(key, { count: 1, reset: now + attemptWindow });
}
function session(response, user, now, previous) {
  if (previous) sessions.delete(previous);
  for (const [key, stored] of sessions) if (stored.expiry <= now) sessions.delete(key);
  if (sessions.size >= 10000) sessions.delete(sessions.keys().next().value);
  const value = randomBytes(32).toString('hex');
  sessions.set(digest(value), { user, expiry: now + sessionLife });
  return respond(response, 200, { email: user.email }, { 'Set-Cookie': cookie(value, sessionLife / 1000) });
}
function validDate(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(date + 'T00:00:00Z');
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === date;
}
function range(params) {
  const from = params.get('from');
  const to = params.get('to');
  if (!validDate(from) || !validDate(to) || from > to || (Date.parse(to) - Date.parse(from)) / 86400000 > 1096) {
    throw problem(400, 'Choisis une période valide de trois ans maximum.');
  }
  return { from, to };
}
function draftInput(data, company) {
  const { client_ref, header, lines } = data;
  if (!uuid.test(client_ref ?? '') || !header || !uuid.test(header.contact_id ?? '')
      || !['sale_invoice', 'purchase_invoice'].includes(header.doc_type) || !validDate(header.document_date)
      || (header.due_date && (!validDate(header.due_date) || header.due_date < header.document_date))
      || (header.doc_type === 'purchase_invoice' && (typeof header.supplier_reference !== 'string' || !header.supplier_reference.trim() || header.supplier_reference.length > 160))
      || !Array.isArray(lines) || !lines.length || lines.length > 50) {
    throw problem(400, 'Vérifie le tiers, les dates et les lignes de la facture.');
  }
  const decimal = /^\d{1,12}(\.\d{1,6})?$/;
  return {
    client_ref,
    header: {
      company_id: company.id, currency_code: company.currency_code, doc_type: header.doc_type,
      contact_id: header.contact_id, document_date: header.document_date, due_date: header.due_date || null,
      supplier_reference: header.doc_type === 'purchase_invoice' ? header.supplier_reference.trim() : null,
    },
    lines: lines.map((line) => {
      if (!line || typeof line.name !== 'string' || !line.name.trim() || line.name.length > 256
          || !uuid.test(line.account_id ?? '') || !uuid.test(line.tax_id ?? '')
          || !decimal.test(line.quantity) || Number(line.quantity) <= 0 || !decimal.test(line.unit_price)) {
        throw problem(400, 'Chaque ligne demande un libellé, un compte, une taxe et des montants valides.');
      }
      return { name: line.name.trim(), account_id: line.account_id, tax_id: line.tax_id, quantity: String(line.quantity), unit_price: String(line.unit_price) };
    }),
  };
}

async function api(request, response, url) {
  const path = url.pathname;
  const method = request.method;
  if (path === '/api/status' && method === 'GET') return respond(response, 200, { configured: Boolean(db), integrations: db ? integrationStatus : {} });
  if (!db) throw problem(503, 'La connexion PostgreSQL doit être configurée sur le serveur Easy Compta.');
  if (path === '/api/fedapay/webhook' && method === 'POST') {
    await billing.webhook(await rawBody(request), request.headers['x-fedapay-signature']);
    return respond(response, 200, { received: true });
  }
  if (method !== 'GET' && request.headers.origin !== origin.origin) throw problem(403, 'Origine de la requête refusée.');
  const now = Date.now();
  const token = requestToken(request);
  const address = request.socket.remoteAddress;
  if (path === '/api/signup' && method === 'POST') {
    throttle('signup:' + address, 12, now);
    return session(response, await billing.signup(await body(request)), now, token);
  }
  if (path === '/api/login' && method === 'POST') {
    throttle('login:' + address, 120, now);
    const { email, password } = await body(request);
    const name = typeof email === 'string' && email.length <= 254 ? email.trim().toLowerCase() : '';
    const secret = typeof password === 'string' && password.length <= 512 ? password : '';
    const limitKey = 'account:' + address + ':' + name;
    throttle(limitKey, 12, now);
    const user = await billing.login(name, secret);
    if (!user) throw problem(401, 'Identifiants incorrects.');
    attempts.delete(limitKey);
    return session(response, user, now, token);
  }
  if (path === '/api/logout' && method === 'POST') {
    if (token) sessions.delete(token);
    return respond(response, 200, {}, { 'Set-Cookie': cookie('', 0) });
  }
  const stored = token && sessions.get(token);
  if (!stored || stored.expiry <= now) throw problem(401, 'Connecte-toi à ton dossier.');
  const { user } = stored;
  if (path === '/api/subscription' && method === 'GET') return respond(response, 200, await billing.summary(user, true));
  if (path === '/api/admin/pricing' && method === 'POST') {
    const { monthly } = await body(request);
    return respond(response, 200, await billing.setPrice(user, monthly));
  }
  if (path === '/api/subscription/checkout' && method === 'POST') {
    const result = await billing.checkout(user, await body(request));
    if (result.retry) throw problem(502, 'Le lien de paiement est temporairement indisponible. Réessaie pour reprendre la même commande.');
    return respond(response, 200, result);
  }
  if (path === '/api/subscription/reconcile' && method === 'POST') {
    const { id } = await body(request);
    if (typeof id !== 'string' || !uuid.test(id)) throw problem(400, 'Paiement invalide.');
    return respond(response, 200, await billing.reconcile(user, id));
  }
  if (path === '/api/companies' && method === 'GET') {
    const companies = await db.run(user, (backend) => postgresBooks(backend).companies());
    return respond(response, 200, { companies, email: user.email, billing: await billing.summary(user) });
  }
  if (!await billing.allowed(user.id)) throw problem(402, 'Renouvelle ton abonnement pour accéder aux fonctionnalités comptables.');
  if (/^\/api\/mecef(?:\/pdf)?$/.test(path)) {
    const company = url.searchParams.get('company') ?? '';
    const document = url.searchParams.get('id') ?? '';
    if (!uuid.test(company) || !uuid.test(document)) throw problem(400, 'Document invalide.');
    if (path === '/api/mecef/pdf' && method === 'GET') {
      const rendered = await mecef.pdf(user, company, document);
      response.writeHead(200, { 'Content-Type': 'application/pdf', 'Cache-Control': 'no-store',
        'Content-Disposition': 'attachment; filename="easy-compta-mecef-test.pdf"' });
      return response.end(rendered.file);
    }
    if (path === '/api/mecef' && method === 'GET') return respond(response, 200, await mecef.context(user, company, document));
    if (path === '/api/mecef' && method === 'POST') return respond(response, 200, await mecef.action(user, company, document, await body(request)));
    throw problem(405, 'Méthode refusée.');
  }
  const integrating = method === 'POST' && path === '/api/integrations';
  const mutating = method === 'POST' && (integrating || ['/api/drafts', '/api/rehearse', '/api/post', '/api/contacts'].includes(path));
  const input = mutating ? await body(request) : null;

  const result = await db.run(user, async (backend) => {
    const books = postgresBooks(backend);
    const companies = await books.companies();
    const company = companies.find((row) => row.id === url.searchParams.get('company'));
    if (!company) throw problem(404, 'Dossier introuvable.');
    if (method === 'GET' && path === '/api/integration-options') {
      const dates = range(url.searchParams);
      const accounts = await backend.isolated((read) => read.select({ table: 'bank_accounts', columns: ['id', 'name'],
        where: [{ column: 'company_id', op: 'eq', value: company.id }, { column: 'active', op: 'eq', value: true }],
        order: [{ column: 'name' }] })).catch(() => []);
      const sales = await backend.isolated((read) => postgresBooks(read).documents(company, dates, 0, [
        { column: 'doc_type', op: 'in', value: ['sale_invoice', 'sale_credit_note'] },
        { column: 'state', op: 'eq', value: 'posted' },
      ])).catch(() => ({ rows: [] }));
      return { accounts, sales: sales.rows, moreSales: Boolean(sales.more),
        country: company.country, availability: { ...integrationStatus, mecef: mecef.available(company) } };
    }
    if (integrating) {
      const action = input.action;
      if (action === 'bank-sync' && uuid.test(input.id ?? '')) return syncBank(backend, company, input.id, range(url.searchParams));
      if (['invoice-issue', 'invoice-send', 'invoice-status'].includes(action) && uuid.test(input.id ?? '')) {
        if (company.country === 'BJ') throw problem(422, 'Ouvre la facture de vente et utilise le parcours e-MECeF du Bénin.');
        return invoiceAction(backend, company, input.id, action.slice(8));
      }
      if (['tax-prepare', 'tax-send', 'tax-status'].includes(action)) {
        return filingAction(backend, company, range(url.searchParams), action.slice(4));
      }
      if (action === 'assistant' && typeof input.question === 'string' && input.question.trim() && input.question.length <= 2000) {
        return accountingAssistant(backend, company, range(url.searchParams), input.question.trim());
      }
      throw problem(400, 'Vérifie l’action et les données saisies.');
    }
    if (path === '/api/view' && method === 'GET') {
      const page = url.searchParams.get('page');
      const offset = Number(url.searchParams.get('offset') ?? 0);
      const filter = url.searchParams.get('filter') ?? '';
      if (!pages.has(page) || !filters.has(filter) || !Number.isInteger(offset) || offset < 0 || offset > 1_000_000) throw problem(400, 'Vue ou filtre invalide.');
      return books.load(page, company, range(url.searchParams), offset, filter);
    }
    if (method === 'GET' && path === '/api/options') return books.options(company);
    if (method === 'GET' && path === '/api/document') {
      const id = url.searchParams.get('id');
      if (!uuid.test(id ?? '')) throw problem(400, 'Document invalide.');
      const result = await books.detail(company, id);
      return { ...result, mecef: mecef.available(company) && ['posted', 'cancelled'].includes(result.doc.state)
        && ['sale_invoice', 'sale_credit_note'].includes(result.doc.doc_type) };
    }
    if (method === 'POST' && path === '/api/drafts') return { id: await books.create(company, draftInput(input, company)) };
    if (method === 'POST' && path === '/api/contacts') {
      const { client_ref, name, contact_type, email, phone, country, address_line1, postal_code, city, tax_number } = input;
      if (!uuid.test(client_ref ?? '') || typeof name !== 'string' || !name.trim() || name.length > 160
          || !['customer', 'supplier', 'both', 'other'].includes(contact_type)
          || (email && (typeof email !== 'string' || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))
          || (phone && (typeof phone !== 'string' || phone.length > 50))
          || (country && (typeof country !== 'string' || !/^[A-Za-z]{2}$/.test(country)))
          || (tax_number && (typeof tax_number !== 'string' || tax_number.length > 40))
          || [[address_line1, 160], [postal_code, 24], [city, 100]].some(([value, max]) =>
            value && (typeof value !== 'string' || value.length > max))) {
        throw problem(400, 'Vérifie les coordonnées du contact.');
      }
      return books.createContact(company, {
        client_ref, name: name.trim(), contact_type, email: email || null, phone: phone || null,
        tax_number: tax_number?.trim() || null, country: country?.toUpperCase() || null, address_line1: address_line1 || null, postal_code: postal_code || null, city: city || null,
      });
    }
    if (mutating) {
      if (!uuid.test(input.id ?? '')) throw problem(400, 'Document invalide.');
      if (path === '/api/rehearse') return books.rehearse(company, input.id);
      if (path === '/api/post') {
        await books.post(company, input.id);
        return {};
      }
    }
    throw problem(404, 'Route introuvable.');
  }, !mutating);
  respond(response, 200, result);
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'same-origin');
  response.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  try {
    const url = new URL(request.url, 'http://local');
    if (url.pathname.startsWith('/api/')) {
      await api(request, response, url);
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') throw problem(405, 'Méthode refusée.');
    const path = resolve(dist, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
    if (!path.startsWith(dist + sep)) throw problem(404, 'Page introuvable.');
    const kind = contentTypes[extname(path)];
    if (!kind) throw problem(404, 'Page introuvable.');
    const data = await readFile(path).catch(() => { throw problem(404, 'Page introuvable.'); });
    response.writeHead(200, { 'Content-Type': kind, 'Cache-Control': url.pathname.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' });
    response.end(request.method === 'HEAD' ? undefined : data);
  } catch (error) {
    if (error.status) {
      respond(response, error.status, { error: error.message });
    } else if (typeof error.code === 'string' && ['42501', '23503', '23505', '23514', 'P0001', 'P0002', '22023', '55000', '55006'].includes(error.code)) {
      respond(response, error.code === '42501' ? 403 : 422, { error: error.message });
    } else {
      console.error('Easy Compta:', error.code ?? error.name);
      respond(response, 500, { error: 'La demande n’a pas abouti. Consulte les journaux du serveur si le problème persiste.' });
    }
  }
});

const { values: listen } = parseArgs({ options: { host: { type: 'string' }, port: { type: 'string' } } });
server.listen(Number(listen.port ?? settings.PORT ?? '3000'), listen.host ?? settings.HOST ?? '127.0.0.1', () => {
  console.log(`Easy Compta · port ${server.address().port} · ${db ? 'PostgreSQL' : 'démonstration'}`);
});
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => {
  server.close(async () => { await db?.close(); });
});
