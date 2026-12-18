import { readFile } from 'node:fs/promises';

export async function installMecef(db) {
  const sql = await readFile(new URL('./mecef-schema.sql', import.meta.url), 'utf8');
  await db.transaction((tx) => tx.exec(sql));
}
