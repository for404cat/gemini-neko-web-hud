(() => {
  if (document.getElementById('gemini-neko-web-hud-root')) return;

  const P = window.NekoUsageParser;
  const M = window.NekoHudMonitor;
  const FRAME_NAMES = ['idle', 'eat', 'wait', 'xd', 'grin'];
  const SKINS = {
    classic: {
      idle: chrome.runtime.getURL('frames/idle.webp'),
      eat: chrome.runtime.getURL('frames/eat.webp'),
      wait: chrome.runtime.getURL('frames/wait.webp'),
      xd: chrome.runtime.getURL('frames/xd.webp'),
      grin: chrome.runtime.getURL('frames/grin.webp')
    },
    heterochromia: {
      idle: chrome.runtime.getURL('skins/heterochromia/idle.webp'),
      eat: chrome.runtime.getURL('skins/heterochromia/eat.webp'),
      wait: chrome.runtime.getURL('skins/heterochromia/wait.webp'),
      xd: chrome.runtime.getURL('skins/heterochromia/xd.webp'),
      grin: chrome.runtime.getURL('skins/heterochromia/grin.webp')
    }
  };
  let activeSkin = 'classic';
  const PRE = {};
  const READY = new Set();

  function preloadSkin(skinKey) {
    const key = SKINS[skinKey] ? skinKey : 'classic';
    activeSkin = key;
    READY.clear();
    READY.add('idle');
    FRAME_NAMES.forEach((name) => {
      const url = SKINS[key][name];
      const im = new Image();
      im.decoding = 'sync';
      im.src = url;
      PRE[name] = im;
      const mark = () => READY.add(name);
      im.decode ? im.decode().then(mark, mark) : (im.onload = mark);
    });
  }
  preloadSkin('classic');

  const PAT_LINES = [
    '好啦好啦，别一直摸耳朵~',
    '再戳我尾巴要竖起来了喵！',
    '干活累了？那准你再揉一下。',
    '在摸鱼还是在修 bug？我都看着呢。',
    '看在额度还够的份上给你戳一下~',
    '要看详细参数就右键点我吧！',
    '喵呜！戳一下得交一条小鱼干！',
    '别光顾着撸猫，代码跑通了喵？',
    '耳朵毛都被你揉乱啦，赔我！',
    '审批弹窗本喵帮你盯着呢，放心~',
    '上下文越来越长咯，记得适时开新窗口喵。',
    '这波 Token 吃得挺香，小心烧太快哦~',
    '卡思路了吗？伸个懒腰喝口水吧喵！',
    '鼠标点这么快，微动开关要抗议啦~',
    '再这么戳下去，本喵要开始呼噜噜了…',
    '哼，手这么闲，不如去清几条 TODO？',
    '别慌，有 bug 慢慢抓，本喵陪你守着！',
    '戳我可以，不许把我拖去遮住输入框喵！',
    '5h 额度还充裕着呢，放手去折腾吧~',
    '上轮回复还行不？不行就继续调教它！',
    '又戳！你是把猫娘当解压捏捏乐了喵？',
    '贴心提醒：写顺手了记得 git commit 哦~',
    '盯——你是不是又偷偷切屏摸鱼啦？',
    '勉为其难给你再撸一下，下不为例喵！'
  ];
  let patBag = [];
  let lastPatLine = '';
  function pickPatLine() {
    if (!patBag.length) {
      patBag = PAT_LINES.slice();
      for (let i = patBag.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [patBag[i], patBag[j]] = [patBag[j], patBag[i]];
      }
      if (patBag.length > 1 && patBag[patBag.length - 1] === lastPatLine) {
        [patBag[0], patBag[patBag.length - 1]] = [patBag[patBag.length - 1], patBag[0]];
      }
    }
    const line = patBag.pop();
    lastPatLine = line;
    return line;
  }

  const host = document.createElement('div');
  host.id = 'gemini-neko-web-hud-root';
  document.documentElement.appendChild(host);
  const shadow = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = window.NEKO_HUD_CSS;
  shadow.appendChild(styleEl);

  const root = document.createElement('div');
  root.innerHTML = `
    <div class="neko-anchor" id="neko-anchor">
      <div class="neko-sprite-box" id="neko-sprite-box" title="左键戳一戳弹气泡 · 右键详情菜单 · 拖拽贴边">
        <div class="neko-avatar-flip">
          <div class="neko-avatar-anim">
            <img class="neko-sprite" id="neko-sprite" decoding="sync" src="${SKINS.classic.idle}" alt="Gemini Neko">
          </div>
        </div>
        <span class="neko-badge" id="neko-badge"></span>
      </div>
    </div>

    <div class="neko-bubble mode-bars dir-up tail-right" id="neko-bubble"></div>

    <div class="neko-panel" id="neko-panel">
      <div class="neko-p-head">
        <span class="neko-p-title">✦ Gemini 猫娘 HUD</span>
        <span class="neko-pill" id="p-state">待机中</span>
        <span class="neko-p-model" id="p-model">Gemini</span>
        <button class="neko-x" id="p-close" title="关闭">×</button>
      </div>
      <div class="neko-alert-box" id="p-alert" style="display:none"></div>
      <div class="neko-sec">
        <div class="neko-row">
          <span class="neko-lbl">🧠 上下文估算</span>
          <span class="neko-val" id="p-ctx" style="color:#fb923c">~0.0K est.</span>
        </div>
        <div class="neko-bar"><div class="neko-fill" id="p-ctx-bar" style="width:0%;background:#fb923c"></div></div>
        <div class="neko-sub">
          <span id="p-turns">0 轮对话</span>
          <span id="p-bridge" class="neko-chip-no">Bridge 未检测到</span>
        </div>
      </div>
      <div class="neko-sec">
        <div class="neko-row">
          <span class="neko-lbl">📊 消耗与速率</span>
          <span class="neko-sub" id="p-timing" style="margin:0">上轮 --</span>
        </div>
        <div class="neko-cards">
          <div class="neko-card">
            <div class="neko-c-k">单波消耗 (Δ)</div>
            <div class="neko-c-v" id="p-delta">--</div>
            <div class="neko-c-s" id="p-delta-sub">等待下次刷新对比</div>
          </div>
          <div class="neko-card">
            <div class="neko-c-k">烧干速率 (5h)</div>
            <div class="neko-c-v" id="p-burn">--</div>
            <div class="neko-c-s" id="p-burn-sub">样本积累中</div>
          </div>
        </div>
      </div>
      <div class="neko-sec">
        <div class="neko-row">
          <span class="neko-lbl">⚡ 模型剩余额度</span>
          <span class="neko-sub" id="p-pat" style="margin:0">已被戳 0 次</span>
        </div>
        <div class="neko-row" style="margin-top:6px">
          <span style="font-weight:700;color:#fff">Gemini</span>
          <span style="color:#94a3b8;font-weight:700" id="p-tier">Pro</span>
        </div>
        <div class="neko-row" style="margin-top:4px">
          <span>5h 额度</span>
          <span class="neko-val" id="p-5h-txt" style="color:#34d399">--</span>
        </div>
        <div class="neko-bar"><div class="neko-fill" id="p-5h-bar" style="width:0%;background:#10b981"></div></div>
        <div class="neko-sub"><span id="p-5h-pts">余 -- pts</span><span id="p-ago">未更新</span></div>
        <div class="neko-row" style="margin-top:8px">
          <span>周额度</span>
          <span class="neko-val" id="p-wk-txt" style="color:#34d399">--</span>
        </div>
        <div class="neko-bar"><div class="neko-fill" id="p-wk-bar" style="width:0%;background:#10b981"></div></div>
        <div class="neko-sub"><span id="p-wk-pts">余 -- pts</span><span id="p-day-pts">日限额池: --</span></div>
      </div>
      <div class="neko-btns">
        <button class="neko-btn pri" id="btn-refresh">🔄 刷新额度</button>
        <button class="neko-btn" id="btn-hist">📜 历史</button>
        <button class="neko-btn" id="btn-set">⚙️ 设置</button>
      </div>
      <div class="neko-drawer" id="drawer-hist"></div>
      <div class="neko-drawer" id="drawer-set">
        <div class="neko-set-row">
          <span>猫娘皮肤</span>
          <select id="set-skin" class="neko-select">
            <option value="classic">💜 经典紫瞳</option>
            <option value="heterochromia">💗💛 粉金异瞳</option>
          </select>
        </div>
        <div class="neko-set-row"><span>互动音效 (戳一戳)</span><input type="checkbox" id="set-sound"></div>
        <div class="neko-set-row">
          <span>互动音效包</span>
          <select id="set-sound-set" class="neko-select">
            <option value="boing">🔔 弹跳 (Boing)</option>
            <option value="nya">🐱 猫叫 (Nya)</option>
            <option value="duck">🐥 小鸭 (Duck)</option>
          </select>
        </div>
        <div class="neko-set-row"><span>互动音量 (<span id="set-vol-v">65</span>%)</span><input type="range" id="set-vol" min="0" max="100" step="5"></div>
        <div class="neko-set-sep"></div>
        <div class="neko-set-row">
          <span>提醒方式</span>
          <select id="set-notify-mode" class="neko-select">
            <option value="both">🔔 声音 + 桌面通知</option>
            <option value="desktop">🖥️ 仅桌面通知</option>
            <option value="sound">🔊 仅声音</option>
            <option value="bubble">💬 仅挂件气泡</option>
          </select>
        </div>
        <div class="neko-set-row"><span>提醒音量 (<span id="set-avol-v">80</span>%)</span><input type="range" id="set-avol" min="0" max="100" step="5"></div>
        <div class="neko-set-row"><span>审批 / Bridge 权限提醒</span><input type="checkbox" id="set-na"></div>
        <div class="neko-set-row"><span>断流卡死 (>50s) 提醒</span><input type="checkbox" id="set-ns"></div>
        <div class="neko-set-row"><span>长生成 (>20s) 完成提醒</span><input type="checkbox" id="set-nd"></div>
        <div class="neko-set-row"><span>5h 窗口满血重置提醒</span><input type="checkbox" id="set-nr"></div>
        <div class="neko-set-sep"></div>
        <div class="neko-set-row"><span>气泡自动隐藏 (<span id="set-bh-v">8</span>s，0=常驻)</span><input type="range" id="set-bh" min="0" max="20" step="1"></div>
        <div class="neko-set-row"><span>拖拽自动贴边吸附</span><input type="checkbox" id="set-snap"></div>
        <div class="neko-set-row"><span>生成完毕弹出消耗气泡</span><input type="checkbox" id="set-turn"></div>
        <div class="neko-set-row"><span>挂件大小 (<span id="set-sz-v">112</span>px)</span><input type="range" id="set-size" min="72" max="160" step="4"></div>
        <div class="neko-set-row"><span>透明度 (<span id="set-op-v">100</span>%)</span><input type="range" id="set-op" min="40" max="100" step="5"></div>
        <div class="neko-set-row" style="gap:6px;margin-top:8px">
          <button class="neko-btn" id="btn-test-notify" style="flex:1">测试提醒</button>
          <button class="neko-btn" id="btn-reset-pos" style="flex:1">归位右下角</button>
          <button class="neko-btn" id="btn-clear-brk" style="flex:1">解除熔断</button>
        </div>
        <div class="neko-credit">
          基于 MIT 开源项目 <a href="https://github.com/yunjuanyunshu114-byte/antigravity-observer" target="_blank" rel="noopener">antigravity-observer</a> 移植至 Gemini Web · <a href="https://github.com/for404cat/gemini-neko-web-hud" target="_blank" rel="noopener">GitHub</a>
        </div>
      </div>
    </div>
  `;
  shadow.appendChild(root);

  const $ = (id) => shadow.getElementById(id);
  const anchorEl = $('neko-anchor');
  const spriteBox = $('neko-sprite-box');
  const bubbleEl = $('neko-bubble');
  const panelEl = $('neko-panel');

  let state = { usage: null, prefs: null };
  let tempFrame = null;
  let tempFrameTimer = null;
  let bubbleVisible = false;
  let bubbleMode = 'bars';
  let bubbleText = { main: '', sub: '' };
  let bubbleHideTimer = null;
  let bubbleStage = 0;
  let panelOpen = false;
  let curPos = { x: 0, y: 0 };
  let lastPokeAt = 0;
  let pokeCombo = 0;

  function getNotifyMode() {
    const m = state.prefs?.notifyMode;
    return ['both', 'desktop', 'sound', 'bubble'].includes(m) ? m : 'both';
  }

  function wantsAlertSound() {
    const m = getNotifyMode();
    const v = typeof state.prefs?.alertVolume === 'number' ? state.prefs.alertVolume : 0.8;
    return (m === 'both' || m === 'sound') && v > 0;
  }

  function playSound(name, kind = 'fx') {
    let vol = 0.65;
    if (kind === 'alert') {
      vol = typeof state.prefs?.alertVolume === 'number' ? state.prefs.alertVolume : 0.8;
    } else {
      if (state.prefs && state.prefs.soundEnabled === false) return;
      vol = typeof state.prefs?.soundVolume === 'number' ? state.prefs.soundVolume : 0.65;
    }
    vol = Math.max(0, Math.min(1, vol));
    if (vol <= 0) return;
    try {
      const url = chrome.runtime.getURL(`sounds/${name}.wav`);
      const a = new Audio(url);
      a.volume = vol;
      a.play().catch(() => {});
    } catch (_) {}
  }

  function spawnParticles(clientX, clientY, isCombo) {
    const glyphs = isCombo ? ['✦', '★', '❤', '♪', '✧'] : ['✦', '✧', '♪'];
    const colors = ['#c4b5fd', '#fcd34d', '#f472b6', '#7dd3fc'];
    const count = isCombo ? 6 : 3;
    for (let i = 0; i < count; i++) {
      const el = document.createElement('span');
      el.className = 'neko-particle';
      el.textContent = glyphs[(i + Math.floor(Math.random() * glyphs.length)) % glyphs.length];
      el.style.color = colors[(i + Math.floor(Math.random() * colors.length)) % colors.length];
      el.style.left = `${Math.round(clientX + (Math.random() - 0.5) * 44)}px`;
      el.style.top = `${Math.round(clientY - 12 + (Math.random() - 0.5) * 20)}px`;
      shadow.appendChild(el);
      setTimeout(() => { try { el.remove(); } catch (_) {} }, 920);
    }
  }

  function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
  }

  function barColor(pct) {
    if (pct == null) return '#64748b';
    if (pct >= 50) return '#10b981';
    if (pct >= 20) return '#f59e0b';
    return '#ef4444';
  }

  function esc(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function anchorToXY(anchor, size) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const x = anchor.hAnchor === 'left' ? anchor.hDist : (vw - size - anchor.hDist);
    const y = anchor.vAnchor === 'top' ? anchor.vDist : (vh - size - anchor.vDist);
    return {
      x: clamp(x, 0, Math.max(0, vw - size)),
      y: clamp(y, 0, Math.max(0, vh - size))
    };
  }

  function xyToAnchor(x, y, size) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cx = x + size / 2;
    const cy = y + size / 2;
    const hAnchor = cx < vw / 2 ? 'left' : 'right';
    const vAnchor = cy < vh / 2 ? 'top' : 'bottom';
    return {
      hAnchor,
      hDist: hAnchor === 'left' ? Math.round(clamp(x, 0, vw - size)) : Math.round(clamp(vw - size - x, 0, vw - size)),
      vAnchor,
      vDist: vAnchor === 'top' ? Math.round(clamp(y, 0, vh - size)) : Math.round(clamp(vh - size - y, 0, vh - size))
    };
  }

  function snapToNearestEdge(x, y, size) {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const dLeft = x;
    const dRight = vw - size - x;
    const dTop = y;
    const dBottom = vh - size - y;
    const minD = Math.min(dLeft, dRight, dTop, dBottom);
    let nx = clamp(x, 0, Math.max(0, vw - size));
    let ny = clamp(y, 0, Math.max(0, vh - size));
    if (minD === dBottom) ny = Math.max(0, vh - size);
    else if (minD === dRight) nx = Math.max(0, vw - size);
    else if (minD === dLeft) nx = 0;
    else ny = 0;
    return { x: nx, y: ny };
  }

  function applyAnchorPos(animate = false) {
    if (!state.prefs) return;
    const size = state.prefs.size;
    const cx = curPos.x + size / 2;
    const cy = curPos.y + size / 2;
    anchorEl.classList.toggle('is-left', cx < window.innerWidth * 0.5);
    anchorEl.classList.toggle('is-top', cy < window.innerHeight * 0.42);
    anchorEl.classList.toggle('snap-anim', animate);
    anchorEl.style.width = `${size}px`;
    anchorEl.style.height = `${size}px`;
    anchorEl.style.left = `${curPos.x}px`;
    anchorEl.style.top = `${curPos.y}px`;
    anchorEl.style.opacity = String(state.prefs.opacity);
    positionPopups();
  }

  function positionPopups() {
    if (!state.prefs) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const size = state.prefs.size;
    const pad = 10;

    if (bubbleVisible) {
      const bw = bubbleEl.offsetWidth || 240;
      const bh = bubbleEl.offsetHeight || 90;
      const openDown = curPos.y < bh + 34;
      const onLeftHalf = (curPos.x + size / 2) < vw / 2;

      let bx = onLeftHalf ? (curPos.x + 6) : (curPos.x + size - bw - 6);
      bx = clamp(bx, pad, Math.max(pad, vw - bw - pad));
      let by = openDown ? (curPos.y + size + 18) : (curPos.y - bh - 18);
      by = clamp(by, pad, Math.max(pad, vh - bh - pad));

      bubbleEl.style.left = `${Math.round(bx)}px`;
      bubbleEl.style.top = `${Math.round(by)}px`;
      bubbleEl.classList.toggle('dir-up', !openDown);
      bubbleEl.classList.toggle('dir-down', openDown);
      bubbleEl.classList.toggle('tail-left', onLeftHalf);
      bubbleEl.classList.toggle('tail-right', !onLeftHalf);
    }

    if (panelOpen) {
      const pw = panelEl.offsetWidth || 348;
      const ph = panelEl.offsetHeight || 420;
      const onLeftHalf = (curPos.x + size / 2) < vw / 2;
      const openDown = curPos.y < ph + 16 && (vh - (curPos.y + size)) > curPos.y;

      let px = onLeftHalf ? curPos.x : (curPos.x + size - pw);
      px = clamp(px, pad, Math.max(pad, vw - pw - pad));
      let py = openDown ? (curPos.y + size + 10) : (curPos.y - ph - 10);
      py = clamp(py, pad, Math.max(pad, vh - ph - pad));

      panelEl.style.left = `${Math.round(px)}px`;
      panelEl.style.top = `${Math.round(py)}px`;
    }
  }

  function hideBubble() {
    clearTimeout(bubbleHideTimer);
    bubbleVisible = false;
    bubbleStage = 0;
    bubbleEl.classList.remove('show');
  }

  function scheduleBubbleAutoHide() {
    clearTimeout(bubbleHideTimer);
    const sec = state.prefs ? Number(state.prefs.bubbleAutoHideSec) : 8;
    if (sec > 0) {
      bubbleHideTimer = setTimeout(() => { hideBubble(); }, sec * 1000);
    }
  }

  function showBarsBubble() {
    if (panelOpen) closePanel();
    bubbleMode = 'bars';
    bubbleStage = 1;
    bubbleVisible = true;
    renderBubble();
    bubbleEl.classList.add('show');
    positionPopups();
    scheduleBubbleAutoHide();
  }

  function showTextBubble(main, sub = '') {
    if (panelOpen) closePanel();
    bubbleMode = 'text';
    bubbleStage = 0;
    bubbleText = { main, sub };
    bubbleVisible = true;
    renderBubble();
    bubbleEl.classList.add('show');
    positionPopups();
    scheduleBubbleAutoHide();
  }

  function openPanel() {
    hideBubble();
    panelOpen = true;
    panelEl.classList.add('open');
    renderAll();
    requestAnimationFrame(positionPopups);
  }

  function closePanel() {
    panelOpen = false;
    panelEl.classList.remove('open');
  }

  function flashFrame(name, ms = 1000) {
    tempFrame = name;
    clearTimeout(tempFrameTimer);
    renderSprite();
    tempFrameTimer = setTimeout(() => { tempFrame = null; renderSprite(); }, ms);
  }

  let curFrame = 'idle';
  let curRenderedSkin = 'classic';
  function renderSprite() {
    const lv = M.live;
    const desiredSkin = SKINS[state.prefs?.skin] ? state.prefs.skin : 'classic';
    if (desiredSkin !== activeSkin) {
      preloadSkin(desiredSkin);
    }
    const frame = tempFrame || (lv.waiting ? 'wait' : lv.generating ? 'eat' : 'idle');
    anchorEl.dataset.pose = frame;
    const img = $('neko-sprite');
    if (frame !== curFrame || curRenderedSkin !== desiredSkin) {
      const u = SKINS[desiredSkin][frame];
      const p = PRE[frame];
      if (READY.has(frame) || p?.complete) {
        curFrame = frame;
        curRenderedSkin = desiredSkin;
        if (img.src !== u) img.src = u;
      } else if (p?.decode) {
        p.decode().catch(() => {}).finally(() => {
          READY.add(frame);
          const nowTarget = tempFrame || (M.live.waiting ? 'wait' : M.live.generating ? 'eat' : 'idle');
          if (nowTarget === frame && activeSkin === desiredSkin) {
            curFrame = frame;
            curRenderedSkin = desiredSkin;
            img.src = u;
          }
        });
      } else {
        curFrame = frame;
        curRenderedSkin = desiredSkin;
        if (img.src !== u) img.src = u;
      }
    }

    const badge = $('neko-badge');
    badge.className = 'neko-badge';
    if (state.usage?.riskAlert || lv.stalled) badge.classList.add('warn');
    else if (lv.waiting) badge.classList.add('wait');
  }

  function renderBubble() {
    if (!bubbleVisible || !state.usage) return;
    bubbleEl.classList.toggle('mode-bars', bubbleMode === 'bars');
    bubbleEl.classList.toggle('mode-text', bubbleMode === 'text');

    if (bubbleMode === 'text') {
      bubbleEl.innerHTML = `
        <div class="neko-b-text-main">${esc(bubbleText.main)}</div>
        ${bubbleText.sub ? `<div class="neko-b-text-sub">${esc(bubbleText.sub)}</div>` : ''}
      `;
      return;
    }

    const usage = state.usage;
    const lv = M.live;
    const now = Date.now();
    const c5 = usage.snap?.fiveH;
    const wk = usage.snap?.weekly;

    const p5 = c5?.remPct != null ? c5.remPct : null;
    const pw = wk?.remPct != null ? wk.remPct : null;
    const t5 = c5?.refreshesAt ? P.fmtShort(c5.refreshesAt - now) : '--';
    const tw = wk?.refreshesAt ? P.fmtShort(wk.refreshesAt - now) : '--';

    let footHtml = '';
    if (usage.riskAlert) {
      footHtml = `<span class="neko-b-alert">⚠ 风控熔断 · 右键查看</span>`;
    } else if (lv.stalled) {
      footHtml = `<span class="neko-b-alert">⚠ 疑似断流卡死</span>`;
    } else if (usage.error) {
      footHtml = `<span class="neko-b-alert">${esc(usage.error)}</span>`;
    } else {
      const pts = c5?.remCredits != null && wk?.remCredits != null ? `${c5.remCredits} / ${wk.remCredits} pts` : '加载中...';
      const dTxt = usage.delta && usage.delta.d5c > 0 ? ` · 耗${usage.delta.d5c}` : (usage.delta && usage.delta.d5c < 0 ? ` · 回+${Math.abs(usage.delta.d5c)}` : '');
      footHtml = `${esc(pts + dTxt)} · ${esc(P.fmtAgo(usage.lastFetchedAt))}`;
    }

    bubbleEl.innerHTML = `
      <div class="neko-b-row">
        <div class="neko-b-head">
          <span>5h 额度</span>
          <span>${p5 != null ? `剩 ${p5.toFixed(1)}% · ${t5}` : '--'}</span>
        </div>
        <div class="neko-b-bar"><div class="neko-b-fill" style="width:${p5 ?? 0}%;background:${barColor(p5)}"></div></div>
      </div>
      <div class="neko-b-row">
        <div class="neko-b-head">
          <span>周额度</span>
          <span>${pw != null ? `剩 ${pw.toFixed(1)}% · ${tw}` : '--'}</span>
        </div>
        <div class="neko-b-bar"><div class="neko-b-fill" style="width:${pw ?? 0}%;background:${barColor(pw)}"></div></div>
      </div>
      <div class="neko-b-foot">${footHtml}</div>
    `;
  }

  function renderAll() {
    if (!state.usage || !state.prefs) return;
    const { usage, prefs } = state;
    const lv = M.live;
    const now = Date.now();

    renderSprite();
    if (bubbleVisible) {
      renderBubble();
      positionPopups();
    }
    if (!panelOpen) return;

    const snap = usage.snap;
    const c5 = snap?.fiveH;
    const wk = snap?.weekly;
    const dy = snap?.daily;

    if (c5 && c5.remPct != null) {
      $('p-5h-txt').textContent = `剩 ${c5.remPct.toFixed(1)}% · ${c5.refreshesAt ? P.fmtZh(c5.refreshesAt - now) : '--'}`;
      $('p-5h-txt').style.color = barColor(c5.remPct);
      $('p-5h-bar').style.width = `${c5.remPct}%`;
      $('p-5h-bar').style.background = barColor(c5.remPct);
      $('p-5h-pts').textContent = c5.remCredits != null ? `余 ${c5.remCredits} pts` : '余 -- pts';
    }
    if (wk && wk.remPct != null) {
      $('p-wk-txt').textContent = `剩 ${wk.remPct.toFixed(1)}% · ${wk.refreshesAt ? P.fmtZh(wk.refreshesAt - now) : '--'}`;
      $('p-wk-txt').style.color = barColor(wk.remPct);
      $('p-wk-bar').style.width = `${wk.remPct}%`;
      $('p-wk-bar').style.background = barColor(wk.remPct);
      $('p-wk-pts').textContent = wk.remCredits != null ? `余 ${wk.remCredits} pts` : '余 -- pts';
    }

    $('p-tier').textContent = snap?.tier || 'Gemini';
    $('p-day-pts').textContent = dy?.remCredits != null ? `日限额池: 余 ${dy.remCredits}` : '日限额池: --';
    $('p-ago').textContent = `更新于 ${P.fmtAgo(usage.lastFetchedAt)}`;
    $('p-pat').textContent = `已被戳 ${prefs.patCount} 次`;

    const pill = $('p-state');
    pill.className = 'neko-pill';
    if (usage.riskAlert) { pill.textContent = '风控熔断'; pill.classList.add('warn'); }
    else if (lv.invalidated) { pill.textContent = '需刷新页面'; pill.className = 'neko-pill wait'; }
    else if (lv.stalled) { pill.textContent = '疑似断流'; pill.classList.add('warn'); }
    else if (lv.waiting) { pill.textContent = '待审批'; pill.classList.add('wait'); }
    else if (lv.generating) { pill.textContent = '干饭中'; pill.classList.add('eat'); }
    else { pill.textContent = '待机中'; }

    $('p-model').textContent = lv.modelName || 'Gemini';
    const alertBox = $('p-alert');
    if (usage.riskAlert || lv.stalled) {
      alertBox.style.display = 'block';
      alertBox.textContent = usage.riskAlert || '当前生成已超过 50 秒无文本增量，疑似网络/QUIC 断流。';
    } else {
      alertBox.style.display = 'none';
    }

    const estK = (lv.estTokens / 1000).toFixed(1);
    const ctxPct = Math.min(100, (lv.estTokens / 1000000) * 100);
    $('p-ctx').textContent = `~${estK}K est.`;
    $('p-ctx-bar').style.width = `${lv.estTokens > 0 ? Math.max(2, ctxPct) : 0}%`;
    $('p-turns').textContent = `${lv.turns} 轮对话`;
    const brEl = $('p-bridge');
    brEl.textContent = lv.bridgeMounted ? 'Bridge 已挂载 ✓' : 'Bridge 未检测到';
    brEl.className = lv.bridgeMounted ? 'neko-chip-ok' : 'neko-chip-no';

    if (lv.lastThinkMs || lv.lastOutMs) {
      $('p-timing').textContent = `思考 ${(lv.lastThinkMs / 1000).toFixed(1)}s · 输出 ${(lv.lastOutMs / 1000).toFixed(1)}s`;
    }

    if (usage.delta && (usage.delta.d5c != null || usage.delta.d5p != null)) {
      const cv = usage.delta.d5c, pv = usage.delta.d5p;
      const rec = (cv != null && cv < 0) || (cv == null && pv != null && pv < 0);
      const dc = cv != null ? `${rec ? '+' : ''}${Math.abs(cv)} pts` : '--';
      const dp = pv != null ? `(${rec ? '+' : ''}${Math.abs(pv).toFixed(1)}%)` : '';
      $('p-delta').textContent = `${rec ? '回血 ' : ''}${dc} ${dp}`.trim();
      $('p-delta').style.color = rec ? '#34d399' : '#fff';
      $('p-delta-sub').textContent = `记录于 ${P.fmtAgo(usage.delta.at)}`;
    } else {
      $('p-delta').textContent = '--';
      $('p-delta-sub').textContent = '等待下次刷新对比';
    }

    const burn = P.computeBurnRate(usage.history, c5);
    if (burn && burn.pctPerHr > 0) {
      $('p-burn').textContent = `${burn.pctPerHr.toFixed(1)}%/h`;
      $('p-burn').style.color = burn.willDepleteEarly ? '#f59e0b' : '#34d399';
      $('p-burn-sub').textContent = burn.willDepleteEarly
        ? `预计 ${P.fmtShort(burn.etaMs)} 见底(早于重置)`
        : '按当前节奏不会提前见底';
    } else {
      $('p-burn').textContent = '平稳';
      $('p-burn').style.color = '#38bdf8';
      $('p-burn-sub').textContent = '近1小时无明显掉血';
    }

    const cdMs = M.getCooldownRemaining(usage, 'manual');
    const refBtn = $('btn-refresh');
    if (cdMs > 0) {
      refBtn.disabled = true;
      refBtn.textContent = `⏳ 冷却 ${Math.ceil(cdMs / 1000)}s`;
    } else {
      refBtn.disabled = false;
      refBtn.textContent = '🔄 刷新额度';
    }

    const histEl = $('drawer-hist');
    if (histEl.classList.contains('open')) {
      const list = (usage.history || []).slice().reverse().slice(0, 12);
      histEl.innerHTML = list.length ? list.map((h) => {
        const dt = new Date(h.t);
        const hm = `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
        const d = h.d5c > 0 ? `<span style="color:#f87171">-${h.d5c}</span>` : (h.d5c < 0 ? `<span style="color:#34d399">+${Math.abs(h.d5c)}</span>` : `<span style="color:#64748b">0</span>`);
        return `<div class="neko-hist-row"><span>${hm}</span><span>5h 剩 ${h.remPct.toFixed(1)}% (${h.remCredits ?? '--'})</span><span>Δ ${d}</span></div>`;
      }).join('') : '<div style="color:#94a3b8;text-align:center">暂无历史记录</div>';
    }

    positionPopups();
  }

  function syncSettingsUi() {
    const p = state.prefs;
    if (!p) return;
    $('set-skin').value = SKINS[p.skin] ? p.skin : 'classic';
    $('set-sound').checked = p.soundEnabled !== false;
    $('set-sound-set').value = ['boing', 'nya', 'duck'].includes(p.soundSet) ? p.soundSet : 'boing';
    const sv = Math.round((typeof p.soundVolume === 'number' ? p.soundVolume : 0.65) * 100);
    $('set-vol').value = sv;
    $('set-vol-v').textContent = sv;
    $('set-notify-mode').value = ['both', 'desktop', 'sound', 'bubble'].includes(p.notifyMode) ? p.notifyMode : 'both';
    const av = Math.round((typeof p.alertVolume === 'number' ? p.alertVolume : 0.8) * 100);
    $('set-avol').value = av;
    $('set-avol-v').textContent = av;
    $('set-bh').value = p.bubbleAutoHideSec;
    $('set-bh-v').textContent = p.bubbleAutoHideSec;
    $('set-snap').checked = p.edgeSnap;
    $('set-turn').checked = p.turnCostBubble;
    $('set-size').value = p.size;
    $('set-sz-v').textContent = p.size;
    $('set-op').value = Math.round(p.opacity * 100);
    $('set-op-v').textContent = Math.round(p.opacity * 100);
    $('set-na').checked = p.notifyApproval;
    $('set-nd').checked = p.notifyDone;
    $('set-ns').checked = p.notifyStall;
    $('set-nr').checked = p.notifyReset;
  }

  let dragging = false, moved = false, startMouseX = 0, startMouseY = 0, startX = 0, startY = 0;

  spriteBox.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    dragging = true;
    moved = false;
    startMouseX = e.clientX;
    startMouseY = e.clientY;
    startX = curPos.x;
    startY = curPos.y;
    anchorEl.classList.remove('snap-anim');
    spriteBox.classList.add('is-pressed');
    const ss = ['boing', 'nya', 'duck'].includes(state.prefs?.soundSet) ? state.prefs.soundSet : 'boing';
    playSound(`${ss}_press`);
    spriteBox.setPointerCapture(e.pointerId);
  });

  spriteBox.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startMouseX;
    const dy = e.clientY - startMouseY;
    if (!moved && (Math.abs(dx) > 5 || Math.abs(dy) > 5)) {
      moved = true;
      spriteBox.classList.remove('is-pressed');
      spriteBox.classList.add('dragging');
      hideBubble();
      closePanel();
    }
    if (!moved) return;
    const size = state.prefs.size;
    curPos.x = clamp(startX + dx, 0, Math.max(0, window.innerWidth - size));
    curPos.y = clamp(startY + dy, 0, Math.max(0, window.innerHeight - size));
    applyAnchorPos(false);
  });

  spriteBox.addEventListener('pointercancel', (e) => {
    dragging = false;
    spriteBox.classList.remove('is-pressed', 'dragging');
    try { spriteBox.releasePointerCapture(e.pointerId); } catch (_) {}
  });

  spriteBox.addEventListener('pointerup', async (e) => {
    if (!dragging) return;
    dragging = false;
    spriteBox.classList.remove('is-pressed', 'dragging');
    try { spriteBox.releasePointerCapture(e.pointerId); } catch (_) {}

    if (moved) {
      const size = state.prefs.size;
      if (state.prefs.edgeSnap) {
        curPos = snapToNearestEdge(curPos.x, curPos.y, size);
      }
      state.prefs.anchor = xyToAnchor(curPos.x, curPos.y, size);
      applyAnchorPos(true);
      await M.savePrefs(state.prefs);
      return;
    }

    const now = Date.now();
    pokeCombo = (now - lastPokeAt <= 1600) ? (pokeCombo + 1) : 1;
    lastPokeAt = now;
    const isCombo = pokeCombo >= 3;
    if (isCombo) pokeCombo = 0;

    state.prefs.patCount = (state.prefs.patCount || 0) + 1;
    await M.savePrefs(state.prefs);

    const img = $('neko-sprite');
    img.classList.add('pop');
    setTimeout(() => img.classList.remove('pop'), 160);
    flashFrame(isCombo ? 'grin' : 'xd', isCombo ? 2200 : 1100);

    const ss = ['boing', 'nya', 'duck'].includes(state.prefs?.soundSet) ? state.prefs.soundSet : 'boing';
    playSound(isCombo ? 'combo_chime' : `${ss}_release`);
    spawnParticles(e.clientX, e.clientY, isCombo);

    if (bubbleVisible && bubbleStage === 1) {
      const line = pickPatLine();
      const k = (M.live.estTokens / 1000).toFixed(1);
      showTextBubble(line, `已被戳 ${state.prefs.patCount} 次 · 约 ${k}K / ${M.live.turns}轮`);
      bubbleStage = 2;
    } else if (bubbleVisible && bubbleStage === 2) {
      hideBubble();
    } else {
      showBarsBubble();
      const cd = M.getCooldownRemaining(state.usage, 'manual');
      if (cd <= 0) M.fetchUsage('manual');
    }
  });

  spriteBox.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (panelOpen) closePanel();
    else openPanel();
  });

  bubbleEl.addEventListener('click', (e) => {
    e.stopPropagation();
    hideBubble();
  });

  $('p-close').addEventListener('click', () => closePanel());

  document.addEventListener('pointerdown', (e) => {
    if (!panelOpen) return;
    const path = e.composedPath ? e.composedPath() : [];
    if (path.includes(panelEl) || path.includes(spriteBox)) return;
    closePanel();
  }, true);

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && panelOpen) closePanel();
  });

  window.addEventListener('resize', () => {
    if (!state.prefs) return;
    curPos = anchorToXY(state.prefs.anchor, state.prefs.size);
    applyAnchorPos(false);
  });

  $('btn-refresh').addEventListener('click', () => M.fetchUsage('manual'));
  $('btn-hist').addEventListener('click', () => {
    $('drawer-set').classList.remove('open');
    $('drawer-hist').classList.toggle('open');
    renderAll();
  });
  $('btn-set').addEventListener('click', () => {
    $('drawer-hist').classList.remove('open');
    $('drawer-set').classList.toggle('open');
    syncSettingsUi();
    requestAnimationFrame(positionPopups);
  });

  $('set-skin').addEventListener('change', async (e) => {
    state.prefs.skin = SKINS[e.target.value] ? e.target.value : 'classic';
    preloadSkin(state.prefs.skin);
    await M.savePrefs(state.prefs);
    renderSprite();
  });
  $('set-sound-set').addEventListener('change', async (e) => {
    state.prefs.soundSet = ['boing', 'nya', 'duck'].includes(e.target.value) ? e.target.value : 'boing';
    await M.savePrefs(state.prefs);
    playSound(`${state.prefs.soundSet}_release`);
  });

  const bindPref = (id, key, parse) => {
    $(id).addEventListener('input', async (e) => {
      state.prefs[key] = parse(e.target);
      syncSettingsUi();
      if (key === 'size') {
        curPos = anchorToXY(state.prefs.anchor, state.prefs.size);
        applyAnchorPos(false);
      } else if (key === 'opacity') {
        anchorEl.style.opacity = String(state.prefs.opacity);
      } else if (key === 'bubbleAutoHideSec' && state.prefs.bubbleAutoHideSec === 0) {
        clearTimeout(bubbleHideTimer);
      }
      await M.savePrefs(state.prefs);
      renderAll();
    });
  };
  bindPref('set-sound', 'soundEnabled', (el) => el.checked);
  bindPref('set-vol', 'soundVolume', (el) => Number(el.value) / 100);
  bindPref('set-avol', 'alertVolume', (el) => Number(el.value) / 100);
  $('set-vol').addEventListener('change', () => {
    const ss = ['boing', 'nya', 'duck'].includes(state.prefs?.soundSet) ? state.prefs.soundSet : 'boing';
    playSound(`${ss}_release`, 'fx');
  });
  $('set-avol').addEventListener('change', () => {
    playSound('review_alert', 'alert');
  });
  $('set-notify-mode').addEventListener('change', async (e) => {
    const v = ['both', 'desktop', 'sound', 'bubble'].includes(e.target.value) ? e.target.value : 'both';
    state.prefs.notifyMode = v;
    await M.savePrefs(state.prefs);
    syncSettingsUi();
  });
  bindPref('set-bh', 'bubbleAutoHideSec', (el) => Number(el.value));
  bindPref('set-snap', 'edgeSnap', (el) => el.checked);
  bindPref('set-turn', 'turnCostBubble', (el) => el.checked);
  bindPref('set-size', 'size', (el) => Number(el.value));
  bindPref('set-op', 'opacity', (el) => Number(el.value) / 100);
  bindPref('set-na', 'notifyApproval', (el) => el.checked);
  bindPref('set-nd', 'notifyDone', (el) => el.checked);
  bindPref('set-ns', 'notifyStall', (el) => el.checked);
  bindPref('set-nr', 'notifyReset', (el) => el.checked);

  $('btn-test-notify').addEventListener('click', async () => {
    const mode = getNotifyMode();
    const withSound = (mode === 'both' || mode === 'sound') && (state.prefs?.alertVolume ?? 0.8) > 0;
    if (withSound) playSound('review_alert', 'alert');
    const res = await M.sendNotify('Gemini 猫娘 · 提醒测试', '看到这条系统弹窗说明 Windows 桌面通知正常！', {
      priority: 2,
      requireInteraction: false,
      silent: withSound
    });
    if (res && res.permissionLevel === 'denied') {
      showTextBubble('Chrome 通知权限被拒', '请在浏览器/Win 通知设置中开启');
    } else if (res && res.ok) {
      const tip = (mode === 'sound' || mode === 'bubble')
        ? '已试发桌面通知 · 当前模式不含桌面'
        : '若未弹窗请查 Win 通知与专注助手';
      showTextBubble('已发送测试提醒', tip);
    } else {
      showTextBubble('桌面通知发送失败', res?.error || '请重载扩展后重试');
    }
  });
  $('btn-reset-pos').addEventListener('click', async () => {
    state.prefs.anchor = { hAnchor: 'right', hDist: 0, vAnchor: 'bottom', vDist: 0 };
    curPos = anchorToXY(state.prefs.anchor, state.prefs.size);
    applyAnchorPos(true);
    await M.savePrefs(state.prefs);
  });
  $('btn-clear-brk').addEventListener('click', async () => {
    state.usage.riskAlert = null;
    state.usage.backoffUntil = 0;
    state.usage.error = null;
    await M.saveUsage(state.usage);
    renderAll();
    showTextBubble('已解除熔断', '现在可以手动刷新额度了');
  });

  M.on((ev) => {
    if (ev.usage) state.usage = ev.usage;
    if (ev.prefs) state.prefs = ev.prefs;
    if (ev.type === 'wait_changed' && ev.waiting) {
      if (state.prefs?.notifyApproval !== false) {
        if (wantsAlertSound()) playSound('review_alert', 'alert');
        if (!panelOpen) {
          const isBridge = ev.source === 'bridge';
          showTextBubble(
            isBridge ? 'Bridge 待本机审批' : '等待审批确认',
            isBridge ? '请在下方审批浮层点击批准或拒绝' : '检测到工具 / Bridge 权限请求'
          );
        }
      }
    }
    if (ev.type === 'stall_detected') {
      if (state.prefs?.notifyStall !== false && wantsAlertSound()) {
        playSound('stall_alert', 'alert');
      }
      if (!panelOpen) showTextBubble(ev.main, ev.sub || '');
    }
    if (ev.type === 'gen_done') {
      flashFrame('grin', 2600);
      if (ev.totalMs >= 20000 && state.prefs?.notifyDone !== false && wantsAlertSound()) {
        playSound('combo_chime', 'alert');
      }
      if (state.prefs?.turnCostBubble && !panelOpen) {
        const sec = (ev.totalMs / 1000).toFixed(1);
        const k = (M.live.estTokens / 1000).toFixed(1);
        showTextBubble(`本轮完成 · ${sec}s`, `当前会话约 ${k}K est.`);
      }
    }
    if (ev.type === 'usage_updated' && ev.delta && ev.delta.d5c != null && ev.delta.d5c !== 0 && state.prefs?.turnCostBubble && !panelOpen) {
      const rem = ev.usage.snap?.fiveH?.remPct != null ? ev.usage.snap.fiveH.remPct.toFixed(1) : '--';
      const dp = ev.delta.d5p != null ? ` (${ev.delta.d5c < 0 ? '+' : ''}${Math.abs(ev.delta.d5p).toFixed(1)}%)` : '';
      const head = ev.delta.d5c > 0 ? `本波消耗 ${ev.delta.d5c} pts${dp}` : `本波回血 +${Math.abs(ev.delta.d5c)} pts${dp}`;
      showTextBubble(head, `5h 剩余 ${rem}%`);
    }
    if (ev.type === 'window_reset') {
      flashFrame('grin', 3000);
      if (state.prefs?.notifyReset !== false && wantsAlertSound()) {
        playSound('combo_chime', 'alert');
      }
      if (!panelOpen) showTextBubble('5h 额度已满血重置！', '继续开启下一轮吧~');
    }
    if (ev.type === 'bubble_notice' && !panelOpen) {
      showTextBubble(ev.main, ev.sub || '');
    }
    if (ev.type === 'invalidated') {
      anchorEl.style.opacity = '0.45';
      if (!panelOpen) showTextBubble('扩展已更新', '请按 F5 刷新当前页面生效');
    }
    renderAll();
  });

  M.loadState().then((s) => {
    state = s;
    preloadSkin(state.prefs.skin || 'classic');
    curPos = anchorToXY(state.prefs.anchor, state.prefs.size);
    applyAnchorPos(false);
    syncSettingsUi();
    renderAll();
    M.start();
    const uiTimer = setInterval(() => {
      try { if (!chrome || !chrome.runtime || !chrome.runtime.id) { clearInterval(uiTimer); return; } }
      catch (_) { clearInterval(uiTimer); return; }
      renderAll();
    }, 1000);
  });
})();
