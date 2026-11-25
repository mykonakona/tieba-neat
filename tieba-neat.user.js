// ==UserScript==
// @name         贴吧清爽宽屏 Tieba Neat
// @namespace    tieba-neat
// @version      0.6.15
// @description  仅适用于新版贴吧桌面布局：宽屏居中、统一背景与文字配色，隐藏广告和推荐栏目，可切换首页关注 / 推荐
// @author       mykonakona
// @match        *://tieba.baidu.com/*
// @run-at       document-start
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @license      MIT
// ==/UserScript==

(function () {
  'use strict';

  const BLOCKS = [
    { id: 'rightSidebar', name: '右侧栏（首页 / 吧页 / 个人页 / 帖子页）', on: true,
      sel: '.home-page-wrapper .right-nav-bar, .frs-right-sidebar, .usercenter-content-wrapper > .right-nav-bar, .pb-page-wrapper .right-nav-bar' },
    { id: 'ads', name: '广告 / 下载 App 引导', on: true,
      sel: '.ad-banner-wrapper, .feed-ad-container, .feed-ad-placeholder, [data-key^="ad__"], .tb-ad-wrap, .native-ad-wrap, .brise-pb-ad, .dasense-ad, .ad-container, .app-download-box, .tb-bottom-banner' },
    { id: 'topExtras', name: '顶部推广图标（保留消息）', on: true,
      sel: '.top-nav-bar :is(.menu-item, [class*="menu-item"]):not(:has(use[*|href*="message" i], use[*|href*="feedback" i], use[*|href*="back_old" i])), .top-nav-bar .menu-list:has(use[*|href*="message" i]) > :not(:has(use[*|href*="message" i], use[*|href*="feedback" i], use[*|href*="back_old" i]))' },
    { id: 'profileTools', name: '个人主页「常用功能」推广', sel: '.usercenter-page-wrapper .usual-function-wrapper', on: true },
    { id: 'leftNav', name: '左侧导航栏', sel: '.pc-main-page-layout .left-content, .pc-main-page-layout .collapse-btn', on: false },
  ];

  const CONFIG_VERSION = 13;

  const DEFAULTS = {
    version: CONFIG_VERSION,
    wide: true,
    pageWidth: '2560px',
    colWidth: '1320px',
    mediaWidth: '820px',
    blocks: Object.fromEntries(BLOCKS.map((b) => [b.id, b.on])),
    keywords: ['最有料', '相关推荐', '猜你喜欢', '为你推荐', '大家都在看', '大家都在搜'],
    bgOn: true,
    bgColor: '#f2f3f5',
    feedMode: 'all',
  };

  function loadCfg() {
    const saved = GM_getValue('cfg', {});
    const out = { ...DEFAULTS, ...saved, blocks: { ...DEFAULTS.blocks, ...(saved.blocks || {}) } };
    if (!saved.version || saved.version < 7) {
      for (const k of ['homeSidebar', 'hotTopic', 'hotForum', 'frsSidebar', 'profileSidebar', 'postSidebar']) delete out.blocks[k];
      out.blocks.rightSidebar = true;
      if (!saved.colWidth || saved.colWidth === '1200px') out.colWidth = DEFAULTS.colWidth;
    }
    if (!saved.version || saved.version < 9) {
      out.bgOn = true;
      if (!saved.bgColor || /^auto$/i.test(saved.bgColor)) out.bgColor = DEFAULTS.bgColor;
    }
    if (!saved.version || saved.version < 10) {
      if (/^#(e7e9ec|202124)$/i.test(out.bgColor || '')) out.bgColor = DEFAULTS.bgColor;
    }
    if (!saved.version || saved.version < 11) {
      out.blocks = { ...DEFAULTS.blocks, leftNav: !!(saved.blocks && saved.blocks.leftNav) };
      out.keywords = DEFAULTS.keywords;
      delete out.selectors;
    }
    if (!saved.version || saved.version < 13) {
      const follow = saved.feedFollowed;
      const rec = saved.feedRecommended;
      out.feedMode = follow === true && rec === false ? 'follow'
        : follow === false && rec === true ? 'recommended'
          : 'all';
    }
    delete out.feedFollowed;
    delete out.feedRecommended;
    if (saved.version !== CONFIG_VERSION) {
      out.version = CONFIG_VERSION;
      GM_setValue('cfg', out);
    }
    return out;
  }
  let cfg = loadCfg();
  const cssLen = (v, fallback) => (v && CSS.supports('width', v) ? v : fallback);
  const saveCfg = () => GM_setValue('cfg', cfg);

  const isDarkTheme = () => !!document.documentElement?.classList.contains('darkmode')
    || !!document.querySelector('.pc-main-page-layout.dark-layout');
  function bgColor() {
    const raw = (cfg.bgColor || '').trim();
    if (!raw || /^auto$/i.test(raw)) return isDarkTheme() ? '#0d0e10' : '#f2f3f5';
    return CSS.supports('color', raw) ? raw : '';
  }
  let colorCtx;
  function isDarkColor(c) {
    if (!c) return false;
    try {
      colorCtx ||= document.createElement('canvas').getContext('2d');
      colorCtx.fillStyle = '#000000';
      colorCtx.fillStyle = c;
      const v = String(colorCtx.fillStyle);
      let r, g, b, a = 1;
      if (v[0] === '#') {
        r = parseInt(v.slice(1, 3), 16); g = parseInt(v.slice(3, 5), 16); b = parseInt(v.slice(5, 7), 16);
      } else {
        const m = v.match(/([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?/);
        if (!m) return false;
        [r, g, b] = m.slice(1, 4).map(Number);
        if (m[4] != null) a = Number(m[4]);
      }
      if (a < 1) { r = r * a + 255 * (1 - a); g = g * a + 255 * (1 - a); b = b * a + 255 * (1 - a); }
      const lin = (x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
      return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b) < 0.25;
    } catch {
      return false;
    }
  }

  const BASE_CSS = `
[data-tn-hide] { display: none !important; }
.top-nav-bar .home-icon { display: none !important; }
.top-nav-bar .home-icon-min { display: block !important; width: 34px !important; height: 34px !important; }
.top-nav-bar .tb-home { width: 34px !important; }
.top-nav-bar .search-mid { max-width: min(800px, 55vw) !important; }
html.tn-top-center .top-nav-bar .search-mid { transform: translateX(var(--tn-search-shift, 0px)); }
#tn-post-nav { position: fixed; top: 0; bottom: 0; left: var(--tn-post-nav-left, 4px); z-index: 10; width: 40px; pointer-events: none; }
#tn-post-nav :is(a, button) { position: absolute; left: 0; pointer-events: auto; box-sizing: border-box; display: flex; align-items: center; justify-content: center; width: 40px; height: 40px; padding: 0; border: 0; border-radius: 50%; background: transparent; color: var(--cos-color-text, #50525c); text-decoration: none; cursor: pointer; transition: background-color .15s ease; }
#tn-post-nav .tn-post-back { top: var(--tn-post-top, 80px); }
#tn-post-nav .back-top { top: var(--tn-post-lower, calc(100vh - 55px)); }
#tn-post-nav svg { display: block; }
#tn-post-nav .back-icon { width: 19px; height: 19px; }
#tn-post-nav .back-top-icon { width: 23px; height: 23px; }
#tn-post-nav [hidden] { display: none !important; }
#tn-post-nav :is(a, button):hover { background: rgba(0, 0, 0, .07); }
html.tn-dark-bg #tn-post-nav :is(a, button):hover { background: rgba(255, 255, 255, .16); }
#tn-post-nav :is(a, button):focus-visible { outline: 2px solid #4070ff; }
html.tn-light-bg :is(.frs-page-wrap, .home-page-wrapper:where(:not(.search-page-wrapper *)), .pc-pb-box > .container) .floating-buttons .back-icon,
html.tn-light-bg #tn-post-nav .back-icon { filter: brightness(0) opacity(.8); }
.tn-forum-follow { cursor: pointer; margin-right: 20px; }
.forum-operate:has(.tn-hide-native-sign) > .tn-forum-follow { margin-right: 0; }
.tn-hide-native-sign { display: none !important; }
@media (max-width: 900px) {
  .frs-page-wrap .head-pic-area .forum-info-wrapper:not(.single-forum-info-wrapper):has(.tn-forum-follow) { padding-inline: 12px !important; }
  .frs-page-wrap .head-pic-area .forum-info-wrapper:not(.single-forum-info-wrapper):has(.tn-forum-follow) > .forum-info { width: auto !important; min-width: 0; flex: 1 1 0%; }
  .frs-page-wrap .head-pic-area .forum-info-wrapper:has(.tn-forum-follow) .forum-desc { width: auto !important; min-width: 0; flex: 1 1 0%; }
  .frs-page-wrap .head-pic-area .forum-info-wrapper:has(.tn-forum-follow) :is(.forum-name, .forum-data) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%; }
  .frs-page-wrap .head-pic-area .forum-info-wrapper:not(.single-forum-info-wrapper):has(.tn-forum-follow) > .forum-operate { flex: 0 0 auto; margin-left: 8px; }
  .frs-page-wrap .head-pic-area .tn-forum-follow { margin-right: 8px; }
  .frs-page-wrap .head-pic-area .forum-operate:has(.tn-hide-native-sign) > .tn-forum-follow { margin-right: 0; }
  .frs-page-wrap .head-pic-area .forum-operate:has(.tn-forum-follow) > .publish { margin-left: 8px; }
}
.pb-page-wrapper:has(#tn-post-nav) .pc-pb-box > .container > .floating-buttons { display: none !important; }
#tn-feed-empty { padding: 48px 0; text-align: center; font-size: 14px; color: var(--cos-color-text-minor, #848691); }
#tn-feed-tools { position: sticky; top: 0; z-index: 3; display: flex; flex-wrap: wrap; align-items: center; gap: 6px 12px; padding: 6px 0; background: var(--tn-bg, var(--cos-color-bg-page, #fff)); color: var(--cos-color-text-tiny, #50525c); font-size: 13px; }
#tn-feed-refresh { --tn-feed-accent: var(--cos-color-text-primary, #4070ff); border: 0; border-radius: 999px; padding: 6px 12px; background: color-mix(in srgb, var(--tn-feed-accent) 12%, transparent); color: var(--cos-color-text-link, #304cbf); font: inherit; font-weight: 500; cursor: pointer; }
#tn-feed-refresh:disabled { opacity: .65; cursor: default; }
#tn-feed-refresh:not(:disabled):hover { background: color-mix(in srgb, var(--tn-feed-accent) 20%, transparent); }
html.darkmode:not(.tn-light-bg, .tn-dark-bg) #tn-feed-tools { background: var(--cos-color-bg-page, #121314); }
html.darkmode:not(.tn-light-bg, .tn-dark-bg) #tn-feed-refresh { color: #a1b7ff; }
.search-page-wrapper .tab { --tn-search-control-size: var(--tn-fab, 36px); box-sizing: border-box; align-items: center; justify-content: flex-start !important; flex-wrap: wrap; gap: 4px 8px; padding-block: 8px !important; }
html.tn-search-back-gutter .search-page-wrapper .tab { --tn-search-row-top: 20px; padding-block-start: var(--tn-search-row-top) !important; }
.search-page-wrapper .tab > .floating-buttons { display: contents !important; }
.search-page-wrapper .tab > .floating-buttons > :is(.back-btn, .back-top) { flex: none; width: var(--tn-search-control-size) !important; height: var(--tn-search-control-size) !important; margin: 0 !important; background: transparent !important; }
.search-page-wrapper .tab > .floating-buttons > .back-btn { position: static !important; }
html.tn-search-back-gutter .search-page-wrapper .tab > .floating-buttons > .back-btn {
  position: absolute !important;
  inset: var(--tn-search-row-top) auto auto calc(-2px - var(--tn-search-control-size)) !important;
}
.search-page-wrapper .tab > .floating-buttons > .back-top {
  position: fixed !important;
  inset: auto auto 22px max(var(--tn-search-scroll-left, 4px), calc(var(--tn-search-tab-left, 42px) - var(--tn-fab, 36px) - 2px)) !important;
}
.search-page-wrapper .tab > .floating-buttons > :is(.back-btn, .back-top):hover { background: color-mix(in srgb, var(--cos-color-text, #50525c) 12%, transparent) !important; }
.search-page-wrapper .tab > .floating-buttons :is(.back-icon, .back-top-icon) { width: 20px !important; height: 20px !important; }
html.tn-light-bg .search-page-wrapper .tab :is(.back-icon, .back-top-icon) { filter: brightness(0) opacity(.8); }
html.tn-dark-bg .search-page-wrapper .tab :is(.back-icon, .back-top-icon) { filter: brightness(0) invert(1); }
.search-page-wrapper .tab .card-tab-wrapper { padding: 0 !important; }
.search-page-wrapper .tab .card-tab { height: auto !important; margin: 0 !important; gap: clamp(4px, 1vw, 10px); }
.search-page-wrapper .tab .card-tab .tab-item { box-sizing: border-box; min-height: var(--tn-search-control-size); margin: 0 !important; padding-inline: clamp(8px, 1.5vw, 16px) !important; border-radius: 999px; white-space: nowrap; text-decoration: none; }
.search-page-wrapper .tab .tab-item::after { display: none !important; }
.search-page-wrapper .tab .card-tab .tab-item:is(:hover, .active) { background: color-mix(in srgb, var(--cos-color-text-primary, #4070ff) 16%, transparent); }
.search-page-wrapper .tab .tab-item.active { font-weight: 700; }
:is(#tn-feed-refresh, .search-page-wrapper .tab .tab-item):focus-visible { outline: 2px solid var(--cos-color-text-primary, #4070ff); outline-offset: -2px; }
`;

  function buildCss() {
    const out = [BASE_CSS];
    const b = cfg.blocks;
    const hideSels = BLOCKS.filter((x) => b[x.id]).map((x) => x.sel);
    for (const s of hideSels) {
      out.push(`:is(${s}) { display: none !important; }`);
    }

    if (b.leftNav) {
      out.push(`.pc-main-page-layout .content-container .main-content { width: 100% !important; margin-left: 0 !important; }`);
    }

    if (cfg.wide) {
      const sidebarsShown = !b.rightSidebar;
      const slot = sidebarsShown ? 'calc(332px + var(--tn-side-gap))' : '0px';
      const nav = b.leftNav ? '0px' : 'var(--tn-nav)';
      const navMedia = b.leftNav ? '' : `
@media (max-width: 1006px) { :root { --tn-nav: 211px; } }
@media (max-width: 900px) { :root { --tn-nav: 199px; } }`;
      out.push(`
:root {
  --tn-page: ${cssLen(cfg.pageWidth, '100vw')};
  --tn-col: ${cssLen(cfg.colWidth, '100%')};
  --tn-media: ${cssLen(cfg.mediaWidth, '100%')};
  --tn-gutter: clamp(40px, 2.2vw, 44px);
  --tn-fab: calc(var(--tn-gutter) - 4px);
  --tn-nav: ${b.leftNav ? '0px' : '261px'};
  --tn-side-gap: 36px;
  --tn-scrollbar: 16px;
  --tn-content: min(var(--tn-col), calc(min(100vw, var(--tn-page)) - ${nav} - var(--tn-gutter) - var(--tn-gutter) - var(--tn-scrollbar)));
}${navMedia}
.pc-main-page-layout .content-container { max-width: var(--tn-page) !important; }
.pc-main-page-layout .main-content { min-width: 0 !important; }
@media screen and (min-width: 1920px) {
  .top-nav-bar { width: min(100vw, var(--tn-page)) !important; }
}
${b.leftNav ? '' : `
.pc-main-page-layout .content-container .left-content { box-sizing: border-box !important; flex: 0 0 var(--tn-nav) !important; width: var(--tn-nav) !important; }
.pc-main-page-layout .content-container .main-content { flex: 1 1 0% !important; margin-left: 0 !important; width: auto !important; }
.pc-main-page-layout .content-container .left-content.is-collapsed ~ .main-content { margin-left: calc(var(--tn-nav) * -1) !important; }
html.tn-screen-center .pc-main-page-layout .content-container .left-content.is-collapsed ~ .main-content
  :is(.home-page-wrapper > .container, .frs-page-wrap, .usercenter-page-wrapper, .pb-page-wrapper) { left: 0 !important; }
`}

.frs-page-wrap,
.usercenter-page-wrapper,
.pb-page-wrapper {
  width: min(100%, calc(var(--tn-content) + ${slot} + var(--tn-gutter) + var(--tn-gutter))) !important;
  margin-inline: auto !important;
}
html.tn-screen-center :is(.home-page-wrapper > .container, .frs-page-wrap, .usercenter-page-wrapper, .pb-page-wrapper) {
  position: relative !important;
  left: calc(var(--tn-nav) / -2) !important;
}
.pc-main-page-layout .content-container .left-content { z-index: 9 !important; }

.home-page-wrapper > .container {
  box-sizing: border-box !important;
  flex-wrap: wrap !important;
  align-items: flex-start !important;
  justify-content: center !important;
  column-gap: 0 !important;
  width: 100% !important;
  max-width: calc(var(--tn-content) + ${slot} + var(--tn-gutter) + var(--tn-gutter)) !important;
  margin-inline: auto !important;
  padding-top: 20px !important;
  padding-inline: var(--tn-gutter) !important;
}
.search-page-wrapper .home-page-wrapper > .container { padding-top: 0 !important; }
.home-page-wrapper .center-content {
  flex: 0 1 var(--tn-content) !important;
  width: var(--tn-content) !important;
  min-width: 0 !important;
  max-width: 100% !important;
  margin-right: 0 !important;
}
.home-page-wrapper .center-content .thread-container { margin-top: 0 !important; }
.home-page-wrapper .thread-title,
.frs-feed-list .thread-title,
.usercenter-content-wrapper .thread-title { font-size: 15px !important; }
.home-page-wrapper .right-nav-bar {
  flex: 0 0 332px !important;
  width: 332px !important;
  max-width: 100% !important;
  margin-left: var(--tn-side-gap) !important;
}

.frs-page-wrap .frs-page-container {
  box-sizing: border-box !important;
  width: 100% !important;
  max-width: calc(var(--tn-content) + ${slot} + var(--tn-gutter) + var(--tn-gutter)) !important;
  margin-inline: auto !important;
  padding-top: 20px !important;
  padding-inline: var(--tn-gutter) !important;
}
.frs-page-wrap .frs-page-container :is(.head-pic-area, .forum-head-container) {
  width: var(--tn-content) !important;
  max-width: 100% !important;
}
.frs-page-wrap .frs-page-container .head-pic-area { padding-top: 0 !important; }
.frs-page-container.tn-centered :is(.head-pic-area, .forum-head-container),
.usercenter-page-wrapper.tn-centered .user-top-info-wrapper { margin-inline: auto !important; }
.frs-page-wrap .frs-page-container .frs-main-container {
  flex-wrap: wrap !important;
  align-items: flex-start !important;
  justify-content: center !important;
  column-gap: 0 !important;
}
.frs-page-wrap .frs-page-container .frs-main-container .left-container {
  flex: 0 1 var(--tn-content) !important;
  width: var(--tn-content) !important;
  min-width: 0 !important;
  max-width: 100% !important;
}
.frs-page-wrap .frs-page-container .frs-main-container .frs-right-sidebar {
  flex: 0 0 332px !important;
  width: 332px !important;
  max-width: 100% !important;
  margin-left: var(--tn-side-gap) !important;
}

.usercenter-page-wrapper > :is(.user-information-wrapper, .usercenter-content-wrapper) {
  box-sizing: border-box !important;
  width: 100% !important;
  max-width: calc(var(--tn-content) + ${slot} + var(--tn-gutter) + var(--tn-gutter)) !important;
  margin-inline: auto !important;
  padding-inline: var(--tn-gutter) !important;
}
.usercenter-page-wrapper .usercenter-content-wrapper {
  flex-wrap: wrap !important;
  align-items: flex-start !important;
  justify-content: center !important;
  column-gap: 0 !important;
}
.usercenter-page-wrapper .user-information-wrapper { margin-top: 20px !important; }
.usercenter-page-wrapper .user-information-wrapper .user-top-info-wrapper {
  width: var(--tn-content) !important;
  max-width: 100% !important;
}
.usercenter-page-wrapper .usercenter-content-wrapper > .center-content {
  flex: 0 1 var(--tn-content) !important;
  width: var(--tn-content) !important;
  min-width: 0 !important;
  max-width: 100% !important;
}
.usercenter-page-wrapper .usercenter-content-wrapper > .right-nav-bar {
  flex: 0 0 332px !important;
  width: 332px !important;
  max-width: 100% !important;
  margin-left: var(--tn-side-gap) !important;
}

.pb-page-wrapper .pc-pb-box > .container {
  box-sizing: border-box !important;
  flex-wrap: wrap !important;
  align-items: flex-start !important;
  justify-content: center !important;
  column-gap: 0 !important;
  width: 100% !important;
  max-width: calc(var(--tn-content) + ${slot} + var(--tn-gutter) + var(--tn-gutter)) !important;
  margin-inline: auto !important;
  padding-inline: var(--tn-gutter) !important;
}
.pb-page-wrapper .pc-pb-box > .container > .center-content {
  flex: 0 1 var(--tn-content) !important;
  width: var(--tn-content) !important;
  min-width: 0 !important;
  max-width: 100% !important;
  margin-inline: 0 !important;
  padding-top: 20px !important;
}
.pb-page-wrapper .pc-pb-title .pb-title { font-size: 15px !important; line-height: 1.45 !important; }
.pb-page-wrapper .pc-pb-box > .container > .right-nav-bar {
  flex: 0 0 332px !important;
  width: 332px !important;
  max-width: 100% !important;
  margin-left: var(--tn-side-gap) !important;
}
.pb-page-wrapper .pc-pb-box > .container { min-width: 0 !important; }
:is(.pb-title-wrap, .pc-pb-title) {
  box-sizing: border-box !important;
  width: 100% !important;
  max-width: 100% !important;
  min-width: 0 !important;
  margin-inline: 0 !important;
}
.pb-page-wrapper .image-text > div:has(> .art-video-player) {
  max-width: min(100%, var(--tn-media)) !important;
}
.pb-page-wrapper .image-text :is(.art-video-player, video) {
  width: 100% !important;
  max-width: 100% !important;
}
.thread-card .thread-image,
.pb-content-wrap .image-card-wrapper { max-width: min(100%, var(--tn-media)) !important; }
.pb-content-wrap :is(img:not(.emoji-img), video) { max-width: 100% !important; height: auto; }

.frs-page-wrap .floating-buttons,
.home-page-wrapper:where(:not(.search-page-wrapper *)) .floating-buttons,
.pc-pb-box > .container .floating-buttons {
  left: 2px !important;
  width: var(--tn-fab) !important;
}
:is(.frs-page-wrap, .home-page-wrapper:where(:not(.search-page-wrapper *)), .pc-pb-box > .container) .floating-buttons :is(.back-btn, .back-top) {
  width: var(--tn-fab) !important;
  height: var(--tn-fab) !important;
}
:is(.frs-page-wrap, .home-page-wrapper:where(:not(.search-page-wrapper *)), .pc-pb-box > .container) .floating-buttons :is(.back-icon, .icon, .icon-back-top, .back-top-icon) {
  width: 70% !important;
  height: 70% !important;
}
#tn-post-nav { width: var(--tn-fab); }
#tn-post-nav :is(a, button) { width: var(--tn-fab); height: var(--tn-fab); }
#tn-post-nav :is(.back-icon, .back-top-icon) { width: 70%; height: 70%; }
.usercenter-page-wrapper .router-back-wrapper { width: var(--tn-fab) !important; }
.usercenter-page-wrapper .router-back-wrapper :is(.router-back, .back-top) {
  width: var(--tn-fab) !important;
  height: var(--tn-fab) !important;
}
:is(.frs-page-wrap, .home-page-wrapper:where(:not(.search-page-wrapper *)), .pc-pb-box > .container) .floating-buttons :is(.back-btn, .back-top),
.usercenter-page-wrapper .router-back-wrapper :is(.router-back, .back-top) {
  background: transparent !important;
  box-shadow: none !important;
  border: 0 !important;
  border-radius: 50% !important;
  transition: background-color .15s ease;
}
:is(.frs-page-wrap, .home-page-wrapper:where(:not(.search-page-wrapper *)), .pc-pb-box > .container) .floating-buttons :is(.back-btn, .back-top):hover,
.usercenter-page-wrapper .router-back-wrapper :is(.router-back, .back-top):hover {
  background: rgba(0, 0, 0, .07) !important;
}
html.tn-dark-bg :is(.frs-page-wrap, .home-page-wrapper:where(:not(.search-page-wrapper *)), .pc-pb-box > .container) .floating-buttons :is(.back-btn, .back-top):hover,
html.tn-dark-bg .usercenter-page-wrapper .router-back-wrapper :is(.router-back, .back-top):hover {
  background: rgba(255, 255, 255, .16) !important;
}
.usercenter-page-wrapper .router-back-wrapper .back-top { left: 0 !important; }
.usercenter-page-wrapper .router-back-wrapper :is(.icon, .back-top-icon) {
  width: 70% !important;
  height: 70% !important;
}
html.tn-home-back .home-page-wrapper:where(:not(.search-page-wrapper *)) .floating-buttons {
  position: fixed !important;
  top: auto !important;
  bottom: 22px !important;
  left: var(--tn-home-back-left) !important;
}
html.tn-home-back .home-page-wrapper:where(:not(.search-page-wrapper *)) .floating-buttons .back-top {
  position: static !important;
  top: auto !important;
}
html.tn-back-fixed .usercenter-page-wrapper .router-back-wrapper {
  left: var(--tn-back-left) !important;
}
html.tn-reply-fixed .pb-page-wrapper .fixed-bottom {
  left: var(--tn-reply-left) !important;
  right: auto !important;
  width: var(--tn-content) !important;
  max-width: 100% !important;
  margin-left: 0 !important;
}
`);
    }
    if (cfg.bgOn) {
      const color = bgColor();
      if (color) {
        out.push(`
:root {
  --tn-bg: ${color};
  --cos-color-bg: ${color} !important;
  --cos-color-bg-page: ${color} !important;
  --cos-color-bg-raised: ${color} !important;
  --cos-color-bg-card: ${color} !important;
  --cos-color-bg-dialog: ${color} !important;
  --cos-color-bg-tiny: ${color} !important;
}
html, body, .pc-main-page-layout, .content-container, .main-content,
.top-bar-wrapper, .top-nav-bar,
.top-nav-bar :is(.search-mid, .search-bar, .tb-input, input),
.pc-main-page-layout .left-content,
.home-page-wrapper, .home-page-wrapper > .container, .home-page-wrapper .thread-container,
.home-page-wrapper .center-content,
.frs-page-wrap, .frs-page-container, .frs-main-container,
.frs-page-container :is(.head-pic-area, .forum-head-container, .left-container),
.frs-feed-list, .feed-list-container, .sticky-area,
.usercenter-page-wrapper, .user-information-wrapper, .user-top-info-wrapper,
.usercenter-content-wrapper, .usercenter-content-wrapper > .center-content,
.tab-content-wrapper, .thread-list-wrapper,
.pb-page-wrapper, .pc-pb-box, .pc-pb-box > .container,
.pc-pb-box > .container > .center-content, .pb-content-wrap,
.pc-pb-title, .pc-pb-reply-top, .card-tab, .card-tab-wrapper, .pb-comment-item, .pb-rich-text,
.pb-page-wrapper :is(.fixed-bottom, .pc-pb-reply),
.pc-pb-box input, .pc-pb-box textarea,
.thread-card-wrapper, .thread-card, .thread-content, .virtual-list-item,
.center-content section, .thread-container section, .usercenter-content-wrapper section,
.right-nav-bar, .right-nav-wrapper, .right-area-wrapper, .frs-right-sidebar, .frs-sidebar,
.right-nav-bar section, .right-area-wrapper section, .frs-sidebar section,
.qrcode-login-card, .hot-topic-wrapper, .bar-wrap, .forum-card-wrapper,
.search-page-wrapper :is(.tab, .search-tab-content, .fuzzy-user-card-list, .usercard-component),
.top-nav-bar .search-list {
  background-color: var(--tn-bg) !important;
}
.search-page-wrapper :is(.tab .tab-item, .user-wrap .name-wrap),
.top-nav-bar .search-mid .search-box { color: var(--cos-color-text) !important; }
.search-page-wrapper .tab .tab-item.active { color: var(--cos-color-text-link) !important; }
.search-page-wrapper .user-wrap :is(.user-info-wrap, .tieba-id > span, .relevant-user),
.top-nav-bar .search-mid .search-box::placeholder { color: var(--cos-color-text-tiny) !important; }
html.tn-dark-bg :is(.head-name, .user-name, .author-name) { color: hsla(0,0%,100%,.8) !important; }
html.tn-light-bg :is(.head-name, .user-name, .author-name) { color: #000311 !important; }
html.tn-dark-bg body {
  color: hsla(0,0%,100%,.8) !important;
  --cos-color-text: hsla(0,0%,100%,.8) !important;
  --cos-color-text-tiny: hsla(0,0%,100%,.6) !important;
  --cos-color-text-minor: hsla(0,0%,100%,.50196) !important;
  --cos-color-text-slim: hsla(0,0%,100%,.50196) !important;
  --cos-color-text-slimer: hsla(0,0%,100%,.4) !important;
  --cos-color-text-primary: #7da0ff !important;
  --cos-color-text-link: #7da0ff !important;
}
html.tn-light-bg body {
  color: #000311 !important;
  --cos-color-text: #000311 !important;
  --cos-color-text-tiny: #50525c !important;
  --cos-color-text-minor: #848691 !important;
  --cos-color-text-slim: #a9abb4 !important;
  --cos-color-text-slimer: #b7b9c1 !important;
  --cos-color-text-primary: #4070ff !important;
  --cos-color-text-link: #304cbf !important;
}
`);
      }
    }
    return out.join('\n');
  }

  let styleEl;
  function applyCss() {
    const root = document.documentElement;
    if (!root) return;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'tn-style';
    }
    const css = buildCss();
    const bg = cfg.bgOn ? bgColor() : '';
    const darkBg = !!bg && isDarkColor(bg);
    root.classList.toggle('tn-dark-bg', darkBg);
    root.classList.toggle('tn-light-bg', !!bg && !darkBg);
    if (styleEl.textContent !== css) styleEl.textContent = css;
    if (!styleEl.isConnected) (document.head || root).appendChild(styleEl);
  }

  const LAYOUT = [
    'html', 'body', '.pc-main-page-layout', '.content-container', '.main-content', '.left-content',
    '.home-page-wrapper', '.home-page-wrapper > .container', '.center-content', '.thread-container',
    '.right-nav-bar', '.right-nav-wrapper', '.frs-page-wrap', '.frs-page-container', '.frs-main-container',
    '.left-container', '.frs-feed-list', '.feed-list-container', '.frs-right-sidebar', '.frs-sidebar',
    '.pb-page-wrapper', '.pc-pb-box', '.pc-pb-box > .container', '.pb-page-wrapper > .container',
    '.usercenter-page-wrapper', '.user-information-wrapper', '.usercenter-content-wrapper',
    '.usercenter-content-wrapper > .right-nav-bar', '.tab-content-wrapper', '.thread-list-wrapper',
    '.search-page-wrapper', '.search-page-wrapper .tab', '.search-tab-content', '.user-wrap',
  ].join(',');
  const PROTECT = LAYOUT + ',.top-nav-bar,.head-pic-area,.sticky-area,.pb-content-wrap,.pb-comment-item,.pb-title-wrap,.pc-pb-title,.pc-pb-reply-top';
  const USER_TEXT = '.pb-rich-text,.pb-text-wrapper,.pb-lzl-item,.thread-title,.thread-content,.pb-title,.rule-content,.intro-content,.user-intro,.user-information-wrapper,.search-page-wrapper .usercard-component,[contenteditable],#tn-root';
  const LIST_ITEM = '.thread-card-wrapper,.virtual-list-item,.pb-comment-item';
  const STATE_CLS = /^(active|avtive|hover|focus|selected|show|open|is-|has-|sf-|tn-)/;

  const norm = (s) => s.replace(/[\s>›»<«|·•:：\-—_/\\()（）[\]【】]/g, '').replace(/\d+$/, '');

  const stableClasses = (el) => [...el.classList].filter((c) => !STATE_CLS.test(c));

  function hasSimilarSibling(node) {
    const cls = stableClasses(node);
    if (!cls.length) return false;
    return [...node.parentElement.children].some(
      (s) => s !== node && s.tagName === node.tagName && stableClasses(s).some((c) => cls.includes(c)),
    );
  }

  function findSection(titleEl) {
    const pathSigs = new Set();
    const addSigs = (el) => stableClasses(el).forEach((c) => pathSigs.add(`${el.tagName.toLowerCase()}.${CSS.escape(c)}`));

    let node = titleEl;
    for (let depth = 0; depth < 12; depth++) {
      addSigs(node);
      const p = node.parentElement;
      if (!p || p.matches(LAYOUT)) break;
      if ([...p.querySelectorAll(PROTECT)].some((e) => !node.contains(e))) break;
      if (hasSimilarSibling(node)) break;
      const sibs = [...p.children].filter((s) => s !== node);
      const sigSel = [...pathSigs].join(',');
      if (sigSel && sibs.some((s) => s.matches(sigSel) || s.querySelector(sigSel))) break;
      if (sibs.filter((s) => s.matches(LIST_ITEM) || s.querySelector(LIST_ITEM)).length >= 2) break;
      node = p;
    }
    if (node.matches(PROTECT) || node.querySelector(PROTECT)) return null;
    return node;
  }

  let kwSet = new Set();
  let titleOwner = new WeakMap();
  let sectionTitles = new WeakMap();
  let seenText = new WeakMap();
  function resetKeywords() {
    kwSet = new Set(cfg.keywords.map(norm).filter(Boolean));
    seenText = new WeakMap();
    titleOwner = new WeakMap();
    sectionTitles = new WeakMap();
    document.querySelectorAll('[data-tn-hide^="标题"]').forEach((e) => e.removeAttribute('data-tn-hide'));
  }

  function titleText(el) {
    if (!el) return '';
    return el.tagName === 'IMG' ? (el.alt || el.title || '') : (el.textContent || '');
  }
  const isKeywordTitle = (el) => kwSet.has(norm(titleText(el)));

  function trackTitle(el, sec) {
    titleOwner.set(el, sec);
    let titles = sectionTitles.get(sec);
    if (!titles) { titles = new Set(); sectionTitles.set(sec, titles); }
    titles.add(el);
  }

  function hideByTitle(el, kw) {
    if (!el || el.closest(USER_TEXT)) return false;
    const hiddenSec = el.closest('[data-tn-hide]');
    if (hiddenSec) {
      if ((hiddenSec.getAttribute('data-tn-hide') || '').startsWith('标题:')) trackTitle(el, hiddenSec);
      return false;
    }
    const sec = findSection(el);
    if (!sec) return false;
    const mark = `标题:${kw}`;
    const alreadyHidden = sec.getAttribute('data-tn-hide') === mark;
    if (!alreadyHidden) sec.setAttribute('data-tn-hide', mark);
    trackTitle(el, sec);
    return !alreadyHidden;
  }

  function revealStaleTitles() {
    let changed = false;
    for (const sec of document.querySelectorAll('[data-tn-hide]')) {
      if (!(sec.getAttribute('data-tn-hide') || '').startsWith('标题:')) continue;
      const titles = sectionTitles.get(sec);
      let stillLabelled = false;
      if (titles) {
        for (const el of [...titles]) {
          if (el.isConnected && (sec === el || sec.contains(el)) && isKeywordTitle(el)) { stillLabelled = true; continue; }
          titles.delete(el);
          if (titleOwner.get(el) === sec) titleOwner.delete(el);
        }
      }
      if (stillLabelled) continue;
      sec.removeAttribute('data-tn-hide');
      sectionTitles.delete(sec);
      changed = true;
    }
    return changed;
  }

  function scanKeywords() {
    if (!kwSet.size || !document.body) return false;
    let changed = revealStaleTitles();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
      acceptNode(n) {
        if (n.nodeType === 1) {
          if (n.hasAttribute('data-tn-hide') || /^(SCRIPT|STYLE|TEXTAREA|INPUT|SVG)$/i.test(n.tagName) || n.id === 'tn-root') {
            return NodeFilter.FILTER_REJECT;
          }
          return n.tagName === 'IMG' ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
        }
        return n.data.length <= 24 && seenText.get(n) !== n.data ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      },
    });
    const hits = [];
    for (let n; (n = walker.nextNode()); ) {
      if (n.nodeType === 3) {
        seenText.set(n, n.data);
        const t = norm(n.data);
        if (kwSet.has(t)) hits.push([n.parentElement, t]);
      } else {
        const t = norm(n.alt || n.title || '');
        if (kwSet.has(t)) hits.push([n, t]);
      }
    }
    for (const [el, kw] of hits) {
      if (hideByTitle(el, kw)) changed = true;
    }
    return changed;
  }

  let timer = 0;
  function schedule() {
    if (!timer) timer = setTimeout(flush, 150);
  }

  const NAV_ANIM = '.left-content.is-animating, .main-content.is-animating';
  let settleTimer = 0;
  let settleDeadline = 0;
  let lastNavGeom = '';
  function navGeom() {
    const nav = document.querySelector('.pc-main-page-layout .left-content');
    if (!nav) return '';
    const r = nav.getBoundingClientRect();
    return `${Math.round(r.left)},${Math.round(r.width)}`;
  }
  function isNavClassChange(target) {
    if (!target || target.nodeType !== 1 || !target.matches) return false;
    return target.matches('.left-content, .main-content, .collapse-btn');
  }
  function waitStable() {
    settleTimer = 0;
    if (!document.documentElement) return;
    const now = navGeom();
    const moving = !!document.querySelector(NAV_ANIM) || now !== lastNavGeom;
    lastNavGeom = now;
    if (moving && Date.now() < settleDeadline) {
      settleTimer = setTimeout(waitStable, 100);
      return;
    }
    flush();
  }
  function scheduleSettle() {
    if (settleTimer) clearTimeout(settleTimer);
    settleDeadline = Date.now() + 4000;
    lastNavGeom = navGeom();
    settleTimer = setTimeout(waitStable, 120);
  }

  const FEED_ITEM_MIN = 6;
  const FEED_MAX_LOADS = 16;
  const FEED_STALL_LIMIT = 3;
  const FEED_CALL_GAP = 300;
  const FEED_RETRY_MS = 300;
  let feedRetryTimer = 0;
  const feedKeyMap = new WeakMap();
  let feedKeySeq = 0;
  const feedKey = (item) => {
    if (!item || typeof item !== 'object') return '';
    if (item.id != null) return `i${item.id}`;
    if (item.tid != null) return `t${item.tid}`;
    if (!feedKeyMap.has(item)) feedKeyMap.set(item, `o${++feedKeySeq}`);
    return feedKeyMap.get(item);
  };
  const isFollowedItem = (item) => {
    const b = item?.businessInfo;
    if (!b) return false;
    if (b.forum_is_liked != null) return String(b.forum_is_liked) === '1';
    return b.forum_is_liked_mock === true || b.forum_is_liked_mock === 1;
  };
  const isRecommendedItem = (item) => {
    const b = item?.businessInfo;
    if (!b) return false;
    if (b.forum_is_liked != null) return String(b.forum_is_liked) === '0';
    return b.forum_is_liked_mock === false || b.forum_is_liked_mock === 0;
  };
  const sameList = (a, b) => a.length === b.length && a.every((item, i) => item === b[i]);
  const HOME_FEED = '.home-page-wrapper:not(.search-page-wrapper *)';
  const newFeedState = (vm) => ({ vm, master: [], seen: new Set(), filtered: false, mode: cfg.feedMode, loads: 0, last: 0, stall: 0, pending: null, unwatch: [], refresh: null, refreshFailed: false });
  let feedState = newFeedState(null);

  function feedVm() {
    const home = document.querySelector(HOME_FEED);
    if (Array.isArray(home?.__vue__?.feedList)) return home.__vue__;
    let vm = home?.querySelector('.thread-container')?.__vue__;
    for (let i = 0; vm && i < 6; i++, vm = vm.$parent) {
      if (Array.isArray(vm.feedList)) return vm;
    }
    return null;
  }

  function syncFeedFilter() {
    const vm = feedVm();
    if (feedState.vm !== vm) {
      for (const unwatch of feedState.unwatch) {
        try { unwatch(); } catch {}
      }
      feedState = newFeedState(vm);
      if (typeof vm?.$watch === 'function') {
        try {
          feedState.unwatch.push(vm.$watch('feedList', () => { syncFeedFilter(); }));
          feedState.unwatch.push(vm.$watch(() => `${vm.initLoading},${vm.loadMoreLoading}`, schedule));
        } catch {}
      }
    }
    if (!vm) return null;
    const refresh = feedState.refresh;
    if (refresh) {
      if (refresh.invoking || vm.initLoading) return vm;
      feedState.refresh = null;
      feedState.refreshFailed = refresh.failed || !!vm.initError;
      if (!feedState.refreshFailed && vm.feedList !== refresh.list) {
        feedState.filtered = false;
        feedState.mode = '';
      }
      schedule();
    }
    if (feedState.mode !== cfg.feedMode) {
      feedState.mode = cfg.feedMode;
      feedState.loads = 0;
      feedState.last = 0;
      feedState.stall = 0;
      feedState.pending = null;
    }
    const list = Array.isArray(vm.feedList) ? vm.feedList : [];
    if (feedState.filtered) {
      for (const item of list) {
        const key = feedKey(item);
        if (feedState.seen.has(key)) continue;
        feedState.seen.add(key);
        feedState.master.push(item);
      }
    } else {
      feedState.master = list.slice();
      feedState.seen = new Set(list.map(feedKey));
    }
    let desired = null;
    if (cfg.feedMode === 'follow') desired = feedState.master.filter(isFollowedItem);
    else if (cfg.feedMode === 'recommended') desired = feedState.master.filter(isRecommendedItem);
    else if (feedState.filtered) desired = feedState.master.slice();
    if (desired && !sameList(list, desired)) {
      try { vm.feedList = desired; } catch { return vm; }
    }
    feedState.filtered = cfg.feedMode !== 'all';
    return vm;
  }

  function queueFeedRetry() {
    if (feedRetryTimer) return;
    feedRetryTimer = setTimeout(() => {
      feedRetryTimer = 0;
      const vm = syncFeedFilter();
      syncFeedLoad(vm);
      syncFeedEmpty(vm);
    }, FEED_RETRY_MS);
  }

  function syncFeedLoad(vm) {
    const filtering = cfg.feedMode === 'follow' || cfg.feedMode === 'recommended';
    if (!vm || !filtering || vm.initError || feedState.refresh) {
      clearTimeout(feedRetryTimer);
      feedRetryTimer = 0;
      feedState.loads = 0;
      feedState.stall = 0;
      feedState.pending = null;
      return;
    }
    if (feedState.pending != null && !vm.loadMoreLoading && !vm.initLoading) {
      const len = Array.isArray(vm.feedList) ? vm.feedList.length : 0;
      if (len > feedState.pending) feedState.stall = 0;
      else feedState.stall++;
      feedState.pending = null;
    }
    if (!Array.isArray(vm.feedList) || vm.feedList.length >= FEED_ITEM_MIN) {
      clearTimeout(feedRetryTimer);
      feedRetryTimer = 0;
      feedState.loads = 0;
      feedState.stall = 0;
      feedState.pending = null;
      return;
    }
    if (feedState.loads >= FEED_MAX_LOADS || feedState.stall >= FEED_STALL_LIMIT) {
      clearTimeout(feedRetryTimer);
      feedRetryTimer = 0;
      return;
    }
    if (vm.hasMore === false || vm.feedLoadMoreError || typeof vm.loadMore !== 'function') {
      clearTimeout(feedRetryTimer);
      feedRetryTimer = 0;
      return;
    }
    const now = Date.now();
    if (vm.loadMoreLoading || vm.initLoading || now - feedState.last < FEED_CALL_GAP) {
      queueFeedRetry();
      return;
    }
    feedState.loads++;
    feedState.last = now;
    feedState.pending = vm.feedList.length;
    try { vm.loadMore(); } catch { }
    queueFeedRetry();
  }

  async function refreshFeed() {
    const vm = feedVm();
    if (!vm || vm !== feedState.vm || typeof vm.handleReload !== 'function'
      || feedState.refresh || vm.initLoading || vm.loadMoreLoading) return;
    const refresh = { list: vm.feedList, invoking: true, failed: false };
    feedState.refresh = refresh;
    feedState.refreshFailed = false;
    syncFeedRefresh(vm);
    try {
      await vm.handleReload();
    } catch {
      refresh.failed = true;
    } finally {
      refresh.invoking = false;
      schedule();
    }
  }

  function syncFeedRefresh(vm) {
    const home = document.querySelector(HOME_FEED);
    const host = home?.querySelector('.center-content') || home?.querySelector(':scope > .container');
    let tools = document.getElementById('tn-feed-tools');
    if (!host || typeof vm?.handleReload !== 'function') {
      tools?.remove();
      return;
    }
    if (!tools) {
      tools = document.createElement('div');
      tools.id = 'tn-feed-tools';
      tools.innerHTML = '<button type="button" id="tn-feed-refresh">刷新帖子</button><span role="status"></span>';
      tools.firstElementChild.addEventListener('click', refreshFeed);
    }
    if (tools.parentElement !== host) host.prepend(tools);
    const [btn, status] = tools.children;
    const refreshing = !!feedState.refresh;
    const disabled = refreshing || !!vm.initLoading || !!vm.loadMoreLoading;
    if (btn.disabled !== disabled) btn.disabled = disabled;
    const text = refreshing ? '正在刷新…' : feedState.refreshFailed ? '刷新失败，请重试' : '贴吧默认排序 · 非按发帖时间';
    if (status.textContent !== text) status.textContent = text;
  }

  function syncFeedEmpty(vm) {
    const host = document.querySelector(`${HOME_FEED} .center-content`);
    const old = document.getElementById('tn-feed-empty');
    const filtering = cfg.feedMode === 'follow' || cfg.feedMode === 'recommended';
    const list = vm && Array.isArray(vm.feedList) ? vm.feedList : [];
    const stalled = !!vm && (feedState.stall >= FEED_STALL_LIMIT || feedState.loads >= FEED_MAX_LOADS
      || vm.hasMore === false || !!vm.feedLoadMoreError);
    const show = !!host && !!vm && filtering && !list.length && stalled && !vm.loadMoreLoading && !vm.initLoading && !feedState.refresh;
    if (!show) {
      if (old) old.remove();
      return;
    }
    if (old) return;
    const el = document.createElement('div');
    el.id = 'tn-feed-empty';
    el.textContent = cfg.feedMode === 'follow' ? '暂无关注内容' : '暂无推荐内容';
    host.appendChild(el);
  }
  function syncScreenCenter() {
    const root = document.documentElement;
    const nav = document.querySelector('.pc-main-page-layout .left-content');
    const content = document.querySelector('.home-page-wrapper .center-content, .frs-feed-list, .usercenter-content-wrapper > .center-content, .pc-pb-box > .container > .center-content');
    const side = document.querySelector('.home-page-wrapper .right-nav-bar, .frs-right-sidebar, .usercenter-content-wrapper > .right-nav-bar, .pb-page-wrapper .right-nav-bar');
    const sideShown = side && side.getClientRects().length > 0 && getComputedStyle(side).display !== 'none';
    if (!cfg.wide || !nav || !content || nav.offsetWidth < 40 || getComputedStyle(nav).display === 'none' || sideShown) {
      root.classList.remove('tn-screen-center');
      return;
    }
    const vw = document.documentElement.clientWidth;
    const navCollapsed = nav.classList.contains('is-collapsed');
    const navWidth = navCollapsed ? 0 : (parseFloat(getComputedStyle(root).getPropertyValue('--tn-nav')) || nav.offsetWidth);
    const centeredLeft = (vw - content.getBoundingClientRect().width) / 2;
    root.classList.toggle('tn-screen-center', centeredLeft >= navWidth + 12);
  }
  function syncTopNav() {
    const root = document.documentElement;
    const top = document.querySelector('.top-nav-bar');
    const logo = top?.querySelector('.home-left');
    const search = top?.querySelector('.search-mid');
    const menu = top?.querySelector('.right-menu');
    const frame = document.querySelector('.frs-page-wrap, .home-page-wrapper > .container, .usercenter-page-wrapper, .pb-page-wrapper');
    if (!top || !logo || !search || !menu || !frame) {
      root.classList.remove('tn-top-center');
      root.style.removeProperty('--tn-search-shift');
      return;
    }
    const current = parseFloat(getComputedStyle(root).getPropertyValue('--tn-search-shift')) || 0;
    const sr = search.getBoundingClientRect();
    const searchCenter = sr.left + sr.width / 2 - current;
    const fr = frame.getBoundingClientRect();
    const target = fr.left + fr.width / 2;
    const half = sr.width / 2;
    const fits = target - half >= logo.getBoundingClientRect().right + 12
      && target + half <= menu.getBoundingClientRect().left - 12;
    root.classList.toggle('tn-top-center', fits);
    if (fits) root.style.setProperty('--tn-search-shift', `${Math.round((target - searchCenter) * 10) / 10}px`);
    else root.style.removeProperty('--tn-search-shift');
  }
  function syncCenteredHeaders() {
    const mark = (hostSel, frameSel, contentSel) => {
      const host = document.querySelector(hostSel);
      const frame = document.querySelector(frameSel);
      const content = document.querySelector(contentSel);
      if (!host || !frame || !content) return;
      const pad = parseFloat(getComputedStyle(frame).paddingLeft) || 0;
      const base = frame.getBoundingClientRect().left + pad;
      const delta = content.getBoundingClientRect().left - base;
      host.classList.toggle('tn-centered', Math.abs(delta) > 2);
    };
    mark('.frs-page-container', '.frs-page-container', '.frs-feed-list');
    mark('.usercenter-page-wrapper', '.usercenter-content-wrapper', '.usercenter-content-wrapper > .center-content');
  }
  function syncUserBack() {
    const root = document.documentElement;
    const frame = document.querySelector('.usercenter-page-wrapper');
    const wrap = frame?.querySelector('.router-back-wrapper');
    const content = frame?.querySelector('.user-information-wrapper .user-top-info-wrapper');
    const width = wrap?.getBoundingClientRect().width || 0;
    if (!cfg.wide || !frame || !wrap || !content || !width || !wrap.getClientRects().length
      || ![...wrap.children].some((c) => c.getClientRects().length)) {
      if (root.classList.contains('tn-back-fixed')) root.classList.remove('tn-back-fixed');
      if (root.style.getPropertyValue('--tn-back-left')) root.style.removeProperty('--tn-back-left');
      return;
    }
    const target = `${Math.round(content.getBoundingClientRect().left - width - 2)}px`;
    if (root.style.getPropertyValue('--tn-back-left') !== target) root.style.setProperty('--tn-back-left', target);
    if (!root.classList.contains('tn-back-fixed')) root.classList.add('tn-back-fixed');
  }
  function syncHomeBack() {
    const root = document.documentElement;
    const wrap = document.querySelector(HOME_FEED);
    const strip = wrap?.querySelector('.floating-buttons');
    const content = wrap?.querySelector('.center-content');
    const btn = strip?.querySelector('.back-top');
    const fab = strip?.getBoundingClientRect().width || 0;
    if (!cfg.wide || !strip || !content || !btn || !fab || !btn.getClientRects().length) {
      if (root.classList.contains('tn-home-back')) root.classList.remove('tn-home-back');
      if (root.style.getPropertyValue('--tn-home-back-left')) root.style.removeProperty('--tn-home-back-left');
      return;
    }
    const target = `${Math.round(content.getBoundingClientRect().left - fab - 2)}px`;
    if (root.style.getPropertyValue('--tn-home-back-left') !== target) root.style.setProperty('--tn-home-back-left', target);
    if (!root.classList.contains('tn-home-back')) root.classList.add('tn-home-back');
  }
  function syncSearchNav() {
    const root = document.documentElement;
    const style = root.style;
    const scroller = document.querySelector('.search-page-wrapper .home-page-wrapper > .container');
    const tab = scroller?.querySelector('.tab:has(> .floating-buttons)');
    if (!tab || !tab.getClientRects().length) {
      root.classList.remove('tn-search-back-gutter');
      style.removeProperty('--tn-search-tab-left');
      style.removeProperty('--tn-search-scroll-left');
      return;
    }
    const tabX = tab.getBoundingClientRect().left;
    const gutterStart = Math.max(4, scroller.getBoundingClientRect().left + 2);
    const backWidth = tab.querySelector('.floating-buttons > .back-btn')?.offsetWidth || 0;
    root.classList.toggle('tn-search-back-gutter', backWidth > 0 && tabX - gutterStart >= backWidth + 2);
    const tabLeft = `${Math.round(tabX)}px`;
    const scrollLeft = `${Math.round(gutterStart)}px`;
    if (style.getPropertyValue('--tn-search-tab-left') !== tabLeft) style.setProperty('--tn-search-tab-left', tabLeft);
    if (style.getPropertyValue('--tn-search-scroll-left') !== scrollLeft) style.setProperty('--tn-search-scroll-left', scrollLeft);
  }
  let postNavResize;
  let postNavBox;
  function getPostForumUrl(frame) {
    const link = frame.querySelector('.enter-forum-wrapper a.forum-info-left');
    try {
      const url = new URL(link?.getAttribute('href') || '', location.href);
      if (link && url.origin === location.origin && url.pathname === '/f' && url.searchParams.get('kw')) return url.href;
    } catch { }
    if (!link) {
      const name = document.querySelector('.top-nav-bar .frs-search-tag .forum-name-main')?.textContent.trim();
      if (name) return `${location.origin}/f?kw=${encodeURIComponent(name)}`;
    }
    return '';
  }
  function syncPostNav() {
    const frame = document.querySelector('.pb-page-wrapper');
    const box = frame?.querySelector('.pc-pb-box');
    const content = box?.querySelector('.container > .center-content');
    let nav = document.getElementById('tn-post-nav');
    if (!frame || !box || !content) {
      nav?.remove();
      postNavResize?.disconnect();
      postNavBox = null;
      postScrollAbort?.abort();
      postScrollAbort = null;
      postScrollBox = null;
      return;
    }
    if (postNavBox !== box && typeof ResizeObserver !== 'undefined') {
      postNavResize ||= new ResizeObserver(schedule);
      postNavResize.disconnect();
      postNavResize.observe(box);
      postNavResize.observe(content);
      postNavBox = box;
    }
    const forumUrl = getPostForumUrl(frame);
    if (!nav) {
      nav = document.createElement('nav');
      nav.id = 'tn-post-nav';
      nav.setAttribute('aria-label', '帖子导航');
      nav.innerHTML = `<a class="back-btn tn-post-back" aria-label="返回本吧帖子列表" title="返回本吧帖子列表"><svg class="back-icon" aria-hidden="true"><use xlink:href="#back_arrow_dark"></use></svg></a><button type="button" class="tn-post-top back-top" aria-label="回到顶部" title="回到顶部"><svg class="back-top-icon" aria-hidden="true"><use xlink:href="#back_top"></use></svg></button>`;
      nav.querySelector('button').addEventListener('click', () => {
        const target = document.querySelector('.pb-page-wrapper .pc-pb-box');
        const btn = nav.querySelector('button');
        btn.hidden = true;
        target?.scrollTo({ top: 0, behavior: 'instant' });
        window.scrollTo({ top: 0, behavior: 'instant' });
      });
      frame.appendChild(nav);
    }
    const back = nav.querySelector('a');
    if (forumUrl) {
      if (back.getAttribute('href') !== forumUrl) back.setAttribute('href', forumUrl);
      back.hidden = false;
    } else {
      back.removeAttribute('href');
      back.hidden = true;
    }
    syncPostScroll();
    const fab = nav.querySelector('a').getBoundingClientRect().width || 40;
    const left = Math.max(2, Math.round(content.getBoundingClientRect().left - fab - 2));
    const value = `${left}px`;
    if (nav.style.getPropertyValue('--tn-post-nav-left') !== value) nav.style.setProperty('--tn-post-nav-left', value);
    const boxTop = box.getBoundingClientRect().top;
    const top = `${Math.round(boxTop + 20)}px`;
    if (nav.style.getPropertyValue('--tn-post-top') !== top) nav.style.setProperty('--tn-post-top', top);
    const lower = `${Math.round(boxTop + window.innerHeight - 115)}px`;
    if (nav.style.getPropertyValue('--tn-post-lower') !== lower) nav.style.setProperty('--tn-post-lower', lower);
  }
  let postScrollAbort;
  let postScrollBox;
  function updatePostTopVisibility() {
    const box = postScrollBox;
    const btn = document.querySelector('#tn-post-nav .back-top');
    if (!box || !btn) return;
    const show = box.scrollTop > 0 || window.scrollY > 0;
    if (btn.hidden === show) btn.hidden = !show;
  }
  function syncPostScroll() {
    const box = document.querySelector('.pb-page-wrapper .pc-pb-box');
    const btn = document.querySelector('#tn-post-nav .back-top');
    if (!box || !btn) {
      postScrollAbort?.abort();
      postScrollAbort = null;
      postScrollBox = null;
      return;
    }
    if (postScrollBox !== box) {
      postScrollAbort?.abort();
      postScrollAbort = typeof AbortController === 'function' ? new AbortController() : null;
      const opts = postScrollAbort ? { signal: postScrollAbort.signal, passive: true } : { passive: true };
      box.addEventListener('scroll', updatePostTopVisibility, opts);
      window.addEventListener('scroll', updatePostTopVisibility, opts);
      postScrollBox = box;
    }
    updatePostTopVisibility();
  }
  function isFollowVM(vm) {
    return !!vm && typeof vm === 'object' && typeof vm.isFollowedFrs === 'boolean'
      && typeof vm.handleOpenCancelDialog === 'function' && typeof vm.handleFollowAndSign === 'function';
  }
  function findFollowVM(start) {
    if (!start) return null;
    const queue = [[start, 0]];
    const seen = new Set();
    let budget = 80;
    while (queue.length && budget > 0) {
      budget--;
      const [el, depth] = queue.shift();
      if (!el || seen.has(el)) continue;
      seen.add(el);
      const own = el.__vue__;
      if (isFollowVM(own)) return own;
      for (const child of (own && Array.isArray(own.$children) ? own.$children : [])) {
        if (isFollowVM(child)) return child;
      }
      if (depth < 5) for (const node of el.children) queue.push([node, depth + 1]);
    }
    return null;
  }
  const followButtons = [];
  const FOLLOW_DROP = /^(id|href|aria-.*|ref|ref_.*|track|track-.*|data-track.*|data-v-.*-ref)$/;
  const FOLLOW_KEYS = ['follow-sign', 'follow-sign-bottom-mode', 'popover__reference'];
  function makeFollowButton(native) {
    const btn = native.cloneNode(false);
    for (const attr of [...btn.attributes]) {
      if (FOLLOW_DROP.test(attr.name)) btn.removeAttribute(attr.name);
    }
    btn.classList.remove(...FOLLOW_KEYS);
    btn.replaceChildren();
    const src = native.querySelector('.center');
    const center = document.createElement(src?.tagName?.toLowerCase() === 'span' ? 'span' : 'div');
    center.className = src?.className || 'center';
    if (src) for (const a of src.attributes) if (a.name.startsWith('data-v-')) center.setAttribute(a.name, a.value);
    btn.appendChild(center);
    btn.classList.add('tn-forum-follow');
    btn.setAttribute('role', 'button');
    if (!btn.hasAttribute('tabindex')) btn.setAttribute('tabindex', '0');
    const press = () => {
      const state = btn._tnFollow;
      if (!state || !state.vm) return;
      if (state.vm.isLoading) return;
      if (state.vm.isFollowedFrs) state.vm.handleOpenCancelDialog();
      else state.native.click();
    };
    btn.addEventListener('click', press);
    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        press();
      }
    });
    return btn;
  }
  const FOLLOW_SIZE = ['min-width', 'height', 'box-sizing', 'padding-top', 'padding-bottom', 'padding-left', 'padding-right'];
  function syncFollowSize(btn, native, followed) {
    const cs = getComputedStyle(native);
    if (btn.style.width !== 'max-content') btn.style.width = 'max-content';
    for (const prop of FOLLOW_SIZE) {
      const value = followed && (prop === 'padding-left' || prop === 'padding-right') ? '16px' : cs.getPropertyValue(prop);
      const emptySize = value === '0px' && (prop === 'min-width' || prop === 'height');
      if (value && value !== 'auto' && !emptySize && btn.style.getPropertyValue(prop) !== value) btn.style.setProperty(prop, value);
    }
  }
  function syncFrsFollow() {
    const live = new Set();
    const ops = document.querySelectorAll('.frs-page-wrap .head-pic-area .forum-operate');
    for (const op of ops) {
      const native = op.querySelector('.follow-sign');
      if (!native || native.closest('.tn-forum-follow')) continue;
      let holder = native;
      while (holder.parentElement && holder.parentElement !== op) holder = holder.parentElement;
      if (holder.parentElement !== op) continue;
      const vm = findFollowVM(op.closest('.frs-page-wrap')?.querySelector('.frs-right-sidebar .bar-wrap'))
        || findFollowVM(op);
      let btn = op.querySelector(':scope > .tn-forum-follow');
      if (!btn) {
        btn = makeFollowButton(native);
        followButtons.push(btn);
      }
      if (btn.parentNode !== op || btn.nextSibling !== holder) op.insertBefore(btn, holder);
      live.add(btn);
      const followed = vm ? vm.isFollowedFrs : false;
      const label = vm ? (followed ? '取消关注' : '关注') : '关注';
      const center = btn.querySelector('.center');
      if (center && center.textContent !== label) center.textContent = label;
      const disabled = !vm;
      if (btn.disabled !== disabled) btn.disabled = disabled;
      btn.classList.toggle('is-disabled', disabled);
      const aria = String(disabled);
      if (btn.getAttribute('aria-disabled') !== aria) btn.setAttribute('aria-disabled', aria);
      const title = vm ? (followed ? '取消关注本吧' : '关注本吧') : '未识别到原生关注接口，暂不可用';
      if (btn.getAttribute('title') !== title) btn.setAttribute('title', title);
      btn._tnFollow = { vm, native };
      syncFollowSize(btn, native, followed);
      native.classList.toggle('tn-hide-native-sign', !!vm && !followed);
      if (btn.hidden !== disabled) btn.hidden = disabled;
    }
    for (let i = followButtons.length - 1; i >= 0; i--) {
      const btn = followButtons[i];
      if (live.has(btn)) continue;
      btn._tnFollow?.native?.classList.remove('tn-hide-native-sign');
      btn.remove();
      followButtons.splice(i, 1);
    }
  }
  function syncReplyBar() {
    const root = document.documentElement;
    const bar = document.querySelector('.pb-page-wrapper .fixed-bottom');
    const content = document.querySelector('.pc-pb-box > .container > .center-content');
    const left = content?.getBoundingClientRect().left;
    if (!cfg.wide || !bar || !content || left == null || !bar.getClientRects().length) {
      if (root.classList.contains('tn-reply-fixed')) root.classList.remove('tn-reply-fixed');
      if (root.style.getPropertyValue('--tn-reply-left')) root.style.removeProperty('--tn-reply-left');
      return;
    }
    const target = `${Math.round(left)}px`;
    if (root.style.getPropertyValue('--tn-reply-left') !== target) root.style.setProperty('--tn-reply-left', target);
    if (!root.classList.contains('tn-reply-fixed')) root.classList.add('tn-reply-fixed');
  }
  function flush() {
    timer = 0;
    if (!document.documentElement) return;
    applyCss();
    const feed = syncFeedFilter();
    syncFeedLoad(feed);
    syncFeedEmpty(feed);
    syncFeedRefresh(feed);
    syncScreenCenter();
    syncTopNav();
    syncCenteredHeaders();
    syncUserBack();
    syncHomeBack();
    syncSearchNav();
    syncPostNav();
    syncFrsFollow();
    syncReplyBar();
    if (scanKeywords()) scheduleSettle();
  }

  let booted = false;
  function boot() {
    if (booted) return;
    booted = true;
    applyCss();
    resetKeywords();
    const root = document.documentElement;
    new MutationObserver(schedule).observe(root, { childList: true, subtree: true, characterData: true });
    const classWatch = new MutationObserver((records) => {
      let navClass = false;
      for (const rec of records) {
        if (rec.attributeName === 'class' && rec.target !== root && isNavClassChange(rec.target)) {
          navClass = true;
          break;
        }
      }
      schedule();
      if (navClass) scheduleSettle();
    });
    classWatch.observe(root, { attributes: true, attributeFilter: ['class'], subtree: true });
    const titleWatch = new MutationObserver((records) => {
      for (const rec of records) {
        if (rec.target.tagName === 'IMG' && rec.target !== root) return schedule();
      }
    });
    titleWatch.observe(root, { attributes: true, attributeFilter: ['alt', 'title'], subtree: true });
    const forumLinkWatch = new MutationObserver((records) => {
      if (records.some((rec) => rec.target.matches('.enter-forum-wrapper a.forum-info-left'))) schedule();
    });
    forumLinkWatch.observe(root, { attributes: true, attributeFilter: ['href'], subtree: true });
  }

  if (document.documentElement) {
    boot();
  } else {
    function whenRoot() {
      if (!document.documentElement) return;
      rootWatch.disconnect();
      document.removeEventListener('readystatechange', whenRoot);
      boot();
    }
    const rootWatch = new MutationObserver(whenRoot);
    try {
      rootWatch.observe(document, { childList: true, subtree: true });
    } catch { }
    document.addEventListener('readystatechange', whenRoot);
  }

  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', schedule);
  document.addEventListener('DOMContentLoaded', flush);
  window.addEventListener('resize', () => { clearTimeout(timer); timer = 0; flush(); });
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('.back-btn');
    if (!btn || btn.closest('#tn-root')) {
      if (e.target.closest('.collapse-btn')) schedule();
      return;
    }
    if (btn.closest('#tn-post-nav')) {
      const frame = btn.closest('.pb-page-wrapper');
      const url = frame ? getPostForumUrl(frame) : '';
      if (url) btn.setAttribute('href', url);
      else {
        btn.removeAttribute('href');
        e.preventDefault();
      }
      return;
    }
    const frs = btn.matches('.frs-page-wrap .frs-page-container > .floating-buttons > .back-btn');
    const pb = btn.matches('.pb-page-wrapper .pc-pb-box > .container > .floating-buttons > .back-btn');
    if (!frs && !pb) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    const forumUrl = pb ? getPostForumUrl(btn.closest('.pb-page-wrapper')) : '';
    let dest = '/';
    if (forumUrl) {
      try {
        const url = new URL(forumUrl);
        if (url.origin === location.origin && url.pathname === '/f' && url.searchParams.get('kw')) {
          dest = `/f${url.search}`;
        }
      } catch { }
    }
    location.assign(dest);
  }, true);

  const PANEL_CSS = `
#tn-root { position: fixed; inset: 0; z-index: 2147483600; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.35); font: 14px/1.6 system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif; color: #1f2329; }
#tn-root .tn-box { width: min(560px, calc(100vw - 32px)); max-height: calc(100vh - 48px); overflow: auto; padding: 20px 24px; border-radius: 14px; background: #fff; box-shadow: 0 12px 40px rgba(0,0,0,.2); }
#tn-root h2 { margin: 0 0 12px; font-size: 18px; }
#tn-root h3 { margin: 16px 0 6px; font-size: 13px; color: #8a8f99; font-weight: 500; }
#tn-root label { display: flex; align-items: center; gap: 8px; margin: 4px 0; cursor: pointer; }
#tn-root .tn-row { display: grid; grid-template-columns: 9em 1fr; align-items: center; gap: 8px; margin: 6px 0; }
#tn-root input[type=text], #tn-root select { box-sizing: border-box; width: 100%; padding: 6px 8px; border: 1px solid #dcdde0; border-radius: 6px; font: 13px/1.5 ui-monospace, Consolas, monospace; color: inherit; background: #fff; }
#tn-root .tn-hint { font-size: 12px; color: #8a8f99; }
#tn-root .tn-btns { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
#tn-root button { padding: 6px 14px; border: 1px solid #dcdde0; border-radius: 6px; background: #fff; color: inherit; font: inherit; cursor: pointer; }
#tn-root button:hover { border-color: #409eff; color: #409eff; }
#tn-root button.tn-primary { margin-left: auto; border-color: #4e6ef2; background: #4e6ef2; color: #fff; }
@media (prefers-color-scheme: dark) {
  #tn-root { color: #e6e8eb; }
  #tn-root .tn-box, #tn-root input[type=text], #tn-root select, #tn-root button:not(.tn-primary) { background: #1f2023; border-color: #3a3c41; }
}
`;

  function closePanel() {
    document.getElementById('tn-root')?.remove();
  }

  function openPanel() {
    closePanel();
    const root = document.createElement('div');
    root.id = 'tn-root';
    root.innerHTML = `<style>${PANEL_CSS}</style>
<div class="tn-box">
  <h2>贴吧清爽宽屏 设置</h2>
  <h3>宽屏</h3>
  <label><input type="checkbox" data-k="wide"> 启用宽屏布局</label>
  <div class="tn-row"><span>页面最大宽度</span><input type="text" data-k="pageWidth" placeholder="2560px"></div>
  <div class="tn-row"><span>正文列最大宽度</span><input type="text" data-k="colWidth" placeholder="1200px"></div>
  <div class="tn-row"><span>图片 / 视频最大宽度</span><input type="text" data-k="mediaWidth" placeholder="820px"></div>
  <div class="tn-hint">可填 px / vw / %，例如 1600px、90vw。保存后即时生效，正文随窗口宽度收缩。</div>
  <h3>外观</h3>
  <label><input type="checkbox" data-k="bgOn"> 使用自定义页面背景</label>
  <div class="tn-row"><span>预设颜色</span><select data-k="bgColor">
    <option value="#ffffff">白色</option>
    <option value="#f2f3f5">灰色（默认）</option>
    <option value="#efe8dc">米色</option>
    <option value="#000000">黑色</option>
    <option value="auto">auto（跟随浅 / 深色）</option>
  </select></div>
  <div class="tn-row"><span>颜色代码</span><input type="text" data-k="bgCustom" placeholder="可选，例如 #dfe3e8"></div>
  <div class="tn-hint">填了有效颜色代码就以它为准，留空则使用上面的预设。auto 跟随站点浅色 / 深色模式；背景为深色时文字自动变浅。</div>
  <h3>布局</h3>
  <label><input type="checkbox" data-k="leftNav"> 屏蔽左侧导航栏</label>
  <h3>帖子列表</h3>
  <div class="tn-row"><span>显示内容</span><select data-k="feedMode">
    <option value="all">关注 + 推荐</option>
    <option value="follow">只看关注</option>
    <option value="recommended">只看推荐</option>
  </select></div>
  <div class="tn-hint">只看关注 / 只看推荐时会自动补载同类帖子，避免列表只剩一条；切换回来不会丢失另一类。</div>
  <div class="tn-btns">
    <button data-act="reset">恢复默认</button>
    <button data-act="close">取消</button>
    <button data-act="save" class="tn-primary">保存</button>
  </div>
</div>`;
    const $ = (s) => root.querySelector(s);
    $('[data-k=wide]').checked = cfg.wide;
    $('[data-k=bgOn]').checked = cfg.bgOn;
    const BG_PRESETS = ['#ffffff', '#f2f3f5', '#efe8dc', '#000000', 'auto'];
    const isPreset = BG_PRESETS.includes(cfg.bgColor);
    $('[data-k=bgColor]').value = isPreset ? cfg.bgColor : '#f2f3f5';
    $('[data-k=bgCustom]').value = isPreset ? '' : cfg.bgColor;
    for (const k of ['pageWidth', 'colWidth', 'mediaWidth']) $(`[data-k=${k}]`).value = cfg[k];
    $('[data-k=leftNav]').checked = !!cfg.blocks.leftNav;
    $('[data-k=feedMode]').value = cfg.feedMode || 'all';
    root.addEventListener('click', (e) => {
      if (e.target === root) return closePanel();
      const act = e.target.dataset?.act;
      if (act === 'close') closePanel();
      else if (act === 'reset' && confirm('恢复全部默认设置？')) {
        cfg = structuredClone(DEFAULTS);
        commit();
      } else if (act === 'save') {
        const preset = $('[data-k=bgColor]').value;
        const custom = $('[data-k=bgCustom]').value.trim();
        const bgRaw = custom || preset;
        if (!/^auto$/i.test(bgRaw) && !CSS.supports('color', bgRaw)) return alert(`背景颜色无效：\n${bgRaw}`);
        cfg.wide = $('[data-k=wide]').checked;
        cfg.bgOn = $('[data-k=bgOn]').checked;
        cfg.bgColor = bgRaw;
        for (const k of ['pageWidth', 'colWidth', 'mediaWidth']) cfg[k] = $(`[data-k=${k}]`).value.trim() || DEFAULTS[k];
        cfg.blocks.leftNav = $('[data-k=leftNav]').checked;
        const feedMode = $('[data-k=feedMode]').value;
        cfg.feedMode = ['all', 'follow', 'recommended'].includes(feedMode) ? feedMode : 'all';
        commit();
      }
    });
    document.documentElement.appendChild(root);
  }

  function commit() {
    saveCfg();
    closePanel();
    resetKeywords();
    flush();
    scheduleSettle();
  }

  GM_registerMenuCommand('⚙️ 设置', openPanel);
})();
