import assert from 'node:assert/strict';
import { suggestTags, knownTagForHost, keywordTagsForText } from '../zangke/lib/tags.js';
import { normalizeUrl, rootDomain, cleanTags, clampText, domainInitial, tagKey, extractImageUrl } from '../zangke/lib/util.js';
import * as zc from '../zangke/lib/crypto.js';

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    console.error(`  ✗ ${name}`);
    console.error(e);
    process.exitCode = 1;
  }
}
async function testAsync(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (e) {
    console.error(`  ✗ ${name}`);
    console.error(e);
    process.exitCode = 1;
  }
}

console.log('\n[自动标签]');
test('bilibili 所有域名统一归到 bilibili 标签（且排第一）', () => {
  for (const url of ['https://www.bilibili.com/video/BV1xx411c7mD', 'https://space.bilibili.com/123', 'https://b23.tv/abc', 'https://m.bilibili.com/video/1', 'https://www.bilibili.tv/en/play/1']) {
    const tags = suggestTags({ url, title: 'AI 教程：从零入门', description: '大模型实战' });
    assert.equal(tags[0], 'bilibili', `${url} -> ${tags.join(',')}`);
    assert.ok(tags.includes('AI'), `AI tag missing: ${tags.join(',')}`);
    assert.ok(tags.includes('教程'), `教程 tag missing: ${tags.join(',')}`);
    assert.ok(tags.length <= 3);
  }
});
test('常见站点域名映射', () => {
  assert.equal(knownTagForHost('github.com'), 'GitHub');
  assert.equal(knownTagForHost('gist.github.com'), 'GitHub');
  assert.equal(knownTagForHost('www.zhihu.com'), '知乎');
  assert.equal(knownTagForHost('mp.weixin.qq.com'), '微信公众号');
  assert.equal(knownTagForHost('docs.google.com'), 'Google 文档');
  assert.equal(knownTagForHost('www.google.com'), 'Google');
  assert.equal(knownTagForHost('example.com'), '');
});
test('未知站点：标题关键词优先，域名/站点名补充', () => {
  const tags = suggestTags({ url: 'https://example.com/a', title: 'AI 教程：从零入门', description: '' });
  assert.deepEqual(tags, ['AI', 'example.com', '教程']);
  const tags2 = suggestTags({ url: 'https://example.com/a', title: '一篇随笔', description: '', siteName: 'Example Site' });
  assert.deepEqual(tags2, ['Example Site']);
  const tags3 = suggestTags({ url: 'https://example.com/a', title: '一篇随笔', description: '' });
  assert.deepEqual(tags3, ['example.com']);
});
test('关键词规则', () => {
  assert.deepEqual(keywordTagsForText('从零手把手教程').slice(0, 2), ['教程']);
  assert.ok(keywordTagsForText('ChatGPT 与 Claude 对比评测').includes('AI'));
  assert.ok(keywordTagsForText('React 19 前端开发指南').includes('编程'));
});
test('bilibili 域名 + 无关键词时仅 bilibili 标签', () => {
  assert.deepEqual(suggestTags({ url: 'https://www.bilibili.com/video/BV1', title: '随便看看', description: '' }), ['bilibili']);
});

