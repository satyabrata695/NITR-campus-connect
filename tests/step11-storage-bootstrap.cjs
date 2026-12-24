// Exact-scope production Storage fixtures. The earlier browser fixture must
// be independently cleaned and its same-session revocation check recorded.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const { loadEnvConfig } = require('@next/env');
const { createClient } = require('@supabase/supabase-js');

process.chdir(path.resolve(__dirname, '..'));
loadEnvConfig(process.cwd());
const ref = 'ngfnzvtzlwimpspfsjzi';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.equal(new URL(url).hostname, `${ref}.supabase.co`, 'Wrong production target');
assert.ok(secret && (secret.startsWith('sb_secret_') || secret.startsWith('eyJ')), 'Missing service credential');
const base = path.join(process.cwd(), 'supabase', '.temp');
const oldPath = path.join(base, 'step11-production-fixtures-retry.json');
const manifestPath = path.join(base, 'step11-production-storage.json');
const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
function ok(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.code || result.error.status || 'unknown'}`);
  return result.data;
}
function save(m) { fs.writeFileSync(manifestPath, JSON.stringify(m, null, 2) + '\n', { mode: 0o600 }); }
function password(marker, label) {
  return 'NitrStep11!' + crypto.createHmac('sha256', secret).update(`${marker}:${label}`).digest('base64url').slice(0, 36);
}
async function main() {
  assert.ok(!fs.existsSync(manifestPath), 'Storage fixture manifest already exists; inspect or cleanup first');
  const old = JSON.parse(fs.readFileSync(oldPath, 'utf8'));
  assert.equal(old.project_ref, ref);
  assert.ok(old.cleaned_at && !(old.cleanup_failures || []).length, 'Prior browser fixture not clean');
  assert.ok(old.checks.includes('browser-same-session-revocation-denied'), 'Prior browser gate did not pass');
  const frontend = await fetch('http://localhost:3000/login', { redirect: 'manual' });
  assert.equal(frontend.status, 200, 'Production-linked frontend unavailable');
  const m = {
    project_ref: ref, marker: crypto.randomBytes(6).toString('hex'),
    created_at: new Date().toISOString(), browser_gate_marker: old.marker,
    users: {}, shops: {}, assignments: {}, media: {}, objects: [],
    checks: ['browser-same-session-revocation-denied'],
  };
  save(m);
  try {
    const label = 'keeperA';
    const email = `step11-${m.marker}-keepera@example.com`;
    m.pending_users = { [label]: { email } };
    save(m);
    const result = ok(await admin.auth.admin.createUser({ email, password: password(m.marker, label),
      email_confirm: true, user_metadata: { full_name: 'Step 11 Test' } }), 'create keeper A');
    m.users[label] = { id: result.user.id, email, source: 'approved-fixture' };
    delete m.pending_users[label];
    save(m);
    const granted = ok(await admin.from('profiles').update({ role: 'shopkeeper' })
      .eq('id', result.user.id).select('id'), 'grant keeper A');
    assert.equal(granted.length, 1);
    for (const shopLabel of ['A', 'B']) {
      const shop = { id: crypto.randomUUID(), slug: `step11-storage-${m.marker}-${shopLabel.toLowerCase()}` };
      m.shops[shopLabel] = shop;
      save(m);
      const rows = ok(await admin.from('shops').insert({ id: shop.id, slug: shop.slug,
        name: `Step 11 Temporary Shop ${shopLabel} ${m.marker}`, shop_type: 'retail-store',
        catalog_mode: 'products', publication_status: 'draft', verification_status: 'unverified' })
        .select('id,publication_status,verification_status'), `create shop ${shopLabel}`);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].publication_status, 'draft');
      assert.equal(rows[0].verification_status, 'unverified');
    }
    const assignment = crypto.randomUUID();
    m.assignments.A = assignment;
    save(m);
    ok(await admin.from('shopkeeper_assignments').insert({ id: assignment, user_id: m.users.keeperA.id,
      shop_id: m.shops.A.id, assignment_role: 'editor', assignment_status: 'active' }), 'assign keeper A');
    m.checks.push('Storage fixtures setup: one temporary keeper, two draft/unverified shops, one assignment');
    save(m);
    console.log(`PASS: production Storage fixture bootstrap; marker=${m.marker}; users=1; shops=2; assignments=1`);
  } catch (error) {
    const cleanupEnv = { ...process.env, STEP11_FIXTURE_MANIFEST: 'step11-production-storage.json' };
    const cleaned = cp.spawnSync(process.execPath, [path.join(__dirname, 'step11-production-fixtures.cjs'), 'cleanup'],
      { cwd: process.cwd(), stdio: 'inherit', env: cleanupEnv });
    if (cleaned.status !== 0) console.error('FAIL: bootstrap cleanup incomplete; inspect manifest');
    throw error;
  }
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
