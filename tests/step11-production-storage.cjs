// Controlled production verification. Run only after the two approved Step 11
// migrations and the browser revocation gate pass. No credentials are printed.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const cp = require('node:child_process');
const sharp = require('sharp');
const { loadEnvConfig } = require('@next/env');
const { createClient } = require('@supabase/supabase-js');
const { createServerClient } = require('@supabase/ssr');

process.chdir(path.resolve(__dirname, '..'));
loadEnvConfig(process.cwd());
const ref = 'ngfnzvtzlwimpspfsjzi';
const api = process.env.NEXT_PUBLIC_SUPABASE_URL;
const publicKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.equal(new URL(api).hostname, `${ref}.supabase.co`, 'Wrong production target');
assert.ok(publicKey && secret, 'Missing verified test configuration');
const app = 'http://localhost:3000';
const manifestPath = path.join(process.cwd(), 'supabase', '.temp', 'step11-production-storage.json');
const service = createClient(api, secret, { auth: { persistSession: false, autoRefreshToken: false } });
const anonymous = createClient(api, publicKey, { auth: { persistSession: false, autoRefreshToken: false } });
const errorCode = error => error?.code || error?.status || 'unknown';
function ok(result, label) {
  if (result.error) throw new Error(`${label}: ${errorCode(result.error)}`);
  return result.data;
}
function save(m) { fs.writeFileSync(manifestPath, JSON.stringify(m, null, 2) + '\n', { mode: 0o600 }); }
function load() {
  const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.equal(m.project_ref, ref);
  assert.ok(!m.cleaned_at, 'Fixtures already cleaned');
  assert.equal(Object.keys(m.shops).length, 2, 'Expected exactly two fixture shops');
  assert.equal(Object.keys(m.users).length, 1, 'Run only once after the browser fixture');
  assert.ok(m.checks.includes('browser-same-session-revocation-denied'), 'Browser gate not recorded');
  assert.ok((m.objects || []).length === 0 && Object.keys(m.media || {}).length === 0,
    'Storage fixture already started; inspect/cleanup, never rerun blindly');
  return m;
}
function password(m, label) {
  return 'NitrStep11!' + crypto.createHmac('sha256', secret).update(`${m.marker}:${label}`).digest('base64url').slice(0, 36);
}
async function cookieSession(m, label) {
  const jar = new Map();
  const client = createServerClient(api, publicKey, { cookies: {
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    setAll: entries => entries.forEach(({ name, value }) => jar.set(name, value)),
  } });
  ok(await client.auth.signInWithPassword({ email: m.users[label].email, password: password(m, label) }), `sign in ${label}`);
  return { client, cookie: () => [...jar].map(([name, value]) => `${name}=${value}`).join('; ') };
}
function recordObject(m, objectPath) {
  assert.match(objectPath, /^(shops|users)\/[a-f0-9-]+\/[a-z]+\/(?:[a-f0-9-]+\/)?[a-f0-9-]+\.webp$/);
  assert.ok(Object.values(m.shops).some(shop => objectPath.startsWith(`shops/${shop.id}/`))
    || Object.values(m.users).some(user => objectPath.startsWith(`users/${user.id}/avatar/`)),
    'Object path outside fixture scope');
  if (!m.objects.includes(objectPath)) m.objects.push(objectPath);
  assert.ok(m.objects.length <= 6, 'Six-object fixture cap exceeded');
  save(m);
}
function recordMedia(m, id, shopId, objectPath) {
  m.media[id] = { shop_id: shopId, path: objectPath };
  save(m);
}
async function request(session, route, method, fields, imageBytes) {
  const body = fields ? new FormData() : undefined;
  if (body) {
    for (const [key, value] of Object.entries(fields)) body.append(key, value);
    body.append('file', new File([imageBytes], 'fixture.png', { type: 'image/png' }));
  }
  return fetch(`${app}${route}`, { method, headers: { Origin: app, Cookie: session.cookie() }, body, redirect: 'manual' });
}
async function metadataPath(id, shopId) {
  const row = ok(await service.from('shop_media').select('id,shop_id,storage_bucket,storage_path,media_type')
    .eq('id', id).single(), 'media metadata');
  assert.equal(row.shop_id, shopId);
  assert.equal(row.storage_bucket, 'campus-images');
  assert.equal(row.media_type, 'image');
  return row.storage_path;
}
async function verifyObject(m, pathValue) {
  const info = ok(await service.storage.from('campus-images').info(pathValue), 'object info');
  const listedSize = Number(info.metadata?.size ?? info.size);
  if (Number.isFinite(listedSize)) assert.ok(listedSize <= 100 * 1024, 'Fixture object exceeds 100 KiB');
  const data = ok(await service.storage.from('campus-images').download(pathValue), 'download fixture object');
  const bytes = Buffer.from(await data.arrayBuffer());
  const meta = await sharp(bytes).metadata();
  assert.equal(meta.format, 'webp');
  assert.ok(!meta.exif && !meta.xmp && !meta.iptc, 'Metadata was not stripped');
  assert.ok(bytes.length <= 100 * 1024);
  m.object_sizes = m.object_sizes || {};
  m.object_sizes[pathValue] = bytes.length;
  assert.ok(Object.values(m.object_sizes).reduce((sum, size) => sum + size, 0) <= 600 * 1024,
    '600 KiB aggregate fixture cap exceeded');
  save(m);
}
async function run(m) {
  const shopA = m.shops.A.id, shopB = m.shops.B.id;
  const state = ok(await service.from('shops').select('id,publication_status,verification_status')
    .in('id', [shopA, shopB]), 'fixture shop state');
  assert.equal(state.length, 2);
  assert.ok(state.every(row => row.publication_status === 'draft' && row.verification_status === 'unverified'));
  const bucket = ok(await service.storage.getBucket('campus-images'), 'bucket');
  assert.equal(bucket.public, false);
  assert.equal(Number(bucket.file_size_limit), 8388608);
  assert.deepEqual(bucket.allowed_mime_types, ['image/webp']);
  const page = await fetch(`${app}/login`, { redirect: 'manual' });
  assert.equal(page.status, 200, 'Production-linked frontend unavailable');
  const image = await sharp({ create: { width: 32, height: 24, channels: 3,
    background: '#1b4332' } }).png().toBuffer();
  const invalidImage = Buffer.from('<html>not an image</html>');

  // Three additional fixture accounts stay within the approved four-account cap.
  m.pending_users = m.pending_users || {};
  for (const label of ['student', 'keeperB', 'admin']) {
    const email = `step11-${m.marker}-${label.toLowerCase()}@example.com`;
    m.pending_users[label] = { email };
    save(m);
    const result = ok(await service.auth.admin.createUser({ email, password: password(m, label),
      email_confirm: true, user_metadata: { full_name: 'Step 11 Test' } }), `create ${label}`);
    m.users[label] = { id: result.user.id, email, source: 'approved-fixture' };
    delete m.pending_users[label];
    save(m);
    if (label !== 'student') {
      const role = label === 'admin' ? 'admin' : 'shopkeeper';
      const rows = ok(await service.from('profiles').update({ role }).eq('id', result.user.id).select('id'), `grant ${role}`);
      assert.equal(rows.length, 1);
    }
  }
  const assignB = crypto.randomUUID();
  m.assignments.B = assignB;
  save(m);
  ok(await service.from('shopkeeper_assignments').insert({ id: assignB, user_id: m.users.keeperB.id,
    shop_id: shopB, assignment_role: 'editor', assignment_status: 'active',
    assigned_by: m.users.admin.id }), 'assign keeper B');
  const student = await cookieSession(m, 'student');
  const keeperB = await cookieSession(m, 'keeperB');
  const adminSession = await cookieSession(m, 'admin');
  assert.ok(adminSession.client, 'Admin session created');

  // One server-created A object is setup data for B-to-A isolation tests;
  // it is not counted as an ordinary authenticated upload success.
  const fixtureAPath = `shops/${shopA}/gallery/${crypto.randomUUID()}.webp`;
  recordObject(m, fixtureAPath);
  const webp = await sharp(image).webp().toBuffer();
  ok(await service.storage.from('campus-images').upload(fixtureAPath, webp,
    { contentType: 'image/webp', upsert: false }), 'A isolation fixture object');
  await verifyObject(m, fixtureAPath);
  const fixtureAId = crypto.randomUUID();
  recordMedia(m, fixtureAId, shopA, fixtureAPath);
  ok(await service.from('shop_media').insert({ id: fixtureAId, shop_id: shopA,
    storage_bucket: 'campus-images', storage_path: fixtureAPath, media_type: 'image',
    alt_text: 'Temporary isolation fixture' }), 'A isolation fixture metadata');

  assert.ok((await keeperB.client.from('shop_media').insert({ shop_id: shopB,
    storage_bucket: 'campus-images', storage_path: fixtureAPath,
    alt_text: 'Cross-shop object association' })).error, 'Cross-shop metadata association denied');
  assert.ok((await keeperB.client.from('shop_media').insert({ shop_id: shopB,
    storage_bucket: 'campus-images', storage_path: `shops/${shopB}/gallery/${crypto.randomUUID()}.webp`,
    alt_text: 'Missing-object association' })).error, 'Nonexistent object association denied');

  assert.equal((await request(keeperB, '/api/media/shop', 'POST',
    { shopId: shopA, kind: 'gallery', altText: 'Cross shop' }, image)).status, 403);
  assert.equal((await request(keeperB, `/api/media/shop/${fixtureAId}`, 'PUT', {}, image)).status, 403);
  assert.equal((await request(keeperB, `/api/media/shop/${fixtureAId}`, 'DELETE')).status, 403);
  assert.ok((await keeperB.client.storage.from('campus-images').createSignedUrl(fixtureAPath, 30)).error);
  ok(await service.storage.from('campus-images').info(fixtureAPath), 'A object retained');

  const uploaded = await request(keeperB, '/api/media/shop', 'POST',
    { shopId: shopB, kind: 'gallery', altText: 'Temporary B gallery' }, image);
  assert.equal(uploaded.status, 201, 'Authorized B upload');
  const galleryId = (await uploaded.json()).id;
  const galleryPath = await metadataPath(galleryId, shopB);
  recordMedia(m, galleryId, shopB, galleryPath);
  recordObject(m, galleryPath);
  await verifyObject(m, galleryPath);
  const bad = await request(keeperB, `/api/media/shop/${galleryId}`, 'PUT', {}, invalidImage);
  assert.equal(bad.status, 400, 'Invalid replacement denied');
  assert.equal(await metadataPath(galleryId, shopB), galleryPath, 'Valid image retained after failed replacement');
  ok(await service.storage.from('campus-images').info(galleryPath), 'Original object retained');
  const replaced = await request(keeperB, `/api/media/shop/${galleryId}`, 'PUT', {}, image);
  assert.equal(replaced.status, 200, 'Authorized replacement');
  const replacementPath = await metadataPath(galleryId, shopB);
  assert.notEqual(replacementPath, galleryPath);
  recordObject(m, replacementPath);
  await verifyObject(m, replacementPath);
  assert.ok((await service.storage.from('campus-images').info(galleryPath)).error, 'Old object removed');

  const coverUpload = await request(keeperB, '/api/media/shop', 'POST',
    { shopId: shopB, kind: 'cover', altText: 'Temporary B cover' }, image);
  assert.equal(coverUpload.status, 201, 'Cover upload');
  const coverId = (await coverUpload.json()).id;
  const coverPath = await metadataPath(coverId, shopB);
  recordMedia(m, coverId, shopB, coverPath);
  recordObject(m, coverPath);
  await verifyObject(m, coverPath);
  assert.equal(ok(await keeperB.client.rpc('set_shop_cover_image', { target_shop: shopB, target_media: galleryId }), 'first cover'), true);
  assert.equal(ok(await keeperB.client.rpc('set_shop_cover_image', { target_shop: shopB, target_media: coverId }), 'switch cover'), true);
  const selected = ok(await service.from('shop_media').select('id').eq('shop_id', shopB).eq('is_cover', true), 'one cover');
  assert.deepEqual(selected.map(row => row.id), [coverId]);
  assert.ok((await keeperB.client.rpc('set_shop_cover_image', { target_shop: shopA, target_media: fixtureAId })).error,
    'Cross-shop cover selection denied');

  assert.ok((await anonymous.storage.from('campus-images').createSignedUrl(coverPath, 30)).error, 'Anon draft signing denied');
  assert.ok((await student.client.storage.from('campus-images').createSignedUrl(coverPath, 30)).error, 'Student draft signing denied');
  assert.ok(ok(await keeperB.client.storage.from('campus-images').createSignedUrl(coverPath, 30), 'Keeper signed URL').signedUrl);
  const attemptedPath = `shops/${shopB}/gallery/${crypto.randomUUID()}.webp`;
  assert.ok((await keeperB.client.storage.from('campus-images').upload(attemptedPath, webp,
    { contentType: 'image/webp' })).error, 'Direct client write denied');
  assert.ok((await service.storage.from('campus-images').info(attemptedPath)).error, 'Denied direct upload created no object');
  assert.ok((await anonymous.storage.from('campus-images').list(`shops/${shopB}`)).error
    || !(await anonymous.storage.from('campus-images').list(`shops/${shopB}`)).data?.length, 'Anon listing denied');

  const avatarUpload = await request(student, '/api/media/avatar', 'POST', {}, image);
  assert.equal(avatarUpload.status, 200, 'Student avatar upload');
  const avatarPath = ok(await service.from('profiles').select('avatar_storage_path')
    .eq('id', m.users.student.id).single(), 'avatar metadata').avatar_storage_path;
  recordObject(m, avatarPath);
  await verifyObject(m, avatarPath);
  assert.ok(ok(await student.client.storage.from('campus-images').createSignedUrl(avatarPath, 30), 'Owner avatar').signedUrl);
  assert.ok((await keeperB.client.storage.from('campus-images').createSignedUrl(avatarPath, 30)).error, 'Other avatar denied');
  const avatarReplacement = await request(student, '/api/media/avatar', 'POST', {}, image);
  assert.equal(avatarReplacement.status, 200, 'Avatar replacement');
  const newAvatarPath = ok(await service.from('profiles').select('avatar_storage_path')
    .eq('id', m.users.student.id).single(), 'replaced avatar metadata').avatar_storage_path;
  recordObject(m, newAvatarPath);
  assert.notEqual(newAvatarPath, avatarPath);
  await verifyObject(m, newAvatarPath);
  assert.ok((await service.storage.from('campus-images').info(avatarPath)).error, 'Old avatar removed');
  assert.equal((await request(student, '/api/media/avatar', 'DELETE')).status, 200, 'Avatar deletion');
  assert.equal(ok(await service.from('profiles').select('avatar_storage_path')
    .eq('id', m.users.student.id).single(), 'deleted avatar metadata').avatar_storage_path, null);
  assert.ok((await service.storage.from('campus-images').info(newAvatarPath)).error, 'Avatar object removed');

  ok(await service.from('profiles').update({ account_status: 'suspended' }).eq('id', m.users.keeperB.id), 'suspend keeper B');
  assert.equal((await request(keeperB, '/api/media/shop', 'POST',
    { shopId: shopB, kind: 'gallery', altText: 'Denied suspended' }, image)).status, 401);
  assert.ok((await keeperB.client.storage.from('campus-images').createSignedUrl(coverPath, 30)).error, 'Suspended signing denied');
  ok(await service.from('profiles').update({ account_status: 'active' }).eq('id', m.users.keeperB.id), 'restore keeper B');
  ok(await service.from('shopkeeper_assignments').update({ assignment_status: 'revoked' }).eq('id', assignB), 'revoke B');
  assert.equal((await request(keeperB, '/api/media/shop', 'POST',
    { shopId: shopB, kind: 'gallery', altText: 'Denied revoked' }, image)).status, 403);
  assert.ok((await keeperB.client.storage.from('campus-images').createSignedUrl(coverPath, 30)).error, 'Revoked signing denied');

  // Delete with an active assignment, then verify exact metadata/object removal.
  ok(await service.from('shopkeeper_assignments').update({ assignment_status: 'active' }).eq('id', assignB), 'restore B');
  const deleted = await request(keeperB, `/api/media/shop/${galleryId}`, 'DELETE');
  assert.equal(deleted.status, 200, 'Authorized gallery deletion');
  assert.equal(ok(await service.from('shop_media').select('id').eq('id', galleryId), 'deleted metadata').length, 0);
  assert.ok((await service.storage.from('campus-images').info(replacementPath)).error, 'Gallery object deleted');
  await verifyObject(m, coverPath);
  assert.equal(m.objects.length, 6, 'Exactly six temporary image paths expected');
  assert.ok((await service.from('shops').select('id,publication_status,verification_status')
    .in('id', [shopA, shopB])).data?.every(row => row.publication_status === 'draft' && row.verification_status === 'unverified'));
  m.checks.push('production Storage API: authorized upload/replacement/deletion, cross-shop isolation, avatar ownership, draft privacy, signing, direct-write denial, cover, suspension, revocation, image decoding, failed replacement');
  save(m);
  console.log(`PASS: production Storage/authenticated image tests; marker=${m.marker}; six object paths recorded`);
}

async function main() {
  let m;
  try { m = load(); }
  catch (error) { console.error(`PRECHECK FAILED (no cleanup started): ${error.message}`); process.exitCode = 1; return; }
  let failed = false;
  try { await run(m); }
  catch (error) { failed = true; console.error(`FAIL: ${error.message}`); }
  finally {
    const cleanupEnv = { ...process.env, STEP11_FIXTURE_MANIFEST: 'step11-production-storage.json' };
    const cleaned = cp.spawnSync(process.execPath, [path.join(__dirname, 'step11-production-fixtures.cjs'), 'cleanup'],
      { cwd: process.cwd(), stdio: 'inherit', env: cleanupEnv });
    if (cleaned.status !== 0) { failed = true; console.error('FAIL: fixture cleanup incomplete; inspect ignored manifest and retry exact cleanup'); }
    else {
      const verified = cp.spawnSync(process.execPath, [path.join(__dirname, 'step11-production-verify-cleanup.cjs')],
        { cwd: process.cwd(), stdio: 'inherit', env: cleanupEnv });
      if (verified.status !== 0) failed = true;
    }
  }
  if (failed) process.exitCode = 1;
}
main();