console.log('\n[工具函数]');
test('normalizeUrl 去除跟踪参数并保留有效参数', () => {
  const out = normalizeUrl('https://www.Bilibili.com/video/BV1xx/?spm_id_from=333.999&vd_source=abc&p=2&utm_source=x#reply');
  assert.equal(out, 'https://www.bilibili.com/video/BV1xx?p=2#reply');
  assert.equal(normalizeUrl('https://Example.com/'), 'https://example.com');
  assert.equal(normalizeUrl('https://example.com/?utm_medium=a&fbclid=b'), 'https://example.com');
});
test('rootDomain 处理多段后缀', () => {
  assert.equal(rootDomain('www.example.com'), 'example.com');
  assert.equal(rootDomain('a.b.example.com.cn'), 'example.com.cn');
  assert.equal(rootDomain('news.ycombinator.com'), 'ycombinator.com');
});
test('cleanTags 去重/裁剪', () => {
  assert.deepEqual(cleanTags(['AI', 'ai', ' 教程 ', '#bilibili', '', 'x'.repeat(40)], 4, 10), ['AI', '教程', 'bilibili', 'xxxxxxxxxx']);
});
test('clampText / domainInitial', () => {
  assert.equal(clampText('  a   b\n c  ', 10), 'a b c');
  assert.equal(domainInitial('www.bilibili.com'), 'B');
  assert.equal(domainInitial('藏客.cn'), '藏');
});
test('tagKey 去空白 + 小写（唯一性与使用计数共用）', () => {
  assert.equal(tagKey('  Avengers '), 'avengers');
  assert.equal(tagKey('复仇者联盟'), '复仇者联盟');
  assert.equal(tagKey('AVENGERS'), 'avengers');
  assert.equal(tagKey(null), '');
  assert.equal(tagKey(undefined), '');
  assert.equal(tagKey('  '), '');
  // 大小写/空白不同的同一标签必须得到相同 key
  assert.equal(tagKey(' Avengers联盟 '), tagKey('avengers联盟'));
});
test('extractImageUrl 从粘贴文本提取图片地址', () => {
  // 纯地址
  assert.equal(extractImageUrl('https://example.com/a.png'), 'https://example.com/a.png');
  // 前后混入文字
  assert.equal(extractImageUrl('看图 https://example.com/a.png 就是这张'), 'https://example.com/a.png');
  // 句读尾巴（中英文）
  assert.equal(extractImageUrl('https://example.com/a.png。'), 'https://example.com/a.png');
  assert.equal(extractImageUrl('https://example.com/a.png.'), 'https://example.com/a.png');
  assert.equal(extractImageUrl('https://example.com/a.png，'), 'https://example.com/a.png');
  // markdown / wiki 包装
  assert.equal(extractImageUrl('![alt](https://example.com/a.png)'), 'https://example.com/a.png');
  assert.equal(extractImageUrl('[link](https://example.com/a.png) '), 'https://example.com/a.png');
  // http 也可以
  assert.equal(extractImageUrl('http://example.com/a.jpg'), 'http://example.com/a.jpg');
  // 无地址 / 非图片协议
  assert.equal(extractImageUrl('没有链接'), '');
  assert.equal(extractImageUrl('ftp://example.com/a.png'), '');
  assert.equal(extractImageUrl(''), '');
  assert.equal(extractImageUrl(null), '');
  // 地址本身含括号时不误删
  assert.equal(extractImageUrl('https://example.com/a_(1).png'), 'https://example.com/a_(1).png');
});

console.log('\n[高级加密]');
await testAsync('PBKDF2 + AES-256-GCM 加解密、错误密码与篡改检测', async () => {
  const password = 'Str0ng!Passw0rd#2026';
  const { key, master } = await zc.createMaster(password);
  assert.equal(master.iterations, 600000);
  assert.ok(master.salt && master.verifier.iv && master.verifier.ct);

  const payload = { url: 'https://www.bilibili.com/video/BV1', title: '机密收藏', tags: ['bilibili', 'AI'], thumb: 'data:image/webp;base64,AAAA' };
  const cipher = await zc.encryptJSON(payload, key);
  assert.notEqual(cipher.ct, JSON.stringify(payload));
  const dec = await zc.decryptJSON(cipher, key);
  assert.deepEqual(dec, payload);

  // 随机 IV：同一明文两次加密密文不同
  const cipher2 = await zc.encryptJSON(payload, key);
  assert.notEqual(cipher.iv, cipher2.iv);
  assert.notEqual(cipher.ct, cipher2.ct);

  // 错误密码无法通过 verifier
  const wrong = await zc.unlockMaster('wrong-password', master);
  assert.equal(wrong, null);
  const okKey = await zc.unlockMaster(password, master);
  assert.ok(okKey);
  assert.equal(await zc.verifyKey(okKey, master.verifier), true);

  // 密文被篡改后解密必须失败
  const tampered = { ...cipher, ct: cipher.ct.slice(0, -4) + (cipher.ct.endsWith('AAAA') ? 'BBBB' : 'AAAA') };
  await assert.rejects(() => zc.decryptJSON(tampered, key));

  // 会话密钥导出/恢复
  const exported = await zc.exportKeyB64(key);
  const imported = await zc.importKeyB64(exported);
  const dec2 = await zc.decryptJSON(cipher, imported);
  assert.deepEqual(dec2, payload);

  // 错误密钥无法解密
  const { key: otherKey } = await zc.createMaster('Another!Passw0rd');
  await assert.rejects(() => zc.decryptJSON(cipher, otherKey));
});
test('密码强度评估', () => {
  assert.equal(zc.passwordStrength('123').checks.length, false);
  assert.equal(zc.passwordStrength('Str0ng!Passw0rd').score, 4);
  assert.ok(zc.passwordStrength('abcdefgh').score <= 2);
});

console.log(`\n共通过 ${passed} 组测试${process.exitCode ? '（有失败）' : ''}\n`);
