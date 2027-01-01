import assert from 'node:assert/strict';
import { suggestTags, knownTagForHost, keywordTagsForText } from '../zangke/lib/tags.js';
import { normalizeUrl, rootDomain, cleanTags, clampText, domainInitial, tagKey, extractImageUrl, groupParentId, flattenGroupTree, groupDescendantIds, groupOptionLabel, compareManualItems, bookmarkFolderTree } from '../zangke/lib/util.js';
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

console.log('\n[分组层级]');
test('flattenGroupTree 按 parentId 展开为前序树并标注深度', () => {
  const groups = [
    { id: 'default', name: '默认分组', parentId: null, order: 0 },
    { id: 'a', name: '工具', order: 1 },
    { id: 'a1', name: 'AI 工具', parentId: 'a', order: 2 },
    { id: 'a1x', name: '视频生成', parentId: 'a1', order: 1 },
    { id: 'b', name: '工作', parentId: null, order: 2 }
  ];
  const flat = flattenGroupTree(groups);
  assert.deepEqual(flat.map((n) => [n.group.id, n.depth]), [
    ['default', 0], ['a', 0], ['a1', 1], ['a1x', 2], ['b', 0]
  ]);
  assert.equal(flat.find((n) => n.group.id === 'a').hasChildren, true);
  assert.equal(flat.find((n) => n.group.id === 'b').hasChildren, false);
});

test('上级不存在 / 指向自己 / 成环时安全回退为顶层', () => {
  const groups = [
    { id: 'orphan', name: '孤儿', parentId: 'missing', order: 1 },
    { id: 'self', name: '自指', parentId: 'self', order: 2 },
    { id: 'x', name: 'X', parentId: 'y', order: 3 },
    { id: 'y', name: 'Y', parentId: 'x', order: 4 }
  ];
  const flat = flattenGroupTree(groups);
  assert.equal(flat.length, 4, '成环分组不能丢失或重复');
  assert.equal(new Set(flat.map((n) => n.group.id)).size, 4);
  assert.equal(flat.filter((n) => n.depth === 0).length, 3, '孤儿 / 自指 / 环上被断开的分组都应回到顶层');
  assert.equal(groupParentId({ parentId: '' }), null);
  assert.equal(groupParentId({ parentId: 'a' }), 'a');
});

test('groupDescendantIds 返回所有后代且不含自身', () => {
  const groups = [
    { id: 'a', parentId: null, order: 1 },
    { id: 'b', parentId: 'a', order: 2 },
    { id: 'c', parentId: 'b', order: 3 },
    { id: 'd', parentId: null, order: 4 }
  ];
  assert.deepEqual([...groupDescendantIds(groups, 'a')].sort(), ['b', 'c']);
  assert.equal(groupDescendantIds(groups, 'd').size, 0);
});

test('groupOptionLabel 按层级缩进', () => {
  assert.equal(groupOptionLabel({ name: '工具' }, 0), '工具');
  assert.equal(groupOptionLabel({ name: 'AI' }, 2), '　　AI');
});

console.log('\n[条目手动排序]');
test('compareManualItems：无 order 的条目按创建时间倒序（旧行为不变）', () => {
  const items = [
    { id: 'a', createdAt: 100 },
    { id: 'b', createdAt: 300 },
    { id: 'c', createdAt: 200 }
  ];
  items.sort(compareManualItems);
  assert.deepEqual(items.map((x) => x.id), ['b', 'c', 'a']);
});

test('compareManualItems：带 order 的条目按 order 升序，同 order 按时间倒序', () => {
  const items = [
    { id: 'x', order: 2, createdAt: 100 },
    { id: 'y', order: 0, createdAt: 100 },
    { id: 'z', order: 1, createdAt: 500 },
    { id: 'w', order: 1, createdAt: 800 }
  ];
  items.sort(compareManualItems);
  assert.deepEqual(items.map((x) => x.id), ['y', 'w', 'z', 'x']);
});

test('compareManualItems：未设 order 的条目（新收藏 / 刚移入）排在最前，按时间倒序', () => {
  const items = [
    { id: 'o1', order: 0, createdAt: 100 },
    { id: 'o2', order: 1, createdAt: 200 },
    { id: 'new1', createdAt: 50 },
    { id: 'new2', createdAt: 150 }
  ];
  items.sort(compareManualItems);
  assert.deepEqual(items.map((x) => x.id), ['new2', 'new1', 'o1', 'o2']);
  // 非法 order 视为没有 order
  const weird = [{ id: 'a', order: NaN, createdAt: 10 }, { id: 'b', order: Infinity, createdAt: 20 }, { id: 'c', order: 0, createdAt: 5 }];
  weird.sort(compareManualItems);
  assert.deepEqual(weird.map((x) => x.id), ['b', 'a', 'c']);
});

