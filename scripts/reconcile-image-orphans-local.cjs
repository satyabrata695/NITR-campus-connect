// Local-only, exact-path orphan recovery. No production target or wildcard delete.
const assert = require('node:assert/strict');
const cp = require('node:child_process');
const { createClient } = require('@supabase/supabase-js');

const pathArg = process.argv.find(arg => arg.startsWith('--path='))?.slice(7);
const execute = process.argv.includes('--execute');
const scan = process.argv.includes('--scan');
const imagePath = /^(?:shops\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/(?:cover|gallery|menus|items\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})|users\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\/avatar)\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}\.webp$/;

async function main() {
  if ((scan && pathArg) || (!scan && !pathArg) || (execute && !pathArg)) throw new Error('Use --scan or --path=<exact path> [--execute].');
  if (pathArg && !imagePath.test(pathArg)) throw new Error('Invalid or noncanonical image path.');
  const stack = JSON.parse(cp.execSync('npx supabase status --output json', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }));
  const url = new URL(stack.API_URL);
  assert.equal(url.hostname, '127.0.0.1');
  assert.equal(url.port, '54321');
  const service = createClient(stack.API_URL, stack.SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });

  async function referenced(path) {
    const [media, profile] = await Promise.all([
      service.from('shop_media').select('id', { count: 'exact', head: true }).eq('storage_bucket', 'campus-images').eq('storage_path', path),
      service.from('profiles').select('id', { count: 'exact', head: true }).eq('avatar_storage_path', path),
    ]);
    if (media.error || profile.error) throw new Error('Reference check failed; refusing deletion.');
    return (media.count ?? 0) + (profile.count ?? 0) > 0;
  }

  if (scan) {
    const orphans = [];
    async function visit(prefix) {
      for (let offset = 0; ; offset += 100) {
        const { data, error } = await service.storage.from('campus-images').list(prefix, { limit: 100, offset });
        if (error) throw new Error(`Listing failed at ${prefix}.`);
        for (const entry of data ?? []) {
          const full = `${prefix}/${entry.name}`;
          if (entry.id === null) await visit(full);
          else if (imagePath.test(full) && !await referenced(full)) orphans.push(full);
        }
        if (!data || data.length < 100) break;
      }
    }
    await visit('shops');
    await visit('users');
    console.log(JSON.stringify({ orphanCount: orphans.length, paths: orphans }));
    return;
  }
  if (await referenced(pathArg)) throw new Error('Object is still referenced; refusing deletion.');
  const { error: infoError } = await service.storage.from('campus-images').info(pathArg);
  if (infoError) { console.log('Object already absent.'); return; }
  if (!execute) { console.log(`DRY RUN: unreferenced exact object ${pathArg}`); return; }
  const { error } = await service.storage.from('campus-images').remove([pathArg]);
  if (error) throw new Error(`Exact-path removal failed: ${error.message}`);
  const { error: remains } = await service.storage.from('campus-images').info(pathArg);
  if (!remains) throw new Error('Removal returned success but object is still present.');
  console.log(`Removed unreferenced exact object ${pathArg}`);
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
