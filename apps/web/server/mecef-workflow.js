import { readDocumentForPdf } from '../../../packages/core/src/books/document-pdf.ts';
import { renderInvoicePdf } from '@ekwo-ai/invoice-pdf';
import { mecefTestClient, mecefTestStatus } from './mecef.js';
import { fiscalDifferences, fiscalLines, makeFiscalInvoice, mecefProblem } from './mecef-fiscal.js';

const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const cleanNim = (value) => value.replace(/\s/g, '').toUpperCase();
const eq = (column, value) => ({ column, op: 'eq', value });
const active = (row) => row && !['canceled', 'rejected'].includes(row.state);
const pendingMs = 120000;

export function sandboxMecefSettings(env = process.env) {
  const { EASY_COMPTA_MECEF_TEST_COMPANY: companyId, EASY_COMPTA_MECEF_TEST_IFU: ifu,
    EASY_COMPTA_MECEF_TEST_OPERATOR: operator, EASY_COMPTA_MECEF_TEST_NIM: nim,
    EASY_COMPTA_MECEF_TEST_TOKEN: token } = env;
  // A standalone token can still be used by the read-only diagnostic.
  if (!companyId) return null;
  if (!uuid.test(companyId) || !/^\d{13}$/.test(ifu ?? '') || !/^[A-Z0-9]{10}$/.test(cleanNim(nim ?? ''))
      || !operator?.trim() || operator.length > 120) {
    throw new Error('Paramètres de dossier e-MECeF test invalides. Consulte MECEF.md.');
  }
  return { companyId: companyId.toLowerCase(), ifu, operator: operator.trim(), nim: cleanNim(nim), client: mecefTestClient(token) };
}

