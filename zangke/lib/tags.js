// 上上签 · 自动标签：按网址域名 + 标题/描述关键词建立分类标签
import { hostnameOf, rootDomain, cleanTags, clampText } from './util.js';
import { MAX_AUTO_TAGS } from './constants.js';

/**
 * 已知站点 → 固定标签。域名按后缀匹配（bilibili.com 覆盖 www./space./live. 等子域）。
 * bilibili 的所有相关域名统一归到 `bilibili` 标签。
 */
export const KNOWN_SITES = [
  { tag: 'bilibili', domains: ['bilibili.com', 'b23.tv', 'bilibili.tv', 'bili2233.cn'] },
  { tag: 'YouTube', domains: ['youtube.com', 'youtu.be', 'youtubekids.com'] },
  { tag: 'GitHub', domains: ['github.com', 'github.io', 'gist.github.com', 'raw.githubusercontent.com'] },
  { tag: '知乎', domains: ['zhihu.com'] },
  { tag: '微信公众号', domains: ['mp.weixin.qq.com', 'weixin.qq.com'] },
  { tag: '小红书', domains: ['xiaohongshu.com', 'xhslink.com'] },
  { tag: '抖音', domains: ['douyin.com', 'iesdouyin.com'] },
  { tag: '微博', domains: ['weibo.com', 'weibo.cn'] },
  { tag: '豆瓣', domains: ['douban.com'] },
  { tag: 'V2EX', domains: ['v2ex.com'] },
  { tag: '掘金', domains: ['juejin.cn'] },
  { tag: 'CSDN', domains: ['csdn.net'] },
  { tag: '少数派', domains: ['sspai.com'] },
  { tag: '博客园', domains: ['cnblogs.com'] },
  { tag: 'SegmentFault', domains: ['segmentfault.com'] },
  { tag: 'Stack Overflow', domains: ['stackoverflow.com'] },
  { tag: 'MDN', domains: ['developer.mozilla.org'] },
  { tag: 'npm', domains: ['npmjs.com'] },
  { tag: 'arXiv', domains: ['arxiv.org'] },
  { tag: '知网', domains: ['cnki.net'] },
  { tag: 'Google 学术', domains: ['scholar.google.com'] },
  { tag: 'Google 文档', domains: ['docs.google.com', 'sheets.google.com', 'slides.google.com', 'drive.google.com'] },
  { tag: 'Google', domains: ['google.com', 'google.cn', 'google.com.hk'] },
  { tag: '百度网盘', domains: ['pan.baidu.com', 'yun.baidu.com'] },
  { tag: '百度', domains: ['baidu.com'] },
  { tag: '腾讯文档', domains: ['docs.qq.com'] },
  { tag: '腾讯视频', domains: ['v.qq.com'] },
  { tag: '腾讯云', domains: ['cloud.tencent.com'] },
  { tag: '爱奇艺', domains: ['iqiyi.com'] },
  { tag: '优酷', domains: ['youku.com'] },
  { tag: '网易云音乐', domains: ['music.163.com'] },
  { tag: 'QQ音乐', domains: ['y.qq.com'] },
  { tag: '喜马拉雅', domains: ['ximalaya.com'] },
  { tag: '飞书', domains: ['feishu.cn', 'larksuite.com'] },
  { tag: '语雀', domains: ['yuque.com'] },
  { tag: '金山文档', domains: ['kdocs.cn'] },
  { tag: '印象笔记', domains: ['yinxiang.com'] },
  { tag: '得到', domains: ['dedao.cn'] },
  { tag: '即刻', domains: ['okjike.com'] },
  { tag: '36氪', domains: ['36kr.com'] },
  { tag: '淘宝', domains: ['taobao.com', 'tmall.com'] },
  { tag: '京东', domains: ['jd.com'] },
  { tag: '拼多多', domains: ['pinduoduo.com', 'yangkeduo.com'] },
  { tag: '维基百科', domains: ['wikipedia.org'] },
  { tag: 'Notion', domains: ['notion.so', 'notion.site', 'notion.com'] },
  { tag: 'Figma', domains: ['figma.com'] },
  { tag: 'X', domains: ['x.com', 'twitter.com'] },
  { tag: 'Reddit', domains: ['reddit.com'] },
  { tag: 'Hacker News', domains: ['news.ycombinator.com'] },
  { tag: 'Medium', domains: ['medium.com'] },
  { tag: '阿里云', domains: ['aliyun.com'] },
  { tag: '起点中文网', domains: ['qidian.com'] }
];

