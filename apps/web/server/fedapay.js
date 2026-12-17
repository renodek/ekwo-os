import { createHmac, timingSafeEqual } from 'node:crypto';

export const providerId = (value) => ['string', 'number'].includes(typeof value)
  && /^[1-9]\d{0,19}$/.test(String(value)) ? String(value) : null;

export function signatureValid(raw, signature, secret, now = Date.now()) {
  if (!secret || typeof signature !== 'string') return false;
  const parts = Object.fromEntries(signature.split(',').map((part) => part.trim().split('=')));
  const { t, s } = parts;
  if (!/^\d{1,12}$/.test(t ?? '') || !/^[a-f\d]{64}$/i.test(s ?? '') || Math.abs(now - Number(t) * 1000) > 300000) return false;
  const expected = createHmac('sha256', secret).update(t + '.').update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(s, 'hex'));
}

const unavailable = () => Object.assign(new Error('FedaPay ne répond pas correctement. Réessaie dans quelques instants.'), { status: 502 });
export function fedaPay(env = process.env, fetcher = fetch) {
  const mode = env.FEDAPAY_MODE || 'sandbox';
  if (!['sandbox', 'live'].includes(mode)) throw new Error('FEDAPAY_MODE doit valoir sandbox ou live.');
  const secret = env.FEDAPAY_SECRET_KEY;
  const webhookSecret = env.FEDAPAY_WEBHOOK_SECRET;
  if (Boolean(secret) !== Boolean(webhookSecret)) throw new Error('Renseigne la clé secrète et le secret webhook FedaPay ensemble.');
  if (!secret) return null;
  const base = mode === 'sandbox' ? 'https://sandbox-api.fedapay.com/v1' : 'https://api.fedapay.com/v1';

  async function call(path, payload) {
    try {
      const response = await fetcher(base + path, {
        method: payload === undefined ? 'GET' : 'POST',
        headers: { Authorization: 'Bearer ' + secret, 'Content-Type': 'application/json' },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        redirect: 'error', signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw unavailable();
      return await response.json();
    } catch { throw unavailable(); }
  }

  return {
    mode,
    signatureValid: (raw, signature) => signatureValid(raw, signature, webhookSecret),
    async create({ amount, email, callback, plan }) {
      const result = await call('/transactions', {
        description: plan === 'annual' ? 'Easy Compta · abonnement annuel' : 'Easy Compta · abonnement mensuel',
        amount, currency: { iso: 'XOF' }, callback_url: callback, customer: { email },
      });
      const id = providerId(result?.['v1/transaction']?.id);
      if (!id) throw unavailable();
      return id;
    },
    async checkout(id) {
      const result = await call('/transactions/' + id + '/token', {});
      try {
        const url = new URL(result.url);
        if (url.protocol !== 'https:' || url.username || url.password || url.port || !url.hostname.endsWith('.fedapay.com')) throw unavailable();
        return url.href;
      } catch { throw unavailable(); }
    },
    async verify(id) {
      const result = await call('/transactions/' + id);
      const transaction = result?.['v1/transaction'];
      if (providerId(transaction?.id) !== id) throw unavailable();
      let currency = transaction.currency?.iso ?? transaction.currency_iso;
      if (!currency && providerId(transaction.currency_id)) {
        const item = await call('/currencies/' + providerId(transaction.currency_id));
        currency = item?.['v1/currency']?.iso;
      }
      return { status: transaction.status, amount: transaction.amount, currency };
    },
  };
}
