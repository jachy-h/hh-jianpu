import { readFile, readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { PGlite } = require('@electric-sql/pglite');
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');
const db = await PGlite.create({ extensions: { pgcrypto } });
try {
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create schema extensions;
    create extension pgcrypto with schema extensions;
    create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create function auth.jwt() returns jsonb language sql stable as
      $$ select coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb, '{}'::jsonb) $$;
    grant usage on schema auth, extensions to anon, authenticated, service_role;
  `);
  for (const kind of ['migrations', 'tests']) {
    const directory = new URL(`../supabase/${kind}/`, import.meta.url);
    const files = (await readdir(directory)).filter(name => name.endsWith('.sql')).sort();
    if (!files.length) throw new Error(`No community SQL ${kind} were found`);
    for (const name of files) {
      try {
        await db.exec(await readFile(new URL(name, directory), 'utf8'));
        console.log(`PASS ${kind} ${name}`);
      } catch (error) {
        throw new Error(`Failed ${kind} ${name}: ${error.message}`, { cause: error });
      }
    }
  }
} finally {
  await db.close();
}
