(() => {
  const TIER_MAP = { TIER1: 'Pro', TIER2: 'Ultra', FREE: 'Free' };

  function normPool(p) {
    if (!p) return null;
    const used = typeof p.percentageUsed === 'number' ? p.percentageUsed * 100 : null;
    const remPct = used == null ? null : Math.max(0, Math.min(100, 100 - used));
    const remCredits = p.remainingCredits != null && p.remainingCredits !== '' ? Number(p.remainingCredits) : null;
    const refreshesAt = p.gxu && p.gxu.windowRefreshesAt ? Date.parse(p.gxu.windowRefreshesAt) : null;
    return {
      poolType: p.poolType,
      usedPct: used,
      remPct,
      remCredits: Number.isFinite(remCredits) ? remCredits : null,
      refreshesAt: Number.isFinite(refreshesAt) ? refreshesAt : null
    };
  }

  function parseUsageHtml(html) {
    const now = Date.now();
    if (!html || typeof html !== 'string') return { ok: false, error: 'empty_html' };
    const re = /<script[^>]*data-bg3-relay-preload[^>]*>([\s\S]*?)<\/script>/gi;
    const chunksById = new Map();
    let m;
    while ((m = re.exec(html)) !== null) {
      try {
        const obj = JSON.parse(m[1].trim());
        for (const ev of (obj.events || [])) {
          if (ev.kind === 'chunk' && typeof ev.chunk === 'string') {
            const id = ev.id || 'default';
            chunksById.set(id, (chunksById.get(id) || '') + ev.chunk);
          }
        }
      } catch (_) {}
    }

    let viewer = null;
    for (const raw of chunksById.values()) {
      let arr = null;
      try {
        arr = JSON.parse(raw);
      } catch (_) {
        try {
          arr = JSON.parse(raw.trim().replace(/,\s*$/, '') + ']');
        } catch (__) {}
      }
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (item && item.data && item.data.viewer) {
          viewer = item.data.viewer;
          break;
        }
      }
      if (viewer) break;
    }

    if (!viewer) return { ok: false, error: 'viewer_not_found' };
    const status = viewer.status || {};
    const rejectionReason = status.rejectionReason || null;
    const canSeeUsageLimits = status.featureGates ? Boolean(status.featureGates.canSeeUsageLimits) : true;
    const usageInfo = viewer.if_can_see_usage_limits && viewer.if_can_see_usage_limits.rpcs
      ? viewer.if_can_see_usage_limits.rpcs.getUsageInfo
      : null;

    if (!usageInfo || !Array.isArray(usageInfo.pools)) {
      return { ok: false, error: 'pools_missing', rejectionReason, canSeeUsageLimits };
    }

    const byType = new Map(usageInfo.pools.map((p) => [p.poolType, normPool(p)]));
    const tierRaw = usageInfo.subscriptionTier || '';
    return {
      ok: true,
      fetchedAt: now,
      tier: TIER_MAP[tierRaw] || tierRaw || 'Gemini',
      rejectionReason,
      canSeeUsageLimits,
      fiveH: byType.get('GXU_FIVE_HOURLY') || null,
      weekly: byType.get('GXU_WEEKLY') || null,
      daily: byType.get('BOUNDED_CAP_DAILY') || null
    };
  }

  function computeDelta(prev, cur) {
    if (!prev || !cur || !prev.fiveH || !cur.fiveH) return null;
    const same5h = prev.fiveH.refreshesAt && prev.fiveH.refreshesAt === cur.fiveH.refreshesAt;
    const sameWk = prev.weekly && cur.weekly && prev.weekly.refreshesAt === cur.weekly.refreshesAt;
    const d5c = same5h && prev.fiveH.remCredits != null && cur.fiveH.remCredits != null
      ? prev.fiveH.remCredits - cur.fiveH.remCredits
      : null;
    const d5p = same5h && prev.fiveH.remPct != null && cur.fiveH.remPct != null
      ? prev.fiveH.remPct - cur.fiveH.remPct
      : null;
    const dwc = sameWk && prev.weekly.remCredits != null && cur.weekly.remCredits != null
      ? prev.weekly.remCredits - cur.weekly.remCredits
      : null;
    return { d5c, d5p, dwc, at: cur.fetchedAt };
  }

  function computeBurnRate(history, curFiveH) {
    if (!curFiveH || !Array.isArray(history) || history.length < 2) return null;
    const now = Date.now();
    const sameWin = history.filter((h) => h.refreshesAt === curFiveH.refreshesAt && (now - h.t) <= 3600000);
    if (sameWin.length < 2) return null;
    const first = sameWin[0];
    const last = sameWin[sameWin.length - 1];
    const dtHr = (last.t - first.t) / 3600000;
    if (dtHr < 0.03) return null;
    const pctDrop = first.remPct - last.remPct;
    const credDrop = (first.remCredits != null && last.remCredits != null)
      ? (first.remCredits - last.remCredits)
      : null;
    if (pctDrop <= 0.05) return { pctPerHr: 0, credPerHr: 0, willDepleteEarly: false, etaMs: null };
    const pctPerHr = pctDrop / dtHr;
    const credPerHr = credDrop != null ? Math.max(0, credDrop / dtHr) : null;
    const etaMs = curFiveH.remPct > 0 ? (curFiveH.remPct / pctPerHr) * 3600000 : 0;
    const untilReset = curFiveH.refreshesAt ? (curFiveH.refreshesAt - now) : Infinity;
    return { pctPerHr, credPerHr, etaMs, willDepleteEarly: etaMs < untilReset && untilReset > 0 };
  }

  function fmtShort(ms) {
    if (ms == null || ms <= 0) return '已重置';
    const m = Math.floor(ms / 60000);
    const d = Math.floor(m / 1440);
    const h = Math.floor((m % 1440) / 60);
    const mm = m % 60;
    if (d > 0) return `${d}d${h}h`;
    if (h > 0) return `${h}h${String(mm).padStart(2, '0')}m`;
    return `${Math.max(1, mm)}m`;
  }

  function fmtZh(ms) {
    if (ms == null || ms <= 0) return '即将重置';
    const m = Math.floor(ms / 60000);
    const d = Math.floor(m / 1440);
    const h = Math.floor((m % 1440) / 60);
    const mm = m % 60;
    if (d > 0) return `${d}天${h}小时后重置`;
    if (h > 0) return `${h}小时${mm}分钟后重置`;
    return `${Math.max(1, mm)}分钟后重置`;
  }

  function fmtAgo(ts) {
    if (!ts) return '未更新';
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 45) return '刚刚';
    if (s < 3600) return `${Math.floor(s / 60)}分钟前`;
    return `${Math.floor(s / 3600)}小时前`;
  }

  function estimateTokens(text) {
    if (!text) return 0;
    const cjk = (text.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g) || []).length;
    return Math.round(cjk * 1.45 + (text.length - cjk) / 3.8);
  }

  window.NekoUsageParser = {
    parseUsageHtml,
    computeDelta,
    computeBurnRate,
    fmtShort,
    fmtZh,
    fmtAgo,
    estimateTokens
  };
})();
