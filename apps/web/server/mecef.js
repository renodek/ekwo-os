const sandbox = 'https://developper.impots.bj/sygmef-emcf/api';
const uidPattern = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export class MecefError extends Error {
  constructor(message, { httpStatus, dgiCode, outcomeUnknown = false } = {}) {
    super(message);
    this.name = 'MecefError';
    this.httpStatus = httpStatus;
    this.dgiCode = dgiCode;
    this.outcomeUnknown = outcomeUnknown;
  }
}

export function mecefTestClient(token, fetcher = fetch) {
  if (typeof token !== 'string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
    throw new MecefError('Renseigne le jeton JWT de test dans EASY_COMPTA_MECEF_TEST_TOKEN.');
  }
  const invoice = (uid) => {
    if (typeof uid !== 'string' || !uidPattern.test(uid)) throw new MecefError('UID e-MECeF invalide.');
    return '/invoice/' + uid;
  };

  async function request(method, path, data) {
    const mutation = method !== 'GET';
    let response;
    try {
      response = await fetcher(sandbox + path, {
        method, redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: 'Bearer ' + token, Accept: 'application/json',
          ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
        },
        body: data === undefined ? undefined : JSON.stringify(data),
      });
    } catch {
      throw new MecefError('Aucune réponse exploitable du serveur de test e-MECeF.', { outcomeUnknown: mutation });
    }
    if (!response.ok) {
      const code = response.status;
      const message = code === 401 || code === 403 ? 'Le serveur de test e-MECeF a refusé le jeton.'
        : 'Le serveur de test e-MECeF a répondu HTTP ' + code + '.';
      throw new MecefError(message, {
        httpStatus: code, outcomeUnknown: mutation && (code === 408 || code >= 500),
      });
    }
    let result;
    try { result = await response.json(); } catch {
      throw new MecefError('Réponse e-MECeF illisible.', { outcomeUnknown: mutation });
    }
    if (!result || typeof result !== 'object') {
      throw new MecefError('Réponse e-MECeF invalide.', { outcomeUnknown: mutation });
    }
    if (result.errorCode != null && result.errorCode !== '' && String(result.errorCode) !== '0') {
      const value = String(result.errorCode);
      const dgiCode = /^\d{1,3}$/.test(value) ? value : undefined;
      throw new MecefError('La DGI a refusé la demande' + (dgiCode ? ' (code ' + dgiCode + ').' : '.'), {
        dgiCode, outcomeUnknown: mutation && (dgiCode === '20' || dgiCode === '99' || dgiCode === undefined),
      });
    }
    return result;
  }

  return {
    info: () => request('GET', '/info/status'),
    pending: () => request('GET', '/invoice'),
    details: (uid) => request('GET', invoice(uid)),
    taxGroups: () => request('GET', '/info/taxGroups'),
    invoiceTypes: () => request('GET', '/info/invoiceTypes'),
    paymentTypes: () => request('GET', '/info/paymentTypes'),
    async submit(payload) {
      const result = await request('POST', '/invoice', payload);
      if (!uidPattern.test(result.uid ?? '') || !Number.isSafeInteger(result.total)) {
        throw new MecefError('La demande e-MECeF ne contient pas un UID et un total valides.', { outcomeUnknown: true });
      }
      return result;
    },
    async confirm(uid) {
      const result = await request('PUT', invoice(uid) + '/confirm');
      if (!['nim', 'dateTime', 'codeMECeFDGI', 'qrCode', 'counters'].every((key) =>
        typeof result[key] === 'string' && result[key].trim().length > 0)) {
        throw new MecefError('Les éléments de sécurité de la DGI sont incomplets.', { outcomeUnknown: true });
      }
      return result;
    },
    cancel: (uid) => request('PUT', invoice(uid) + '/cancel'),
  };
}

const normalizeNim = (value) => typeof value === 'string' ? value.replace(/\s/g, '').toUpperCase() : '';

export async function mecefTestStatus(client, expectedNim, expectedIfu) {
  const expected = normalizeNim(expectedNim);
  if (!/^[A-Z0-9]{10}$/.test(expected)) throw new MecefError('Indique le NIM attendu dans EASY_COMPTA_MECEF_TEST_NIM.');
  const [info, pending] = await Promise.all([client.info(), client.pending()]);
  if (info.status !== true || pending.status !== true) throw new MecefError('La DGI indique que l’API de test est indisponible.');
  if (normalizeNim(info.nim) !== expected || normalizeNim(pending.nim ?? pending.nime) !== expected) {
    throw new MecefError('Le jeton ne correspond pas à la machine de test attendue.');
  }
  if (expectedIfu && (info.ifu !== expectedIfu || pending.ifu !== expectedIfu)) {
    throw new MecefError('L’IFU du jeton e-MECeF est différent de l’IFU du dossier de test.');
  }
  if (!Number.isSafeInteger(pending.pendingRequestsCount) || pending.pendingRequestsCount < 0) {
    throw new MecefError('Le statut e-MECeF ne fournit pas un nombre de demandes valide.');
  }
  return {
    environnement: 'test', machine: expected,
    version: typeof info.version === 'string' ? info.version : null,
    validite: typeof info.tokenValid === 'string' ? info.tokenValid : null,
    demandesEnAttente: pending.pendingRequestsCount,
  };
}
