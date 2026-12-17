/**
 * The command line itself: parse and dispatch. What a command answers and
 * which exit code it ends on is `output.ts`, for every command at once.
 */

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { UsageError, boolFlag, parseArgs, type ParsedArgs } from './args.js';
import { analyticCommand } from './commands/analytic.js';
import { agedCommand, balanceCommand, journalCommand, ledgerCommand } from './commands/reports.js';
import { ecslCommand, taxReturnCommand } from './commands/declarations.js';
import { exportCommand } from './commands/export.js';
import { statementCommand } from './commands/statement.js';
import { closeCommand, reopenCommand } from './commands/close.js';
import { ratesCommand } from './commands/rates.js';
import { companyCommand } from './commands/company.js';
import { contactCommand } from './commands/contact.js';
import { crmCommand } from './commands/crm.js';
import { contractsCommand } from './commands/contracts.js';
import { demoCommand } from './commands/demo.js';
import { cancelCommand, docCommand, postCommand } from './commands/document.js';
import { reverseCommand } from './commands/entry.js';
import { keyCommand } from './commands/key.js';
import { lineCommand } from './commands/line.js';
import { mcpCommand, type McpDeps } from './commands/mcp.js';
import { IMPORT_USAGE, importCommand } from './commands/import.js';
import { doctorCommand } from './commands/doctor.js';
import { einvoiceCommand } from './commands/einvoice.js';
import { peppolCommand, type PeppolDeps } from './commands/peppol.js';
import { initCommand, type InitDeps } from './commands/init.js';
import { loginCommand, logoutCommand, type LoginDeps } from './commands/login.js';
import { migrateCommand } from './commands/migrate.js';
import { moduleCommand } from './commands/module.js';
import { packCommand } from './commands/pack.js';
import { matchCommand, paymentCommand } from './commands/payment.js';
import { bankCommand } from './commands/bank.js';
import { proofCommand, type ProofDeps } from './commands/proof.js';
import { registerCommand, unregisterCommand } from './commands/register.js';
import { statusCommand } from './commands/status.js';
import { useCommand, whoamiCommand } from './commands/whoami.js';
import type { BooksDeps } from './books.js';
import { askedForJson, commandLabel, execute, reportFailure, setResult } from './output.js';
import {
  CLOUD_OFFER_ENV,
  CONTRACT_FREQUENCIES,
  CONTRACT_KINDS,
  CONTRACT_STATES,
  CRM_ACTIVITY_KINDS,
  CRM_PRIORITIES,
  CRM_RELATIONSHIP_STATUSES,
  REGISTER_INVITE_ENV,
} from '@ekwo-ai/core';
import { bold, brand, cyan, dim, line } from './ui.js';

