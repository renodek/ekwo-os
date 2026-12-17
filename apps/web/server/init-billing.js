import { connect } from '../../../packages/cli/src/sql.ts';
import { installBilling } from './billing-install.js';

const { EASY_COMPTA_ADMIN_DATABASE_URL: url, EASY_COMPTA_MONTHLY_XOF: price } = process.env;
if (!url) throw new Error('Renseigne le DSN administrateur Easy Compta.');
const db = await connect(url);
try {
  await db.query('select pg_advisory_lock(241027, 4512)');
  await installBilling(db, price);
  console.info('Facturation Easy Compta initialisée. Les tarifs déjà enregistrés sont conservés.');
} finally {
  await db.close();
}