console.log('\n[书签文件夹树（导入保留分组层级）]');
test('bookmarkFolderTree：保留多层文件夹的父子结构，顶层书签栏 / 其他收藏夹透明', () => {
  const tree = [{
    id: '0', title: '', children: [
      { id: '1', title: '书签栏', children: [
        { id: '10', title: '编程', children: [
          { id: '11', title: '前端', children: [
            { id: '12', title: 'React 文档', url: 'https://react.dev/' }
          ] },
          { id: '13', title: 'GitHub', url: 'https://github.com/' }
        ] },
        { id: '14', title: '工具', children: [
          { id: '15', title: '未分类书签', url: 'https://tool.example.com/' }
        ] }
      ] },
      { id: '2', title: '其他收藏夹', children: [
        { id: '20', title: '随手一藏', url: 'https://example.com/loose' },
        { id: '21', title: 'javascript:void(0)', url: 'javascript:void(0)' }
      ] },
      { id: '3', title: '移动设备书签', children: [
        { id: '30', title: '手机', children: [{ id: '31', title: '移动端页面', url: 'https://m.example.com/' }] }
      ] }
    ]
  }];
  const root = bookmarkFolderTree(tree);
  assert.deepEqual(root.items.map((i) => i.url), ['https://example.com/loose'], '顶层透明层的书签应归入根节点（默认分组），且只保留 http(s)');
  assert.deepEqual(root.children.map((c) => c.name), ['编程', '工具', '手机'], '顶层文件夹应按书签树立为多个一级分组');
  const code = root.children.find((c) => c.name === '编程');
  assert.deepEqual(code.items.map((i) => i.url), ['https://github.com/'], '文件夹自身的书签挂在本级节点');
  assert.deepEqual(code.children.map((c) => c.name), ['前端'], '子文件夹应作为下级节点保留');
  const fe = code.children[0];
  assert.deepEqual(fe.items.map((i) => i.url), ['https://react.dev/'], '二级子文件夹里的书签应挂在二级节点下');
  assert.equal(fe.children.length, 0);
});

test('bookmarkFolderTree：「其他收藏夹」下的「上上签」同步文件夹透明，可还原导出的分组层级', () => {
  const tree = [{
    id: '0', title: '', children: [
      { id: '2', title: '其他收藏夹', children: [
        { id: '50', title: '上上签', children: [
          { id: '51', title: '工作', children: [
            { id: '52', title: '项目A', children: [
              { id: '53', title: '需求文档', url: 'https://doc.example.com/a' }
            ] },
            { id: '54', title: '日常', url: 'https://daily.example.com/' }
          ] },
          { id: '55', title: 'root-level', url: 'https://root.example.com/' }
        ] }
      ] }
    ]
  }];
  const root = bookmarkFolderTree(tree);
  assert.deepEqual(root.items.map((i) => i.url), ['https://root.example.com/'], '同步文件夹根下的书签回到根节点（默认分组）');
  assert.deepEqual(root.children.map((c) => c.name), ['工作'], '「上上签」文件夹本身不成为一个分组');
  const work = root.children[0];
  assert.deepEqual(work.children.map((c) => c.name), ['项目A'], '「工作」下的子文件夹仍是它的下级');
  assert.deepEqual(work.children[0].items.map((i) => i.url), ['https://doc.example.com/a']);
  assert.deepEqual(work.items.map((i) => i.url), ['https://daily.example.com/']);
});

test('bookmarkFolderTree：同一父级下同名文件夹合并；同名文件夹分处不同父级互不影响；书签栏下名为「上上签」的普通文件夹不被吞掉', () => {
  const tree = [{
    id: '0', title: '', children: [
      { id: '1', title: '书签栏', children: [
        { id: '60', title: '上上签', children: [
          { id: '61', title: '普通网址', url: 'https://a.example.com/' }
        ] },
        { id: '62', title: '资料', children: [
          { id: '63', title: '子项', children: [{ id: '631', title: 'B', url: 'https://b.example.com/' }] }
        ] },
        { id: '64', title: '资料', children: [
          { id: '65', title: '子项2', children: [{ id: '651', title: 'C', url: 'https://c.example.com/' }] }
        ] },
        { id: '66', title: '归档', children: [
          { id: '67', title: '资料', children: [
            { id: '68', title: '归档里的资料', url: 'https://d.example.com/' }
          ] }
        ] }
      ] }
    ]
  }];
  const root = bookmarkFolderTree(tree);
  assert.deepEqual(root.children.map((c) => c.name), ['上上签', '资料', '归档']);
  const top = root.children.find((c) => c.name === '资料');
  assert.equal(top.items.length, 0);
  assert.deepEqual(top.children.map((c) => c.name), ['子项', '子项2'], '同级同名「资料」文件夹合并，子文件夹保留（同名不同名不丢）');
  const arch = root.children.find((c) => c.name === '归档');
  assert.deepEqual(arch.children.map((c) => c.name), ['资料'], '不同父级下的同名文件夹各自保留');
  assert.deepEqual(arch.children[0].items.map((i) => i.url), ['https://d.example.com/']);
  assert.deepEqual(root.children.find((c) => c.name === '上上签').items.map((i) => i.url), ['https://a.example.com/']);
});

console.log(`\n共通过 ${passed} 组测试${process.exitCode ? '（有失败）' : ''}\n`);