export function version(): string {
  try {
    const path = fileURLToPath(new URL('../package.json', import.meta.url));
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as { version?: string };
    return parsed.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export const COMMANDS = [
  'init',
  'migrate',
  'status',
  'doctor',
  'module',
  'pack',
  'company',
  'register',
  'unregister',
  'demo',
  'rates',
  'login',
  'logout',
  'use',
  'whoami',
  'contact',
  'doc',
  'post',
  'cancel',
  'reverse',
  'line',
  'bank',
  'payment',
  'match',
  'analytic',
  'balance',
  'ledger',
  'journal',
  'aged',
  'tax-return',
  'ecsl',
  'financial-statement',
  'export',
  'close',
  'reopen',
  'import',
  'proof',
  'einvoice',
  'peppol',
  'crm',
  'contracts',
  'key',
  'mcp',
  // Aliases, last: `invoice` is what `doc` used to be called, and `document` is its whole word.
  'invoice',
  'document',
] as const;

/** What a test may hand a command instead of the network, the disk and the environment. */
export type RunDeps = InitDeps & LoginDeps & BooksDeps & ProofDeps & PeppolDeps & McpDeps;

export function help(): string {
  return `${brand('Easy Compta')} — install and operate on a Supabase project you own.

${bold('Usage')}
  npx ekwo-os <command> [options]

${bold('Commands')}
  ${cyan('init')}        Apply the schema, seed the reference data, create the first
              administrator and the first company, on a project you already have.
              --no-company stops before the company: one installation, companies
              in several countries, each made by company new.
  ${cyan('migrate')}     Apply the migrations this release adds, and show the gap first.
  ${cyan('status')}      Schema version installed against available, the instance,
              its administrators and its companies.
  ${cyan('doctor')}      Check what the schema cannot enforce on its own: row level
              security everywhere, no pending migration, no membership pointing
              at a deleted user, statements that tie to their lines.
  ${cyan('module')}      The modules beside the socle: what is installed, apply their
              migrations, and turn one on or off for a company.
  ${cyan('pack')}        Compile a country pack into its seed, check that the committed
              seed is still the exact output of the pack, and move a company
              onto the version an installation holds.
  ${cyan('company')}     new <name> --country <cc> — one more company, in its own country;
              list — the companies held here; show — the one in use, read as
              yourself: financial years, lock dates, journals; agent-posting
              [review|autopilot|review_only] — how an agent books its documents. export and import: one company
              leaves an installation with its books, as an archive anybody can
              read, and arrives in another one alive.
  ${cyan('register')}    Opt in to security advisories and release notes. Optional:
              everything works the same without it.
  ${cyan('unregister')}  Opt back out. Clears the address and the date.
  ${cyan('demo')}        Load the sample company. Fictional data; ask for it explicitly.
  ${cyan('rates')}       fetch [--source ecb] [--date <YYYY-MM-DD>] [--overwrite]
              [--reference-currency <code>] — the rates a published series gives
              for a day, written as the installation's rates against its
              reference currency (named once, with --reference-currency). A
              rate already recorded for the day is kept unless --overwrite; a
              day not published writes nothing. Run it daily from cron or CI.

  ${cyan('login')}       Sign in to an instance as yourself and keep the session, in your
              own configuration directory and never in a repository.
  ${cyan('logout')}      End that session, here and on the instance.
  ${cyan('use')}         Pick the company the next commands run on.
  ${cyan('whoami')}      Who you are on which instance, the companies you can see, and
              what you may do on the one in use.

${bold('A first session')} ${dim('(a person, or an agent with a shell: add --json to any of them)')}
  1. ${cyan('ekwo login')}                  Sign in as yourself. The session is kept in your
                                 configuration directory, never in a repository.
  2. ${cyan('ekwo whoami')}                 The companies you can reach and your role on each;
                                 then ${cyan('ekwo use "<company>"')} and ${cyan('ekwo company show')}:
                                 its financial years, lock dates and journals.
  3. ${cyan('ekwo contact list')}, ${cyan('ekwo doc list')}
                                 What the books already hold, before adding to them.
  4. ${cyan('ekwo doc new … --ref <yours>')}, then ${cyan('ekwo post <doc> --dry-run')}
                                 A draft, and the entry it would write. ${cyan('ekwo post <doc>')}
                                 books it once the person has seen it and agreed.
  5. ${cyan('ekwo cancel <doc>')}, ${cyan('ekwo reverse <entry>')}
                                 How a posted document or entry is corrected.
  A refusal ends on exit code 3 with its name (period_locked, …) and the
  database's sentence, which says what to do next.

${bold('Connecting')} ${dim('(every command)')}
  --db-url <url>            Postgres connection string. Supabase dashboard →
                            Project Settings → Database. The reliable way.
  --project-ref <ref>       With --db-password, the host is guessed from the ref.
  --db-password <password>  Database password. Prompted, masked, if omitted.
  --db-region <region>      Use the pooler in this region, e.g. eu-central-1.
  --supabase-url <url>      https://<ref>.supabase.co — needed to create a user.
  --service-role-key <key>  Project Settings → API Keys: the secret key
                            (sb_secret_…) or the legacy service_role JWT.
                            Needed to create a user.

  ${cyan('contact')}     add <name> | list — the people and companies the books name;
              add takes --account-scheme <scheme> --account <identifier> and
              --bank-scheme <scheme> --bank <identifier>, schemes of
              bank_identifier_schemes (iban, aba-routing-account, bsb-account,
              ifsc-account…; bic, aba, bsb, ifsc…), never assumed;
              duplicates — the pairs that are probably one party, with the
              one to keep and the evidence; merge <keep> <absorb> — one party created twice: everything that
              names the second, posted lines and issued documents included,
              names the first, and the second is retired. By name or id;
              statement <name|id> [--from <date>] [--to <date>] — what went
              through their accounts, the balance it runs to, what is open;
              territory <name|id> <code> | --clear — where the party is below
              its country (US-NY), which a tax that names a territory is
              judged on; add takes it as --territory <code>;
              certificate add <name|id> <reference> --from <date> [--to <date>
              --territory <code>] | certificate list [<name|id>] — a resale or
              exemption certificate the buyer handed over, which a sale under
              a tax that applies on one needs before it posts.
  ${cyan('doc')}         new | line add <document> — a draft and its lines; list | show
              <document> — what exists, and what is still owed. One object: a
              sale invoice, a bill, a quote or a credit note, with --type. A
              draft books nothing. In another currency (--currency), --rate
              <units for one of the company's> is the rate it is booked at;
              left out, the company's rate of its day, otherwise the
              installation's on or before it (ekwo rates fetch). pdf <document> — the PDF of a sale invoice
              or credit note, from the books, in its company's colour. approve
              <document> — approve a draft, as it stands, for an agent to post
              where agents post in review. accept <document> [--by <who>
              --at <date>] | decline <document> [--at <date>] | answer undo
              <document> — the other party's answer to a quote or an order,
              a dated fact; its status is derived (draft, sent, accepted,
              declined, expired). attach <document> <storage-path> [--file
              <local copy> --name --mime] | files <document> — the piece of a
              document, the PDF of a supplier's invoice or a receipt, recorded
              where it is stored; nothing is uploaded. ${dim('ekwo invoice is the old name of doc, kept; ekwo document is its whole word.')}
  ${cyan('post')}        <document> — book it, through post_document(). --dry-run shows
              the entry the database would write, and writes nothing.
  ${cyan('cancel')}      <document> — undo a posted invoice, and say how: back to draft
              where its country allows it and nothing has left, the credit
              note that names it otherwise. --credit asks for the note.
  ${cyan('reverse')}     <entry> — undo a posted entry, through reverse_entry(): its
              mirror, posted and matched against it. Its id or its number.
  ${cyan('line')}        contacts suggest [--line <line>…] — who each open receivable or
              payable line that names nobody could be, with the evidence and
              how many contacts it reached; contact set <line> <contact> — name
              it, once, and the books learn the label for next time;
              unnamed leave <line> --reason <text> | unnamed undo <line> —
              leave it without a contact on purpose, or take that back;
              combinations suggest [--contact <contact>] — what lines of one
              counterparty settle each other; match <line> <line>…
              [--difference <reason>] — match them in one gesture, booking a
              small difference with its reason; differences list — the
              reasons and the tolerance.
  ${cyan('bank')}        list [--all] — the bank accounts of the company, and whether each
              keeps the profile of its CSV statements; profile <account>
              [<file.json> | --clear] — read, keep or forget that profile, the
              lay-out of its bank's export, for every member and every import.
  ${cyan('payment')}     record — money in or out, booked and matched.
  ${cyan('match')}       <bank transaction> <document>… — a statement line pays documents.
              --amount <amount>, once per document, says how much settles
              each; --extra "account=<code>,amount=<amount>,tax=<code>" books
              a fee or a charge the line is net of in the same entry, and
              --extra alone settles a bank charge. It balances to the cent.
  ${cyan('analytic')}    axes — the analytic axes of the company and their values; report
              --axis <code> [--from <date>] [--to <date>] — the income, expense,
              result and fixed-asset movement of each value of the axis, from
              the posted ledger, a parent with the subtotal of the values
              below it, the part no share of the axis reaches, and the total.
  ${cyan('balance')}     [--from <date>] [--to <date>] — the trial balance: opening balance,
              debit, credit and closing balance of every account, and the totals.
  ${cyan('ledger')}      [<account>] [--from <date>] [--to <date>] — every posted line of an
              account, or of all of them, with the balance carried forward and
              a running balance.
  ${cyan('journal')}     [<journal>] [--from <date>] [--to <date>] — the book of a journal,
              or of every one: its totals, then each line in the order a book
              is read.
  ${cyan('aged')}        [--receivable | --payable] [--at <date>] — what each customer still
              owes, or what is still owed to each supplier, by days overdue.
              --to and --at are today (UTC) when they are not given, and --from
              the first day of the financial year that holds --to. Posted
              entries only; the figures are the database's.
  ${cyan('tax-return')}  --from <date> --to <date> [--form <code>] — the periodic tax return
              of the period, box by box in the order the form is printed, summed
              from posted entries; a period the company does not file on is
              refused.
  ${cyan('ecsl')}        --from <date> --to <date> [--form <code>] — the recapitulative
              statement of supplies to other Member States, per customer VAT
              number and nature, and the lines that cannot be filed as they
              stand. Both prepare figures; neither files anything.
  ${cyan('financial-statement')} [<code> [--from <date>] [--to <date>]] — without a code, the
              balance sheets and income statements the company can be presented
              on; with one, that statement line by line in the order the scheme
              prints it, and every account no line catches. It files nothing.
  ${cyan('export')}      fec | suenlace --from <date> --to <date> [--out <file>] — every
              entry of the period written to a file another program reads: the
              FEC, or SUENLACE.DAT for the enlace contable of an accounting
              application, which also takes --company-code <n>, the company
              there, and [--account-digits <n>], the length of its accounts.
              The rules the file breaks are listed, and end on exit code 1.
  ${cyan('close')}       month <YYYY-MM> | year <name|id> [--final] — a month closed by
              moving the lock date to its last day; a financial year closed by
              close_fiscal_year(), the way the country pack says, and with
              --final for good. Asks first; outside a terminal, needs --yes.
              rate <currency> <rate> --on <YYYY-MM-DD> [--source <text>] — the
              rate a currency closes at on the last day of a year: the close
              revalues what is still open in it, and refuses without it.
  ${cyan('reopen')}      month <YYYY-MM> | year <name|id> — the same, undone: the lock
              date back to the day before the month, a year's close reversed.
              Asks first; outside a terminal, needs --yes.
  ${cyan('import')}      <source> <file>… — books kept elsewhere, whole or not at all:
              trial-balance, fec, journal-items, journal-report,
              transaction-journal, xaf, or the export of another ledger by
              its name (ekwo import --help). Or a
              bank statement: camt.053, coda, cfonb120, csv (with --csv-profile),
              pending lines for match.
  ${cyan('proof')}       stamp <file> --filing <id> | --year <id> | --document <id> — the
              sha256 of a filed file, committed to Bitcoin through the public
              OpenTimestamps calendars; only the hash leaves. upgrade — complete
              the pending proofs of the company, on a schedule. verify <file>
              [--ots <proof.ots>] — check a file against its proof and the block
              it names; --out writes the .ots for any verifier.
  ${cyan('einvoice')}    validate | issue | status <document>, list — the electronic
              invoice of a posted sale, in the format its country pack
              declares, through the einvoicing module. validate writes it and
              names the rules it breaks; issue keeps it, and with --send
              --to <directory> writes it to that folder; status follows it.
              fiscalise <document> --system <file> chains the fiscal record the
              country's fiscalisation regime requires; fiscalisation says
              where the chain stands and which sales have no record.
              report --data transactions|payments --from <date> --to <date>
              writes the files of a period where the regime reports, each with
              the rules it breaks; --out <directory> keeps them, nothing is sent.
              clearance <document> submitted|validated|rejected|cancelled
              records a submission to the authority under a clearance
              regime, and what came back; it dials nobody.
  ${cyan('peppol')}      validate <file> | lookup <participant> — the Peppol network, with
              no installation and no sign-in. validate reads a UBL invoice or
              credit note as it arrived and names the rules it breaks; lookup
              checks an identifier (0208:0999999922) and asks the SML whether
              it is registered, and with which SMP. --test: the acceptance
              network.
  ${cyan('crm')}         The crm module: the record of each relationship, beside the
              books, on the same contacts. search [--query --status --segment
              --stage --country --language --owner --no-outbound yes|no
              --active-since --inactive-since] — the cards; card <contact> —
              one contact, whole; card set <contact> [--status --priority
              --owner --tag <tag>… --job-title --linkedin --source
              --no-outbound yes|no --custom <json>]; vcard <contact> [--out
              <file.vcf>] — the contact as a vCard, for an address book;
              segments — the tree, with
              its members; board [<pipeline>] [--closed] — the stages, their
              deals and totals by currency; timeline <contact> [--deal --since
              --kind <kind>…]; log <contact> --kind <kind> [--subject --body
              --deal --source --source-ref]; join | leave <segment> <contact>;
              deal open <pipeline> <contact> --title <title> [--amount
              --currency]; deal move <deal> <stage> — a won stage makes the
              party a customer; deal attach <deal> <document> | deal detach
              <document> — the quotes a deal carries: accepted wins it,
              declined loses it once no other is alive; deal of <document> —
              the deal a document belongs to, its stage and its closing. The
              same functions as the crm_* tools.
              --status ${CRM_RELATIONSHIP_STATUSES.join('|')};
              --priority ${CRM_PRIORITIES.join('|')};
              --kind ${CRM_ACTIVITY_KINDS.join('|')}.
  ${cyan('contracts')}   The contracts module: what the company agreed with a party of
              its books, and the invoices that says are due. list [--state
              --direction sale|purchase --contact --query --templates]; card
              <contract> — one contract, whole; set <number> [--contact --name
              --kind --direction --state --signed --starts --ends --renewal
              none|tacit --notice-days --currency --value --notes]; schedule
              <contract> [--schedule <id>] [--name --product --quantity --unit
              --price --tax <code> --frequency --next --until --auto-post
              yes|no]; issue [--on <date>] — every period that has come, one
              draft each; deadlines [--from --to --kind <kind>…]; amend
              <contract> --summary --from <date> [--changes <json> --version
              --signed --file]; from-template <template> <contact> --number
              --direction --kind --starts [--value key=value…]. The same
              functions as the contracts_* tools.
              --kind ${CONTRACT_KINDS.join('|')};
              --state ${CONTRACT_STATES.join('|')};
              --frequency ${CONTRACT_FREQUENCIES.join('|')}.
  ${cyan('key')}         list [--all] — the machine keys of the company, with how each
              posts; create <name> --capability <code>… [--expires
              <timestamp>] [--autopilot] — issue one, the secret shown once.
              A key posts as the company's agent_posting says; --autopilot,
              with company.write and never where it is review_only, posts
              without approvals. Fixed for good: issue another to change it.
  ${cyan('mcp')}         [--autopilot|--review] — the MCP server for an agent, over stdio:
              the same server as ekwo-mcp of @ekwo-ai/mcp, with its flags and
              its environment (ekwo mcp --help). The installed one, or the
              one of this release through npx.

${bold('Acting as a person')} ${dim('(login … whoami, and every verb that keeps books — never a service_role key)')}
  --profile <name>          Which profile: a demo instance, production, one client
                            of a firm. Defaults to the one last signed in to.
  --company <name|id>       The company for this one command, over the one in use.
  --supabase-url <url>      ${dim('login')}  https://<ref>.supabase.co. Read from ekwo.json
                            when the working directory has one.
  --anon-key <key>          ${dim('login')}  The publishable key. Project Settings → API.
  --email <address>         ${dim('login')}  Who signs in.
  --password <password>     ${dim('login')}  Prompted, masked, if omitted. Sent to the
                            instance once and never written to disk.

${bold('Keeping books')} ${dim('(each verb is one function the MCP server calls too; no rule lives here)')}
  --ref <reference>         On what creates — contact add, doc new, payment
                            record. Your own reference: the same one a second
                            time returns what the first created, and creates
                            nothing. Pass it whenever a call might be repeated.
  --stdin                   Read one JSON document on the standard input, with
                            the fields of the MCP tool of the same meaning.
                            The form that is authoritative; flags beside it win.
  --line "k=v,k=v"          doc new, repeatable. Keys: name, price, qty,
                            account, tax, product, unit, discount, description,
                            and attr.<name> for what the country's electronic
                            invoice format asks of the line (pack describe).
                            Codes, never rates; a comma in a value is \\,.
  --dry-run                 post. Ask the database what it would write.
                            einvoice fiscalise. Write the record, chain nothing.
  --system <file>           einvoice fiscalise. The invoicing system, as JSON:
                            name, id, version, installation, producerName,
                            producerTaxId. Or EKWO_FISCAL_SYSTEM.
  --kind alta|anulacion     einvoice fiscalise. anulacion cancels the record.
  --mode <mode>             einvoice fiscalise. realtime, batch or none, among
                            the modes the pack allows; the pack's default.
  --platform <number>       einvoice report. The carrier the regime names, by its
                            registration number, with --platform-name <name>.
                            --corrective replaces the period's first report;
                            --transmission <id> names it (default: the period).
  --identifier <id>         einvoice clearance validated. What the authority
                            named the invoice; with --validated-at <time> and,
                            where the regime has one, --verification-url <url>.
                            Where the pack builds the link, --detail <file> (the
                            answer) and --environment production|test instead.
  --reason <text>           einvoice clearance rejected|cancelled. Why, as it
                            was said. --by authority|buyer says who rejected.
  --reference <ref>         einvoice clearance submitted. What the authority
                            named the submission; --issue <id>, the file sent.
  --at <time>               einvoice clearance. When it happened, ISO 8601;
                            now when left out. --detail <file>: the answer, JSON.
  --date <YYYY-MM-DD>       cancel, reverse. The day the undoing is booked on,
                            which asks cancel for a credit note. Left out: the
                            day of what is undone, while its period is open —
                            refused by name otherwise.
  --credit                  cancel. A credit note, even where the document
                            could go back to draft.
  --send, --to <directory>  einvoice issue. Send the file, to that folder — the
                            one transport this release ships. --refresh --to on
                            einvoice status reads the receipts left beside it.
  --test                    peppol lookup. Ask the SML of the acceptance network
                            rather than the production one.
  --out <file>              einvoice validate, issue. Also write the file there.
                            doc pdf. Write the PDF there rather than under its
                            own name in the current directory.
  --factur-x                doc pdf. Embed the CII of a posted sale: the PDF is
                            a Factur-X (EN 16931) PDF/A-3; the rules it breaks
                            end on exit code 1.
  --page-size A4|Letter     doc pdf. A4 unless Letter is asked for.
  --labels <file.json>      doc pdf. Words of the layout over the ones the PDF
                            has in the document's language (English where it
                            has none yet).
  <document>                Its id, its number, or the --ref it was created under.
  Amounts are decimal strings, in and out: 1500.00. Nothing is computed here.

${bold('Output')} ${dim('(every command)')}
  --json                    One JSON document on the standard output, and the
                            prose on the standard error. Never asks a question.
                            The shape is packages/cli/schema/output.1.json.
  --yes, -y                 Never ask a question, in either form.

  Exit codes: 0 done · 1 it failed, or a check found something · 2 the command
  was called wrong · 3 the database refused — a locked period, a capability
  you do not hold. The refusal is printed as the database wrote it.

${bold('ekwo init')}
  --country <cc>            Which pack: its chart of accounts and its VAT rules.
                            Required unless the terminal can ask, which lists
                            the packs this installation holds, by name.
  --org <name>              Your organisation. Written on the instance row.
  --company <name>          The first company. Defaults to --org.
  --no-company              Install without a company: schema, every pack, the
                            first administrator, and nothing in any country.
                            Then ekwo company new, once per company. Refuses
                            the flags that only describe a company.
  --admin-email <address>   The first administrator, created in your Supabase Auth.
  --admin-password <pw>     Their password. Omitted: an invite link is generated.
  --admin-user-id <uuid>    Use an account that already exists instead.
  --fiscal-year <year>      Calendar year the first financial year opens in.
                            Defaults to this year.
  --fiscal-year-start <d>   First day of it, as YYYY-MM-DD. Defaults to the
                            month the country pack opens a year on; required
                            when the pack names none.
  --language <xx>           Language of the books. Defaults to the country pack's.
  --territory <code>        Where the company is established below its country,
                            US-CA. Required where the pack says so.
  --bank-identifier <v>     The main bank account, in the scheme of the country: an IBAN,
                            a routing number and an account number, a sort code and
                            an account number… ekwo pack describe <cc> names it.
                            Optional. --iban is the old spelling, for IBAN countries.
  --bic <bic>, --bank-name <name>   On that account. Optional.
  --bank-scheme <scheme> --bank <v>  The bank of that account in any scheme of
                            bank_identifier_schemes (bic, aba, sort-code, bsb,
                            ifsc…), the two together, checked. Optional.
  --return-period <cadence> How often the company files its periodic tax return:
                            month, bimonth, quarter, four_month, half_year or
                            year. Asked when the country's form offers several
                            and the law proposes none.
  --filing-period <c>=<p>   The same, for any declaration the country files, by
                            the code of its form. Repeatable, one per
                            declaration: a company files its return and its
                            recapitulative statement on cadences of their own.
  --demo                    Also load the sample company.
  --register                Register without being asked. --register-email sets
                            the address; otherwise --admin-email is used.
  --yes, -y                 Never ask a question. Everything must come from
                            flags or the environment.

${bold('ekwo module')}
  list                      What this release carries, and what the database holds.
  migrate [<cc>]            Apply the module migrations and their country seeds.
  enable <code> --company   Turn a module on for a company. Prints the schema to
                            add to the project's exposed schemas, which no
                            migration can do.
  disable <code> --company  Turn it off. Nothing the module wrote is deleted.

${bold('ekwo pack')} ${dim('(build, check and list need a checkout of the repository)')}
  build <cc> | --all        Compile packs/<cc> into supabase/seed/.
  check <cc> | --all        Refuse a seed that is not the output of its pack.
  list                      The packs this checkout carries.
  status                    What each company copied, against what is loaded on
                            the installation this connects to. Read-only.
  upgrade <company>         Move it to the version loaded there. An addition and
                            a closed validity are applied; everything else is
                            listed and left alone until --apply.

${bold('ekwo company')}
  new <name> --country <cc> Create a company through create_company(), as an
                            administrator of the installation (--as-user, the
                            only one by default), who becomes its owner. The
                            refusals of init: --chart, --language and
                            --fiscal-year-start where the pack offers a choice,
                            --territory where it requires one.
                            --currency and --fiscal-year as for init.
  list                      The companies this installation holds, with their
                            country, currency, language, chart and pack.
  show                      The company in use, as the person signed in: its
                            financial years and whether each is closed, its lock
                            dates, journals and accounts by role. What the MCP
                            tool get_company answers.
  agent-posting [review|autopilot|review_only]
                            How an agent — a machine key, the MCP server — books
                            a document of the company in use: review (the
                            default), once a person approved the draft as it
                            stands (ekwo doc approve), unless the agent's session
                            chose autopilot (ekwo-mcp --autopilot); autopilot,
                            directly, within its rights; review_only, review with
                            autopilot refused to every session. As the person
                            signed in, with company.write; an agent may only make
                            it stricter.
  export <company> --out <dir>
                            Write the archive of one company: manifest.json and
                            one data/<table>.jsonl per table. Read as a member
                            who holds company.export (--as-user, an owner by
                            default), under row level security.
  import <dir>              Take an archive in, whole or not at all. The
                            installer or an administrator of the installation
                            (--as-user); --owner names the first owner. A
                            company already here is refused.

${bold('ekwo import')} ${dim('(one command, one reader per source; nothing is posted while an account has no confirmed answer)')}
  --dry-run                 Read the files, propose the correspondence and have
                            the database rehearse the import, then take it back.
                            For a statement: read the file, ask nothing.
  --save-mapping <file>     Write the correspondence — old account → account of
                            the chart, old journal → journal — as JSON, to edit.
  --mapping <file>          Give it back. What it answers wins over the proposal.
  --accept-suggestions      Take every suggested account as the answer, once
                            read. Left out, a suggestion stops the import.
  --open-years              Open the fiscal years the entries fall in, on the
                            length and first day of the company's own.
  --opening-date <d>        trial-balance: the day it opens on — the first day
                            of a year, or the day inside it the books were
                            taken over. An audit file (xaf) says it, and needs none.
  --open-items <file>       With an opening: the invoices and credit notes still
                            open on its day, as CSV (type, number, contact,
                            amount, document date, due date, payment reference).
                            Each becomes a posted document; the items of an
                            account add up to its line of the balance.
  --allow-result-accounts   trial-balance: income and expense accounts too, for
                            books taken over in the middle of a year.
  --keep-numbers            Post each entry under the number it had. Left out,
                            the journal draws them and the old one is the reference.
  --encoding <e>            utf-8 (default, refused if the bytes are not),
                            iso-8859-1, iso-8859-15. Never guessed.
  --date-order <o>          journal-report, transaction-journal: dmy, mdy or
                            ymd, for a date written only in digits. Never guessed.
  --bank-account <id>       A statement: the account, where the file names it otherwise.
  --iban-country <cc>       cfonb120: the country the account is held in.
  --csv-profile <file.json> csv: the profile of the file's columns — delimiter,
                            date format, decimal mark, which column is the date,
                            the amount (or debit and credit), the balance…
                            Never guessed. Left out, the one the account keeps;
                            given, kept on the account once the import succeeds.
                            csv also needs --bank-account.
  --opening <n>     csv without a balance column: the balances the bank
  --closing <n>     shows for the period, as 1250.00. Both prove it.

${bold('Environment')}
  EKWO_DB_URL               Same as --db-url. SUPABASE_DB_URL also works.
  EKWO_DB_PASSWORD          Same as --db-password.
  SUPABASE_URL              Same as --supabase-url.
  SUPABASE_SERVICE_ROLE_KEY Same as --service-role-key.
  SUPABASE_ANON_KEY         Same as --anon-key.
  EKWO_EMAIL, EKWO_PASSWORD Sign in for this one command. With SUPABASE_URL and
                            SUPABASE_ANON_KEY they come before any profile, and
                            nothing is read from or written to the disk: a CI job.
  EKWO_ACCESS_TOKEN         The same, with a session token already in hand.
  EKWO_PROFILE              Same as --profile.
  EKWO_EINVOICE_DIRECTORY   Same as --to, for ekwo einvoice.
  EKWO_FISCAL_SYSTEM        The JSON of --system, for ekwo einvoice fiscalise.
  EKWO_CONFIG_DIR           Where profiles and sessions are kept. Defaults to
                            $XDG_CONFIG_HOME/ekwo, else ~/.config/ekwo.
  EKWO_REGISTRY_URL         Where registrations are announced.
  ${REGISTER_INVITE_ENV}   Set to 1 to hide the invitation to register that
                            init and status show on an unregistered installation.
  ${CLOUD_OFFER_ENV}       Set to 1 to hide the one line offering a free Ekwo
                            Cloud account after init and a first company export.
                            Never shown under --json, outside a terminal or in CI;
                            "cloud_offer": false in settings.json, in the
                            configuration directory, hides it for good.
  NO_COLOR                  Plain output.

${bold('What this CLI does not do')}
  It does not create or pay for a Supabase project. You create one — the free
  plan is enough — and the CLI connects to it. Your data is on your account
  from the first row, and there is nothing for us to hold back.

  It never writes a password or a key to disk. The database password and the
  service_role key are read from a flag, the environment or a masked prompt,
  used, and forgotten. ${cyan('ekwo.json')} holds the project URL and the schema
  version, and nothing else: no country, since each company carries its own. The one thing kept is the session
  ${cyan('ekwo login')} obtains, in your own configuration directory, readable by you
  alone, and refused anywhere inside a repository.

  It never keeps books with a service_role key. ${cyan('init')} and ${cyan('migrate')} install,
  as the owner of the database, and say so; everything else that touches a
  ledger acts as the person signed in, under row level security.

  There is no ${cyan('eject')} command, because there is nothing to eject from. The
  schema is in your database, the migrations are in this repository under
  AGPL-3.0, and ${cyan('supabase db push')} applies them without this CLI ever running
  again — the migration history is the one the Supabase CLI writes.

${bold('Docs')}  https://github.com/Ekwo-ai/ekwo-os
  An AI agent setting Ekwo up for somebody starts at AGENTS.md there, or
  at https://ekwo.ai/llms.txt.
`;
}

export async function run(argv: string[], deps: RunDeps = {}): Promise<number> {
  // `ekwo mcp` is the MCP server, whose stdout belongs to the protocol: its
  // arguments are the server's, and no output document is written.
  if (argv[0] === 'mcp') return mcpCommand(argv.slice(1), version(), deps);

  let args: ParsedArgs;
  try {
    args = parseArgs(argv);
  } catch (error) {
    return reportFailure('ekwo', askedForJson(argv), error);
  }

  let json: boolean;
  try {
    json = boolFlag(args, 'json');
  } catch (error) {
    return reportFailure(commandLabel(args), false, error);
  }

  return execute(args, json, async () => {
    if (args.flags.get('version') === true && args.command === undefined) {
      setResult({ version: version() });
      line(version());
      return 0;
    }

    // `ekwo import --help`: the sources, formats and software by name, which
    // the general help leaves to the command that reads them.
    if (args.command === 'import' && args.flags.get('help') === true) {
      setResult({ usage: IMPORT_USAGE });
      line(IMPORT_USAGE);
      return 0;
    }

    if (args.command === undefined || args.command === 'help' || args.flags.get('help') === true) {
      if (args.command !== undefined && args.command !== 'help' && !isKnown(args.command)) {
        throw new UsageError(`unknown command: ${args.command}`);
      }
      // `usage` is the same text, without colour: an agent that asked for
      // JSON reads every flag from one document rather than from the prose on
      // the standard error.
      const text = help().trimEnd();
      setResult({ version: version(), commands: [...COMMANDS], usage: stripColour(text) });
      line(text);
      return 0;
    }

    switch (args.command) {
      case 'init':
        return await initCommand(args, deps);
      case 'migrate':
        return await migrateCommand(args, deps);
      case 'status':
        return await statusCommand(args, deps);
      case 'doctor':
        return await doctorCommand(args, deps);
      case 'module':
        return await moduleCommand(args, deps);
      case 'pack':
        return await packCommand(args, deps);
      case 'company':
        return await companyCommand(args, deps);
      case 'register':
        return await registerCommand(args, deps);
      case 'unregister':
        return await unregisterCommand(args, deps);
      case 'rates':
        return await ratesCommand(args, deps);
      case 'demo':
        return await demoCommand(args, deps);
      case 'login':
        return await loginCommand(args, deps);
      case 'logout':
        return await logoutCommand(args, deps);
      case 'use':
        return await useCommand(args, deps);
      case 'whoami':
        return await whoamiCommand(args, deps);
      case 'contact':
        return await contactCommand(args, deps);
      case 'invoice':
      case 'document':
      case 'doc':
        return await docCommand(args, deps);
      case 'post':
        return await postCommand(args, deps);
      case 'cancel':
        return await cancelCommand(args, deps);
      case 'reverse':
        return await reverseCommand(args, deps);
      case 'line':
        return await lineCommand(args, deps);
      case 'analytic':
        return await analyticCommand(args, deps);
      case 'balance':
        return await balanceCommand(args, deps);
      case 'ledger':
        return await ledgerCommand(args, deps);
      case 'journal':
        return await journalCommand(args, deps);
      case 'aged':
        return await agedCommand(args, deps);
      case 'tax-return':
        return await taxReturnCommand(args, deps);
      case 'ecsl':
        return await ecslCommand(args, deps);
      case 'financial-statement':
        return await statementCommand(args, deps);
      case 'export':
        return await exportCommand(args, deps);
      case 'close':
        return await closeCommand(args, deps);
      case 'reopen':
        return await reopenCommand(args, deps);
      case 'bank':
        return await bankCommand(args, deps);
      case 'payment':
        return await paymentCommand(args, deps);
      case 'match':
        return await matchCommand(args, deps);
      case 'import':
        return await importCommand(args, deps);
      case 'proof':
        return await proofCommand(args, deps);
      case 'einvoice':
        return await einvoiceCommand(args, deps);
      case 'peppol':
        return await peppolCommand(args, deps);
      case 'crm':
        return await crmCommand(args, deps);
      case 'contracts':
        return await contractsCommand(args, deps);
      case 'key':
        return await keyCommand(args, deps);
      default:
        throw new UsageError(`unknown command: ${args.command}\nRun \`ekwo --help\` for the list.`);
    }
  });
}

function stripColour(text: string): string {
  return text.replace(/\u001b\[[0-9;]*m/g, '');
}

function isKnown(command: string): boolean {
  return (COMMANDS as readonly string[]).includes(command);
}
