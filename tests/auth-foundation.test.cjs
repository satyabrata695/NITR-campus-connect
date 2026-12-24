const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

function load(relative, mocks = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', relative), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText;
  const mod = { exports: {} };
  new Function('require', 'module', 'exports', code)(id => Object.hasOwn(mocks, id) ? mocks[id] : require(id), mod, mod.exports);
  return mod.exports;
}
const validation = load('src/features/auth/lib/validation.ts');
function actions(auth, ready = 'true', cookieValues = {}) {
  const cookieStore = { get: name => cookieValues[name] ? { value: cookieValues[name] } : undefined, set: (name,value) => { cookieValues[name]=value; }, delete: name => { delete cookieValues[name]; } };
  return load('src/features/auth/actions.ts', {
    'next/cache': { revalidatePath() {} },
    'next/headers': { cookies: async () => cookieStore },
    '@/lib/supabase/server': { createSupabaseServerClient: async () => ({ auth }) },
    '@/lib/env': { getSupabasePublicConfigStatus: () => ({ isReady: true }) },
    '@/lib/env.server': { serverEnv: { AUTH_PROFILE_PROVISIONING_READY: ready } },
    './lib/server': { appOrigin: () => 'https://campus.example' },
    './lib/validation': validation,
  });
}
function form(values) { const data = new FormData(); for (const [k,v] of Object.entries(values)) data.set(k,v); return data; }
test('redirects reject external, encoded and backslash destinations', () => {
  for (const value of ['https://evil.example','//evil.example','/\\evil.example','/%2f%2fevil.example','/\nevil','javascript:alert(1)','/auth/callback','/login',null]) assert.equal(validation.safeAuthDestination(value),'/account');
  assert.equal(validation.safeAuthDestination('/shops?q=tea'),'/shops?q=tea');
});
test('recovered PKCE session permits update and consumes markers', async () => {
  const markers={nitr_recovery_session:'1',nitr_recovery_requested:'1'};
  const calls=[];
  const result=await actions({getUser:async()=>({data:{user:{id:'test'}},error:null}),updateUser:async()=>{calls.push('update');return {error:null};},signOut:async value=>{calls.push(value.scope);return {error:null};}},'true',markers).submitAuth('reset',form({password:'long-test-password',confirmPassword:'long-test-password'}));
  assert.deepEqual(calls,['update','global']); assert.equal(result.destination,'/login?notice=password_updated');
  assert.equal(markers.nitr_recovery_session,undefined);
});
test('registration normalizes names/email and rejects empty names and mismatches', () => {
  const valid = { fullName:'  Campus User ', email:' USER@EXAMPLE.COM ', password:'long-test-password',confirmPassword:'long-test-password' };
  assert.equal(validation.registrationSchema.parse(valid).fullName,'Campus User');
  assert.equal(validation.registrationSchema.parse(valid).email,'user@example.com');
  for (const change of [{fullName:' '},{email:'invalid'},{password:'short'},{confirmPassword:'different'}]) assert.equal(validation.registrationSchema.safeParse({...valid,...change}).success,false);
});
test('registration is blocked until provisioning is enabled', async () => {
  let called=false;
  const result=await actions({signUp:async()=>{called=true;}},'false').submitAuth('register',form({}));
  assert.ok(result.error); assert.equal(called,false);
});
test('registration only sends full_name metadata, never submitted privileges', async () => {
  let sent;
  const result=await actions({signUp:async value=>{sent=value; return {error:null};}}).submitAuth('register',form({fullName:' Test ',email:'USER@example.com',password:'long-test-password',confirmPassword:'long-test-password',role:'admin',account_status:'active'}));
  assert.deepEqual(sent.options.data,{full_name:'Test'});
  assert.equal(sent.options.emailRedirectTo,'https://campus.example/auth/confirm');
  assert.equal(result.destination,'/verify-email');
});
test('duplicate registration returns the same verification destination', async () => {
  const result=await actions({signUp:async()=>({error:{code:'user_already_exists'}})}).submitAuth('register',form({fullName:'Test',email:'user@example.com',password:'long-test-password',confirmPassword:'long-test-password'}));
  assert.equal(result.destination,'/verify-email');
});
test('login redirects are sanitized after successful authentication', async () => {
  const result=await actions({signInWithPassword:async()=>({error:null})}).submitAuth('login',form({email:'user@example.com',password:'test',next:'//evil.example'}));
  assert.equal(result.destination,'/account');
});
test('provider errors are not exposed and unverified users get resend guidance', async () => {
  const result=await actions({signInWithPassword:async()=>({error:{code:'email_not_confirmed',message:'secret internal detail'}})}).submitAuth('login',form({email:'user@example.com',password:'test'}));
  assert.equal(result.resend,true); assert.ok(!result.error.includes('secret'));
});
test('recovery request does not disclose whether address exists', async () => {
  const existing=await actions({resetPasswordForEmail:async()=>({error:null})}).submitAuth('forgot',form({email:'user@example.com'}));
  const absent=await actions({resetPasswordForEmail:async()=>({error:{status:400}})}).submitAuth('forgot',form({email:'user@example.com'}));
  assert.equal(existing.message,absent.message);
});
test('password reset cannot use an ordinary session without a recovery token', async () => {
  let called=false;
  const result=await actions({updateUser:async()=>{called=true;}}).submitAuth('reset',form({password:'long-test-password',confirmPassword:'long-test-password'}));
  assert.ok(result.error); assert.equal(called,false);
});
test('expired recovery token cannot update password', async () => {
  let called=false;
  const result=await actions({verifyOtp:async()=>({error:{code:'otp_expired'},data:{}}),updateUser:async()=>{called=true;}}).submitAuth('reset',form({token_hash:'a'.repeat(64),password:'long-test-password',confirmPassword:'long-test-password'}));
  assert.ok(result.error); assert.equal(called,false);
});
test('recovery verifies Supabase token before password update and global signout', async () => {
  const calls=[];
  const result=await actions({verifyOtp:async value=>{calls.push(value.type);return {error:null,data:{user:{id:'test'},session:{}}};},updateUser:async()=>{calls.push('update');return {error:null};},signOut:async value=>{calls.push(value.scope);return {error:null};}}).submitAuth('reset',form({token_hash:'a'.repeat(64),password:'long-test-password',confirmPassword:'long-test-password'}));
  assert.deepEqual(calls,['recovery','update','global']);assert.equal(result.destination,'/login?notice=password_updated');
});
test('logout uses local scope and reports failure', async () => {
  let scope;
  const result=await actions({signOut:async value=>{scope=value.scope;return {error:{}};}}).logout();
  assert.equal(scope,'local');assert.ok(result.error);assert.equal(result.destination,undefined);
});
test('network failures return generic errors', async () => {
  const result=await actions({signInWithPassword:async()=>{throw new Error('private endpoint');}}).submitAuth('login',form({email:'user@example.com',password:'test'}));
  assert.ok(result.error);assert.ok(!result.error.includes('private'));
});
test('resend uses signup type and configured origin', async () => {
  let value;
  await actions({resend:async data=>{value=data;return {error:null};}}).submitAuth('verify',form({email:'USER@example.com'}));
  assert.equal(value.type,'signup');assert.equal(value.email,'user@example.com');assert.equal(value.options.emailRedirectTo,'https://campus.example/auth/confirm');
});
