// One-time approved fixture creation; reads the password from stdin, never argv.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEnvConfig } = require('@next/env');
const { createClient } = require('@supabase/supabase-js');

loadEnvConfig(process.cwd());
const projectRef = 'ngfnzvtzlwimpspfsjzi';
const email = 'step11-browser-da3898faa3@example.com';
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
assert.equal(new URL(url).hostname, `${projectRef}.supabase.co`, 'Production target mismatch');
assert.ok(key && (key.startsWith('sb_secret_') || key.startsWith('eyJ')), 'Missing service credential');
const admin = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const intentPath = path.join(process.cwd(), 'supabase', '.temp', 'step11-browser-user-intent-retry.json');
function save(intent) {
  fs.mkdirSync(path.dirname(intentPath), { recursive: true });
  fs.writeFileSync(intentPath, JSON.stringify(intent, null, 2) + '\n', { mode: 0o600 });
}
async function findExisting() {
  for (let page = 1; page <= 100; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw new Error(`Auth lookup failed: ${error.code || error.status || 'unknown'}`);
    const user = data.users.find(item => item.email?.toLowerCase() === email);
    if (user) return user;
    if (!data.nextPage) break;
  }
  return null;
}
async function main() {
  assert.ok(!fs.existsSync(intentPath), 'Existing browser fixture intent; inspect it before retrying');
  assert.ok(!fs.existsSync(path.join(process.cwd(), 'supabase', '.temp', 'step11-production-fixtures-retry.json')),
    'Existing production fixture manifest; refusing another account');
  assert.ok(!await findExisting(), 'Exact test user already exists; refusing to overwrite');
  const password = (await new Promise((resolve, reject) => {
    let value = '';
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', chunk => { value += chunk; if (value.length > 256) reject(new Error('Password input too long')); });
    process.stdin.on('end', () => resolve(value.replace(/\r?\n$/, '')));
    process.stdin.on('error', reject);
  }));
  assert.ok(password.length >= 12 && password.length <= 128, 'Use a 12–128 character temporary password');
  const intent = { project_ref: projectRef, email, marker: 'Step 11 Test',
    prepared_at: new Date().toISOString(), status: 'creating' };
  save(intent);
  const { data, error } = await admin.auth.admin.createUser({ email, password,
    email_confirm: true, user_metadata: { full_name: 'Step 11 Test' } });
  if (error || !data.user?.id) throw new Error(`Fixture creation failed: ${error?.code || error?.status || 'unknown'}`);
  intent.user_id = data.user.id;
  intent.status = 'created';
  save(intent);
  console.log('Temporary test-only account created and confirmed. Password was not displayed or stored.');
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
