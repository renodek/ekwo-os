import assert from 'node:assert/strict';
import test from 'node:test';
import { mecefTestClient, mecefTestStatus } from '../server/mecef.js';

const token = 'example.test.signature';
const nim = 'TS99009900';
const uid = 'ac33f8fe-9735-4ed6-a9c3-df58a908ccd3';

test('statut du bac à sable et authentification JWT avec NIM vérifié', async () => {
  const seen = [];
  const client = mecefTestClient(token, async (url, options) => {
    seen.push(url);
    assert.equal(options.method, 'GET');
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.equal(options.redirect, 'error');
    return Response.json({ status: true, nim, version: '1.0', pendingRequestsCount: 2 });
  });
  const result = await mecefTestStatus(client, 'TS99 00 99 00');
  assert.equal(result.machine, nim);
  assert.equal(result.demandesEnAttente, 2);
  assert.deepEqual(seen, [
    'https://developper.impots.bj/sygmef-emcf/api/info/status',
    'https://developper.impots.bj/sygmef-emcf/api/invoice',
  ]);
  await assert.rejects(mecefTestStatus(client, 'TS01000000'), /ne correspond pas/);
});

test('demande en POST et finalisation en PUT sans corps, selon le Swagger', async () => {
  const seen = [];
  const payload = { type: 'FV', items: [{ name: 'Exemple', price: 100, quantity: 2, taxGroup: 'A' }] };
  const client = mecefTestClient(token, async (url, options) => {
    seen.push([new URL(url).pathname, options.method, options.body]);
    return Response.json(options.method === 'POST' ? { uid, total: 200 } : {
      nim, dateTime: '01/12/2026 12:00:00', codeMECeFDGI: 'TEST', qrCode: 'F;TEST', counters: '1/1 FV',
    });
  });
  assert.equal((await client.submit(payload)).uid, uid);
  assert.equal((await client.confirm(uid)).qrCode, 'F;TEST');
  await client.cancel(uid);
  assert.deepEqual(seen, [
    ['/sygmef-emcf/api/invoice', 'POST', JSON.stringify(payload)],
    ['/sygmef-emcf/api/invoice/' + uid + '/confirm', 'PUT', undefined],
    ['/sygmef-emcf/api/invoice/' + uid + '/cancel', 'PUT', undefined],
  ]);
});

test('un code d’erreur HTTP 200 est traité comme un refus et une issue ambiguë est signalée', async () => {
  const issue = mecefTestClient(token, async () => Response.json({ errorCode: '9', errorDesc: 'Invalid group' }));
  await assert.rejects(issue.submit({}), { dgiCode: '9', outcomeUnknown: false });
  const missing = mecefTestClient(token, async () => Response.json({ errorCode: '20' }));
  await assert.rejects(missing.confirm(uid), { dgiCode: '20', outcomeUnknown: true });
  let writes = 0;
  const broken = mecefTestClient(token, async () => { writes++; throw new Error('interrupted'); });
  await assert.rejects(broken.confirm(uid), { outcomeUnknown: true });
  assert.equal(writes, 1);
  await assert.rejects(broken.confirm('bad-uid'), /UID/);
});

test('une réponse de confirmation incomplète ne vaut pas certification', async () => {
  const client = mecefTestClient(token, async () => Response.json({ codeMECeFDGI: 'TEST' }));
  await assert.rejects(client.confirm(uid), { outcomeUnknown: true });
});
