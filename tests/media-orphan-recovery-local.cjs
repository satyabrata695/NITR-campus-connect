const assert = require('node:assert/strict');
const cp = require('node:child_process');
const sharp = require('sharp');
const { createClient } = require('@supabase/supabase-js');

async function main() {
  const stack = JSON.parse(cp.execSync('npx supabase status --output json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  const url = new URL(stack.API_URL);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.port, '54321');
  const service = createClient(stack.API_URL, stack.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const path = `shops/${crypto.randomUUID()}/gallery/${crypto.randomUUID()}.webp`;
  const bytes = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#fff' } }).webp().toBuffer();
  try {
    const { error } = await service.storage.from('campus-images').upload(path, bytes, { contentType: 'image/webp' });
    if (error) throw error;
    const scanned = JSON.parse(cp.execFileSync(process.execPath, ['scripts/reconcile-image-orphans-local.cjs', '--scan'], { encoding: 'utf8' }));
    assert.ok(scanned.paths.includes(path), 'scan discovers orphan');
    const dry = cp.execFileSync(process.execPath, ['scripts/reconcile-image-orphans-local.cjs', `--path=${path}`], { encoding: 'utf8' });
    assert.match(dry, /DRY RUN/);
    const { error: stillThere } = await service.storage.from('campus-images').info(path);
    assert.equal(stillThere, null);
    const removed = cp.execFileSync(process.execPath, ['scripts/reconcile-image-orphans-local.cjs', `--path=${path}`, '--execute'], { encoding: 'utf8' });
    assert.match(removed, /Removed unreferenced exact object/);
    const { error: absent } = await service.storage.from('campus-images').info(path);
    assert.ok(absent);
    console.log('PASS: dry-run preserves object; exact unreferenced local object removed');
  } finally {
    await service.storage.from('campus-images').remove([path]);
  }
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
