# Gemini 猫娘 HUD · Web 版 (`gemini-neko-web-hud`)

> 本项目为 **非官方社区网页移植版**，基于 MIT 开源项目 [**`yunjuanyunshu114-byte/antigravity-observer`**](https://github.com/yunjuanyunshu114-byte/antigravity-observer)（`gemini-neko-cockpit` v1.4.0）移植并适配至 **Gemini 网页端 (`https://gemini.google.com/`)**，完整保留原版 **经典紫瞳 / 粉金异瞳** 猫娘立绘与五帧交互手感，同时新增面向网页端与 `Gemini Bridge` 的真实额度抓取、消耗速率估算、审批守望与断流检测。

[![Version](https://img.shields.io/badge/version-v1.0.2-6366f1.svg)](https://github.com/for404cat/gemini-neko-web-hud/releases/latest)
[![Manifest](https://img.shields.io/badge/Chrome%20Extension-MV3-10b981.svg)](#安装方式)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)

---

## ✨ 功能特性

- **五帧桌面猫娘挂件（双内置皮肤 + 音效与连击彩蛋）**
  - 内置原版 **`💜 经典紫瞳`** 与 **`💗💛 粉金异瞳`** 两套五帧差分（`idle` / `eat` / `wait` / `xd` / `grin`），可在右键「⚙️ 设置」中实时切换；拖拽至屏幕左侧自动水平镜像朝内，支持四边自动吸附。
  - **左键摸头三段循环与 24 条洗牌台词**：在 `5h / 周额度进度条` ↔ `24 条无复读洗牌袋猫娘台词与摸头计数` ↔ `隐藏气泡` 间循环切换；内置 **弹跳 / 猫叫 / 小鸭** 3 套互动音效包，短时间 3 连戳触发 `grin` 彩蛋与粒子特效。
- **Gemini 网页官方真实额度 & 烧干速率（纯本地请求）**
  - 直接通过浏览器同源 Cookie 请求 `https://gemini.google.com/usage` 并解析 5h / 周额度池、剩余点数、独立重置倒计时与日限额池。
  - 自动计算单波消耗 / 回血（Δ）、近 1 小时 **5h 烧干速率（`%/h`）与预计见底时间**，并在 5h 窗口重置时桌面通知提醒。
  - **风控保护机制**：自动冷却（自动 120s / 手动 60s）、遇到 HTTP 429 指数退避、检测到账号异常/302 重定向自动触发风控熔断停止拉取。
- **生成态 / Gemini Bridge 深度审批守望 / 断流检测**
  - 通过 `MutationObserver` + `ResizeObserver` 实时感知页面生成态、Gemini 原生权限确认卡片与 **`Gemini Bridge` 闭源悬浮审批浮层**；待审批时自动切 `wait` 帧、亮琥珀指示点、闪烁标签页标题 `[待审批]`，并支持自定义 **提醒方式（声音+桌面通知 / 仅桌面 / 仅声音 / 仅气泡）**、独立 **提醒音量** 及 **一键测试提醒**。
  - 点击系统桌面通知可直接切回并聚焦对应 Gemini 标签页；生成期间若超过 **50 秒** 无文本增量，触发专属断流告警音与疑似断流提醒。
- **上下文估算与多标签页同步**
  - 实时统计当前会话轮数、近似 Token 占用与每轮思考/输出耗时，并在多个 `gemini.google.com` 标签页间同步用量快照。

## 🔒 隐私与运行边界

- 本扩展 **100% 运行在本地浏览器内**，没有任何第三方遥测或外部服务器上传。
- 额度、历史记录与偏好仅保存在 `chrome.storage.local`。
- 注：网页端 DOM 结构或 `/usage` 页面格式随 Google 更新可能变化，如遇解析失败可通过右键面板查看错误并在 Issue 反馈。

## 📦 安装方式

### 方式一：直接下载 Release 压缩包（推荐）
1. 前往 [**Releases 页面**](https://github.com/for404cat/gemini-neko-web-hud/releases/latest) 下载 `gemini-neko-web-hud-v1.0.2.zip` 并解压到本地任意固定文件夹。
2. 打开 Chrome / Edge 地址栏访问 `chrome://extensions/`。
3. 打开右上角 **开发者模式（Developer mode）**。
4. 点击 **加载已解压的扩展程序（Load unpacked）**，选择解压后的 `gemini-neko-web-hud` 文件夹。
5. 打开或刷新 `https://gemini.google.com/` 即可在右下角看到猫娘挂件。

### 方式二：Git 克隆源码
```bash
git clone https://github.com/for404cat/gemini-neko-web-hud.git
```
然后在 `chrome://extensions/` 开启开发者模式并加载克隆下来的文件夹即可。

## 📝 更新日志

- **v1.0.2**
  - 深度适配 **Gemini Bridge 审批守望**：支持检测闭源 Shadow DOM 悬浮审批浮层、原生权限卡片及劫持态确认按钮，区分 `Bridge` 与原生来源并防止手动展开底部栏误触发。
  - 升级 **提醒与桌面通知系统**：新增提醒方式切换（声音+桌面 / 仅桌面 / 仅声音 / 仅气泡）、独立提醒音量滑块、一键「测试提醒」按钮、专属断流告警音 `stall_alert.wav`，并在自播提示音时静默系统默认通知音；点击系统通知可直达对应标签页。
  - **摸头互动升级**：台词扩充至 **24 条**，改用 Fisher-Yates 洗牌袋算法消除步长共振复读。
- **v1.0.1**
  - 修复 Gemini 新版 DOM 生成态与审批态检测，引入 `MutationObserver` 降低延迟；新增左侧贴边镜像翻转、桌面三段点击循环、帧过渡动画与 3 套 MIT 互动音效包。
- **v1.0.0**
  - 首个开源版本发布：双皮肤五帧猫娘挂件、`/usage` 官方额度解析、烧干速率估算与风控熔断。

## 🙏 开源参考与致谢

本项目移植并参考了以下优秀的 MIT 开源项目，在此致以诚挚感谢：

- [**`yunjuanyunshu114-byte/antigravity-observer`**](https://github.com/yunjuanyunshu114-byte/antigravity-observer) — 原项目作者（MIT License），提供了本扩展使用的经典紫瞳与粉金异瞳猫娘五帧立绘、Logo 及核心挂件交互、气泡与额度观测体验设计。
- [**`MeteorNOX/DeepSeek-Balance-Whale-Widget`**](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget) — 上游挂件交互手感、思考气泡与边缘吸附灵感来源。
- [**`Void-LifeStream/dsh-gemini-kitten-widget`**](https://github.com/Void-LifeStream/dsh-gemini-kitten-widget) — 上游 Gemini 猫娘挂件视觉与额度展示灵感来源。

## 📄 开源协议

基于 [**MIT License**](./LICENSE) 开源，分发与二次修改请同时保留原作者与移植作者的版权及许可声明。
