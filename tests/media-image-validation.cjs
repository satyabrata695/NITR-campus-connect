const assert = require('node:assert/strict');
const sharp = require('sharp');

async function main() {
  const { validateAndOptimizeImage } = await import('../src/features/media/lib/image.ts');
  const { shopImagePath, avatarImagePath } = await import('../src/features/media/lib/paths.ts');
  const source = await sharp({ create: { width: 1600, height: 1200, channels: 3, background: '#1b4332' } }).png().toBuffer();
  const optimized = await validateAndOptimizeImage(new File([source], 'campus.png', { type: 'image/png' }), 'avatar');
  const info = await sharp(optimized).metadata();
  assert.equal(info.format, 'webp');
  assert.ok(info.width <= 512 && info.height <= 512);
  assert.equal(info.exif, undefined);
  await assert.rejects(validateAndOptimizeImage(new File([source], 'campus.jpg', { type: 'image/png' }), 'avatar'));
  await assert.rejects(validateAndOptimizeImage(new File([source], 'campus.png', { type: 'image/jpeg' }), 'avatar'));
  await assert.rejects(validateAndOptimizeImage(new File([Buffer.from('<svg/>')], 'image.svg', { type: 'image/svg+xml' }), 'avatar'));
  await assert.rejects(validateAndOptimizeImage(new File([Buffer.alloc(2 * 1024 * 1024 + 1)], 'huge.png', { type: 'image/png' }), 'avatar'));
  const shop = crypto.randomUUID();
  const item = crypto.randomUUID();
  assert.match(shopImagePath(shop, 'item', item), new RegExp(`^shops/${shop}/items/${item}/[0-9a-f-]+\\.webp$`));
  assert.match(avatarImagePath(shop), new RegExp(`^users/${shop}/avatar/[0-9a-f-]+\\.webp$`));
  assert.throws(() => shopImagePath('../escape', 'gallery'));
  assert.throws(() => shopImagePath(shop, 'item', '../escape'));
  console.log('PASS: image content/size checks, WebP normalization, path generation');
}
main().catch(error => { console.error(`FAIL: ${error.message}`); process.exitCode = 1; });
