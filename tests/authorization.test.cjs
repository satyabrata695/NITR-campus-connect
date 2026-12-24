const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const source = fs.readFileSync('src/features/authorization/permissions.ts', 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
const mod = { exports: {} };
new Function('require', 'module', 'exports', code)(require, mod, mod.exports);
const { hasPermission, canManageShop } = mod.exports;
const shop='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const other='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const context = (role, status='active', assignments=[]) => ({user_id:'cccccccc-cccc-4ccc-8ccc-cccccccccccc',role,account_status:status,assignments});
test('public and nonactive accounts cannot perform protected operations',()=>{
  assert.equal(hasPermission(null,'account:read-own'),false);
  for (const status of ['suspended','disabled']) assert.equal(hasPermission(context('admin',status),'admin:access'),false);
});
test('students and contributors have no management permissions',()=>{
  for (const role of ['student','contributor']) {assert.equal(hasPermission(context(role),'account:read-own'),true); assert.equal(hasPermission(context(role),'admin:access'),false); assert.equal(canManageShop(context(role),shop),false);}
});
test('shopkeeper requires matching active assignment and nonarchived shop',()=>{
  const assigned=context('shopkeeper','active',[{shop_id:shop,assignment_role:'editor',publication_status:'published'}]);
  assert.equal(canManageShop(assigned,shop),true);
  assert.equal(canManageShop(assigned,other),false);
  assert.equal(canManageShop(context('shopkeeper'),shop),false);
  assert.equal(canManageShop(context('shopkeeper','suspended',assigned.assignments),shop),false);
  assert.equal(canManageShop(context('shopkeeper','active',[{...assigned.assignments[0],publication_status:'archived'}]),shop),false);
  assert.equal(canManageShop(assigned,'not-a-uuid'),false);
});
test('admin global access requires active status',()=>{
  assert.equal(hasPermission(context('admin'),'admin:access'),true);
  assert.equal(canManageShop(context('admin'),shop),true);
  assert.equal(canManageShop(context('admin','disabled'),shop),false);
});
