import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { fedaPay, signatureValid } from '../server/fedapay.js';

test('FedaPay crée la transaction puis le jeton de paiement', async () => {
  const calls = [];
  const fetcher = async (url, request) => {
    calls.push({ url, request });
    if (url.endsWith('/token')) return Response.json({ url: 'https://pay.fedapay.com/checkout/test' });
    return Response.json({ 'v1/transaction': { id: 42 } });
  };
  const client = fedaPay({ FEDAPAY_SECRET_KEY: 'test', FEDAPAY_WEBHOOK_SECRET: 'webhook' }, fetcher);
  const callback = 'https://compta.example.test/?paiement=commande#subscription';
  const id = await client.create({ amount: 50000, email: 'client@example.test', callback, plan: 'annual' });
  assert.equal(id, '42');
  assert.equal(await client.checkout(id), 'https://pay.fedapay.com/checkout/test');
  assert.deepEqual(calls.map(({ url }) => url), [
    'https://sandbox-api.fedapay.com/v1/transactions',
    'https://sandbox-api.fedapay.com/v1/transactions/42/token',
  ]);
  const input = JSON.parse(calls[0].request.body);
  assert.equal(input.amount, 50000);
  assert.equal(input.callback_url, callback);
  assert.equal(input.currency.iso, 'XOF');
  assert.equal(calls[0].request.headers.Authorization, 'Bearer test');
});

test('confirmation par GET et résolution de la devise si seuls les IDs sont présents', async () => {
  const urls = [];
  const fetcher = async (url, request) => {
    urls.push(url);
    assert.equal(request.method, 'GET');
    return url.endsWith('/42')
      ? Response.json({ 'v1/transaction': { id: 42, status: 'approved', amount: 5000, currency_id: 1 } })
      : Response.json({ 'v1/currency': { id: 1, iso: 'XOF' } });
  };
  const client = fedaPay({ FEDAPAY_MODE: 'live', FEDAPAY_SECRET_KEY: 'test', FEDAPAY_WEBHOOK_SECRET: 'hook' }, fetcher);
  assert.deepEqual(await client.verify('42'), { status: 'approved', amount: 5000, currency: 'XOF' });
  assert.deepEqual(urls, ['https://api.fedapay.com/v1/transactions/42', 'https://api.fedapay.com/v1/currencies/1']);
});

test('le webhook signe les octets reçus et refuse une notification ancienne', () => {
  const raw = Buffer.from('{ "name": "transaction.approved", "entity":{"id":42} }');
  const secret = 'test-webhook';
  const stamp = '1700000000';
  const signature = createHmac('sha256', secret).update(stamp + '.').update(raw).digest('hex');
  const header = `t=${stamp},s=${signature}`;
  const now = Number(stamp) * 1000;
  assert.equal(signatureValid(raw, header, secret, now), true);
  assert.equal(signatureValid(Buffer.from(JSON.stringify(JSON.parse(raw))), header, secret, now), false);
  assert.equal(signatureValid(raw, header, secret, now + 301000), false);
  assert.equal(signatureValid(raw, header, '', now), false);
});
