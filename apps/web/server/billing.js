import { randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export const billingError = (status, message) => Object.assign(new Error(message), { status });
const derive = promisify(scrypt);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const plans = { monthly: 1, annual: 10 };
const finalStatuses = ['approved', 'declined', 'canceled', 'refunded'];

export async function checkPassword(password, encoded) {
  const [salt, hash] = encoded.split(':');
  const calculated = await derive(password, Buffer.from(salt, 'hex'), 64);
  return timingSafeEqual(calculated, Buffer.from(hash, 'hex'));
}

export function createBilling(db, provider, origin, operator, mode) {
  const run = (action) => db.billing(action);
  const paidColumn = mode === 'live' ? 'paid_until_live' : 'paid_until_sandbox';
  const periodState = (tx) => tx(paidColumn);
  const readPrice = async (tx) => {
    const [setting] = await tx`select monthly_xof from easy_billing.settings where id`;
    if (!setting) throw new Error('Paramètres de facturation absents. Exécute web:init-billing.');
    return setting.monthly_xof;
  };
  const readState = async (tx, userId) => {
    const [row] = await tx`
      select trial_ends_at, ${periodState(tx)} as paid_until,
        trial_ends_at > now() as trial, ${periodState(tx)} > now() as paid
      from easy_billing.accounts where user_id = ${userId}`;
    return row;
  };

  async function summary(user, verbose = false) {
    return run(async (tx) => {
      const row = await readState(tx, user.id);
      if (!row) throw billingError(401, 'Compte Easy Compta introuvable.');
      const monthly = await readPrice(tx);
      const access = row.trial || row.paid === true;
      const result = {
        access, state: row.trial ? 'trial' : row.paid ? 'paid' : 'expired',
        trialUntil: row.trial_ends_at, paidUntil: row.paid_until,
        accessUntil: access ? (row.paid_until > row.trial_ends_at ? row.paid_until : row.trial_ends_at) : null,
        monthly, annual: monthly * 10, available: Boolean(provider), mode,
        admin: user.id === operator.id,
      };
      if (verbose) {
        result.payments = await tx`
          select id, plan, amount_xof, status, created_at from easy_billing.payments
          where user_id = ${user.id} and mode = ${mode} order by created_at desc limit 12`;
      }
      return result;
    });
  }

  async function recompute(tx, userId) {
    const [account] = await tx`select trial_ends_at from easy_billing.accounts where user_id = ${userId}`;
    const grants = await tx`
      select plan, approved_at from easy_billing.payments
      where user_id = ${userId} and mode = ${mode} and status = 'approved'
      order by approved_at, id`;
    let until = null;
    for (const grant of grants) {
      const duration = grant.plan === 'annual' ? '1 year' : '1 month';
      const [row] = await tx`
        select greatest(${until}::timestamptz, ${account.trial_ends_at}::timestamptz,
                        ${grant.approved_at}::timestamptz) + ${duration}::interval as expiry`;
      until = row.expiry;
    }
    await tx`update easy_billing.accounts set ${periodState(tx)} = ${until} where user_id = ${userId}`;
  }

  const requireProvider = () => {
    if (!provider) throw billingError(503, 'Le paiement en ligne est en cours de configuration.');
  };
  async function verify(row) {
    if (!row) throw billingError(404, 'Paiement introuvable.');
    const remote = await provider.verify(row.provider_id);
    if (!Number.isSafeInteger(Number(remote.amount)) || Number(remote.amount) !== row.amount_xof || remote.currency !== 'XOF') {
      throw billingError(502, 'Le montant ou la devise FedaPay ne correspond pas à cette commande.');
    }
    if (!finalStatuses.includes(remote.status)) return row.status;
    return run(async (tx) => {
      await tx`select pg_advisory_xact_lock(hashtextextended(${'easy-compta:access:' + row.user_id}, 0))`;
      const [current] = await tx`select status from easy_billing.payments where id = ${row.id}`;
      // Delayed notices cannot reverse a refund or downgrade an approval.
      if (current.status === 'refunded' || current.status === remote.status
          || (current.status === 'approved' && remote.status !== 'refunded')) return current.status;
      await tx`
        update easy_billing.payments
        set status = ${remote.status},
            approved_at = case when ${remote.status} = 'approved' then coalesce(approved_at, clock_timestamp()) else approved_at end
        where id = ${row.id}`;
      if (remote.status === 'approved' || remote.status === 'refunded') await recompute(tx, row.user_id);
      return remote.status;
    });
  }

  return {
    ready: () => run(readPrice),
    summary,
    async allowed(userId) {
      const state = await run((tx) => readState(tx, userId));
      return Boolean(state?.trial || state?.paid);
    },
    async signup(input) {
      const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
      const name = typeof input.company === 'string' ? input.company.trim() : '';
      if (!emailPattern.test(email) || email.length > 254 || name.length < 2 || name.length > 120
          || typeof input.password !== 'string' || input.password.length < 12 || input.password.length > 512) {
        throw billingError(400, 'Renseigne une entreprise, un e-mail valide et un mot de passe d’au moins 12 caractères.');
      }
      const user = { id: randomUUID(), email };
      const salt = randomBytes(16);
      const hash = await derive(input.password, salt, 64);
      const credential = salt.toString('hex') + ':' + hash.toString('hex');
      try {
        await run(async (tx, asUser) => {
          if (email === operator.email || (await tx`select id from auth.users where lower(email) = ${email} limit 1`).length) {
            throw billingError(409, 'Cette adresse est déjà utilisée. Connecte-toi au compte existant.');
          }
          await tx`insert into auth.users (id, email) values (${user.id}, ${email})`;
          await tx`insert into easy_billing.accounts (user_id, email, password_hash) values (${user.id}, ${email}, ${credential})`;
          await asUser(user, async (backend) => {
            const [company] = await backend.rpc('create_company', { p_name: name, p_country: 'BJ' });
            if (!company?.id) throw new Error('Dossier comptable non créé.');
          });
        });
      } catch (error) {
        if (error.code === '23505') throw billingError(409, 'Cette adresse est déjà utilisée. Connecte-toi au compte existant.');
        throw error;
      }
      return user;
    },
    async login(email, password) {
      if (!email || !password) return null;
      if (email === operator.email) {
        if (!await checkPassword(password, operator.passwordHash)) return null;
        await run((tx) => tx`insert into easy_billing.accounts (user_id, email) values (${operator.id}, ${email})
          on conflict (user_id) do nothing`);
        return { id: operator.id, email };
      }
      const [row] = await run((tx) => tx`select user_id, email, password_hash from easy_billing.accounts where email = ${email}`);
      const match = await checkPassword(password, row?.password_hash ?? operator.passwordHash);
      return row?.password_hash && match ? { id: row.user_id, email: row.email } : null;
    },
    async setPrice(user, monthly) {
      if (user.id !== operator.id) throw billingError(403, 'Tarification réservée à l’administration.');
      if (!Number.isInteger(monthly) || monthly < 1 || monthly > 10000000) throw billingError(400, 'Saisis un tarif entier de 1 à 10 000 000 FCFA.');
      await run((tx) => tx`update easy_billing.settings set monthly_xof = ${monthly}, updated_at = now() where id`);
      return summary(user);
    },
    async checkout(user, input) {
      requireProvider();
      if (!Object.hasOwn(plans, input.plan)) throw billingError(400, 'Choisis une formule mensuelle ou annuelle.');
      return run(async (tx) => {
        const [lock] = await tx`select pg_try_advisory_xact_lock(hashtextextended(${'easy-compta:checkout:' + user.id}, 0)) as held`;
        if (!lock.held) throw billingError(409, 'Un paiement est déjà en préparation.');
        const amount = await readPrice(tx) * plans[input.plan];
        if (input.amount !== amount) throw billingError(409, 'Le tarif a changé. Vérifie le nouveau montant avant de continuer.');
        const [pending] = await tx`
          select id, provider_id, checkout_url from easy_billing.payments
          where user_id = ${user.id} and mode = ${mode} and plan = ${input.plan}
            and amount_xof = ${amount} and status = 'pending' and created_at > now() - interval '30 minutes'
          order by created_at desc limit 1`;
        if (pending?.checkout_url) return { url: pending.checkout_url };
        const id = pending?.id ?? randomUUID();
        const callback = new URL('/', origin);
        callback.searchParams.set('paiement', id);
        callback.hash = 'subscription';
        const external = pending?.provider_id ?? await provider.create({ amount, email: user.email, callback: callback.href, plan: input.plan });
        if (!pending) {
          await tx`insert into easy_billing.payments (id, user_id, plan, amount_xof, mode, provider_id)
            values (${id}, ${user.id}, ${input.plan}, ${amount}, ${mode}, ${external})`;
        }
        // Persist the transaction identifier even if the token endpoint fails.
        try {
          const url = await provider.checkout(external);
          await tx`update easy_billing.payments set checkout_url = ${url} where id = ${id}`;
          return { url };
        } catch (error) {
          if (error.status !== 502) throw error;
          return { retry: true };
        }
      });
    },
    async reconcile(user, id) {
      requireProvider();
      const [row] = await run((tx) => tx`select * from easy_billing.payments where id = ${id} and user_id = ${user.id} and mode = ${mode}`);
      return { status: await verify(row), billing: await summary(user, true) };
    },
    async webhook(raw, signature) {
      requireProvider();
      if (!provider.signatureValid(raw, signature)) throw billingError(401, 'Signature FedaPay invalide.');
      let event;
      try { event = JSON.parse(raw); } catch { throw billingError(400, 'Événement FedaPay invalide.'); }
      if (!['transaction.approved', 'transaction.declined', 'transaction.canceled', 'transaction.refunded'].includes(event?.name)) return;
      const id = String(event.entity?.id ?? '');
      if (!/^[1-9]\d{0,19}$/.test(id)) return;
      const [row] = await run((tx) => tx`select * from easy_billing.payments where provider_id = ${id} and mode = ${mode}`);
      if (row) await verify(row);
    },
  };
}
