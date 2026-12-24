// Local-only end-to-end Next route lifecycle against local Supabase.
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const sharp = require('sharp');
const { createClient } = require('@supabase/supabase-js');
const { createServerClient } = require('@supabase/ssr');

async function main() {
  const stack = JSON.parse(cp.execSync('npx supabase status --output json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  const local = new URL(stack.API_URL);
  assert.equal(local.hostname, '127.0.0.1');
  assert.equal(local.port, '54321');
  const app = 'http://127.0.0.1:3000';
  const service = createClient(stack.API_URL, stack.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const stamp = crypto.randomBytes(5).toString('hex');
  const password = `Local-${crypto.randomBytes(20).toString('hex')}!`;
  const users = [];
  const shops = [];
  const sessions = {};
  const ok = (r, label) => { if (r.error) throw new Error(`${label}: ${r.error.message}`); return r.data; };
  const png = await sharp({ create: { width: 32, height: 24, channels: 3, background: '#1b4332' } }).png().toBuffer();

  async function session(email) {
    const jar = new Map();
    const auth = createServerClient(stack.API_URL, stack.ANON_KEY, {
      cookies: {
        getAll: () => [...jar].map(([name, value]) => ({ name, value })),
        setAll: entries => entries.forEach(({ name, value }) => jar.set(name, value)),
      },
    });
    ok(await auth.auth.signInWithPassword({ email, password }), 'genuine sign-in');
    return () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ');
  }
  async function request(cookie, route, method, fields) {
    let body;
    if (fields) {
      body = new FormData();
      for (const [key, value] of Object.entries(fields)) body.append(key, value);
      body.append('file', new File([png], 'real.png', { type: 'image/png' }));
    }
    return fetch(`${app}${route}`, { method, headers: { Origin: app, Cookie: cookie() }, body });
  }
  async function listFiles(prefix) {
    const { data, error } = await service.storage.from('campus-images').list(prefix, { limit: 100 });
    if (error) throw error;
    return (data ?? []).filter(x => x.id).map(x => `${prefix}/${x.name}`);
  }
  try {
    for (const label of ['student', 'keepera', 'keeperb']) {
      const email = `route-${stamp}-${label}@example.com`;
      const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }), `create ${label}`);
      users.push(user.id);
      if (label !== 'student') ok(await service.from('profiles').update({ role: 'shopkeeper' }).eq('id', user.id), 'role');
      sessions[label] = await session(email);
    }
    for (const label of ['a', 'b']) {
      const row = ok(await service.from('shops').insert({ name: `Route ${label}`, slug: `route-${stamp}-${label}`, shop_type: 'retail-store' }).select('id').single(), 'shop');
      shops.push(row.id);
    }
    ok(await service.from('shopkeeper_assignments').insert([
      { user_id: users[1], shop_id: shops[0], assignment_status: 'active' },
      { user_id: users[2], shop_id: shops[1], assignment_status: 'active' },
    ]), 'assignments');

    const route = (cookie, path) => fetch(`${app}${path}`, { headers: { Cookie: cookie() }, redirect: 'manual' });
    async function expectDeniedPage(response, label) {
      if ([302, 303, 307, 308].includes(response.status)) {
        assert.match(response.headers.get('location') ?? '', /access-denied/, label);
        return;
      }
      const body = await response.text();
      assert.equal(response.status, 200, `${label}: streamed response status`);
      assert.ok(body.includes('NEXT_REDIRECT') && body.includes('/access-denied') && body.includes('http-equiv="refresh"'), `${label}: streamed redirect`);
      assert.ok(!body.includes('Only your actively assigned shops'), `${label}: protected content not rendered`);
    }
    const ownPage = await route(sessions.keepera, `/shopkeeper/shops/${shops[0]}/media`);
    assert.equal(ownPage.status, 200, 'assigned shop route allowed');
    const otherPage = await route(sessions.keepera, `/shopkeeper/shops/${shops[1]}/media`);
    await expectDeniedPage(otherPage, 'cross-shop route denial');

    const denied = await request(sessions.keepera, '/api/media/shop', 'POST', { shopId: shops[1], kind: 'gallery', altText: 'Denied' });
    assert.equal(denied.status, 403, 'cross-shop upload denied');
    const posted = await request(sessions.keepera, '/api/media/shop', 'POST', { shopId: shops[0], kind: 'gallery', altText: 'Local test' });
    assert.equal(posted.status, 201, `shop upload: ${posted.status}`);
    const { id } = await posted.json();
    const initial = ok(await service.from('shop_media').select('storage_path').eq('id', id).single(), 'metadata created').storage_path;
    ok(await service.storage.from('campus-images').info(initial), 'object created');
    const crossDelete = await request(sessions.keeperb, `/api/media/shop/${id}`, 'DELETE');
    assert.equal(crossDelete.status, 403, 'cross-shop delete denied');
    const replaced = await request(sessions.keepera, `/api/media/shop/${id}`, 'PUT', {});
    assert.equal(replaced.status, 200, `replace: ${replaced.status}`);
    const replacement = ok(await service.from('shop_media').select('storage_path').eq('id', id).single(), 'metadata switched').storage_path;
    assert.notEqual(replacement, initial);
    assert.ok((await service.storage.from('campus-images').info(initial)).error, 'old object removed after switch');
    ok(await service.storage.from('campus-images').info(replacement), 'new object remains');
    const deleted = await request(sessions.keepera, `/api/media/shop/${id}`, 'DELETE');
    assert.equal(deleted.status, 200, `delete: ${deleted.status}`);
    assert.equal(ok(await service.from('shop_media').select('id').eq('id', id), 'metadata deleted').length, 0);
    assert.ok((await service.storage.from('campus-images').info(replacement)).error, 'object removed after metadata');

    const avatar = await request(sessions.student, '/api/media/avatar', 'POST', {});
    assert.equal(avatar.status, 200, `avatar: ${avatar.status}`);
    const firstAvatar = ok(await service.from('profiles').select('avatar_storage_path').eq('id', users[0]).single(), 'avatar path').avatar_storage_path;
    ok(await service.storage.from('campus-images').info(firstAvatar), 'avatar object');
    const avatarReplacement = await request(sessions.student, '/api/media/avatar', 'POST', {});
    assert.equal(avatarReplacement.status, 200, 'avatar replacement');
    const secondAvatar = ok(await service.from('profiles').select('avatar_storage_path').eq('id', users[0]).single(), 'new avatar path').avatar_storage_path;
    assert.notEqual(firstAvatar, secondAvatar);
    assert.ok((await service.storage.from('campus-images').info(firstAvatar)).error, 'previous avatar removed');
    const avatarDelete = await request(sessions.student, '/api/media/avatar', 'DELETE');
    assert.equal(avatarDelete.status, 200, 'avatar delete');
    assert.equal(ok(await service.from('profiles').select('avatar_storage_path').eq('id', users[0]).single(), 'avatar cleared').avatar_storage_path, null);
    assert.ok((await service.storage.from('campus-images').info(secondAvatar)).error, 'avatar object removed');
    ok(await service.from('shopkeeper_assignments').update({ assignment_status: 'revoked' }).eq('user_id', users[1]).eq('shop_id', shops[0]), 'revoke assignment');
    const revokedPage = await route(sessions.keepera, `/shopkeeper/shops/${shops[0]}/media`);
    await expectDeniedPage(revokedPage, 'same-session revoked route denial');
    console.log('PASS: local Next upload, cross-shop denial, replace, delete, avatar replace/delete');
  } finally {
    for (const shop of shops) {
      await service.from('shop_media').delete().eq('shop_id', shop);
      for (const folder of ['cover', 'gallery', 'menus']) {
        for (const path of await listFiles(`shops/${shop}/${folder}`)) await service.storage.from('campus-images').remove([path]);
      }
    }
    for (const user of users) {
      for (const path of await listFiles(`users/${user}/avatar`)) await service.storage.from('campus-images').remove([path]);
    }
    if (shops.length) await service.from('shops').delete().in('id', shops);
    for (const user of users) await service.auth.admin.deleteUser(user);
  }
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
