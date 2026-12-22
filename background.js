const notifTabMap = new Map();
const FALLBACK_ICON = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function createChromeNotif(id, opts, cb) {
  chrome.notifications.create(id, opts, (createdId) => {
    const err = chrome.runtime.lastError;
    if (err && opts.iconUrl !== FALLBACK_ICON) {
      chrome.notifications.create(id, { ...opts, iconUrl: FALLBACK_ICON }, (id2) => {
        const err2 = chrome.runtime.lastError;
        cb(err2 ? { ok: false, error: err2.message || String(err2) } : { ok: true, id: id2 || id, fallbackIcon: true });
      });
      return;
    }
    cb(err ? { ok: false, error: err.message || String(err) } : { ok: true, id: createdId || id });
  });
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'NEKO_NOTIFY') {
    const id = 'neko-hud-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
    if (sender.tab && sender.tab.id != null) {
      notifTabMap.set(id, { tabId: sender.tab.id, windowId: sender.tab.windowId });
    }
    const opts = {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('assets/logo.png'),
      title: msg.title || 'Gemini Neko Web HUD',
      message: msg.message || '',
      priority: typeof msg.priority === 'number' ? msg.priority : 1,
      requireInteraction: Boolean(msg.requireInteraction),
      silent: Boolean(msg.silent)
    };
    const finish = (permLevel) => {
      if (permLevel === 'denied') {
        sendResponse({ ok: false, permissionLevel: 'denied', error: 'notifications permission denied' });
        return;
      }
      createChromeNotif(id, opts, (res) => {
        sendResponse({ ...res, permissionLevel: permLevel || 'granted' });
      });
    };
    if (typeof chrome.notifications.getPermissionLevel === 'function') {
      chrome.notifications.getPermissionLevel((level) => finish(level));
    } else {
      finish('granted');
    }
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
