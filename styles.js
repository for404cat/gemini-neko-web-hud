window.NEKO_HUD_CSS = `
:host { all: initial; }
* {
  box-sizing: border-box;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
}
.neko-anchor {
  position: fixed;
  z-index: 2147483000;
  user-select: none;
  pointer-events: none;
  touch-action: none;
}
.neko-anchor.snap-anim {
  transition: left .22s cubic-bezier(.22, 1, .36, 1), top .22s cubic-bezier(.22, 1, .36, 1);
}
.neko-sprite-box {
  pointer-events: auto;
  cursor: pointer;
  position: relative;
  width: 100%;
  height: 100%;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.neko-sprite-box.dragging { cursor: grabbing; }
.neko-avatar-flip {
  width: 100%;
  height: 100%;
  position: relative;
  transform-origin: 50% 100%;
  transition: transform .24s cubic-bezier(.34, 1.56, .64, 1);
  pointer-events: none;
}
.neko-anchor.is-top .neko-avatar-flip { transform-origin: 50% 0%; }
.neko-anchor.is-left .neko-avatar-flip { transform: scaleX(-1); }
.neko-sprite-box.is-pressed .neko-avatar-flip {
  transform: scaleX(1.06) scaleY(0.87) !important;
  transition: transform .07s ease-out !important;
}
.neko-anchor.is-left .neko-sprite-box.is-pressed .neko-avatar-flip {
  transform: scaleX(-1.06) scaleY(0.87) !important;
}
.neko-avatar-anim {
  width: 100%;
  height: 100%;
  position: relative;
  pointer-events: none;
  animation: nekoFloat 4.4s ease-in-out infinite;
}
.neko-sprite-box.dragging .neko-avatar-anim {
  animation: none !important;
  transform: scale(1.04) rotate(-2deg);
}
.neko-anchor[data-pose="eat"] .neko-avatar-anim { animation: nekoEat 0.68s ease-in-out infinite; }
.neko-anchor[data-pose="xd"] .neko-avatar-anim { animation: nekoPoke 0.38s ease-out; }
.neko-anchor[data-pose="grin"] .neko-avatar-anim { animation: nekoGrin 0.55s ease-in-out infinite; }
.neko-anchor[data-pose="wait"] .neko-avatar-anim { animation: nekoWait 0.9s ease-in-out infinite; }
@keyframes nekoFloat {
  0%, 100% { transform: translateY(0px); }
  50% { transform: translateY(-2.5px); }
}
@keyframes nekoEat {
  0%, 100% { transform: translateY(0px) scale(1, 1); }
  35% { transform: translateY(1px) scale(1.02, 0.98); }
  70% { transform: translateY(-2px) scale(0.99, 1.02); }
}
@keyframes nekoPoke {
  0% { transform: scale(1.04, 0.94) rotate(-2deg); }
  45% { transform: scale(0.97, 1.04) rotate(2deg); }
  100% { transform: scale(1, 1) rotate(0deg); }
}
@keyframes nekoGrin {
  0%, 100% { transform: translateY(0px) rotate(-1deg); }
  50% { transform: translateY(-3px) rotate(1.5deg); }
}
@keyframes nekoWait {
  0%, 100% { transform: translateY(0px) rotate(0deg); }
  25% { transform: translateY(-3.5px) rotate(-1.6deg); }
  50% { transform: translateY(0px) rotate(0deg); }
  75% { transform: translateY(-2.5px) rotate(1.6deg); }
}
.neko-sprite {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: drop-shadow(0 4px 10px rgba(0, 0, 0, .42));
  transition: transform .13s ease;
  -webkit-user-drag: none;
  pointer-events: none;
}
.neko-sprite.pop { transform: scale(1.09) translateY(-4px); }
.neko-badge {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 12px;
  height: 12px;
  border-radius: 50%;
  border: 2px solid #18181f;
  display: none;
}
.neko-anchor.is-left .neko-badge { right: auto; left: 4px; }
.neko-badge.wait { display: block; background: #f59e0b; box-shadow: 0 0 8px #f59e0b; }
.neko-badge.warn { display: block; background: #ef4444; box-shadow: 0 0 8px #ef4444; }
.neko-particle {
  position: fixed;
  z-index: 2147483003;
  pointer-events: none;
  font-size: 16px;
  line-height: 1;
  user-select: none;
  animation: nekoParticleFly 0.9s cubic-bezier(.22, 1, .36, 1) forwards;
}
@keyframes nekoParticleFly {
  0% { opacity: 1; transform: translate(-50%, 0) scale(0.7); }
  65% { opacity: 0.95; transform: translate(-50%, -28px) scale(1.12); }
  100% { opacity: 0; transform: translate(-50%, -46px) scale(0.85); }
}

/* 统一白色思考气泡（默认隐藏，点击/完成时弹出，8s自动淡出） */
.neko-bubble {
  pointer-events: auto;
  cursor: pointer;
  position: fixed;
  z-index: 2147483001;
  background: #f5f7fc;
  color: #161822;
  border: 2.5px solid #35477d;
  border-radius: 38px;
  padding: 12px 20px 11px;
  min-width: 160px;
  max-width: 268px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, .36);
  opacity: 0;
  transform: scale(.92) translateY(6px);
  pointer-events: none;
  transition: opacity .2s ease, transform .2s ease;
}
.neko-bubble.show {
  opacity: 1;
  transform: scale(1) translateY(0);
  pointer-events: auto;
}
.neko-bubble.mode-bars {
  min-width: 236px;
  border-radius: 36px;
  padding: 12px 20px 10px;
}
.neko-bubble.mode-text {
  min-width: 148px;
  max-width: 236px;
  border-radius: 999px;
  padding: 12px 20px;
  text-align: center;
}
.neko-bubble::before, .neko-bubble::after {
  content: "";
  position: absolute;
  background: #f5f7fc;
  border: 2.5px solid #35477d;
  border-radius: 50%;
  pointer-events: none;
}
.neko-bubble.dir-up.tail-right::before { width: 14px; height: 10px; right: 34px; bottom: -12px; }
.neko-bubble.dir-up.tail-right::after { width: 8px; height: 6px; right: 24px; bottom: -21px; }
.neko-bubble.dir-up.tail-left::before { width: 14px; height: 10px; left: 34px; bottom: -12px; }
.neko-bubble.dir-up.tail-left::after { width: 8px; height: 6px; left: 24px; bottom: -21px; }
.neko-bubble.dir-down.tail-right::before { width: 14px; height: 10px; right: 34px; top: -12px; }
.neko-bubble.dir-down.tail-right::after { width: 8px; height: 6px; right: 24px; top: -21px; }
.neko-bubble.dir-down.tail-left::before { width: 14px; height: 10px; left: 34px; top: -12px; }
.neko-bubble.dir-down.tail-left::after { width: 8px; height: 6px; left: 24px; top: -21px; }

.neko-b-row { margin-bottom: 6px; }
.neko-b-row:last-of-type { margin-bottom: 0; }
.neko-b-head {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  font-size: 11.5px;
  font-weight: 700;
  gap: 10px;
  white-space: nowrap;
}
.neko-b-bar { height: 6px; background: #d8dde8; border-radius: 99px; overflow: hidden; margin-top: 3px; }
.neko-b-fill { height: 100%; border-radius: 99px; transition: width .35s ease, background .35s; }
.neko-b-foot {
  font-size: 10.5px;
  color: #525970;
  text-align: center;
  margin-top: 6px;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.neko-b-text-main {
  font-size: 13px;
  font-weight: 700;
  color: #161822;
  line-height: 1.45;
  word-break: break-word;
}
.neko-b-text-sub {
  font-size: 11px;
  font-weight: 600;
  color: #525970;
  margin-top: 3px;
}
.neko-b-alert { color: #d93025; font-weight: 700; }

/* 右键深色圆角详情面板 */
.neko-panel {
  pointer-events: auto;
  position: fixed;
  z-index: 2147483002;
  width: 348px;
  background: rgba(21, 22, 29, .97);
  color: #e8eaed;
  border: 1px solid rgba(255, 255, 255, .12);
  border-radius: 16px;
  padding: 14px;
  box-shadow: 0 14px 40px rgba(0, 0, 0, .62);
  backdrop-filter: blur(12px);
  display: none;
  font-size: 12.5px;
}
.neko-panel.open { display: block; }
.neko-p-head { display: flex; align-items: center; gap: 6px; margin-bottom: 12px; }
.neko-p-title { font-weight: 700; font-size: 13.5px; color: #fff; white-space: nowrap; }
.neko-pill { font-size: 11px; padding: 2px 8px; border-radius: 99px; font-weight: 600; background: #2d264a; color: #c4b5fd; }
.neko-pill.eat { background: #1e3a5f; color: #7dd3fc; }
.neko-pill.wait { background: #4a3210; color: #fcd34d; }
.neko-pill.warn { background: #4c1d24; color: #fca5a5; }
.neko-p-model {
  margin-left: auto;
  font-size: 11px;
  color: #9aa0a6;
  max-width: 116px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.neko-x {
  background: rgba(255, 255, 255, .08);
  border: none;
  color: #cbd5e1;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  cursor: pointer;
  font-size: 14px;
  line-height: 1;
}
.neko-x:hover { background: rgba(255, 255, 255, .18); color: #fff; }

.neko-sec { margin-bottom: 11px; }
.neko-row { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 4px; }
.neko-lbl { color: #cbd5e1; font-weight: 600; }
.neko-val { font-weight: 700; font-variant-numeric: tabular-nums; }
.neko-sub { font-size: 11px; color: #94a3b8; display: flex; justify-content: space-between; gap: 6px; margin-top: 4px; }
.neko-bar { height: 7px; background: rgba(255, 255, 255, .1); border-radius: 99px; overflow: hidden; }
.neko-fill { height: 100%; border-radius: 99px; transition: width .35s; }

.neko-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 6px; }
.neko-card { background: rgba(255, 255, 255, .04); border: 1px solid rgba(255, 255, 255, .08); border-radius: 10px; padding: 8px 10px; }
.neko-c-k { font-size: 11px; color: #94a3b8; margin-bottom: 3px; }
.neko-c-v { font-size: 13.5px; font-weight: 700; color: #fff; font-variant-numeric: tabular-nums; }
.neko-c-s { font-size: 10.5px; color: #94a3b8; margin-top: 2px; }

.neko-alert-box {
  background: rgba(239, 68, 68, .14);
  border: 1px solid rgba(239, 68, 68, .4);
  color: #fca5a5;
  border-radius: 10px;
  padding: 7px 10px;
  font-size: 11.5px;
  margin-bottom: 10px;
  line-height: 1.4;
}
.neko-btns { display: grid; grid-template-columns: 1.15fr 1fr 1fr; gap: 7px; margin-top: 10px; }
.neko-btn {
  background: rgba(255, 255, 255, .07);
  color: #e2e8f0;
  border: 1px solid rgba(255, 255, 255, .1);
  border-radius: 9px;
  padding: 7px 6px;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
}
.neko-btn:hover { background: rgba(255, 255, 255, .14); }
.neko-btn.pri { background: linear-gradient(135deg, #6366f1, #8b5cf6); border: none; color: #fff; }
.neko-btn:disabled { opacity: .5; cursor: not-allowed; }

.neko-drawer {
  margin-top: 10px;
  padding-top: 10px;
  border-top: 1px solid rgba(255, 255, 255, .1);
  display: none;
  font-size: 11.5px;
  max-height: 268px;
  overflow-y: auto;
}
.neko-drawer.open { display: block; }
.neko-set-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 7px; color: #cbd5e1; gap: 8px; }
.neko-set-row input[type="range"] { width: 104px; accent-color: #8b5cf6; cursor: pointer; }
.neko-set-sep { height: 1px; background: rgba(255, 255, 255, .08); margin: 7px 0; }
.neko-select {
  background: rgba(255, 255, 255, .08);
  color: #e2e8f0;
  border: 1px solid rgba(255, 255, 255, .16);
  border-radius: 7px;
  padding: 3px 8px;
  font-size: 11.5px;
}
.neko-select option { background: #1e202b; color: #e2e8f0; }
.neko-hist-row {
  display: flex;
  justify-content: space-between;
  padding: 4px 0;
  border-bottom: 1px dashed rgba(255, 255, 255, .07);
  color: #cbd5e1;
  font-variant-numeric: tabular-nums;
}
.neko-chip-ok { color: #34d399; }
.neko-chip-no { color: #94a3b8; }
.neko-credit {
  margin-top: 8px;
  padding-top: 6px;
  border-top: 1px dashed rgba(255, 255, 255, .08);
  font-size: 10.5px;
  color: #94a3b8;
  text-align: center;
  line-height: 1.45;
}
.neko-credit a { color: #93c5fd; text-decoration: none; }
.neko-credit a:hover { text-decoration: underline; }
`;