/** 标题/描述关键词 → 内容标签（按顺序匹配，最多取前几个） */
export const KEYWORD_RULES = [
  { tag: 'AI', re: /\bAI\b|AIGC|人工智能|大模型|机器学习|深度学习|\bLLM\b|ChatGPT|OpenAI|Claude|Gemini|Midjourney|Stable\s*Diffusion|智能体|Agent/i },
  { tag: '编程', re: /编程|代码|开发者|前端|后端|算法|JavaScript|TypeScript|Python|Rust|Golang|Java\b|React|Vue|CSS|HTML|SQL|Linux|Git\b|\bAPI\b/i },
  { tag: '教程', re: /教程|指南|入门|手把手|从零|保姆级|how\s*to|tutorial|guide|getting\s*started/i },
  { tag: '评测', re: /评测|测评|开箱|上手|体验|review|hands[-\s]?on|unboxing/i },
  { tag: '设计', re: /设计|\bUI\b|\bUX\b|交互|视觉|排版|字体|配色|Figma|Sketch/i },
  { tag: '影视', re: /电影|影视|纪录片|剧集|预告|影评|movie|film|trailer/i },
  { tag: '音乐', re: /音乐|歌单|专辑|歌曲|翻唱|演奏|playlist|album|music/i },
  { tag: '学习', re: /课程|公开课|讲座|学习|考试|考研|四六级|lecture|course/i },
  { tag: '论文', re: /论文|文献|\bpaper\b|research/i },
  { tag: '工具', re: /工具|软件|插件|效率|神器|\btool\b|extension/i },
  { tag: '新闻', re: /新闻|资讯|快讯|头条|突发|breaking|news/i },
  { tag: '游戏', re: /游戏|攻略|通关|实况|电竞|\bgame\b|gaming/i },
  { tag: '美食', re: /美食|食谱|菜谱|做饭|烹饪|recipe/i },
  { tag: '旅行', re: /旅行|旅游|景点|行程|travel/i },
  { tag: '健康', re: /健康|健身|运动|减脂|养生|fitness|workout/i },
  { tag: '财经', re: /财经|投资|股票|基金|理财|经济|finance|invest/i },
  { tag: '购物', re: /购物|优惠|折扣|好物|种草|值得买|\bdeal\b|shopping/i },
  { tag: '摄影', re: /摄影|相机|镜头|拍照|photo|photography/i },
  { tag: '阅读', re: /书单|读书|阅读|书评|\bbook\b/i }
];

function matchesDomain(host, domain) {
  return host === domain || host.endsWith('.' + domain);
}

export function knownTagForHost(host) {
  if (!host) return '';
  for (const site of KNOWN_SITES) {
    for (const d of site.domains) {
      if (matchesDomain(host, d)) return site.tag;
    }
  }
  return '';
}

export function keywordTagsForText(text) {
  const out = [];
  if (!text) return out;
  for (const rule of KEYWORD_RULES) {
    if (rule.re.test(text)) out.push(rule.tag);
  }
  return out;
}

function cleanSiteName(siteName) {
  const s = clampText(siteName, 24)
    .replace(/^[|｜\-—–·•\s]+|[|｜\-—–·•\s]+$/g, '')
    .replace(/\s+/g, ' ');
  if (!s) return '';
  return Array.from(s).slice(0, 16).join('');
}

/**
 * 生成自动标签：
 * - 已知站点：域名标签排第一（如 bilibili 永远归到 `bilibili`），后面追加最多 2 个内容标签
 * - 未知站点：优先内容标签；否则用 og:site_name 或主域名作为标签
 */
export function suggestTags({ url, title = '', description = '', siteName = '' } = {}) {
  const host = hostnameOf(url);
  const known = knownTagForHost(host);
  const text = `${title || ''} ${description || ''}`.trim();
  const kw = keywordTagsForText(text);

  let tags;
  if (known) {
    tags = [known, ...kw];
  } else {
    const domainTag = cleanSiteName(siteName) || rootDomain(host) || '';
    if (kw.length) {
      tags = [kw[0], ...(domainTag ? [domainTag] : []), ...kw.slice(1)];
    } else {
      tags = domainTag ? [domainTag] : [];
    }
  }
  const cleaned = cleanTags(tags, MAX_AUTO_TAGS, 24);
  return cleaned.length ? cleaned : ['其他'];
}

/** 生成缩略图占位色相 */
export function tagHue(tag) {
  let h = 0;
  for (let i = 0; i < String(tag).length; i++) h = (h * 33 + String(tag).charCodeAt(i)) >>> 0;
  return h % 360;
}
