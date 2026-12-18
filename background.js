const notifTabMap = new Map();

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'NEKO_NOTIFY') {
    const id = 'neko-hud-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    if (sender.tab && sender.tab.id != null) {
      notifTabMap.set(id, { tabId: sender.tab.id, windowId: sender.tab.windowId });
    }
    chrome.notifications.create(id, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('assets/logo.png'),
      title: msg.title || 'Gemini Neko Web HUD',
      message: msg.message || '',
      priority: msg.priority || 1
    }, () => {
      sendResponse({ ok: true, id });
    });
    return true;
  }

  if (msg.type === 'NEKO_BROADCAST_USAGE') {
    chrome.tabs.query({ url: 'https://gemini.google.com/*' }, (tabs) => {
      for (const t of tabs) {
        if (sender.tab && t.id === sender.tab.id) continue;
        chrome.tabs.sendMessage(t.id, { type: 'NEKO_USAGE_SYNC' }).catch(() => {});
      }
    });
    sendResponse({ ok: true });
    return false;
  }
});

chrome.notifications.onClicked.addListener((notifId) => {
  const target = notifTabMap.get(notifId);
  if (target) {
    chrome.windows.update(target.windowId, { focused: true }).catch(() => {});
    chrome.tabs.update(target.tabId, { active: true }).catch(() => {});
    notifTabMap.delete(notifId);
  }
  chrome.notifications.clear(notifId);
});

chrome.notifications.onClosed.addListener((notifId) => {
  notifTabMap.delete(notifId);
});
