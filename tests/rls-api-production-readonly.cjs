// Production-safe anonymous smoke test: no credentials beyond the publishable key,
// no writes, no test accounts, and no database rows or secrets printed.
const assert = require('node:assert/strict');
const { loadEnvConfig } = require('@next/env');
const { createClient } = require('@supabase/supabase-js');

loadEnvConfig(process.cwd());
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
assert.ok(url && key, 'Missing public Supabase configuration');
assert.equal(new URL(url).hostname, 'ngfnzvtzlwimpspfsjzi.supabase.co');

const client = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function main() {
  for (const table of ['shops', 'campus_zones', 'shop_categories']) {
    const { error } = await client.from(table).select('id').limit(1);
    assert.equal(error, null, `${table}: anonymous public SELECT should be allowed`);
  }
  for (const table of ['profiles', 'shopkeeper_assignments', 'shopkeeper_access_requests', 'shop_media']) {
    const { error } = await client.from(table).select('id').limit(1);
    assert.equal(error?.code, '42501', `${table}: anonymous private SELECT should be denied by grants`);
  }
  console.log('PASS: production anonymous API public reads allowed; private reads denied');
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
