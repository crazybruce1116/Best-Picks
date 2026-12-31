(() => {
  'use strict';
  const params = new URLSearchParams(location.search);
  const reason = params.get('reason') || 'other';
  const tabId = Number(params.get('tabId')) || 0;
  const titleEl = document.getElementById('fbTitle');
  const descEl = document.getElementById('fbDesc');
  const actionsEl = document.getElementById('fbActions');
  const saveBox = document.getElementById('fbSave');
  const saveUrl = document.getElementById('fbSaveUrl');
  const saveTitle = document.getElementById('fbSaveTitle');
  const saveGroup = document.getElementById('fbSaveGroup');
  const saveBtn = document.getElementById('fbSaveBtn');
  const saveMsg = document.getElementById('fbSaveMsg');

  const CASES = {
    loading: {
      title: '网页还没加载完',
      desc: '页面尚未加载完成，请稍等后重试。',
      buttons: [['重试', 'primary', retry], ['关闭', 'ghost', close]]
    },
    blank: {
      title: '当前页面尚未加载',
      desc: '还没有可收藏的网页，请先打开一个页面。',
      buttons: [['打开 Google', 'primary', openGoogle], ['关闭', 'ghost', close]]
    },
    newtab: {
      title: '这是新标签页',
      desc: '新标签页没有网页内容，请打开具体网页后再收藏。',
      buttons: [['打开 Google', 'primary', openGoogle], ['关闭', 'ghost', close]]
    },
    restricted: {
      title: '此页面不支持收藏',
      desc: '浏览器内置页面（chrome://、应用商店、内置 PDF 阅读器等）无法注入抽屉，请切换到普通网页。',
      buttons: [['打开设置', 'primary', openOptions], ['关闭', 'ghost', close]]
    },
    other: {
      title: '暂时无法读取此页面',
      desc: '页面可能正在跳转或未完全加载，请重试或直接收藏当前链接。',
      buttons: [['重试', 'primary', retry], ['收藏链接', 'ghost', openLinkForm], ['关闭', 'ghost', close]]
    }
  };
  const cfg = CASES[reason] || CASES.other;
  titleEl.textContent = cfg.title;
  descEl.textContent = cfg.desc;
  for (const [label, variant, fn] of cfg.buttons) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn ' + (variant === 'primary' ? 'btn-primary' : 'btn-ghost');
    b.textContent = label;
    b.addEventListener('click', fn);
    actionsEl.appendChild(b);
  }
  // 受限页面如果能拿到 http(s) 链接（如应用商店 / PDF），也允许按链接收藏
  if (reason === 'restricted') {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'btn btn-ghost';
    b.textContent = '收藏链接';
    b.addEventListener('click', openLinkForm);
    actionsEl.appendChild(b);
  }

  function close() { try { window.close(); } catch (e) { /* ignore */ } }
  function openOptions() {
    try { chrome.runtime.openOptionsPage(); } catch (e) { /* ignore */ }
    close();
  }
  async function retry() {
    try { await chrome.runtime.sendMessage({ type: 'ZANGKE_RETRY_TAB', tabId }); } catch (e) { /* ignore */ }
    close();
  }
  async function openGoogle() {
    try { await chrome.tabs.update(tabId, { url: 'https://www.google.com/' }); } catch (e) { /* ignore */ }
    close();
  }

  let tabInfo = null;
  async function openLinkForm() {
    try {
      const r = await chrome.runtime.sendMessage({ type: 'ZANGKE_FALLBACK_TAB', tabId });
      if (!r || !r.ok || !r.tab || !/^https?:\/\//i.test(r.tab.url || '')) {
        saveMsg.textContent = '当前页面没有可收藏的 http/https 网址。';
        return;
      }
      tabInfo = r.tab;
      saveUrl.textContent = tabInfo.url;
      saveTitle.value = tabInfo.title || tabInfo.url;
      saveGroup.innerHTML = '';
      for (const g of (r.groups || [])) {
        const o = document.createElement('option');
        o.value = g.id;
        o.textContent = g.encrypted ? `${g.name} · 加密` : g.name;
        saveGroup.appendChild(o);
      }
      saveBox.hidden = false;
    } catch (e) {
      saveMsg.textContent = '读取页面信息失败，请稍后重试。';
    }
  }

  saveBtn.addEventListener('click', async () => {
    if (!tabInfo) return;
    saveBtn.disabled = true;
    saveBtn.textContent = '正在收藏…';
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'ZANGKE_ADD',
        payload: {
          url: tabInfo.url,
          title: saveTitle.value.trim() || tabInfo.title || tabInfo.url,
          groupId: saveGroup.value || 'default'
        }
      });
      if (res && res.ok) {
        saveMsg.textContent = '已收藏到「' + (saveGroup.selectedOptions[0] ? saveGroup.selectedOptions[0].textContent : '默认分组') + '」';
        setTimeout(close, 600);
      } else {
        saveMsg.textContent = (res && res.error) || '收藏失败';
      }
    } catch (e) {
      saveMsg.textContent = '收藏失败，请重试';
    } finally {
      saveBtn.disabled = false;
      saveBtn.textContent = '收藏此链接';
    }
  });

  // 兜底：确保提示窗口贴屏幕右侧（与抽屉同侧）
  try {
    chrome.windows.getCurrent((win) => {
      if (!win || !win.id) return;
      const scr = window.screen || {};
      const availW = scr.availWidth || screen.width;
      const availLeft = scr.availLeft || 0;
      const left = availLeft + availW - win.width;
      if (win.width > 0 && win.width < availW && left >= availLeft && Math.abs(left - win.left) > 4) {
        chrome.windows.update(win.id, { left });
      }
    });
  } catch (e) { /* ignore */ }
})();
