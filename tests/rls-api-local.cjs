// Local-only direct API test. Never run against a linked/remote Supabase URL.
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const { createClient } = require('@supabase/supabase-js');

async function main() {
  const stack = JSON.parse(cp.execSync('npx supabase status --output json', { encoding: 'utf8', stdio: ['ignore','pipe','pipe'] }));
  const base = new URL(stack.API_URL);
  assert.equal(base.hostname, '127.0.0.1');
  assert.equal(base.port, '54321');
  const service = createClient(stack.API_URL, stack.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const visitor = createClient(stack.API_URL, stack.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const stamp = crypto.randomBytes(5).toString('hex');
  const password = `Local-test-${crypto.randomBytes(16).toString('hex')}!`;
  const users = [];
  const shops = [];
  const clients = [];
  const check = (result, label) => { if (result.error) throw new Error(`${label}: ${result.error.code || result.error.message}`); return result.data; };
  try {
    for (const label of ['student','keepera','keeperb','admin']) {
      const email = `nitr-step10-${stamp}-${label}@example.com`;
      const data = check(await service.auth.admin.createUser({ email, password, email_confirm: true }), `create ${label}`);
      users.push(data.user.id);
      if (label !== 'student') check(await service.from('profiles').update({ role: label === 'admin' ? 'admin' : 'shopkeeper' }).eq('id', data.user.id), `role ${label}`);
      const client = createClient(stack.API_URL, stack.ANON_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
      check(await client.auth.signInWithPassword({ email, password }), `signin ${label}`);
      clients.push(client);
    }
    const [student, keeperA, keeperB, admin] = clients;
    for (const [label, publication, verification] of [['public','published','verified'],['draft','draft','unverified']]) {
      const row = check(await service.from('shops').insert({ name: label, slug: `step10-${stamp}-${label}`, shop_type: 'retail-store', publication_status: publication, verification_status: verification }).select('id').single(), `shop ${label}`);
      shops.push(row.id);
    }
    check(await service.from('shopkeeper_assignments').insert([
      { user_id: users[1], shop_id: shops[0], assignment_status: 'active' },
      { user_id: users[2], shop_id: shops[1], assignment_status: 'active' },
    ]), 'assignments');
    const anonShops = check(await visitor.from('shops').select('id').in('id', shops), 'anon shops');
    assert.deepEqual(anonShops.map(x => x.id), [shops[0]]);
    assert.ok((await visitor.from('profiles').select('id')).error, 'anon profile read denied');
    assert.equal(check(await student.from('profiles').select('id'), 'own profile').length, 1);
    assert.ok((await student.from('profiles').update({ role: 'admin' }).eq('id', users[0])).error, 'student role update denied');
    assert.ok((await student.from('shops').insert({ name: 'bad', slug: `step10-${stamp}-bad`, shop_type: 'retail-store' })).error, 'student shop insert denied');
    assert.equal(check(await keeperA.from('shops').update({ description: 'Allowed' }).eq('id', shops[0]).select('id'), 'keeper own update').length, 1);
    const hours = check(await keeperA.from('shop_business_hours').insert({ shop_id: shops[0], day_of_week: 0, opens_at: '09:00', closes_at: '17:00' }).select('id'), 'keeper hours insert');
    assert.equal(hours.length, 1);
    assert.equal(check(await keeperA.from('shop_business_hours').update({ closes_at: '18:00' }).eq('id', hours[0].id).select('id'), 'keeper hours update').length, 1);
    assert.equal(check(await keeperA.from('shops').update({ description: 'Denied' }).eq('id', shops[1]).select('id'), 'keeper other update').length, 0);
    assert.ok((await keeperA.from('shops').update({ publication_status: 'published' }).eq('id', shops[0])).error, 'keeper publication denied');
    assert.equal(check(await admin.from('shops').update({ description: 'Admin allowed' }).eq('id', shops[1]).select('id'), 'admin update').length, 1);
    assert.equal(check(await admin.rpc('admin_set_shop_state', { target: shops[1], new_publication: 'published', new_verification: 'verified' }), 'admin publish'), true);
    assert.ok((await student.rpc('admin_set_shop_state', { target: shops[0], new_publication: 'archived', new_verification: 'verified' })).error, 'student admin RPC denied');
    check(await service.from('profiles').update({ account_status: 'suspended' }).eq('id', users[1]), 'suspend');
    assert.equal(check(await keeperA.from('shops').update({ description: 'Denied suspended' }).eq('id', shops[0]).select('id'), 'suspended update').length, 0);
    console.log('PASS: local direct API anon/student/shopkeeper/admin/publication/suspension checks');
  } finally {
    if (shops.length) await service.from('shops').delete().in('id', shops);
    for (const id of users) await service.auth.admin.deleteUser(id);
  }
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
