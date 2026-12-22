(() => {
  const AUTO_COOLDOWN_MS = 120000;
  const MANUAL_COOLDOWN_MS = 60000;
  const STALL_MS = 50000;
  const STORAGE_USAGE = 'neko_web_hud_usage_v1';
  const STORAGE_PREFS = 'neko_web_hud_prefs_v1';

  const DEFAULT_PREFS = {
    skin: 'classic',
    size: 112,
    opacity: 1,
    bubbleAutoHideSec: 8,
    edgeSnap: true,
    turnCostBubble: true,
    soundEnabled: true,
    soundVolume: 0.65,
    alertVolume: 0.8,
    notifyMode: 'both',
    soundSet: 'boing',
    notifyApproval: true,
    notifyDone: true,
    notifyStall: true,
    notifyReset: true,
    patCount: 0,
    anchor: {
      hAnchor: 'right',
      hDist: 0,
      vAnchor: 'bottom',
      vDist: 0
    }
  };

  const DEFAULT_USAGE = {
    snap: null,
    prevSnap: null,
    delta: null,
    history: [],
    lastFetchedAt: 0,
    lastAttemptAt: 0,
    backoffUntil: 0,
    failCount: 0,
    riskAlert: null,
    error: null,
    notifiedResetAt: 0
  };

  let inFlight = false;
  let origTitle = document.title;
  let titleFlashTimer = null;
  let tickTimer = null;
  let domObserver = null;
  let domObsTimer = null;
  let bridgeResizeObserver = null;
  const observedBridgeHosts = new WeakSet();
  let bridgePointerHandler = null;
  let lastBridgeBarInteractAt = 0;
  let bridgeOverlayWasActive = false;
  let bridgeOverlayManualSuppress = false;
  let cachedPrefs = Object.assign({}, DEFAULT_PREFS, { anchor: Object.assign({}, DEFAULT_PREFS.anchor) });
  let cachedUsage = Object.assign({}, DEFAULT_USAGE);

  function isContextValid() {
    try { return Boolean(chrome && chrome.runtime && chrome.runtime.id); } catch (_) { return false; }
  }

  function shutdown() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (domObserver) { try { domObserver.disconnect(); } catch (_) {} domObserver = null; }
    if (domObsTimer) { clearTimeout(domObsTimer); domObsTimer = null; }
    if (bridgeResizeObserver) { try { bridgeResizeObserver.disconnect(); } catch (_) {} bridgeResizeObserver = null; }
    if (bridgePointerHandler) { try { window.removeEventListener('pointerdown', bridgePointerHandler, true); } catch (_) {} bridgePointerHandler = null; }
    if (titleFlashTimer) { clearInterval(titleFlashTimer); titleFlashTimer = null; }
    if (!live.invalidated) { live.invalidated = true; emit({ type: 'invalidated', live }); }
  }

  const live = {
    generating: false,
    waiting: false,
    waitSource: null,
    stalled: false,
    genStartAt: 0,
    genLastTrueAt: 0,
    firstOutAt: 0,
    lastTextLen: 0,
    lastTextChangeAt: 0,
    lastThinkMs: 0,
    lastOutMs: 0,
    stallNotified: false,
    waitNotified: false,
    genFalseStreak: 0,
    genEndAt: 0,
    turns: 0,
    estTokens: 0,
    modelName: 'Gemini',
    bridgeMounted: false
  };

  const listeners = new Set();
  const emit = (ev) => listeners.forEach((fn) => { try { fn(ev); } catch (_) {} });

  async function loadState() {
    if (!isContextValid()) {
      shutdown();
      return { usage: Object.assign({}, DEFAULT_USAGE), prefs: Object.assign({}, DEFAULT_PREFS), invalidated: true };
    }
    let res = {};
    try {
      res = await chrome.storage.local.get([STORAGE_USAGE, STORAGE_PREFS]);
    } catch (_) {
      shutdown();
      return { usage: Object.assign({}, DEFAULT_USAGE), prefs: Object.assign({}, DEFAULT_PREFS), invalidated: true };
    }
    const usage = Object.assign({}, DEFAULT_USAGE, res[STORAGE_USAGE] || {});
    const rawPrefs = res[STORAGE_PREFS] || {};
    const prefs = Object.assign({}, DEFAULT_PREFS, rawPrefs);
    prefs.anchor = Object.assign({}, DEFAULT_PREFS.anchor, rawPrefs.anchor || {});
    cachedUsage = usage;
    cachedPrefs = prefs;
    return { usage, prefs };
  }

  async function saveUsage(usage) {
    cachedUsage = usage;
    if (!isContextValid()) { shutdown(); return; }
    try { await chrome.storage.local.set({ [STORAGE_USAGE]: usage }); } catch (_) { shutdown(); }
  }

  async function savePrefs(prefs) {
    cachedPrefs = prefs;
    if (!isContextValid()) { shutdown(); return; }
    try { await chrome.storage.local.set({ [STORAGE_PREFS]: prefs }); } catch (_) { shutdown(); }
  }

  function getNotifyMode(p) {
    const m = p && p.notifyMode;
    return ['both', 'desktop', 'sound', 'bubble'].includes(m) ? m : 'both';
  }

  function wantsDesktop(p) {
    const m = getNotifyMode(p);
    return m === 'both' || m === 'desktop';
  }

  function wantsAlertSound(p) {
    const m = getNotifyMode(p);
    const v = typeof p?.alertVolume === 'number' ? p.alertVolume : 0.8;
    return (m === 'both' || m === 'sound') && v > 0;
  }

  function sendNotify(title, message, opts = 1) {
    const o = typeof opts === 'number' ? { priority: opts } : (opts || {});
    return new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({
          type: 'NEKO_NOTIFY',
          title,
          message,
          priority: typeof o.priority === 'number' ? o.priority : 1,
          requireInteraction: Boolean(o.requireInteraction),
          silent: Boolean(o.silent)
        }, (res) => {
          const err = chrome.runtime.lastError;
          if (err) resolve({ ok: false, error: err.message || String(err) });
          else resolve(res || { ok: false, error: 'no response' });
        });
      } catch (e) {
        resolve({ ok: false, error: String(e?.message || e) });
      }
    });
  }

  function getCooldownRemaining(usage, mode = 'manual') {
    const now = Date.now();
    const limit = mode === 'auto' ? AUTO_COOLDOWN_MS : MANUAL_COOLDOWN_MS;
    const base = Math.max(usage.lastFetchedAt || 0, usage.lastAttemptAt || 0);
    const cd = Math.max(0, base + limit - now);
    const bo = Math.max(0, (usage.backoffUntil || 0) - now);
    return Math.max(cd, mode === 'auto' ? bo : 0);
  }

  async function fetchUsage(mode = 'auto', bypassBreaker = false) {
    if (!isContextValid()) { shutdown(); return { skipped: 'invalidated' }; }
    if (inFlight) return { skipped: 'in_flight' };
    const { usage } = await loadState();
    const now = Date.now();

    if (usage.riskAlert && !bypassBreaker) {
      return { skipped: 'circuit_breaker' };
    }

    const limit = mode === 'auto' ? AUTO_COOLDOWN_MS : MANUAL_COOLDOWN_MS;
    const lastTs = Math.max(usage.lastFetchedAt || 0, usage.lastAttemptAt || 0);
    if (now - lastTs < limit) {
      return { skipped: 'cooldown', waitMs: limit - (now - lastTs) };
    }
    if (mode === 'auto' && usage.backoffUntil && now < usage.backoffUntil) {
      return { skipped: 'backoff', waitMs: usage.backoffUntil - now };
    }

    inFlight = true;
    usage.lastAttemptAt = now;
    await saveUsage(usage);
    emit({ type: 'fetch_start' });

    try {
      const resp = await fetch('https://gemini.google.com/usage', {
        credentials: 'include',
        redirect: 'manual'
      });

      if (resp.type === 'opaqueredirect' || resp.status === 302 || resp.status === 401 || resp.status === 403) {
        usage.riskAlert = `检测到鉴权异常 (HTTP ${resp.status || '302重定向'})，已自动熔断停止拉取。`;
        usage.error = `auth_${resp.status || 302}`;
        usage.backoffUntil = now + 3600000;
        await saveUsage(usage);
        emit({ type: 'usage_updated', usage });
        return { ok: false, error: usage.error };
      }

      if (resp.status === 429 || !resp.ok) {
        usage.failCount = (usage.failCount || 0) + 1;
        const mins = Math.min(60, 15 * Math.pow(2, usage.failCount - 1));
        usage.backoffUntil = now + mins * 60000;
        usage.error = `HTTP ${resp.status}（退避 ${mins} 分钟）`;
        await saveUsage(usage);
        emit({ type: 'usage_updated', usage });
        return { ok: false, error: usage.error };
      }

      const html = await resp.text();
      const parsed = window.NekoUsageParser.parseUsageHtml(html);

      if (parsed.rejectionReason || parsed.canSeeUsageLimits === false) {
        usage.riskAlert = `账号状态异常: ${parsed.rejectionReason || 'canSeeUsageLimits=false'}，已熔断自动拉取。`;
        usage.error = 'account_gate';
        usage.backoffUntil = now + 3600000;
        await saveUsage(usage);
        emit({ type: 'usage_updated', usage });
        return { ok: false, error: usage.error };
      }

      if (!parsed.ok) {
        usage.failCount = (usage.failCount || 0) + 1;
        const mins = Math.min(60, 15 * Math.pow(2, usage.failCount - 1));
        usage.backoffUntil = now + mins * 60000;
        usage.error = `解析失败(${parsed.error})，退避 ${mins}m`;
        await saveUsage(usage);
        emit({ type: 'usage_updated', usage });
        return { ok: false, error: parsed.error };
      }

      const prev = usage.snap;
      const delta = window.NekoUsageParser.computeDelta(prev, parsed);
      const hasRealDelta = delta && ((delta.d5c != null && delta.d5c !== 0) || (delta.d5p != null && Math.abs(delta.d5p) >= 0.05));

      usage.prevSnap = prev;
      usage.snap = parsed;
      if (hasRealDelta) usage.delta = delta;
      usage.lastFetchedAt = parsed.fetchedAt;
      usage.failCount = 0;
      usage.backoffUntil = 0;
      usage.error = null;
      usage.riskAlert = null;

      if (parsed.fiveH && parsed.fiveH.remPct != null) {
        const hist = Array.isArray(usage.history) ? usage.history.slice(-29) : [];
        const lastH = hist[hist.length - 1];
        const changed = !lastH || lastH.remCredits !== parsed.fiveH.remCredits || Math.abs(lastH.remPct - parsed.fiveH.remPct) >= 0.05;
        if (changed || (now - (lastH ? lastH.t : 0)) > 300000) {
          hist.push({
            t: now,
            remPct: parsed.fiveH.remPct,
            remCredits: parsed.fiveH.remCredits,
            refreshesAt: parsed.fiveH.refreshesAt,
            d5c: hasRealDelta ? delta.d5c : 0
          });
        }
        usage.history = hist;
      }

      await saveUsage(usage);
      try { chrome.runtime.sendMessage({ type: 'NEKO_BROADCAST_USAGE' }).catch(() => {}); } catch (_) {}
      emit({ type: 'usage_updated', usage, delta: hasRealDelta ? delta : null });
      return { ok: true, usage };
    } catch (err) {
      usage.failCount = (usage.failCount || 0) + 1;
      const mins = Math.min(60, 15 * Math.pow(2, usage.failCount - 1));
      usage.backoffUntil = now + mins * 60000;
      usage.error = `网络异常，退避 ${mins}m`;
      await saveUsage(usage);
      emit({ type: 'usage_updated', usage });
      return { ok: false, error: String(err) };
    } finally {
      inFlight = false;
      emit({ type: 'fetch_end' });
    }
  }

  function isVisibleEl(el, minW = 8, minH = 8) {
    if (!el || !(el instanceof HTMLElement)) return false;
    if (el.hidden) return false;
    const st = getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) <= 0.01) return false;
    if (!el.offsetParent && st.position !== 'fixed' && st.position !== 'sticky') return false;
    const r = el.getBoundingClientRect();
    return r.width >= minW && r.height >= minH;
  }

  function detectGenerating() {
    const stopSel = [
      'button[aria-label*="Stop" i]',
      'button[aria-label*="停止"]',
      'button[aria-label*="中止"]',
      'button[aria-label*="中断"]',
      'button[aria-label*="中斷"]',
      'button.stop',
      'button.stop-button',
      'button.send-button.stop',
      '[data-test-id*="stop" i]',
      'mat-icon[fonticon="stop"]',
      'mat-icon[fonticon="stop_circle"]',
      'mat-icon[data-mat-icon-name="stop"]',
      '.stop-icon',
      'model-response[aria-busy="true"]',
      '[data-test-id="model-response"][aria-busy="true"]',
      '[data-test-id="model-response"][data-turn-status="streaming"]'
    ].join(',');
    for (const node of document.querySelectorAll(stopSel)) {
      if (node.tagName === 'BUTTON' && node.disabled) continue;
      if (isVisibleEl(node, 6, 6)) return true;
    }
    for (const ic of document.querySelectorAll('mat-icon')) {
      const txt = (ic.textContent || '').trim().toLowerCase();
      if (txt !== 'stop' && txt !== 'stop_circle') continue;
      const btn = ic.closest('button');
      if (btn && !btn.disabled && isVisibleEl(btn, 6, 6)) return true;
    }
    const resps = document.querySelectorAll('model-response, [data-test-id="model-response"]');
    const lastResp = resps[resps.length - 1];
    if (lastResp) {
      for (const sp of lastResp.querySelectorAll('mat-progress-spinner, mat-progress-bar, [role="progressbar"], .avatar_spinner_animation')) {
        if (isVisibleEl(sp, 6, 6)) return true;
      }
    }
    return false;
  }

  function normLabel(s) {
    return String(s || '').trim().toLowerCase().replace(/[’']/g, '').replace(/\s+/g, '');
  }

  const DENY_WORDS = new Set([
    '拒绝', '拒絕', '不允许', '不允許', '不要允许', '不要允許',
    '拒绝本次', '拒絕本次', '拒绝此次操作', '拒絕此次操作', '本次拒绝', '本次拒絕',
    '不同意', '取消', '取消本次', '稍后决定', '稍後決定',
    'deny', 'reject', 'decline', 'dontallow', 'cancel', 'rejectonce', 'denyonce'
  ]);
  const ALLOW_WORDS = new Set([
    '允许', '允許', '允许一次', '允許一次', '允许此次操作', '允許此次操作',
    '允许所有命令', '允許所有命令', '允许本次', '允許本次', '本次允许', '本次允許',
    '始终允许', '始終允許', '一律允许', '一律允許',
    '为本次会话放行', '為本次會話放行', '本次会话放行', '本次會話放行',
    '始终放行', '始終放行', '放行', '允许运行', '允許運行', '确认运行', '確認運行',
    '同意', '批准', '批准一次', '批准本次', '始终批准', '始終批准',
    'allow', 'allowonce', 'allowthisaction', 'alwaysallow',
    'allowallcommands', 'allowforthissession', 'allowsession', 'approve', 'approveonce', 'alwaysapprove'
  ]);
  const OUTER_GUARD_WORDS = new Set([
    '答得好', '答得不好', '复制', '複製', 'goodresponse', 'badresponse', 'copy', 'copyprompt'
  ]);
  const OWN_HUD_IDS = new Set(['gemini-neko-web-hud-root', 'xi-gemini-hud-host', 'neko-gemini-hud-host', 'xi-hud-host', 'neko-hud-host']);

  function isOwnHudNode(el) {
    if (!el || !(el instanceof Element)) return false;
    if (OWN_HUD_IDS.has(el.id)) return true;
    let cur = el;
    while (cur) {
      if (cur instanceof Element && OWN_HUD_IDS.has(cur.id)) return true;
      if (cur.parentElement) cur = cur.parentElement;
      else if (cur.getRootNode && cur.getRootNode() instanceof ShadowRoot) cur = cur.getRootNode().host;
      else break;
    }
    return false;
  }

  function isInsideChatMain(el) {
    let cur = el;
    while (cur) {
      if (cur instanceof Element) {
        const tag = cur.tagName;
        if (tag === 'MAIN' || tag === 'USER-QUERY' || tag === 'MODEL-RESPONSE' || tag === 'MESSAGE-CONTENT' || tag === 'RICH-TEXTAREA') {
          return true;
        }
      }
      if (cur.parentElement) cur = cur.parentElement;
      else if (cur.getRootNode && cur.getRootNode() instanceof ShadowRoot) cur = cur.getRootNode().host;
      else break;
    }
    return false;
  }

  function collectSearchRoots() {
    const roots = [document];
    const seen = new Set([document]);
    const walk = (root, depth) => {
      if (depth > 4) return;
      let all;
      try { all = root.querySelectorAll('*'); } catch (_) { return; }
      for (const el of all) {
        if (el.id && OWN_HUD_IDS.has(el.id)) continue;
        if (el.shadowRoot && !seen.has(el.shadowRoot)) {
          seen.add(el.shadowRoot);
          roots.push(el.shadowRoot);
          walk(el.shadowRoot, depth + 1);
        }
      }
    };
    walk(document, 0);
    return roots;
  }

  function queryAllDeep(roots, selector) {
    const out = [];
    for (const r of roots) {
      try {
        for (const el of r.querySelectorAll(selector)) {
          if (!isOwnHudNode(el)) out.push(el);
        }
      } catch (_) {}
    }
    return out;
  }

  function isConsentBtnActive(node) {
    if (!node || !(node instanceof HTMLElement)) return false;
    if (isOwnHudNode(node)) return false;
    if (node.disabled || node.getAttribute('aria-disabled') === 'true' || node.hidden) return false;
    const hj = node.closest ? node.closest('[data-gb-hijacked="1"]') : null;
    if (hj) {
      let cur = node;
      while (cur && cur !== hj) {
        if (cur.hidden) return false;
        const st = getComputedStyle(cur);
        if (st.display === 'none' || st.visibility === 'hidden') return false;
        cur = cur.parentElement;
      }
      return true;
    }
    return isVisibleEl(node, 8, 8);
  }

  function btnLabel(node) {
    return (node.textContent || node.innerText || node.getAttribute('aria-label') || '').trim();
  }

  function isBridgeApprovalText(txt) {
    if (!txt || txt.length > 1800) return false;
    if (/(需要本机审批|需要本機審批|待本机审批|待本機審批|本机审批的命令|本機審批的命令|\d+\s*个待审批|\d+\s*個待審批|待审批命令|待審批命令|待审批请求|待審批請求)/i.test(txt)) {
      return true;
    }
    if (/(允许|允許|批准|放行|确认运行|確認運行|Allow|Always allow|Approve|Confirm)/i.test(txt) &&
        /(工具|命令|连接|MCP|Bridge|App|extension|运行|執行|本机|本機|审批|審批|会话|會話)/i.test(txt)) {
      return true;
    }
    return false;
  }

  function getTopLevelHostDivs() {
    const list = [];
    if (document.documentElement) {
      for (const el of document.documentElement.children) {
        if (el.tagName === 'DIV') list.push(el);
      }
    }
    if (document.body) {
      for (const el of document.body.children) {
        if (el.tagName === 'DIV') list.push(el);
      }
    }
    return list;
  }

  function isClosedShadowHostDiv(el) {
    if (!el || el.tagName !== 'DIV') return false;
    if (el.id || el.className) return false;
    if (el.childNodes.length > 0 || el.shadowRoot) return false;
    if (isOwnHudNode(el)) return false;
    const st = getComputedStyle(el);
    if (st.position !== 'fixed') return false;
    if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity) <= 0.01) return false;
    return true;
  }

  function findBridgeClosedHosts() {
    let barHost = null;
    let barRect = null;
    let barZ = 0;
    const overlayHosts = [];
    const vh = window.innerHeight;

    for (const el of getTopLevelHostDivs()) {
      if (!isClosedShadowHostDiv(el)) continue;
      const st = getComputedStyle(el);
      const z = parseInt(st.zIndex, 10) || 0;
      if (z < 900) continue;
      const r = el.getBoundingClientRect();

      if (st.pointerEvents === 'none') {
        overlayHosts.push({ el, rect: r, z });
      } else if (r.width >= 80 && r.height >= 24 && r.height <= 76 && r.bottom >= vh - 220 && r.top >= vh * 0.45) {
        if (!barHost || Math.abs(z - 992) < Math.abs(barZ - 992)) {
          barHost = el;
          barRect = r;
          barZ = z;
        }
      }
    }

    syncBridgeHostObservers(barHost, overlayHosts);
    return { barHost, barRect, barZ, overlayHosts };
  }

  function syncBridgeHostObservers(barHost, overlayHosts) {
    if (!bridgeResizeObserver) return;
    if (barHost && !observedBridgeHosts.has(barHost)) {
      observedBridgeHosts.add(barHost);
      try { bridgeResizeObserver.observe(barHost); } catch (_) {}
    }
    for (const item of overlayHosts) {
      if (item.el && !observedBridgeHosts.has(item.el)) {
        observedBridgeHosts.add(item.el);
        try { bridgeResizeObserver.observe(item.el); } catch (_) {}
      }
    }
  }

  function detectBridgeClosedApproval() {
    const { barHost, barZ, overlayHosts } = findBridgeClosedHosts();
    const vh = window.innerHeight;
    let active = false;

    if (barHost || live.bridgeMounted || document.querySelector('[class*="gb-inline-"]')) {
      for (const item of overlayHosts) {
        const r = item.rect;
        if (barHost && item.z < barZ) continue;
        if (r.width >= 220 && r.height >= 84 && r.height <= vh * 0.85 && r.bottom >= 90 && r.bottom <= vh - 16 && r.top >= 8) {
          active = true;
          break;
        }
      }
    }

    if (active) {
      if (!bridgeOverlayWasActive) {
        bridgeOverlayWasActive = true;
        bridgeOverlayManualSuppress = (Date.now() - lastBridgeBarInteractAt) < 1200;
      }
      return !bridgeOverlayManualSuppress;
    }

    bridgeOverlayWasActive = false;
    bridgeOverlayManualSuppress = false;
    return false;
  }

  function detectApprovalSource() {
    if (detectBridgeClosedApproval()) return 'bridge';

    const roots = collectSearchRoots();

    for (const card of queryAllDeep(roots, 'remy-confirmation-card-v2, remy-confirmation-card, [data-preview-consent-card]')) {
      const btns = [...card.querySelectorAll('button, [role="button"]')].filter(isConsentBtnActive);
      if (btns.length < 2) continue;
      let hasDeny = false;
      let hasAllow = false;
      for (const b of btns) {
        const k = normLabel(btnLabel(b));
        if (DENY_WORDS.has(k)) hasDeny = true;
        if (ALLOW_WORDS.has(k)) hasAllow = true;
      }
      if (hasDeny && hasAllow) return 'native';
    }

    const dialogs = queryAllDeep(roots, '[role="dialog"], [role="alertdialog"], .cdk-overlay-pane, [data-test-id*="confirm"], [data-test-id*="permission"], [id*="bridge" i], [class*="bridge" i], [id*="approval" i], [class*="approval" i]');
    for (const d of dialogs) {
      if (isInsideChatMain(d) && !d.matches('[role="dialog"], [role="alertdialog"], .cdk-overlay-pane')) continue;
      if (!isVisibleEl(d, 20, 20)) continue;
      const txt = (d.innerText || d.textContent || '').trim();
      if (isBridgeApprovalText(txt)) return 'bridge';
    }

    // Check top-level floating/fixed Bridge overlays & collapsed pending bars outside <main>
    const topCandidates = [];
    if (document.body) topCandidates.push(...document.body.children);
    if (document.documentElement) {
      for (const el of document.documentElement.children) {
        if (el.tagName !== 'HEAD' && el.tagName !== 'BODY') topCandidates.push(el);
      }
    }
    for (const el of topCandidates) {
      if (!(el instanceof HTMLElement) || isOwnHudNode(el) || isInsideChatMain(el)) continue;
      if (!isVisibleEl(el, 24, 18)) continue;
      const st = getComputedStyle(el);
      if (st.position !== 'fixed' && st.position !== 'sticky' && st.position !== 'absolute') continue;
      const txt = (el.innerText || el.textContent || '').trim();
      if (isBridgeApprovalText(txt)) return 'bridge';
    }
    for (const root of roots) {
      if (root instanceof ShadowRoot && root.host && !isOwnHudNode(root.host) && !isInsideChatMain(root.host)) {
        for (const el of root.children) {
          if (!(el instanceof HTMLElement) || !isVisibleEl(el, 24, 18)) continue;
          const txt = (el.innerText || el.textContent || '').trim();
          if (isBridgeApprovalText(txt)) return 'bridge';
        }
      }
    }

    for (const b of queryAllDeep(roots, 'button, [role="button"]')) {
      if (!DENY_WORDS.has(normLabel(btnLabel(b))) || !isConsentBtnActive(b)) continue;
      for (let i = 0, x = b.parentElement; i < 7 && x && x !== document.body && x !== document.documentElement; i++, x = x.parentElement) {
        if (x.tagName === 'MAIN') break;
        if ((x.textContent || '').length > 2400) break;
        const btns = [...x.querySelectorAll('button, [role="button"]')].filter(isConsentBtnActive);
        if (btns.length < 2 || btns.length > 8) continue;
        if (btns.some((s) => OUTER_GUARD_WORDS.has(normLabel(btnLabel(s))))) continue;
        if (btns.some((s) => s !== b && ALLOW_WORDS.has(normLabel(btnLabel(s))))) return 'native';
      }
    }
    return null;
  }

  function detectApprovalWaiting() {
    return Boolean(detectApprovalSource());
  }

  function scanSessionDom() {
    const userMsgs = document.querySelectorAll('user-query, user-query-content, [data-test-id="user-query"]');
    const modelMsgs = document.querySelectorAll('model-response, response-container, message-content');
    const seen = new Set();
    let totalText = '';
    const collect = (list) => {
      list.forEach((el) => {
        if (seen.has(el)) return;
        for (const p of seen) {
          if (p.contains(el) || el.contains(p)) return;
        }
        seen.add(el);
        totalText += (el.innerText || '') + '\n';
      });
    };
    collect(userMsgs);
    collect(modelMsgs);

    const uCount = document.querySelectorAll('user-query').length || userMsgs.length;
    const mCount = document.querySelectorAll('model-response').length || modelMsgs.length;
    live.turns = Math.max(uCount, mCount);
    live.estTokens = window.NekoUsageParser.estimateTokens(totalText);

    const modelSelectors = [
      '[data-test-id="bard-mode-menu-button"]',
      'bard-mode-switcher button',
      'button.input-area-switch',
      '.input-area-container button[aria-haspopup="menu"]',
      'button[aria-label*="model" i]',
      'button[aria-label*="模型"]'
    ];
    for (const sel of modelSelectors) {
      const btn = document.querySelector(sel);
      if (btn && btn.offsetParent && btn.innerText) {
        const line = btn.innerText.trim().split('\n')[0].trim();
        if (line && line.length <= 32 && !/^(工具|Tools|＋|\+)$/i.test(line)) {
          live.modelName = line;
          break;
        }
      }
    }

    const bridgeHosts = findBridgeClosedHosts();
    const inputText = (document.querySelector('rich-textarea, [contenteditable="true"]')?.innerText || '');
    const fullMain = document.querySelector('main')?.innerText || '';
    const mainSample = fullMain.length > 16000 ? (fullMain.slice(0, 4000) + '\n' + fullMain.slice(-12000)) : fullMain;
    live.bridgeMounted = Boolean(bridgeHosts.barHost) ||
      /Gemini\s*Bridge|@Gemini\s*Bridge|GB-[A-Z0-9]{4}/i.test(inputText) ||
      /Gemini\s*Bridge|GB-[A-Z0-9]{4}/i.test(mainSample);
  }

  function updateTitleFlash(waiting) {
    if (waiting && !titleFlashTimer) {
      origTitle = document.title.replace(/^\[待审批\]\s*/, '');
      let on = false;
      titleFlashTimer = setInterval(() => {
        on = !on;
        document.title = on ? `[待审批] ${origTitle}` : origTitle;
      }, 900);
    } else if (!waiting && titleFlashTimer) {
      clearInterval(titleFlashTimer);
      titleFlashTimer = null;
      document.title = origTitle;
    }
  }

  function evaluateDomState(prefs) {
    const now = Date.now();
    const p = prefs || cachedPrefs || DEFAULT_PREFS;
    const prevGen = live.generating;
    const prevWait = live.waiting;
    const prevWaitSource = live.waitSource;
    const prevStall = live.stalled;

    const gen = detectGenerating();
    const waitSource = detectApprovalSource();
    const wait = Boolean(waitSource);

    if (gen) {
      live.genLastTrueAt = now;
      if (!live.generating) {
        live.genFalseStreak = 0;
        live.generating = true;
        live.genStartAt = now;
        live.firstOutAt = 0;
        live.stalled = false;
        live.stallNotified = false;
        const lastResp = document.querySelectorAll('model-response, message-content');
        const lastEl = lastResp[lastResp.length - 1];
        live.lastTextLen = lastEl ? (lastEl.innerText || '').length : 0;
        live.lastTextChangeAt = now;
      } else {
        live.genFalseStreak = 0;
        const lastResp = document.querySelectorAll('model-response, message-content');
        const lastEl = lastResp[lastResp.length - 1];
        const curLen = lastEl ? (lastEl.innerText || '').length : 0;
        if (curLen !== live.lastTextLen) {
          if (!live.firstOutAt && curLen > live.lastTextLen) live.firstOutAt = now;
          live.lastTextLen = curLen;
          live.lastTextChangeAt = now;
          live.stalled = false;
        } else if (!wait && (now - live.lastTextChangeAt) >= STALL_MS) {
          live.stalled = true;
          if (!live.stallNotified && p.notifyStall) {
            live.stallNotified = true;
            if (wantsDesktop(p)) {
              sendNotify('Gemini 猫娘 · 疑似断流卡死', '生成已超过 50 秒无文本增量，可能触发了网络断流。', {
                priority: 2,
                requireInteraction: true,
                silent: wantsAlertSound(p)
              });
            }
            emit({ type: 'stall_detected', main: '疑似断流卡死！', sub: '已超过 50s 无输出增量' });
          }
        }
      }
    } else if (live.generating) {
      if (wait) {
        live.generating = false;
        live.stalled = false;
        live.genFalseStreak = 0;
      } else {
        if (!live.genFalseStreak) live.genEndAt = now;
        live.genFalseStreak++;
        if (now - (live.genLastTrueAt || 0) >= 1500) {
          live.generating = false;
          live.stalled = false;
          live.genFalseStreak = 0;
          const e = live.genEndAt || now;
          const totalMs = Math.max(0, e - live.genStartAt);
          live.lastThinkMs = live.firstOutAt ? (live.firstOutAt - live.genStartAt) : 0;
          live.lastOutMs = live.firstOutAt ? Math.max(0, e - live.firstOutAt) : totalMs;
          emit({ type: 'gen_done', totalMs });
          if (totalMs >= 20000 && p.notifyDone && wantsDesktop(p) && (document.hidden || !document.hasFocus())) {
            sendNotify('Gemini 猫娘 · 回复已生成完毕', '耗时 ' + Math.round(totalMs / 1000) + ' 秒，可以回来看看了。', {
              priority: 1,
              silent: wantsAlertSound(p)
            });
          }
          setTimeout(() => { fetchUsage('auto'); }, 2500);
        }
      }
    }

    const waitChanged = wait !== live.waiting;
    const sourceSwitched = wait && prevWaitSource && waitSource !== prevWaitSource;
    if (waitChanged || sourceSwitched) {
      live.waiting = wait;
      live.waitSource = waitSource;
      updateTitleFlash(wait);
      emit({ type: 'wait_changed', waiting: wait, source: waitSource });
      if (wait && (!live.waitNotified || sourceSwitched)) {
        live.waitNotified = true;
        if (p.notifyApproval && wantsDesktop(p)) {
          const isBridge = waitSource === 'bridge';
          sendNotify(
            isBridge ? 'Gemini 猫娘 · Bridge 待本机审批' : 'Gemini 猫娘 · 有待确认/审批操作',
            isBridge ? 'Gemini Bridge 审批浮层已弹出，正在等你点击批准或拒绝。' : 'Gemini 或 Gemini Bridge 正在等你点击允许或取消。',
            {
              priority: 2,
              requireInteraction: true,
              silent: wantsAlertSound(p)
            }
          );
        }
      } else if (!wait) {
        live.waitNotified = false;
      }
    }

    return prevGen !== live.generating || prevWait !== live.waiting || prevWaitSource !== live.waitSource || prevStall !== live.stalled;
  }

  let tickCount = 0;
  async function monitorTick() {
    if (!isContextValid()) { shutdown(); return; }
    tickCount++;
    const now = Date.now();
    const { usage, prefs, invalidated } = await loadState();
    if (invalidated) return;

    evaluateDomState(prefs);

    if (usage.snap?.fiveH?.refreshesAt) {
      const ra = usage.snap.fiveH.refreshesAt;
      if (now >= ra && usage.notifiedResetAt !== ra) {
        usage.notifiedResetAt = ra;
        await saveUsage(usage);
        emit({ type: 'window_reset' });
        if (prefs.notifyReset && wantsDesktop(prefs)) {
          sendNotify('Gemini 猫娘 · 5h 额度已重置满血', '当前 5 小时额度窗口已刷新。', {
            priority: 1,
            silent: wantsAlertSound(prefs)
          });
        }
      }
    }

    if (tickCount % 3 === 1) scanSessionDom();
    emit({ type: 'tick', live, usage, prefs });
  }

  function scheduleDomEval() {
    if (!isContextValid()) { shutdown(); return; }
    if (domObsTimer) return;
    domObsTimer = setTimeout(() => {
      domObsTimer = null;
      if (!isContextValid()) { shutdown(); return; }
      if (evaluateDomState(cachedPrefs)) {
        emit({ type: 'tick', live, usage: cachedUsage, prefs: cachedPrefs });
      }
    }, 100);
  }

  function start() {
    if (typeof ResizeObserver === 'function') {
      bridgeResizeObserver = new ResizeObserver(() => {
        scheduleDomEval();
      });
    }
    bridgePointerHandler = (e) => {
      try {
        const { barHost } = findBridgeClosedHosts();
        if (!barHost) return;
        const path = e.composedPath ? e.composedPath() : [];
        if (e.target === barHost || path.includes(barHost)) {
          lastBridgeBarInteractAt = Date.now();
        }
      } catch (_) {}
    };
    window.addEventListener('pointerdown', bridgePointerHandler, true);

    scanSessionDom();
    tickTimer = setInterval(() => { monitorTick().catch(() => { if (!isContextValid()) shutdown(); }); }, 1000);
    if (typeof MutationObserver === 'function' && document.body) {
      domObserver = new MutationObserver(() => {
        scheduleDomEval();
      });
      domObserver.observe(document.documentElement || document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['aria-label', 'aria-busy', 'class', 'disabled', 'hidden', 'data-gb-hijacked', 'data-turn-status']
      });
    }
    setTimeout(() => { if (isContextValid()) fetchUsage('auto').catch(() => {}); }, 2000);
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg && msg.type === 'NEKO_USAGE_SYNC') {
        loadState().then(({ usage, prefs }) => emit({ type: 'usage_updated', usage, prefs }));
      }
    });
  }

  window.NekoHudMonitor = {
    loadState,
    sendNotify,
    saveUsage,
    savePrefs,
    fetchUsage,
    getCooldownRemaining,
    live,
    on: (fn) => listeners.add(fn),
    start
  };
})();
