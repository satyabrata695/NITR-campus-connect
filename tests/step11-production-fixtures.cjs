// Approved, exact-target production test fixtures. Never print secrets or tokens.
// Commands: setup <new-test-email>, revoke, restore, status, cleanup.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { createClient } = require('@supabase/supabase-js');

process.chdir(path.resolve(__dirname, '..'));
loadEnvConfig(process.cwd());
const projectRef = 'ngfnzvtzlwimpspfsjzi';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.equal(new URL(url).hostname, `${projectRef}.supabase.co`, 'Production target mismatch');
assert.ok(key && (key.startsWith('sb_secret_') || key.startsWith('eyJ')), 'Missing service credential');
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const manifestName = process.env.STEP11_FIXTURE_MANIFEST === 'step11-production-storage.json'
  ? 'step11-production-storage.json' : 'step11-production-fixtures-retry.json';
const manifestPath = path.join(process.cwd(), 'supabase', '.temp', manifestName);
const safeError = error => error?.code || error?.status || 'unknown';
const isNotFound = error => error?.status === 404 || error?.statusCode === 404
  || error?.statusCode === '404' || error?.code === 'not_found';
function ok(result, label) {
  if (result.error) throw new Error(`${label}: ${safeError(result.error)}`);
  return result.data;
}
function save(m) {
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(manifestPath, JSON.stringify(m, null, 2) + '\n', { mode: 0o600 });
}
function read() {
  const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(m.project_ref, projectRef);
  assert.match(m.marker, /^[a-f0-9]{12}$/);
  return m;
}
async function findUser(email) {
  const matches = [];
  for (let page = 1; page <= 100; page++) {
    const data = ok(await admin.auth.admin.listUsers({ page, perPage: 200 }), 'list test account');
    matches.push(...data.users.filter(user => user.email?.toLowerCase() === email));
    if (!data.nextPage) break;
  }
  assert.equal(matches.length, 1, 'Expected exactly one newly registered test account');
  return matches[0];
}
async function setup(emailInput) {
  assert.ok(!fs.existsSync(manifestPath), 'Existing fixture manifest; inspect/cleanup first');
  const email = String(emailInput || '').trim().toLowerCase();
  assert.match(email, /^step11-browser-[a-f0-9]{10}@example\.com$/, 'Expected reserved test-only email');
  const intentPath = path.join(process.cwd(), 'supabase', '.temp', 'step11-browser-user-intent-retry.json');
  const intent = JSON.parse(fs.readFileSync(intentPath, 'utf8'));
  assert.equal(intent.project_ref, projectRef, 'Intent target mismatch');
  assert.equal(intent.status, 'created', 'Test account intent is incomplete');
  assert.equal(intent.email, email, 'Test account email mismatch');
  const user = await findUser(email);
  assert.equal(user.id, intent.user_id, 'Auth user ID differs from recorded fixture intent');
  assert.equal(user.user_metadata?.full_name, 'Step 11 Test', 'Test-only signup marker mismatch');
  // Prevent promotion/deletion of an existing legitimate account.
  assert.ok(Date.now() - Date.parse(user.created_at) < 4 * 60 * 60 * 1000,
    'Account predates this controlled verification window');
  const profile = ok(await admin.from('profiles').select('id,role,account_status').eq('id', user.id).single(), 'test profile');
  assert.equal(profile.role, 'student', 'Test account must be an unprivileged new student');
  assert.equal(profile.account_status, 'active', 'Test account must be active');
  const preexistingAssignments = ok(await admin.from('shopkeeper_assignments').select('id').eq('user_id', user.id), 'prior assignments');
  assert.equal(preexistingAssignments.length, 0, 'Test account already has an assignment');
  const m = {
    project_ref: projectRef,
    marker: crypto.randomBytes(6).toString('hex'),
    created_at: new Date().toISOString(),
    users: { keeperA: { id: user.id, email, source: 'user-created-test-signup' } },
    shops: {}, assignments: {}, media: {}, objects: [], checks: [],
  };
  save(m);
  try {
    if (!user.email_confirmed_at && !user.confirmed_at) {
      // Email delivery is not required for this explicitly approved temporary
      // account. Confirm only its exact, newly created Auth user ID.
      ok(await admin.auth.admin.updateUserById(user.id, { email_confirm: true }),
        'confirm temporary test account');
      m.checks.push('temporary test account confirmed by authorized fixture setup');
      save(m);
    }
    const granted = ok(await admin.from('profiles').update({ role: 'shopkeeper' })
      .eq('id', user.id).eq('role', 'student').select('id,role'), 'grant temporary keeper role');
    assert.equal(granted.length, 1, 'Expected one temporary role grant');
    for (const label of ['A', 'B']) {
      const shop = { id: crypto.randomUUID(), slug: `step11-test-${m.marker}-${label.toLowerCase()}` };
      m.shops[label] = shop;
      save(m);
      const rows = ok(await admin.from('shops').insert({ id: shop.id, slug: shop.slug,
        name: `Step 11 Temporary Shop ${label} ${m.marker}`, shop_type: 'retail-store',
        catalog_mode: 'products', publication_status: 'draft', verification_status: 'unverified' })
        .select('id,publication_status,verification_status'), `create test shop ${label}`);
      assert.equal(rows.length, 1);
      assert.equal(rows[0].publication_status, 'draft');
      assert.equal(rows[0].verification_status, 'unverified');
    }
    const assignment = crypto.randomUUID();
    m.assignments.A = assignment;
    save(m);
    ok(await admin.from('shopkeeper_assignments').insert({ id: assignment, user_id: user.id,
      shop_id: m.shops.A.id, assignment_role: 'editor', assignment_status: 'active' }), 'assign test shop A');
    m.checks.push('browser fixtures setup: two draft/unverified shops, keeper A assigned only to A');
    save(m);
    console.log(JSON.stringify({ marker: m.marker, own_shop_id: m.shops.A.id,
      other_shop_id: m.shops.B.id, test_account_id: user.id }));
  } catch (error) {
    try { await cleanup(m); } catch (cleanupError) { console.error(`Cleanup incomplete: ${cleanupError.message}`); }
    throw error;
  }
}
async function setAssignment(status) {
  const m = read();
  assert.ok(!m.cleaned_at, 'Fixture already cleaned');
  const rows = ok(await admin.from('shopkeeper_assignments').update({ assignment_status: status })
    .eq('id', m.assignments.A).eq('user_id', m.users.keeperA.id)
    .eq('shop_id', m.shops.A.id).select('id,assignment_status'), `set assignment ${status}`);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].assignment_status, status);
  m.checks.push(`keeper A assignment ${status}`);
  save(m);
  console.log(`Assignment ${status}; test browser session should remain open.`);
}
function ownedObjectPath(m, objectPath) {
  if (typeof objectPath !== 'string' || !/^(shops|users)\/[a-f0-9-]+\/[a-z]+\//.test(objectPath)
    || objectPath.includes('..') || !objectPath.endsWith('.webp')) return false;
  return Object.values(m.shops || {}).some(shop => objectPath.startsWith(`shops/${shop.id}/`))
    || Object.values(m.users || {}).some(user => objectPath.startsWith(`users/${user.id}/avatar/`));
}
async function listFixtureObjects(prefix, depth = 0) {
  assert.ok(depth <= 6, 'Storage prefix nesting too deep');
  const entries = ok(await admin.storage.from('campus-images').list(prefix, { limit: 100 }), 'list fixture prefix') || [];
  assert.ok(entries.length < 100, 'Storage fixture prefix list was truncated');
  const result = [];
  for (const entry of entries) {
    assert.match(entry.name, /^[a-zA-Z0-9._-]+$/, 'Unexpected object entry name');
    assert.ok(entry.name !== '.' && entry.name !== '..');
    const child = `${prefix}/${entry.name}`;
    if (entry.id) result.push(child);
    else result.push(...await listFixtureObjects(child, depth + 1));
  }
  return result;
}
async function cleanup(m = read()) {
  if (m.cleaned_at) { console.log('Fixture already cleaned'); return; }
  const failures = [];
  async function attempt(label, fn) { try { await fn(); } catch (error) { failures.push(`${label}: ${error.message}`); } }
  // Reconcile any account created immediately before an interrupted manifest
  // update, but only if its exact reserved email and metadata identify it.
  for (const [label, pending] of Object.entries(m.pending_users || {})) await attempt(`reconcile ${label}`, async () => {
    assert.match(pending.email, /^step11-[a-f0-9]{12}-(student|keepera|keeperb|admin)@example\.com$/);
    let exhausted = false;
    for (let page = 1; page <= 100; page++) {
      const data = ok(await admin.auth.admin.listUsers({ page, perPage: 200 }), 'reconcile Auth');
      const user = data.users.find(item => item.email?.toLowerCase() === pending.email);
      if (user) {
        assert.equal(user.user_metadata?.full_name, 'Step 11 Test');
        assert.ok(Date.parse(user.created_at) >= Date.parse(m.created_at));
        m.users[label] = { id: user.id, email: pending.email, source: 'approved-fixture' };
        delete m.pending_users[label];
        save(m);
        break;
      }
      if (!data.nextPage) { exhausted = true; break; }
    }
    if (m.pending_users[label]) {
      assert.ok(exhausted, 'Auth pagination incomplete; cannot prove pending user absent');
      delete m.pending_users[label];
      save(m);
    }
  });
  for (const [label, id] of Object.entries(m.assignments || {})) await attempt(`revoke ${label}`, async () => {
    ok(await admin.from('shopkeeper_assignments').update({ assignment_status: 'revoked' }).eq('id', id), 'revoke');
  });
  for (const [label, user] of Object.entries(m.users || {})) await attempt(`remove privilege ${label}`, async () => {
    ok(await admin.from('profiles').update({ role: 'student', account_status: 'suspended' }).eq('id', user.id), 'demote');
  });
  // Reconcile exact media IDs and paths under only the recorded fixture shops.
  // This also recovers an upload that succeeded just before the runner crashed.
  for (const shop of Object.values(m.shops || {})) await attempt(`delete media for ${shop.id}`, async () => {
    const rows = ok(await admin.from('shop_media').select('id,shop_id,storage_path').eq('shop_id', shop.id), 'fixture media');
    for (const row of rows) {
      assert.ok(ownedObjectPath(m, row.storage_path), 'Media path is outside fixture scope');
      m.media[row.id] = { shop_id: shop.id, path: row.storage_path };
      if (!m.objects.includes(row.storage_path)) m.objects.push(row.storage_path);
      save(m);
      const deleted = ok(await admin.from('shop_media').delete().eq('id', row.id).eq('shop_id', shop.id).select('id'), 'delete media');
      assert.equal(deleted.length, 1);
    }
  });
  let bucketExists = false;
  await attempt('check fixture bucket', async () => {
    const result = await admin.storage.getBucket('campus-images');
    if (!result.error) bucketExists = true;
    else if (!isNotFound(result.error))
      throw new Error(`Bucket check: ${safeError(result.error)}`);
  });
  if (bucketExists) {
    for (const user of Object.values(m.users || {})) await attempt(`clear avatar for ${user.id}`, async () => {
      const profile = ok(await admin.from('profiles').select('avatar_storage_path').eq('id', user.id).single(), 'fixture avatar');
      if (profile.avatar_storage_path) {
        assert.ok(ownedObjectPath(m, profile.avatar_storage_path), 'Avatar path is outside fixture scope');
        if (!m.objects.includes(profile.avatar_storage_path)) m.objects.push(profile.avatar_storage_path);
        save(m);
        const cleared = ok(await admin.from('profiles').update({ avatar_storage_path: null })
          .eq('id', user.id).eq('avatar_storage_path', profile.avatar_storage_path).select('id'), 'clear avatar');
        assert.equal(cleared.length, 1);
      }
    });
    for (const shop of Object.values(m.shops || {})) await attempt(`scan shop ${shop.id}`, async () => {
      for (const objectPath of await listFixtureObjects(`shops/${shop.id}`)) {
        assert.ok(ownedObjectPath(m, objectPath), 'Object outside fixture scope');
        if (!m.objects.includes(objectPath)) { m.objects.push(objectPath); save(m); }
      }
    });
    for (const user of Object.values(m.users || {})) await attempt(`scan avatar ${user.id}`, async () => {
      for (const objectPath of await listFixtureObjects(`users/${user.id}/avatar`)) {
        assert.ok(ownedObjectPath(m, objectPath), 'Object outside fixture scope');
        if (!m.objects.includes(objectPath)) { m.objects.push(objectPath); save(m); }
      }
    });
    for (const objectPath of m.objects || []) await attempt(`remove object ${objectPath}`, async () => {
      assert.ok(ownedObjectPath(m, objectPath), 'Refusing out-of-scope object removal');
      const info = await admin.storage.from('campus-images').info(objectPath);
      if (isNotFound(info.error)) return;
      if (info.error) throw new Error(`Object inspection failed: ${safeError(info.error)}`);
      ok(await admin.storage.from('campus-images').remove([objectPath]), 'remove exact object');
    });
    for (const shop of Object.values(m.shops || {})) await attempt(`verify shop objects ${shop.id}`, async () => {
      assert.equal((await listFixtureObjects(`shops/${shop.id}`)).length, 0);
    });
    for (const user of Object.values(m.users || {})) await attempt(`verify avatar objects ${user.id}`, async () => {
      assert.equal((await listFixtureObjects(`users/${user.id}/avatar`)).length, 0);
    });
  } else if ((m.objects || []).length) failures.push('Recorded objects exist but bucket is unavailable');
  if (Object.keys(m.media || {}).length) await attempt('verify media removed', async () => {
    assert.equal(ok(await admin.from('shop_media').select('id').in('id', Object.keys(m.media)), 'verify media').length, 0);
  });
  if (!failures.length) {
    for (const [label, id] of Object.entries(m.assignments || {})) await attempt(`delete assignment ${label}`, async () => {
      ok(await admin.from('shopkeeper_assignments').delete().eq('id', id), 'delete assignment');
    });
    for (const [label, shop] of Object.entries(m.shops || {})) await attempt(`delete shop ${label}`, async () => {
      const rows = ok(await admin.from('shops').select('id,slug').eq('id', shop.id), 'check shop');
      if (rows.length) {
        assert.equal(rows[0].slug, shop.slug, 'Shop slug changed; refuse deletion');
        ok(await admin.from('shops').delete().eq('id', shop.id), 'delete shop');
      }
    });
    for (const [label, user] of Object.entries(m.users || {})) await attempt(`delete Auth user ${label}`, async () => {
      const result = await admin.auth.admin.getUserById(user.id);
      if (result.error?.status === 404) return;
      const data = ok(result, 'check Auth user');
      assert.equal(data.user.email?.toLowerCase(), user.email, 'Auth email changed; refuse deletion');
      ok(await admin.auth.admin.deleteUser(user.id), 'delete Auth user');
    });
  }
  for (const [table, ids] of [
    ['shops', Object.values(m.shops || {}).map(item => item.id)],
    ['shopkeeper_assignments', Object.values(m.assignments || {})],
    ['profiles', Object.values(m.users || {}).map(item => item.id)],
  ]) if (ids.length) await attempt(`verify ${table}`, async () => {
    assert.equal(ok(await admin.from(table).select('id').in('id', ids), 'verify removal').length, 0);
  });
  for (const user of Object.values(m.users || {})) await attempt('verify Auth removal', async () => {
    const result = await admin.auth.admin.getUserById(user.id);
    assert.equal(result.error?.status, 404);
  });
  m.cleanup_attempted_at = new Date().toISOString();
  m.cleanup_failures = failures;
  if (!failures.length) m.cleaned_at = m.cleanup_attempted_at;
  save(m);
  if (failures.length) throw new Error(failures.join('; '));
  console.log(`PASS: exact browser fixture cleanup; marker=${m.marker}`);
}
async function main() {
  const command = process.argv[2];
  if (command === 'inspect') {
    const email = String(process.argv[3] || '').trim().toLowerCase();
    assert.match(email, /^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    const user = await findUser(email);
    const profile = ok(await admin.from('profiles').select('role,account_status').eq('id', user.id).single(), 'profile');
    const assignments = ok(await admin.from('shopkeeper_assignments').select('id').eq('user_id', user.id), 'assignments');
    console.log(JSON.stringify({ created_at: user.created_at, confirmed: !!(user.email_confirmed_at || user.confirmed_at),
      role: profile.role, account_status: profile.account_status, assignment_count: assignments.length }));
  } else if (command === 'setup') await setup(process.argv[3]);
  else if (command === 'record') {
    const allowed = new Set(['browser-own-shop-pass', 'browser-cross-shop-denied',
      'browser-same-session-revocation-denied', 'browser-admin-denied',
      'browser-media-mobile-visual-pass', 'browser-media-dark-visual-pass']);
    const result = process.argv[3];
    assert.ok(allowed.has(result), 'Unknown verification label');
    const m = read();
    assert.ok(!m.cleaned_at, 'Fixture already cleaned');
    if (!m.checks.includes(result)) m.checks.push(result);
    save(m);
    console.log(`Recorded ${result}`);
  }
  else if (command === 'revoke') await setAssignment('revoked');
  else if (command === 'restore') await setAssignment('active');
  else if (command === 'status') {
    if (!fs.existsSync(manifestPath)) console.log('No fixture manifest');
    else {
      const m = read();
      console.log(JSON.stringify({ marker: m.marker, own_shop_id: m.shops.A?.id,
        other_shop_id: m.shops.B?.id, checks: m.checks, cleaned: !!m.cleaned_at,
        cleanup_failures: m.cleanup_failures || [] }));
    }
  } else if (command === 'cleanup') await cleanup();
  else throw new Error('Expected inspect <email>, setup <email>, record <result>, revoke, restore, status, or cleanup');
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
