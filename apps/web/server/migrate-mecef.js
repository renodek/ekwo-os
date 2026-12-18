import { connect } from '../../../packages/cli/src/sql.ts';
import { installMecef } from './init-mecef.js';

const url = process.env.EASY_COMPTA_ADMIN_DATABASE_URL;
if (!url) throw new Error('Renseigne le DSN administrateur Easy Compta.');
const db = await connect(url);
try {
  await db.query('select pg_advisory_lock(241027, 4512)');
  await installMecef(db);
  console.log('Registre e-MECeF installé.');
} finally {
  await db.close();
}
