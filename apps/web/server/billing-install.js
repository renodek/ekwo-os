import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { applySeed, listSeeds } from '../../../packages/cli/src/seeds.ts';
import { scalar } from '../../../packages/cli/src/sql.ts';

export async function installBilling(db, initialPrice = '5000') {
  const price = Number(initialPrice);
  if (!/^\d+$/.test(initialPrice) || !Number.isInteger(price) || price < 1 || price > 10000000) {
    throw new Error('Renseigne un tarif initial entier en francs CFA.');
  }
  if (!await scalar(db, "select to_regclass('auth.easy_compta_local_identity') is not null and to_regclass('ekwo.instance') is not null")) {
    throw new Error('Installe d’abord Easy Compta avec web:init.');
  }
  const seeds = await listSeeds(fileURLToPath(new URL('../../../supabase/seed', import.meta.url)));
  await applySeed(db, seeds.find(({ file }) => file.endsWith('_pack_bj.sql')));
  await db.transaction(async (tx) => {
    await tx.exec(await readFile(new URL('./billing-schema.sql', import.meta.url), 'utf8'));
    await tx.query('insert into easy_billing.settings (monthly_xof) values ($1) on conflict (id) do nothing', [price]);
    await tx.exec('select ekwo.share_instance(1) where not exists (select 1 from ekwo.instance where id = 1 and shared and companies_per_person >= 1)');
  });
}
