import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { connect, scalar } from '../../../packages/cli/src/sql.ts';
import { appliedVersions, applyMigration, applyMigrations, ensureHistory, listMigrations } from '../../../packages/cli/src/migrations.ts';
import { applySeed, listSeeds } from '../../../packages/cli/src/seeds.ts';
import { socleSchemaOf, useSocleSchema } from '../../../packages/cli/src/socle.ts';
import { bootstrap } from '../../../packages/cli/src/bootstrap.ts';
import { installBilling } from './billing-install.js';
import { installMecef } from './init-mecef.js';

const env = process.env;
const databaseUrl = env.EASY_COMPTA_ADMIN_DATABASE_URL;
const adminUserId = env.EASY_COMPTA_USER_ID;
const email = env.EASY_COMPTA_USER_EMAIL;
const country = env.EASY_COMPTA_COUNTRY?.toLowerCase();
const company = env.EASY_COMPTA_COMPANY?.trim();
const fiscalYearStart = env.EASY_COMPTA_FISCAL_YEAR_START;
const date = new Date((fiscalYearStart ?? '') + 'T00:00:00Z');
if (!databaseUrl || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(adminUserId ?? '')
    || !email || !/^[a-z]{2}$/.test(country ?? '') || !company || Number.isNaN(date.valueOf())
    || date.toISOString().slice(0, 10) !== fiscalYearStart) {
  throw new Error('Indique le DSN administrateur, l’UUID et l’e-mail du compte, le pays, le nom du dossier et le premier jour de son exercice.');
}

const db = await connect(databaseUrl);
try {
  await db.query('select pg_advisory_lock(241027, 4512)');
  // A role reused across databases can inherit an ekwo-first search path.
  if (await socleSchemaOf(db) === 'public') await db.exec('set search_path = public, pg_temp');
  const identity = await scalar(db, "select to_regnamespace('auth') is null or to_regclass('auth.easy_compta_local_identity') is not null");
  if (!identity) throw new Error('Le schéma auth existant est géré par une autre installation.');
  await db.transaction(async (tx) => {
    await tx.exec(await readFile(new URL('./postgres-identity.sql', import.meta.url), 'utf8'));
  });
  const relative = (path) => fileURLToPath(new URL('../../../' + path, import.meta.url));
  const all = await listSeeds(relative('supabase/seed'));
  const countryFile = all.find((seed) => seed.file.endsWith(`_pack_${country}.sql`));
  if (!countryFile) throw new Error(`Pack pays introuvable (${country}).`);
  const migrations = await listMigrations(relative('supabase/migrations'));
  await ensureHistory(db);
  const result = await applyMigrations(db, migrations);
  const moduleMigrations = await listMigrations(relative('modules/einvoicing/supabase/migrations'));
  const done = new Set(await appliedVersions(db));
  for (const migration of moduleMigrations) {
    if (!done.has(migration.version)) await applyMigration(db, migration);
  }
  for (const seed of [...all.filter(({ file }) => file.startsWith('00_') || file === '05_framework_generic.sql'), countryFile]) {
    await applySeed(db, seed);
  }
  await useSocleSchema(db);
  await db.transaction(async (tx) => {
    await tx.query('insert into auth.users (id, email) values ($1, $2) on conflict (id) do nothing', [adminUserId, email]);
    const storedEmail = await scalar(tx, 'select email from auth.users where id = $1', [adminUserId]);
    if (storedEmail !== email) throw new Error('Cet UUID correspond déjà à un autre compte local.');
    const dossier = await bootstrap(tx, {
      organization: company, company, country, adminUserId, fiscalYearStart,
      fiscalYear: Number(fiscalYearStart.slice(0, 4)), chartCode: env.EASY_COMPTA_CHART_CODE,
      language: env.EASY_COMPTA_LANGUAGE, territory: env.EASY_COMPTA_TERRITORY,
      returnPeriod: env.EASY_COMPTA_RETURN_PERIOD,
    });
    await tx.exec("select ekwo.module_functions_follow_the_socle('einvoicing')");
    await tx.query("select ekwo.enable_module($1, 'einvoicing') where not ekwo.module_enabled($1, 'einvoicing')", [dossier.companyId]);
    await tx.exec('update instance set schema_version = ekwo_schema_version() where id = 1');
  });
  await installBilling(db, env.EASY_COMPTA_MONTHLY_XOF);
  await installMecef(db);
  console.log(`Dossier ${company} prêt · ${result.applied.length} migration(s) appliquée(s).`);
} finally {
  await db.close();
}
