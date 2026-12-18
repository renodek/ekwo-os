import postgres from 'postgres';
import { FORMER_SOCLE_SCHEMA, SOCLE_SCHEMA, socleMarkerInCatalogue } from '../../../packages/core/src/books/socle-names.ts';

const identifier = (name) => {
  if (!/^[a-z_][a-z_0-9]*$/.test(name)) throw new Error('Identifiant SQL interne invalide.');
  return '"' + name + '"';
};
const selected = (name) => name.endsWith('::text')
  ? `${identifier(name.slice(0, -6))}::text as ${identifier(name.slice(0, -6))}`
  : identifier(name);
const jsonArgs = new Set(['p_document', 'p_lines', 'p_file', 'p_source', 'p_violations', 'p_detail']);
const operators = { eq: '=', neq: '<>', gte: '>=', lte: '<=', lt: '<' };
const calendarColumns = new Set(['document_date', 'due_date', 'transaction_date', 'entry_date', 'month', 'period_from', 'period_to', 'valid_from', 'valid_to']);

export async function openPostgres(url, tls) {
  const endpoint = new URL(url);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (!['postgres:', 'postgresql:'].includes(endpoint.protocol)) throw new Error('URL PostgreSQL requise.');
  if (tls === 'disable' && !loopback) throw new Error('Désactivation de TLS réservée à une connexion locale.');
  const ssl = tls === 'disable' || (loopback && !tls) ? false : { rejectUnauthorized: true };
  const sql = postgres(url, { ssl, max: 8, idle_timeout: 30, connect_timeout: 8, prepare: false });

  try {
    const [roles] = await sql`select
      (select rolsuper or rolbypassrls or rolcreaterole from pg_roles where rolname = current_user) as privileged,
      (select rolsuper or rolbypassrls or rolcreaterole from pg_roles where rolname = 'authenticated') as elevated,
      current_user = 'authenticated' as shared_role`;
    if (roles.privileged || roles.elevated !== false || roles.shared_role) throw new Error('Un rôle PostgreSQL applicatif dédié est requis.');
    const isPresent = (schema) => socleMarkerInCatalogue((query, params) => sql.unsafe(query, params), schema);
    const schema = (await isPresent(SOCLE_SCHEMA)) ? SOCLE_SCHEMA : FORMER_SOCLE_SCHEMA;
    if (schema === FORMER_SOCLE_SCHEMA && !(await isPresent(schema))) throw new Error('Schéma comptable Easy Compta introuvable.');
    const [namespace] = await sql`select pg_has_role(nspowner, 'MEMBER') as owner from pg_namespace where nspname = ${schema}`;
    const [tables] = await sql`select exists (
      select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = ${schema} and c.relkind in ('r', 'p') and pg_has_role(c.relowner, 'MEMBER')
    ) as owner`;
    if (namespace.owner || tables.owner) throw new Error('Le rôle applicatif ne doit posséder ni le schéma ni ses tables.');
    await sql.begin(async (tx) => { await tx`set local role authenticated`; });
    return {
      close: () => sql.end({ timeout: 5 }),
      run: (user, operation, readOnly = true) => sql.begin(async (tx) => {
        if (readOnly) await tx`set transaction read only`;
        return runAs(tx, user, schema, operation);
      }),
      billing: (operation) => sql.begin(async (tx) => {
        await tx`set local role easy_compta_billing`;
        await tx`set local time zone 'UTC'`;
        await tx`set local statement_timeout = '15000'`;
        return operation(tx, (user, action) => runAs(tx, user, schema, action));
      }),
    };
  } catch (error) {
    await sql.end({ timeout: 2 });
    throw error;
  }
}

async function runAs(tx, user, schema, operation) {
  await tx`set local role authenticated`;
  await tx`select set_config('request.jwt.claims', ${JSON.stringify({ sub: user.id, email: user.email, role: 'authenticated' })}, true),
    set_config('ekwo.installing', '', true), set_config('statement_timeout', '15000', true),
    set_config('search_path', ${schema + ', pg_temp'}, true)`;
  return operation(makeBackend(tx, schema, user.id), tx);
}

