// Controlled Step 10 production verification. Run only with explicit fixture approval.
// Never print passwords, tokens, or privileged keys. The ignored manifest contains IDs only.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { createClient } = require('@supabase/supabase-js');

loadEnvConfig(process.cwd());
const ref = 'ngfnzvtzlwimpspfsjzi';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const adminKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.equal(new URL(url).hostname, `${ref}.supabase.co`, 'Wrong production target');
assert.ok(publicKey, 'Public key missing');
assert.ok(adminKey && (adminKey.startsWith('sb_secret_') || adminKey.startsWith('eyJ')), 'Server key missing');
const manifestPath = path.join(process.cwd(), 'supabase', '.temp', 'step10-production-fixtures.json');
const admin = createClient(url, adminKey, { auth: { persistSession: false, autoRefreshToken: false } });
const publicClient = () => createClient(url, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
const labels = ['student', 'keeperA', 'keeperB', 'admin'];
const safeError = (error) => error?.code || error?.status || 'unknown';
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
  assert.equal(m.project_ref, ref);
  assert.match(m.marker, /^[a-f0-9]{12}$/);
  return m;
}
function password(m, label) {
  return 'NitrStep10!' + crypto.createHmac('sha256', adminKey).update(`${m.marker}:${label}`).digest('base64url').slice(0, 36);
}
async function signedIn(m, label) {
  const client = publicClient();
  ok(await client.auth.signInWithPassword({ email: m.users[label].email, password: password(m, label) }), `sign in ${label}`);
  return client;
}
async function setup() {
  if (fs.existsSync(manifestPath)) {
    const old = read();
    assert.ok(old.cleaned_at, 'Uncleaned fixture manifest already exists; run cleanup first');
    const archive = path.join(path.dirname(manifestPath), `step10-production-fixtures-${old.marker}.json`);
    assert.ok(!fs.existsSync(archive), 'Prior manifest archive already exists');
    fs.renameSync(manifestPath, archive);
  }
  ok(await admin.auth.admin.listUsers({ page: 1, perPage: 1 }), 'validate admin credential');
  const m = { project_ref: ref, marker: crypto.randomBytes(6).toString('hex'), created_at: new Date().toISOString(), users: {}, shops: {}, assignments: {}, dependents: { catalog_categories: [], catalog_items: [], shop_business_hours: [] }, checks: [] };
  save(m);
  for (const label of labels) {
    const email = `step10-${m.marker}-${label.toLowerCase()}@example.com`;
    const data = ok(await admin.auth.admin.createUser({ email, password: password(m, label), email_confirm: true, user_metadata: { full_name: `Step 10 ${label}` } }), `create ${label}`);
    m.users[label] = { id: data.user.id, email };
    save(m);
    if (label !== 'student') {
      const role = label === 'admin' ? 'admin' : 'shopkeeper';
      const rows = ok(await admin.from('profiles').update({ role }).eq('id', data.user.id).select('id'), `assign ${role}`);
      assert.equal(rows.length, 1);
    }
  }
  for (const label of ['A', 'B']) {
    const id = crypto.randomUUID();
    const slug = `step10-test-${m.marker}-${label.toLowerCase()}`;
    const rows = ok(await admin.from('shops').insert({ id, name: `Step 10 Security Test ${label} ${m.marker}`, slug, shop_type: 'retail-store', catalog_mode: 'products', publication_status: 'draft', verification_status: 'unverified' }).select('id,slug,publication_status,verification_status'), `create shop ${label}`);
    assert.equal(rows.length, 1);
    assert.equal(rows[0].publication_status, 'draft');
    m.shops[label] = { id, slug };
    save(m);
  }
  for (const label of ['A', 'B']) {
    const id = crypto.randomUUID();
    const keeper = m.users[`keeper${label}`].id;
    ok(await admin.from('shopkeeper_assignments').insert({ id, user_id: keeper, shop_id: m.shops[label].id, assignment_role: 'editor', assignment_status: 'active', assigned_by: m.users.admin.id }), `create assignment ${label}`);
    m.assignments[label] = id;
    save(m);
  }
  console.log(`Fixtures created; marker=${m.marker}; IDs recorded in ignored manifest.`);
  return m;
}
async function apiTests(m) {
  const student = await signedIn(m, 'student');
  const keeperA = await signedIn(m, 'keeperA');
  const keeperB = await signedIn(m, 'keeperB');
  const administrator = await signedIn(m, 'admin');
  const a = m.shops.A.id, b = m.shops.B.id;
  const own = ok(await student.from('profiles').select('id,role,account_status').eq('id', m.users.student.id), 'student own profile');
  assert.equal(own.length, 1); assert.equal(own[0].role, 'student');
  assert.equal(ok(await student.from('profiles').select('id').eq('id', m.users.keeperA.id), 'other profile').length, 0);
  assert.ok((await student.from('profiles').update({ role: 'admin' }).eq('id', m.users.student.id)).error, 'role escalation denied');
  assert.ok((await student.from('profiles').update({ account_status: 'active' }).eq('id', m.users.student.id)).error, 'status update denied');
  assert.ok((await student.from('shopkeeper_assignments').insert({ user_id: m.users.student.id, shop_id: a, assignment_status: 'active' })).error, 'self assignment denied');
  assert.equal(ok(await student.from('shops').update({ description: 'unauthorized' }).eq('id', a).select('id'), 'student shop update').length, 0);
  assert.ok((await student.rpc('admin_set_shop_state', { target: a, new_publication: 'draft', new_verification: 'pending' })).error, 'student admin RPC denied');
  m.checks.push('student identity, privacy, role/status/assignment/shop/RPC denials'); save(m);
  assert.equal(ok(await keeperA.from('shops').select('id').eq('id', a), 'keeper A read A').length, 1);
  assert.equal(ok(await keeperA.from('shops').select('id').eq('id', b), 'keeper A read B').length, 0);
  assert.equal(ok(await keeperB.from('shops').select('id').eq('id', b), 'keeper B read B').length, 1);
  assert.equal(ok(await keeperB.from('shops').select('id').eq('id', a), 'keeper B read A').length, 0);
  assert.equal(ok(await keeperA.from('shops').update({ description: 'Step 10 permitted update' }).eq('id', a).select('id'), 'keeper A own update').length, 1);
  assert.equal(ok(await keeperA.from('shops').update({ description: 'cross shop' }).eq('id', b).select('id'), 'keeper A cross update').length, 0);
  assert.ok((await keeperA.from('shops').update({ publication_status: 'published' }).eq('id', a)).error, 'publication protected');
  assert.ok((await keeperA.rpc('admin_set_shop_state', { target: a, new_publication: 'draft', new_verification: 'pending' })).error, 'keeper admin RPC denied');
  m.checks.push('shopkeeper A/B read and write isolation; protected publication'); save(m);
  const cat = ok(await keeperA.from('catalog_categories').insert({ shop_id: a, name: `Step 10 Catalog ${m.marker}` }).select('id'), 'catalog category');
  assert.equal(cat.length, 1); m.dependents.catalog_categories.push(cat[0].id); save(m);
  const item = ok(await keeperA.from('catalog_items').insert({ shop_id: a, catalog_category_id: cat[0].id, name: 'Step 10 Test Item', item_type: 'product', price: 10 }).select('id'), 'catalog item');
  assert.equal(item.length, 1); m.dependents.catalog_items.push(item[0].id); save(m);
  assert.equal(ok(await keeperA.from('catalog_items').update({ price: 12 }).eq('id', item[0].id).select('id'), 'own price update').length, 1);
  assert.equal(ok(await keeperB.from('catalog_items').update({ price: 13 }).eq('id', item[0].id).select('id'), 'cross price update').length, 0);
  const hours = ok(await keeperA.from('shop_business_hours').insert({ shop_id: a, day_of_week: 0, opens_at: '09:00', closes_at: '17:00' }).select('id'), 'business hours');
  assert.equal(hours.length, 1); m.dependents.shop_business_hours.push(hours[0].id); save(m);
  assert.equal(ok(await keeperA.from('shop_business_hours').update({ closes_at: '18:00' }).eq('id', hours[0].id).select('id'), 'own hours update').length, 1);
  assert.equal(ok(await keeperB.from('shop_business_hours').update({ closes_at: '19:00' }).eq('id', hours[0].id).select('id'), 'cross hours update').length, 0);
  m.checks.push('catalog, price, hours allowed for A and denied for B'); save(m);
  assert.equal(ok(await administrator.from('shops').update({ description: 'Step 10 admin update' }).eq('id', b).select('id'), 'admin shop update').length, 1);
  assert.equal(ok(await administrator.rpc('admin_set_shop_state', { target: a, new_publication: 'draft', new_verification: 'pending' }), 'admin shop state'), true);
  assert.equal(ok(await administrator.from('shopkeeper_assignments').update({ assignment_role: 'manager' }).eq('id', m.assignments.B).select('id'), 'admin assignment edit').length, 1);
  assert.equal(ok(await administrator.from('shopkeeper_assignments').update({ assignment_role: 'editor' }).eq('id', m.assignments.B).select('id'), 'admin assignment restore').length, 1);
  const shopStates = ok(await administrator.from('shops').select('id,publication_status').in('id', [a,b]), 'verify draft state');
  assert.ok(shopStates.every(x => x.publication_status === 'draft'), 'test shops must remain unpublished');
  m.checks.push('administrator shop/RPC/assignment operations, shops unpublished'); save(m);
  assert.equal(ok(await administrator.from('shopkeeper_assignments').update({ assignment_status: 'revoked' }).eq('id', m.assignments.A).select('id'), 'revoke A').length, 1);
  assert.equal(ok(await keeperA.from('shops').update({ description: 'revoked attempt' }).eq('id', a).select('id'), 'revoked update').length, 0);
  assert.equal(ok(await administrator.from('shopkeeper_assignments').update({ assignment_status: 'active' }).eq('id', m.assignments.A).select('id'), 'restore A').length, 1);
  assert.equal(ok(await keeperA.from('shops').update({ description: 'restored access' }).eq('id', a).select('id'), 'restored update').length, 1);
  assert.equal(ok(await administrator.rpc('admin_set_account_status', { target: m.users.keeperA.id, new_status: 'suspended' }), 'suspend A'), true);
  assert.equal(ok(await keeperA.from('shops').update({ description: 'suspended attempt' }).eq('id', a).select('id'), 'suspended update').length, 0);
  assert.equal(ok(await administrator.rpc('admin_set_account_status', { target: m.users.keeperA.id, new_status: 'active' }), 'restore A account'), true);
  m.checks.push('same-session assignment revocation and account suspension'); save(m);
  console.log('PASS: production student, shopkeeper A/B, catalog/price/hours, admin, revocation, suspension API checks');
}
async function cleanup(m) {
  if (m.cleaned_at) { console.log(`Fixture manifest already cleaned; marker=${m.marker}`); return; }
  const failures = [];
  async function attempt(label, fn) { try { await fn(); } catch (e) { failures.push(`${label}: ${e.message}`); } }
  let retainedAdmin, retainedKeeper;
  if (m.users.admin) await attempt('retain admin session', async () => { retainedAdmin = await signedIn(m, 'admin'); });
  if (m.users.keeperA) await attempt('retain keeper session', async () => { retainedKeeper = await signedIn(m, 'keeperA'); });
  for (const [label,id] of Object.entries(m.assignments)) await attempt(`revoke assignment ${label}`, async () => { ok(await admin.from('shopkeeper_assignments').update({ assignment_status: 'revoked' }).eq('id', id), 'revoke'); });
  for (const label of ['admin','keeperA','keeperB']) if (m.users[label]) await attempt(`remove ${label} privilege`, async () => { ok(await admin.from('profiles').update({ role: 'student', account_status: 'suspended' }).eq('id', m.users[label].id), 'demote'); });
  if (retainedAdmin && m.shops.A) await attempt('post-revocation admin session', async () => { assert.ok((await retainedAdmin.rpc('admin_set_shop_state', { target: m.shops.A.id, new_publication: 'draft', new_verification: 'unverified' })).error); });
  if (retainedKeeper && m.shops.A) await attempt('post-revocation keeper session', async () => { assert.equal(ok(await retainedKeeper.from('shops').update({ description: 'post revoke attempt' }).eq('id', m.shops.A.id).select('id'), 'revoked keeper').length, 0); });
  for (const table of ['catalog_items','shop_business_hours','catalog_categories']) for (const id of m.dependents[table] || []) await attempt(`remove ${table} ${id}`, async () => { ok(await admin.from(table).delete().eq('id', id), 'delete dependent'); });
  for (const [label,id] of Object.entries(m.assignments)) await attempt(`remove assignment ${label}`, async () => { ok(await admin.from('shopkeeper_assignments').delete().eq('id', id), 'delete assignment'); });
  for (const [label,shop] of Object.entries(m.shops)) await attempt(`remove shop ${label}`, async () => {
    const rows = ok(await admin.from('shops').select('id,slug').eq('id', shop.id), 'verify shop target');
    if (rows.length) { assert.equal(rows[0].slug, shop.slug); ok(await admin.from('shops').delete().eq('id', shop.id), 'delete shop'); }
  });
  for (const [label,user] of Object.entries(m.users)) await attempt(`remove Auth user ${label}`, async () => {
    const result = await admin.auth.admin.getUserById(user.id);
    if (result.error && result.error.status === 404) return;
    const data = ok(result, 'verify Auth target');
    assert.equal(data.user.email, user.email);
    ok(await admin.auth.admin.deleteUser(user.id), 'delete Auth user');
  });
  if (retainedAdmin && m.shops.A) await attempt('post-deletion admin session', async () => { assert.ok((await retainedAdmin.rpc('admin_set_shop_state', { target: m.shops.A.id, new_publication: 'draft', new_verification: 'unverified' })).error); });
  for (const [table, ids] of [
    ['shops', Object.values(m.shops).map(x => x.id)],
    ['shopkeeper_assignments', Object.values(m.assignments)],
    ['profiles', Object.values(m.users).map(x => x.id)],
    ...Object.entries(m.dependents).map(([table,ids]) => [table,ids]),
  ]) if (ids.length) await attempt(`verify ${table} removed`, async () => { assert.equal(ok(await admin.from(table).select('id').in('id', ids), 'verify removed').length, 0); });
  for (const user of Object.values(m.users)) await attempt(`verify Auth user ${user.id} removed`, async () => { const r=await admin.auth.admin.getUserById(user.id); assert.equal(r.error?.status, 404); });
  m.cleanup_attempted_at = new Date().toISOString(); m.cleanup_failures = failures; if (!failures.length) m.cleaned_at = m.cleanup_attempted_at; save(m);
  if (failures.length) throw new Error(`Cleanup incomplete: ${failures.join('; ')}`);
  console.log(`PASS: exact fixture cleanup and retained-session denial; marker=${m.marker}`);
}
async function main() {
  const command = process.argv[2];
  if (command === 'run') {
    let m;
    try { m = await setup(); await apiTests(m); }
    catch (error) { if (m || fs.existsSync(manifestPath)) { try { await cleanup(m || read()); } catch (cleanupError) { console.error(cleanupError.message); } } throw error; }
  } else if (command === 'cleanup') {
    await cleanup(read());
  } else if (command === 'status') {
    if (!fs.existsSync(manifestPath)) console.log('No fixture manifest');
    else { const m=read(); console.log(JSON.stringify({ marker:m.marker, users:Object.keys(m.users), shops:Object.keys(m.shops), assignments:Object.keys(m.assignments), checks:m.checks, cleanup_attempted:!!m.cleanup_attempted_at, cleaned:!!m.cleaned_at, cleanup_failures:m.cleanup_failures || [] })); }
  } else throw new Error('Expected run, cleanup, or status');
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
