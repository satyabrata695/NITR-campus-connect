// Local-only concurrent media lifecycle verification; no production target.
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
  const service = createClient(stack.API_URL, stack.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const stamp = crypto.randomBytes(5).toString('hex');
  const password = `Local-${crypto.randomBytes(20).toString('hex')}!`;
  const users = [];
  const shops = [];
  let delayFunction = false, delayTrigger = false;
  const delayName = `step11_delay_${stamp}`;
  const psql = sql => cp.execFileSync('docker', ['exec', 'supabase_db_NITR_campus_connect', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const ok = (r, label) => { if (r.error) throw new Error(`${label}: ${r.error.message}`); return r.data; };
  const png = await sharp({ create: { width: 24, height: 24, channels: 3, background: '#1b4332' } }).png().toBuffer();
  const webp = await sharp(png).webp().toBuffer();
  const app = 'http://127.0.0.1:3000';
  async function login(email) {
    const jar = new Map();
    const auth = createServerClient(stack.API_URL, stack.ANON_KEY, { cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: entries => entries.forEach(({ name, value }) => jar.set(name, value)),
    } });
    ok(await auth.auth.signInWithPassword({ email, password }), 'sign in');
    return { auth, cookie: () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ') };
  }
  function request(identity, route, method, fields) {
    let body;
    if (fields) {
      body = new FormData();
      for (const [key, value] of Object.entries(fields)) body.append(key, value);
      body.append('file', new File([png], 'valid.png', { type: 'image/png' }));
    }
    return fetch(`${app}${route}`, { method, headers: { Origin: app, Cookie: identity.cookie() }, body });
  }
  async function paths(prefix) {
    const { data, error } = await service.storage.from('campus-images').list(prefix, { limit: 100 });
    if (error) throw error;
    return (data ?? []).filter(x => x.id).map(x => `${prefix}/${x.name}`);
  }
  try {
    for (const label of ['keeper', 'student']) {
      const email = `concurrency-${stamp}-${label}@example.com`;
      const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }), 'user');
      users.push(user.id);
      if (label === 'keeper') ok(await service.from('profiles').update({ role: 'shopkeeper' }).eq('id', user.id), 'role');
    }
    const keeper = await login(`concurrency-${stamp}-keeper@example.com`);
    const student = await login(`concurrency-${stamp}-student@example.com`);
    const shop = ok(await service.from('shops').insert({ name: 'Concurrency test', slug: `concurrency-${stamp}`, shop_type: 'retail-store' }).select('id').single(), 'shop').id;
    shops.push(shop);
    ok(await service.from('shopkeeper_assignments').insert({ user_id: users[0], shop_id: shop, assignment_status: 'active' }), 'assignment');

    const coverIds = [];
    for (let i = 0; i < 2; i++) {
      const path = `shops/${shop}/gallery/${crypto.randomUUID()}.webp`;
      ok(await service.storage.from('campus-images').upload(path, webp, { contentType: 'image/webp' }), 'cover fixture object');
      const row = ok(await keeper.auth.from('shop_media').insert({ shop_id: shop, storage_bucket: 'campus-images', storage_path: path, alt_text: `Cover ${i}` }).select('id').single(), 'cover fixture metadata');
      coverIds.push(row.id);
    }
    await Promise.all(coverIds.map(id => keeper.auth.rpc('set_shop_cover_image', { target_shop: shop, target_media: id })));
    const covers = ok(await service.from('shop_media').select('id').eq('shop_id', shop).eq('is_cover', true), 'cover count');
    assert.equal(covers.length, 1, 'exactly one cover after simultaneous selections');
    assert.ok(coverIds.includes(covers[0].id));

    const newMedia = async () => {
      const response = await request(keeper, '/api/media/shop', 'POST', { shopId: shop, kind: 'gallery', altText: 'Concurrent replacement' });
      assert.equal(response.status, 201, 'initial image upload');
      return (await response.json()).id;
    };
    const media = await newMedia();
    const replacements = await Promise.all([0, 1].map(() => request(keeper, `/api/media/shop/${media}`, 'PUT', {})));
    assert.ok(replacements.every(r => [200, 409].includes(r.status)), 'replacement outcomes are success or conflict');
    const current = ok(await service.from('shop_media').select('storage_path').eq('id', media).single(), 'current image').storage_path;
    ok(await service.storage.from('campus-images').info(current), 'current object remains');

    const deleting = await newMedia();
    const raced = await Promise.all([
      request(keeper, `/api/media/shop/${deleting}`, 'PUT', {}),
      request(keeper, `/api/media/shop/${deleting}`, 'DELETE'),
    ]);
    assert.ok([200, 403, 409].includes(raced[0].status), 'replacement result bounded');
    assert.ok([200, 403, 409].includes(raced[1].status), 'deletion result bounded');
    const remaining = ok(await service.from('shop_media').select('storage_path').eq('id', deleting), 'post-race metadata');
    for (const row of remaining) ok(await service.storage.from('campus-images').info(row.storage_path), 'no broken metadata');
    const referenced = new Set(ok(await service.from('shop_media').select('storage_path').eq('shop_id', shop), 'all metadata').map(x => x.storage_path));
    for (const path of await paths(`shops/${shop}/gallery`)) assert.ok(referenced.has(path), 'no permanent orphan after races');

    const avatars = await Promise.all([0, 1].map(() => request(student, '/api/media/avatar', 'POST', {})));
    assert.ok(avatars.every(r => [200, 409].includes(r.status)), 'avatar outcomes are success or conflict');
    const avatar = ok(await service.from('profiles').select('avatar_storage_path').eq('id', users[1]).single(), 'current avatar').avatar_storage_path;
    assert.ok(avatar);
    ok(await service.storage.from('campus-images').info(avatar), 'current avatar exists');
    assert.deepEqual(await paths(`users/${users[1]}/avatar`), [avatar], 'no avatar orphan');

    psql(`create function public.${delayName}() returns trigger language plpgsql as $$ begin if new.bucket_id = 'campus-images' and new.name like 'shops/${shop}/gallery/%' then perform pg_sleep(2); end if; return new; end $$`);
    delayFunction = true;
    psql(`create trigger ${delayName} before insert on storage.objects for each row execute function public.${delayName}()`);
    delayTrigger = true;
    const before = new Set(await paths(`shops/${shop}/gallery`));
    const uploading = request(keeper, '/api/media/shop', 'POST', { shopId: shop, kind: 'gallery', altText: 'Revocation race' });
    await new Promise(resolve => setTimeout(resolve, 400));
    ok(await service.from('shopkeeper_assignments').update({ assignment_status: 'revoked' }).eq('user_id', users[0]).eq('shop_id', shop), 'revoke during upload');
    const revoked = await uploading;
    assert.equal(revoked.status, 403, 'revocation blocks metadata finalization');
    const after = await paths(`shops/${shop}/gallery`);
    assert.deepEqual(new Set(after), before, 'new object cleaned after revocation');
    console.log('PASS: cover, image/avatar replacement, delete race, and mid-upload revocation');
  } finally {
    if (delayTrigger) psql(`drop trigger if exists ${delayName} on storage.objects`);
    if (delayFunction) psql(`drop function if exists public.${delayName}()`);
    for (const shop of shops) {
      await service.from('shop_media').delete().eq('shop_id', shop);
      for (const folder of ['gallery', 'cover', 'menus']) for (const path of await paths(`shops/${shop}/${folder}`)) await service.storage.from('campus-images').remove([path]);
      await service.from('shops').delete().eq('id', shop);
    }
    for (const user of users) {
      for (const path of await paths(`users/${user}/avatar`)) await service.storage.from('campus-images').remove([path]);
      await service.auth.admin.deleteUser(user);
    }
  }
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