// The HTTP application never accepts SQL, column names or RPC names from requests.
function makeBackend(tx, schema, id) {
  const qualified = (name, namespace = schema) => `${identifier(namespace)}.${identifier(name)}`;
  async function queryFunction(name, args, namespace, page) {
    const entries = Object.entries(args);
    const params = entries.map(([key, value]) => jsonArgs.has(key) && value !== null ? tx.json(value) : value);
    const named = entries.map(([key], index) => {
      const cast = jsonArgs.has(key) ? '::jsonb' : key === 'p_journal_ids' ? '::uuid[]' : '';
      return `${identifier(key)} => $${index + 1}${cast}`;
    });
    const call = `${qualified(name, namespace)}(${named.join(', ')})`;
    const scalar = ['create_document', 'rehearse_post_document', 'has_capability', 'periodic_return_code'].includes(name);
    let statement = scalar ? `select ${call} as result` : `select * from ${call}`;
    if (name === 'journal_book') {
      statement += ' order by entry_date, journal_code, entry_number, entry_id, line_sequence, entry_line_id';
    }
    if (page) {
      statement += ` limit $${params.length + 1} offset $${params.length + 2}`;
      params.push(page.limit, page.offset);
    }
    const rows = await tx.unsafe(statement, params);
    return scalar ? rows.map((row) => row.result) : rows.map(normalize);
  }

  return {
    mode: 'postgres',
    actingAs: id,
    isolated: (action) => tx.savepoint((savepoint) => action(makeBackend(savepoint, schema, id))),
    async select({ table, columns, where = [], order = [], limit, offset, schema: namespace }) {
      const params = [];
      const bind = (value) => '$' + params.push(value);
      const conditions = where.map(({ column, op, value }) => {
        const field = column === 'effective_due_date' ? 'coalesce(due_date, document_date)' : identifier(column);
        if (op === 'is' && value === null) return `${field} is null`;
        if (op === 'in') return value.length ? `${field} in (${value.map(bind).join(', ')})` : 'false';
        if (!Object.hasOwn(operators, op)) throw new Error('Filtre SQL interne inconnu.');
        return `${field} ${operators[op]} ${bind(value)}`;
      });
      let statement = `select ${columns.map(selected).join(', ')} from ${qualified(table, namespace)}`;
      if (conditions.length) statement += ' where ' + conditions.join(' and ');
      if (order.length) statement += ' order by ' + order.map(({ column, ascending }) => identifier(column) + (ascending === false ? ' desc' : ' asc')).join(', ');
      if (limit != null) statement += ' limit ' + bind(limit);
      if (offset) statement += ' offset ' + bind(offset);
      return (await tx.unsafe(statement, params)).map(normalize);
    },
    async insert(table, rows, columns) {
      const entries = Object.entries(rows[0]);
      const fields = entries.map(([column]) => identifier(column)).join(', ');
      const placeholders = entries.map((_, index) => '$' + (index + 1)).join(', ');
      const query = `insert into ${qualified(table)} (${fields}) values (${placeholders}) returning ${columns.map(selected).join(', ')}`;
      return tx.unsafe(query, entries.map(([, value]) => value));
    },
    rpc: (name, args, namespace) => queryFunction(name, args, namespace),
    rpcPage: async (name, args, namespace, page) => ({ rows: await queryFunction(name, args, namespace, page), total: null }),
    async lock(key) {
      const [row] = await tx`select pg_try_advisory_xact_lock(hashtextextended(${key}, 0)) as acquired`;
      return row.acquired;
    },
  };
}

function normalize(row) {
  return Object.fromEntries(Object.entries(row).map(([key, value]) => [
    key, value instanceof Date && calendarColumns.has(key)
      ? value.toISOString().slice(0, 10) : value,
  ]));
}
