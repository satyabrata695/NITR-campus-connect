// Independent read-only verification of exactly recorded production fixtures.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { createClient } = require('@supabase/supabase-js');

loadEnvConfig(process.cwd());
const ref = 'ngfnzvtzlwimpspfsjzi';
assert.equal(new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname, `${ref}.supabase.co`);
const manifestName = process.env.STEP11_FIXTURE_MANIFEST === 'step11-production-storage.json'
  ? 'step11-production-storage.json' : 'step11-production-fixtures-retry.json';
const m = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'supabase', '.temp', manifestName), 'utf8'));
assert.equal(m.project_ref, ref);
assert.ok(m.cleaned_at, 'Manifest does not claim complete cleanup');
const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY,
  { auth: { persistSession: false, autoRefreshToken: false } });
function ok(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.code || result.error.status || 'unknown'}`);
  return result.data;
}
async function main() {
  const userIds = Object.values(m.users).map(user => user.id);
  const shopIds = Object.values(m.shops).map(shop => shop.id);
  const assignmentIds = Object.values(m.assignments);
  for (const [table, ids, column] of [
    ['profiles', userIds, 'id'],
    ['shops', shopIds, 'id'],
    ['shopkeeper_assignments', assignmentIds, 'id'],
    ['shop_media', shopIds, 'shop_id'],
  ]) if (ids.length) {
    const rows = ok(await client.from(table).select('id').in(column, ids), `verify ${table}`);
    assert.equal(rows.length, 0, `${table} fixture remnants`);
  }
  for (const user of Object.values(m.users)) {
    const result = await client.auth.admin.getUserById(user.id);
    assert.equal(result.error?.status, 404, 'Auth fixture remnant');
  }
  const bucket = await client.storage.getBucket('campus-images');
  if (!bucket.error) {
    for (const shop of Object.values(m.shops)) {
      const rows = ok(await client.storage.from('campus-images').list(`shops/${shop.id}`, { limit: 100 }), 'shop objects');
      assert.equal(rows.length, 0, 'Shop object fixture remnants');
    }
    for (const user of Object.values(m.users)) {
      const rows = ok(await client.storage.from('campus-images').list(`users/${user.id}/avatar`, { limit: 100 }), 'avatar objects');
      assert.equal(rows.length, 0, 'Avatar object fixture remnants');
    }
  } else assert.ok(bucket.error.status === 404 || bucket.error.statusCode === '404', 'Unexpected Storage bucket error');
  console.log(`PASS: independent exact-ID cleanup verification; marker=${m.marker}; users=${userIds.length}; shops=${shopIds.length}; assignments=${assignmentIds.length}; media=0; objects=0`);
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
