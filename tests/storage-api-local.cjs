// Local-only Storage API/RLS integration. Never run against a linked project.
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const crypto = require('node:crypto');
const sharp = require('sharp');
const { createClient } = require('@supabase/supabase-js');

async function main() {
  const stack = JSON.parse(cp.execSync('npx supabase status --output json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  const url = new URL(stack.API_URL);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.port, '54321');
  const client = key => createClient(stack.API_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const service = client(stack.SERVICE_ROLE_KEY);
  const anon = client(stack.ANON_KEY);
  const stamp = crypto.randomBytes(5).toString('hex');
  const password = `Local-${crypto.randomBytes(20).toString('hex')}!`;
  const users = [];
  const shops = [];
  const objects = [];
  const media = [];
  const signedIn = {};
  const ok = (r, name) => { if (r.error) throw new Error(`${name}: ${r.error.message}`); return r.data; };
  const webp = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#1b4332' } }).webp().toBuffer();
  const objectPath = (shop, folder) => `shops/${shop}/${folder}/${crypto.randomUUID()}.webp`;
  try {
    for (const label of ['student', 'keepera', 'keeperb', 'admin']) {
      const email = `step11-${stamp}-${label}@example.com`;
      const { user } = ok(await service.auth.admin.createUser({ email, password, email_confirm: true }), `create ${label}`);
      users.push(user.id);
      if (label !== 'student') ok(await service.from('profiles').update({ role: label === 'admin' ? 'admin' : 'shopkeeper' }).eq('id', user.id), `role ${label}`);
      signedIn[label] = client(stack.ANON_KEY);
      ok(await signedIn[label].auth.signInWithPassword({ email, password }), `sign in ${label}`);
    }
    for (const [label, publication_status, verification_status] of [['public', 'published', 'verified'], ['draft', 'draft', 'unverified']]) {
      const row = ok(await service.from('shops').insert({ name: `Step11 ${label}`, slug: `step11-${stamp}-${label}`, shop_type: 'retail-store', publication_status, verification_status }).select('id').single(), `shop ${label}`);
      shops.push(row.id);
    }
    ok(await service.from('shopkeeper_assignments').insert([
      { user_id: users[1], shop_id: shops[0], assignment_status: 'active' },
      { user_id: users[2], shop_id: shops[1], assignment_status: 'active' },
    ]), 'assignments');

    const publicPath = objectPath(shops[0], 'gallery');
    const draftPath = objectPath(shops[1], 'gallery');
    const foreignPath = objectPath(shops[1], 'gallery');
    assert.ok((await signedIn.keepera.storage.from('campus-images').upload(foreignPath, webp, { contentType: 'image/webp' })).error, 'direct write denied');
    assert.ok((await signedIn.keepera.storage.from('missing-bucket').upload(publicPath, webp, { contentType: 'image/webp' })).error, 'unknown bucket denied');
    assert.ok((await service.storage.from('campus-images').upload(objectPath(shops[0], 'gallery'), Buffer.from('<svg/>'), { contentType: 'image/svg+xml' })).error, 'bucket rejects SVG MIME');
    assert.ok((await service.storage.from('campus-images').upload(objectPath(shops[0], 'gallery'), Buffer.alloc(8 * 1024 * 1024 + 1), { contentType: 'image/webp' })).error, 'bucket rejects oversized object');
    for (const path of [publicPath, draftPath, foreignPath]) {
      ok(await service.storage.from('campus-images').upload(path, webp, { contentType: 'image/webp', upsert: false }), `server upload ${path}`);
      objects.push(path);
    }
    assert.ok((await signedIn.keepera.from('shop_media').insert({ shop_id: shops[0], storage_bucket: 'campus-images', storage_path: draftPath, alt_text: 'Wrong shop' })).error, 'cross-shop metadata denied');
    assert.ok((await signedIn.keepera.from('shop_media').insert({ shop_id: shops[0], storage_bucket: 'campus-images', storage_path: objectPath(shops[0], 'gallery'), alt_text: 'Missing object' })).error, 'missing object metadata denied');
    for (const [session, shop, path] of [[signedIn.keepera, shops[0], publicPath], [signedIn.keeperb, shops[1], draftPath]]) {
      const row = ok(await session.from('shop_media').insert({ shop_id: shop, storage_bucket: 'campus-images', storage_path: path, alt_text: 'Local test photo' }).select('id').single(), 'metadata insert');
      media.push(row.id);
    }
    const secondPublicPath = objectPath(shops[0], 'gallery');
    ok(await service.storage.from('campus-images').upload(secondPublicPath, webp, { contentType: 'image/webp' }), 'second photo upload');
    objects.push(secondPublicPath);
    const secondMedia = ok(await signedIn.keepera.from('shop_media').insert({ shop_id: shops[0], storage_bucket: 'campus-images', storage_path: secondPublicPath, alt_text: 'Second photo' }).select('id').single(), 'second metadata');
    media.push(secondMedia.id);
    assert.equal(ok(await signedIn.keepera.rpc('set_shop_cover_image', { target_shop: shops[0], target_media: media[0] }), 'set first cover'), true);
    assert.equal(ok(await signedIn.keepera.rpc('set_shop_cover_image', { target_shop: shops[0], target_media: secondMedia.id }), 'replace cover'), true);
    assert.equal(ok(await service.from('shop_media').select('id').eq('shop_id', shops[0]).eq('is_cover', true), 'single cover').length, 1);
    assert.ok((await signedIn.keepera.rpc('set_shop_cover_image', { target_shop: shops[1], target_media: media[1] })).error, 'cross-shop cover denied');
    assert.equal(ok(await signedIn.keepera.rpc('set_shop_cover_image', { target_shop: shops[0], target_media: null }), 'clear cover'), true);
    assert.equal(ok(await service.from('shop_media').select('id').eq('shop_id', shops[0]).eq('is_cover', true), 'cover cleared').length, 0);
    assert.ok(ok(await anon.storage.from('campus-images').createSignedUrl(publicPath, 30), 'public signed URL').signedUrl, 'public image sign allowed');
    assert.ok((await anon.storage.from('campus-images').createSignedUrl(draftPath, 30)).error, 'draft sign denied to anon');
    assert.ok(ok(await signedIn.keeperb.storage.from('campus-images').createSignedUrl(draftPath, 30), 'assigned draft preview').signedUrl);
    assert.ok((await signedIn.keepera.storage.from('campus-images').createSignedUrl(draftPath, 30)).error, 'cross-shop draft sign denied');
    await signedIn.keepera.storage.from('campus-images').remove([publicPath]);
    ok(await service.storage.from('campus-images').info(publicPath), 'object survives unauthorized delete');
    assert.ok((await signedIn.keepera.storage.from('campus-images').upload(publicPath, webp, { contentType: 'image/webp', upsert: true })).error, 'overwrite denied');
    assert.ok((await signedIn.keepera.storage.from('campus-images').move(publicPath, foreignPath)).error, 'move denied');
    const listed = await anon.storage.from('campus-images').list('shops');
    assert.ok(listed.error || !listed.data?.length, 'anonymous listing has no entries');

    const avatarPath = `users/${users[0]}/avatar/${crypto.randomUUID()}.webp`;
    ok(await service.storage.from('campus-images').upload(avatarPath, webp, { contentType: 'image/webp' }), 'server avatar upload');
    objects.push(avatarPath);
    ok(await service.from('profiles').update({ avatar_storage_path: avatarPath }).eq('id', users[0]), 'avatar metadata');
    assert.ok(ok(await signedIn.student.storage.from('campus-images').createSignedUrl(avatarPath, 30), 'own avatar').signedUrl);
    assert.ok((await signedIn.keepera.storage.from('campus-images').createSignedUrl(avatarPath, 30)).error, 'other user avatar denied');
    assert.ok((await signedIn.student.from('profiles').update({ avatar_storage_path: `users/${users[1]}/avatar/${crypto.randomUUID()}.webp` }).eq('id', users[0])).error, 'client cannot forge avatar metadata');

    ok(await service.from('shopkeeper_assignments').update({ assignment_status: 'revoked' }).eq('user_id', users[2]).eq('shop_id', shops[1]), 'revoke');
    assert.ok((await signedIn.keeperb.storage.from('campus-images').createSignedUrl(draftPath, 30)).error, 'revoked sign denied');
    ok(await service.from('profiles').update({ account_status: 'suspended' }).eq('id', users[1]), 'suspend');
    assert.ok((await signedIn.keepera.storage.from('campus-images').createSignedUrl(foreignPath, 30)).error, 'suspended unreferenced sign denied');
    console.log('PASS: local Storage API private/public signing, direct-write denial, cross-shop, revocation, suspension');
  } finally {
    for (const id of media) await service.from('shop_media').delete().eq('id', id);
    for (const path of objects) await service.storage.from('campus-images').remove([path]);
    if (shops.length) await service.from('shops').delete().in('id', shops);
    for (const id of users) await service.auth.admin.deleteUser(id);
  }
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
