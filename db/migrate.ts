// Applies db/schema/*.sql in order, as the database owner. Each file runs once;
// schema_migrations records which have been applied.
//   tsx db/migrate.ts           apply anything not yet applied
//   tsx db/migrate.ts --reset   drop everything first (local and test only)
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const here = dirname(fileURLToPath(import.meta.url));
if (!process.env.DATABASE_ADMIN_URL && existsSync(join(here, "..", ".env.local"))) {
  process.loadEnvFile(join(here, "..", ".env.local"));
}

export async function ensureDatabase(adminUrl: string) {
  const url = new URL(adminUrl);
  const name = url.pathname.slice(1);
  url.pathname = "/postgres";
  const root = postgres(url.toString(), { max: 1, onnotice: () => {} });
  try {
    const found = await root`select 1 from pg_database where datname = ${name}`;
    if (found.length === 0) await root.unsafe(`create database "${name}"`);
  } finally {
    await root.end();
  }
}

/**
 * The ready-made templates for personal sites are files in templates/sites: an HTML document and
 * a description of the data it draws. Each release writes them to the database, which is where
 * every template is read from, so improving a file improves every site that follows it.
 */
async function syncSiteTemplates(sql: postgres.Sql) {
  const dir = join(here, "..", "templates", "sites");
  if (!existsSync(dir)) return;
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
    const key = file.replace(/\.json$/, "");
    const about = JSON.parse(readFileSync(join(dir, file), "utf8")) as { name: string; purpose: string; shape: object; sample: object };
    const code = readFileSync(join(dir, `${key}.html`), "utf8");
    await sql`
      insert into site_templates (key, name, purpose, shape, sample, code, ready_made)
      values (${key}, ${about.name}, ${about.purpose}, ${sql.json(about.shape as never)}, ${sql.json(about.sample as never)}, ${code}, true)
      on conflict (key) do update set name = excluded.name, purpose = excluded.purpose, shape = excluded.shape, sample = excluded.sample,
        code = excluded.code, ready_made = true, author_id = null, updated_at = now()
      where site_templates.code <> excluded.code or site_templates.shape <> excluded.shape or site_templates.name <> excluded.name
         or site_templates.purpose <> excluded.purpose or site_templates.sample <> excluded.sample or not site_templates.ready_made`;
  }
}

export async function migrate(adminUrl: string, opts: { reset?: boolean } = {}) {
  await ensureDatabase(adminUrl);
  const sql = postgres(adminUrl, { max: 1, onnotice: () => {} });
  try {
    if (opts.reset) {
      if (process.env.NODE_ENV === "production") throw new Error("refusing to reset in production");
      await sql.unsafe("drop schema public cascade; create schema public;");
    }
    await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
    const done = new Set((await sql`select name from schema_migrations`).map((r) => r.name as string));
    const dir = join(here, "schema");
    const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
    const applied: string[] = [];
    for (const file of files) {
      if (done.has(file)) continue;
      const body = readFileSync(join(dir, file), "utf8");
      await sql.begin(async (tx) => {
        await tx.unsafe(body);
        await tx`insert into schema_migrations (name) values (${file})`;
      });
      applied.push(file);
    }
    await syncSiteTemplates(sql);
    return applied;
  } finally {
    await sql.end();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const url = process.env.DATABASE_ADMIN_URL;
  if (!url) throw new Error("DATABASE_ADMIN_URL is not set");
  const applied = await migrate(url, { reset: process.argv.includes("--reset") });
  console.log(applied.length ? `applied: ${applied.join(", ")}` : "nothing to apply");
}
