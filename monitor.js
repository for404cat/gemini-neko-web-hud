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
  let cachedPrefs = Object.assign({}, DEFAULT_PREFS, { anchor: Object.assign({}, DEFAULT_PREFS.anchor) });
  let cachedUsage = Object.assign({}, DEFAULT_USAGE);

  function isContextValid() {
    try { return Boolean(chrome && chrome.runtime && chrome.runtime.id); } catch (_) { return false; }
  }

  function shutdown() {
    if (tickTimer) { clearInterval(tickTimer); tickTimer = null; }
    if (domObserver) { try { domObserver.disconnect(); } catch (_) {} domObserver = null; }
    if (domObsTimer) { clearTimeout(domObsTimer); domObsTimer = null; }
    if (titleFlashTimer) { clearInterval(titleFlashTimer); titleFlashTimer = null; }
    if (!live.invalidated) { live.invalidated = true; emit({ type: 'invalidated', live }); }
  }

  const live = {
    generating: false,
    waiting: false,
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

  function sendNotify(title, message, priority = 1) {
    try {
      chrome.runtime.sendMessage({ type: 'NEKO_NOTIFY', title, message, priority }).catch(() => {});
    } catch (_) {}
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

  function isVisibleEl(node, minW = 6, minH = 6) {
    if (!node || !(node instanceof HTMLElement)) return false;
    if (node.hidden) return false;
    if (node.closest('[data-gb-hijacked]') || node.closest('[id*="gemini-bridge"]')) return false;
    try {
      const st = getComputedStyle(node);
      if (st.display === 'none' || st.visibility === 'hidden' || parseFloat(st.opacity || '1') <= 0) return false;
    } catch (_) {
      return false;
    }
    const r = node.getBoundingClientRect();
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
    '拒绝', '拒絕', '不允许', '不允許', '拒绝本次', '拒絕本次', '不同意', '取消',
    'deny', 'reject', 'decline', 'dontallow', 'cancel'
  ]);
  const ALLOW_WORDS = new Set([
    '允许', '允許', '允许一次', '允許一次', '允许此次操作', '允許此次操作',
    '允许所有命令', '允許所有命令', '允许本次', '允許本次', '始终允许', '始終允許',
    '同意', '批准', 'allow', 'allowonce', 'allowthisaction', 'alwaysallow', 'allowallcommands', 'approve'
  ]);
  const OUTER_GUARD_WORDS = new Set([
    '答得好', '答得不好', '复制', '複製', 'goodresponse', 'badresponse', 'copy', 'copyprompt'
  ]);

  function isConsentBtnActive(node) {
    if (!node || !(node instanceof HTMLElement)) return false;
    if (node.disabled || node.getAttribute('aria-disabled') === 'true' || node.hidden) return false;
    const hj = node.closest('[data-gb-hijacked="1"]');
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

  function detectApprovalWaiting() {
    for (const card of document.querySelectorAll('remy-confirmation-card-v2, remy-confirmation-card, [data-preview-consent-card]')) {
      const btns = [...card.querySelectorAll('button, [role="button"]')].filter(isConsentBtnActive);
      if (btns.length < 2) continue;
      let hasDeny = false;
      let hasAllow = false;
      for (const b of btns) {
        const k = normLabel(btnLabel(b));
        if (DENY_WORDS.has(k)) hasDeny = true;
        if (ALLOW_WORDS.has(k)) hasAllow = true;
      }
      if (hasDeny && hasAllow) return true;
    }

    const dialogs = document.querySelectorAll('[role="dialog"], [role="alertdialog"], .cdk-overlay-pane, [data-test-id*="confirm"], [data-test-id*="permission"]');
    for (const d of dialogs) {
      if (!isVisibleEl(d, 20, 20)) continue;
      const txt = (d.innerText || '').trim();
      if (!txt || txt.length > 1500) continue;
      if (/(允许|允許|批准|确认运行|Allow|Always allow|Approve|Confirm)/i.test(txt) && /(工具|命令|连接|MCP|Bridge|App|extension|运行|執行)/i.test(txt)) {
        return true;
      }
    }

    for (const b of document.querySelectorAll('button, [role="button"]')) {
      if (!DENY_WORDS.has(normLabel(btnLabel(b))) || !isConsentBtnActive(b)) continue;
      for (let i = 0, x = b.parentElement; i < 7 && x && x !== document.body && x !== document.documentElement; i++, x = x.parentElement) {
        if (x.tagName === 'MAIN') break;
        if ((x.textContent || '').length > 2400) break;
        const btns = [...x.querySelectorAll('button, [role="button"]')].filter(isConsentBtnActive);
        if (btns.length < 2 || btns.length > 8) continue;
        if (btns.some((s) => OUTER_GUARD_WORDS.has(normLabel(btnLabel(s))))) continue;
        if (btns.some((s) => s !== b && ALLOW_WORDS.has(normLabel(btnLabel(s))))) return true;
      }
    }
    return false;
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

    const inputText = (document.querySelector('rich-textarea, [contenteditable="true"]')?.innerText || '');
    const fullMain = document.querySelector('main')?.innerText || '';
    const mainSample = fullMain.length > 16000 ? (fullMain.slice(0, 4000) + '\n' + fullMain.slice(-12000)) : fullMain;
    live.bridgeMounted = /Gemini\s*Bridge|@Gemini\s*Bridge|GB-[A-Z0-9]{4}/i.test(inputText) ||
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
    const prevStall = live.stalled;

    const gen = detectGenerating();
    const wait = detectApprovalWaiting();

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
            sendNotify('Gemini 猫娘 · 疑似断流卡死', '生成已超过 50 秒无文本增量，可能触发了网络断流。', 2);
            emit({ type: 'bubble_notice', main: '疑似断流卡死！', sub: '已超过 50s 无输出增量' });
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
          if (totalMs >= 20000 && p.notifyDone && document.hidden) {
            sendNotify('Gemini 猫娘 · 回复已生成完毕', '耗时 ' + Math.round(totalMs / 1000) + ' 秒，可以回来看看了。', 1);
          }
          setTimeout(() => { fetchUsage('auto'); }, 2500);
        }
      }
    }

    if (wait !== live.waiting) {
      live.waiting = wait;
      updateTitleFlash(wait);
      emit({ type: 'wait_changed', waiting: wait });
      if (wait && !live.waitNotified) {
        live.waitNotified = true;
        if (p.notifyApproval) {
          sendNotify('Gemini 猫娘 · 有待确认/审批操作', 'Gemini 网页正在等你点击允许或拒绝。', 2);
        }
      } else if (!wait) {
        live.waitNotified = false;
      }
    }

    return prevGen !== live.generating || prevWait !== live.waiting || prevStall !== live.stalled;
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
        if (prefs.notifyReset) {
          sendNotify('Gemini 猫娘 · 5h 额度已重置满血', '当前 5 小时额度窗口已刷新。', 1);
        }
      }
    }

    if (tickCount % 3 === 1) scanSessionDom();
    emit({ type: 'tick', live, usage, prefs });
  }

  function start() {
    scanSessionDom();
    tickTimer = setInterval(() => { monitorTick().catch(() => { if (!isContextValid()) shutdown(); }); }, 1000);
    if (typeof MutationObserver === 'function' && document.body) {
      domObserver = new MutationObserver(() => {
        if (!isContextValid()) { shutdown(); return; }
        if (domObsTimer) return;
        domObsTimer = setTimeout(() => {
          domObsTimer = null;
          if (!isContextValid()) { shutdown(); return; }
          if (evaluateDomState(cachedPrefs)) {
            emit({ type: 'tick', live, usage: cachedUsage, prefs: cachedPrefs });
          }
        }, 120);
      });
      domObserver.observe(document.body, {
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
    saveUsage,
    savePrefs,
    fetchUsage,
    getCooldownRemaining,
    live,
    on: (fn) => listeners.add(fn),
    start
  };
})();
