import { openPostgres } from './sql.js';
import { syncBank } from './integrations.js';
import { createBilling } from './billing.js';
import { postgresBooks } from './books.js';

const env = process.env;
const user = { id: env.EASY_COMPTA_USER_ID, email: env.EASY_COMPTA_USER_EMAIL };
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const companyId = env.EASY_COMPTA_SYNC_COMPANY;
const accounts = [...new Set((env.EASY_COMPTA_SYNC_ACCOUNTS ?? '').split(',').map((id) => id.trim()).filter(Boolean))];
const days = Number(env.EASY_COMPTA_SYNC_DAYS ?? 7);
if (!env.EASY_COMPTA_DATABASE_URL || !uuid.test(user.id ?? '') || !user.email || !uuid.test(companyId ?? '')
    || !accounts.length || accounts.some((id) => !uuid.test(id)) || !Number.isInteger(days) || days < 1 || days > 90) {
  throw new Error('Paramètres de synchronisation bancaire invalides.');
}
const end = new Date();
const start = new Date(end);
start.setUTCDate(start.getUTCDate() - days + 1);
const range = { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) };
const db = await openPostgres(env.EASY_COMPTA_DATABASE_URL, env.EASY_COMPTA_PG_TLS);
try {
  const billing = createBilling(db, null, null, user, env.FEDAPAY_MODE || 'sandbox');
  if (!await billing.allowed(user.id)) throw new Error('La synchronisation bancaire nécessite un abonnement ou un essai actif.');
  for (const id of accounts) {
    try {
      const count = await db.run(user, async (backend) => {
        const company = (await postgresBooks(backend).companies()).find((item) => item.id === companyId);
        if (!company) throw new Error('Dossier inaccessible.');
        const result = await syncBank(backend, company, id, range);
        return result.imported.reduce((sum, file) => sum + file.statements.reduce((total, row) => total + Number(row.lines_imported ?? 0), 0), 0);
      }, false);
      console.info('Synchronisation bancaire terminée :', count, 'ligne(s) importée(s).');
    } catch (error) {
      console.error('Échec de synchronisation bancaire :', error.code ?? error.status ?? error.name);
      process.exitCode = 1;
    }
  }
} finally {
  await db.close();
}
