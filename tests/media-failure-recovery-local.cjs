// Local-only fault injection: force metadata failure after successful upload.
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const sharp = require('sharp');
const { createClient } = require('@supabase/supabase-js');
const { createServerClient } = require('@supabase/ssr');

async function main() {
  const stack = JSON.parse(cp.execSync('npx supabase status --output json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  const url = new URL(stack.API_URL);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.port, '54321');
  const service = createClient(stack.API_URL, stack.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const stamp = crypto.randomBytes(5).toString('hex');
  const fn = `step11_fail_${stamp}`;
  const trigger = `step11_fail_${stamp}`;
  const email = `failure-${stamp}@example.com`;
  const password = `Local-${crypto.randomBytes(20).toString('hex')}!`;
  let userId, shopId, triggerCreated = false, functionCreated = false;
  const psql = sql => cp.execFileSync('docker', ['exec', 'supabase_db_NITR_campus_connect', 'psql', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-c', sql], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const ok = (r, label) => { if (r.error) throw new Error(`${label}: ${r.error.message}`); return r.data; };
  try {
    const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }), 'user');
    userId = user.id;
    ok(await service.from('profiles').update({ role: 'shopkeeper' }).eq('id', userId), 'role');
    shopId = ok(await service.from('shops').insert({ name: 'Failure fixture', slug: `failure-${stamp}`, shop_type: 'retail-store' }).select('id').single(), 'shop').id;
    ok(await service.from('shopkeeper_assignments').insert({ user_id: userId, shop_id: shopId, assignment_status: 'active' }), 'assignment');
    psql(`create function public.${fn}() returns trigger language plpgsql as $$ begin if new.alt_text = 'force-failure-${stamp}' then raise exception 'injected local metadata failure'; end if; return new; end $$`);
    functionCreated = true;
    psql(`create trigger ${trigger} before insert on public.shop_media for each row execute function public.${fn}()`);
    triggerCreated = true;
    const jar = new Map();
    const auth = createServerClient(stack.API_URL, stack.ANON_KEY, { cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: entries => entries.forEach(({ name, value }) => jar.set(name, value)),
    } });
    ok(await auth.auth.signInWithPassword({ email, password }), 'sign in');
    const body = new FormData();
    body.append('shopId', shopId);
    body.append('kind', 'gallery');
    body.append('altText', `force-failure-${stamp}`);
    const png = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#fff' } }).png().toBuffer();
    body.append('file', new File([png], 'valid.png', { type: 'image/png' }));
    const response = await fetch('http://127.0.0.1:3000/api/media/shop', {
      method: 'POST', headers: { Origin: 'http://127.0.0.1:3000', Cookie: [...jar].map(([n, v]) => `${n}=${v}`).join('; ') }, body,
    });
    assert.equal(response.status, 409, 'metadata failure surfaced');
    const { data: rows } = await service.from('shop_media').select('id').eq('shop_id', shopId);
    assert.equal(rows.length, 0, 'no broken metadata');
    const { data: objects, error } = await service.storage.from('campus-images').list(`shops/${shopId}/gallery`);
    if (error) throw error;
    assert.equal(objects.length, 0, 'new object removed after metadata failure');
    console.log('PASS: injected metadata failure removed exact uploaded object');
  } finally {
    if (triggerCreated) psql(`drop trigger if exists ${trigger} on public.shop_media`);
    if (functionCreated) psql(`drop function if exists public.${fn}()`);
    if (shopId) {
      const { data } = await service.storage.from('campus-images').list(`shops/${shopId}/gallery`);
      for (const object of data ?? []) if (object.id) await service.storage.from('campus-images').remove([`shops/${shopId}/gallery/${object.name}`]);
      await service.from('shops').delete().eq('id', shopId);
    }
    if (userId) await service.auth.admin.deleteUser(userId);
  }
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