export function makeMecefWorkflow(db, config) {
  const available = (company) => Boolean(config && company?.id === config.companyId && company.country === 'BJ');
  const notFound = () => mecefProblem(404, 'Document e-MECeF introuvable.');
  const requireConfig = (companyId) => {
    if (!config || config.companyId !== companyId) throw notFound();
  };
  const latest = async (tx, company, document) => {
    const [row] = await tx`
      select * from easy_mecef.attempts
      where company_id = ${company} and document_id = ${document} and nim = ${config.nim}
      order by created_at desc, id desc limit 1`;
    return row;
  };

  async function read(backend, company, document, write = false) {
    const [can] = await backend.rpc('has_capability', {
      p_company_id: company, p_capability: write ? 'documents.post' : 'documents.read',
    });
    if (!can) throw notFound();
    const [doc] = await backend.select({
      table: 'documents', columns: ['id', 'state', 'doc_type', 'currency_code', 'reversed_document_id'],
      where: [eq('company_id', company), eq('id', document)],
    });
    if (!doc || !['sale_invoice', 'sale_credit_note'].includes(doc.doc_type)) throw notFound();
    return doc;
  }

  const view = (row) => row ? {
    state: row.state, uid: row.uid, type: row.request.type, pendingSince: row.pending_since, aibRate: row.snapshot.aibRate,
    security: row.security, totals: row.totals, differences: row.totals
      ? fiscalDifferences(row.snapshot.expected, row.totals) : [], message: row.message,
  } : null;

  async function context(user, company, document) {
    requireConfig(company);
    return db.run(user, async (backend, tx) => {
      const doc = await read(backend, company, document);
      const row = await latest(tx, company, document);
      if (row?.state === 'certified' || doc.state !== 'posted') return { attempt: view(row), editable: false };
      const snapshot = await readDocumentForPdf(backend, document);
      return {
        attempt: view(row), editable: !active(row), credit: doc.doc_type === 'sale_credit_note',
        total: snapshot.header.amount_total,
        paymentState: snapshot.header.payment_state,
        lines: fiscalLines(snapshot),
      };
    });
  }

  async function reserve(user, company, document, choices, references) {
    return db.run(user, async (backend, tx) => {
      const doc = await read(backend, company, document, true);
      if (!await backend.lock('easy-compta:mecef:' + document)) throw mecefProblem(409, 'Ce document est en cours de traitement.');
      // A local unpost must see the reservation after this transaction commits.
      const [locked] = await tx`select id from ekwo.documents where id = ${document} and company_id = ${company} for update`;
      if (!locked) throw mecefProblem(403, 'Le droit de modification du document est requis pour réserver sa certification.');
      if (active(await latest(tx, company, document))) throw mecefProblem(409, 'Une demande existe déjà pour ce document.');
      const snapshot = await readDocumentForPdf(backend, document);
      const original = doc.reversed_document_id ? await latest(tx, company, doc.reversed_document_id) : null;
      const built = makeFiscalInvoice(snapshot, choices, config, references, original?.state === 'certified' ? original : null);
      const [row] = await tx`
        insert into easy_mecef.attempts (company_id, document_id, nim, request, snapshot)
        values (${company}, ${document}, ${config.nim}, ${tx.json(built.payload)},
            ${tx.json({ pdf: snapshot, expected: built.expected, fiscalItems: built.fiscalItems, aibRate: built.aibRate ?? null })})
        returning *`;
      return row;
    }, false);
  }

  async function finish(user, row, state, extra = {}) {
    return db.run(user, async (backend, tx) => {
      const [updated] = await tx`
        update easy_mecef.attempts
        set state = ${state}, uid = ${extra.uid ?? row.uid}, totals = ${tx.json(extra.totals ?? row.totals)},
            security = ${tx.json(extra.security ?? row.security)}, pending_since = ${extra.pendingSince ?? row.pending_since},
            message = ${extra.message ?? null}, updated_at = clock_timestamp()
        where id = ${row.id} and state = ${row.state}
        returning *`;
      if (!updated) throw mecefProblem(409, 'Le traitement e-MECeF a changé. Actualise le document.');
      return view(updated);
    }, false);
  }

  async function send(user, company, document, choices) {
    // Check the company user's permission before using the taxpayer credential.
    await db.run(user, (backend) => read(backend, company, document, true));
    const status = await mecefTestStatus(config.client, config.nim, config.ifu);
    if (status.demandesEnAttente >= 10) throw mecefProblem(409, 'La machine a atteint la limite de dix demandes en attente.');
    const [taxGroups, invoiceTypes, paymentTypes] = await Promise.all([
      config.client.taxGroups(), config.client.invoiceTypes(), config.client.paymentTypes(),
    ]);
    if (Array.isArray(taxGroups) || !Array.isArray(invoiceTypes) || !Array.isArray(paymentTypes)) {
      throw mecefProblem(502, 'Référentiel de test e-MECeF incomplet.');
    }
    const row = await reserve(user, company, document, choices, { taxGroups, invoiceTypes, paymentTypes });
    let result;
    try { result = await config.client.submit(row.request); }
    catch (error) {
      return finish(user, row, error.outcomeUnknown ? 'uncertain' : 'rejected', { message: error.message });
    }
    return finish(user, row, 'pending', { uid: result.uid, totals: result, pendingSince: row.created_at });
  }

  async function startFinalization(user, company, document, requestId, action) {
    return db.run(user, async (backend, tx) => {
      const doc = await read(backend, company, document, true);
      const row = await latest(tx, company, document);
      if (!row || row.uid !== requestId || row.state !== 'pending') throw mecefProblem(409, 'Cette demande est déjà en cours ou n’est plus en attente.');
      if (action === 'confirm' && (doc.state !== 'posted' || !row.totals || fiscalDifferences(row.snapshot.expected, row.totals).length > 0)) {
        throw mecefProblem(409, 'Les totaux DGI et comptables doivent correspondre avant confirmation.');
      }
      if (action === 'confirm' && Date.now() - new Date(row.pending_since).valueOf() >= pendingMs) {
        throw mecefProblem(409, 'La fenêtre de confirmation est dépassée. Vérifie la demande avant de la relancer.');
      }
      const state = action === 'confirm' ? 'confirming' : 'canceling';
      const [updated] = await tx`
        update easy_mecef.attempts set state = ${state}, updated_at = clock_timestamp()
        where id = ${row.id} and state = 'pending' returning *`;
      if (!updated) throw mecefProblem(409, 'Un autre traitement vient de prendre cette demande.');
      return updated;
    }, false);
  }

  async function finalize(user, company, document, uid, action) {
    const row = await startFinalization(user, company, document, uid, action);
    let result;
    try {
      result = action === 'confirm' ? await config.client.confirm(row.uid) : await config.client.cancel(row.uid);
      const validMachine = typeof result.nim === 'string' && cleanNim(result.nim) === config.nim;
      const validCancel = action !== 'cancel' || (result.dateTime && !result.codeMECeFDGI && !result.qrCode);
      if (!validMachine || !validCancel) return finish(user, row, 'uncertain', { message: 'Réponse de finalisation à rapprocher avec la DGI.' });
    } catch (error) {
      return finish(user, row, error.outcomeUnknown ? 'uncertain' : 'pending', { message: error.message });
    }
    return finish(user, row, action === 'confirm' ? 'certified' : 'canceled', {
      ...(action === 'confirm' ? { security: result } : {}),
    });
  }

  async function readPending() {
    const status = await config.client.pending();
    const returned = status.nim ?? status.nime;
    if (status.status !== true || typeof returned !== 'string' || cleanNim(returned) !== config.nim || status.ifu !== config.ifu) {
      throw mecefProblem(502, 'Machine DGI inattendue.');
    }
    const list = status.pendingRequestsList ?? [];
    if (!Array.isArray(list)) throw mecefProblem(502, 'Liste de demandes DGI invalide.');
    return list.filter((item) => uuid.test(item?.uid ?? '') && typeof item.date === 'string')
      .map((item) => ({ uid: item.uid.toLowerCase(), date: item.date }));
  }

  function normalizedRequest(payload) {
    return {
      ifu: payload.ifu, type: payload.type, aib: payload.aib ?? '', reference: payload.reference ?? '',
      client: ['ifu', 'name', 'contact', 'address'].map((key) => payload.client?.[key] ?? ''),
      operator: payload.operator?.name ?? '',
      items: payload.items?.map((item) => [item.code ?? '', item.name, item.price, item.quantity, item.taxGroup, item.taxSpecific ?? 0]),
      payment: payload.payment?.map((item) => [item.name, item.amount]),
    };
  }

  async function recover(user, company, document, uid) {
    const row = await db.run(user, async (backend, tx) => {
      await read(backend, company, document, true);
      return latest(tx, company, document);
    });
    if (!row || !['submitting', 'confirming', 'canceling', 'uncertain'].includes(row.state)
        || Date.now() - new Date(row.updated_at).valueOf() < 15000 || (row.uid && row.uid !== uid)) {
      throw mecefProblem(409, 'Cette demande ne peut pas encore être rapprochée.');
    }
    const entry = (await readPending()).find((item) => item.uid === uid);
    const since = entry && Date.parse(entry.date);
    const created = new Date(row.created_at).valueOf();
    if (!Number.isFinite(since) || Math.abs(since - created) > 30000) {
      throw mecefProblem(409, 'La demande DGI en attente ne correspond pas à la fenêtre de cet envoi.');
    }
    const details = await config.client.details(uid);
    if (JSON.stringify(normalizedRequest(details)) !== JSON.stringify(normalizedRequest(row.request))) {
      throw mecefProblem(409, 'Les articles, paiements ou coordonnées de la demande DGI sont différents.');
    }
    return finish(user, row, 'pending', {
      uid, pendingSince: new Date(since),
      message: row.totals ? 'Demande en attente retrouvée et rapprochée.' : 'Demande retrouvée. Annule-la pour recommencer, les totaux initiaux étant indisponibles.',
    });
  }

  async function inspectRequest(user, company, document) {
    const row = await db.run(user, async (backend, tx) => {
      await read(backend, company, document, true);
      return latest(tx, company, document);
    });
    if (!row || !active(row) || row.state === 'certified') return view(row);
    const candidates = await readPending();
    return { ...view(row), candidates, seenPending: row.uid ? candidates.some((item) => item.uid === row.uid) : null };
  }

  async function issueCredit(user, company, document) {
    return db.run(user, async (backend, tx) => {
      const doc = await read(backend, company, document, true);
      const original = await latest(tx, company, document);
      if (doc.doc_type !== 'sale_invoice' || doc.state !== 'posted' || original?.state !== 'certified') {
        throw mecefProblem(409, 'L’avoir intégral exige une facture d’origine comptabilisée et certifiée.');
      }
      const date = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: 'Africa/Porto-Novo' }).format(new Date());
      const [credit] = await backend.rpc('cancel_document', { p_document_id: document, p_date: date });
      if (!credit?.id) throw mecefProblem(422, 'Le moteur n’a pas produit d’avoir.');
      return { documentId: credit.id };
    }, false);
  }

  async function pdf(user, company, document) {
    requireConfig(company);
    const row = await db.run(user, async (backend, tx) => {
      await read(backend, company, document);
      return latest(tx, company, document);
    });
    if (row?.state !== 'certified') throw mecefProblem(409, 'Le PDF normalisé est disponible après confirmation e-MECeF.');
    const { pdf: source, expected } = row.snapshot;
    const stamped = row.security;
    const fields = [
      ['Code MECeF/DGI', stamped.codeMECeFDGI], ['NIM', stamped.nim],
      ['Date et heure DGI', stamped.dateTime], ['Compteurs', stamped.counters],
      ['Type', row.request.type],
      ...(row.request.reference ? [['Référence de la facture initiale', row.request.reference]] : []),
      ...(expected.aib ? [['AIB ' + row.request.aib + ' (' + row.snapshot.aibRate + ' %)', expected.aib + ' FCFA']] : []),
      ...(expected.ts ? [['Taxe spécifique', expected.ts + ' FCFA']] : []),
      ['Total TTC certifié', row.totals.total + ' FCFA'],
      ['TVA e-MECeF', (row.totals.vab + row.totals.vad) + ' FCFA'],
      ['Paiement', row.request.payment.map(({ name, amount }) => name + ' ' + amount + ' FCFA').join(' · ')],
    ].map(([label, value]) => ({ label, value }));
    // The renderer encodes the authority's exact QR payload, which can be a non-URL string.
    const input = { ...source, verification: {
      heading: 'e-MECeF · Facture normalisée de test', url: stamped.qrCode, fields,
    } };
    input.lines = source.lines.map((line) => {
      const item = row.snapshot.fiscalItems?.[line.document_line_id];
      if (!item) return line;
      const fiscal = 'Groupe ' + item.taxGroup + ' · prix unitaire TTC e-MECeF ' + item.price + ' FCFA' +
        (item.taxSpecific ? ' · taxe spécifique ' + item.taxSpecific + ' FCFA' : '');
      return { ...line, item_description: [line.item_description, fiscal].filter(Boolean).join(' · ') };
    });
    return renderInvoicePdf(input, { locale: 'fr-BJ', producer: 'Easy Compta',
      labels: { vatNumber: 'IFU', registrationNumber: 'RCCM' } });
  }

  return {
    available,
    context,
    pdf,
    async action(user, company, document, input) {
      requireConfig(company);
      try {
        if (input.action === 'submit') return await send(user, company, document, input.choices ?? {});
        if (input.action === 'credit') return await issueCredit(user, company, document);
        if (input.action === 'recover' && typeof input.uid === 'string' && uuid.test(input.uid)) return await recover(user, company, document, input.uid.toLowerCase());
        if (input.action === 'inspect') return await inspectRequest(user, company, document);
        if (['confirm', 'cancel'].includes(input.action) && uuid.test(input.uid ?? '')) {
          return await finalize(user, company, document, input.uid, input.action);
        }
        throw mecefProblem(400, 'Action e-MECeF invalide.');
      } catch (error) {
        if (error.name === 'MecefError') throw mecefProblem(502, error.message);
        throw error;
      }
    },
  };
}
