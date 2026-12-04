'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createEnv, waitFor } = require('./helpers/harness');

const home = `<div class="home-page-wrapper"><div class="container"><div class="center-content">
  <div class="thread-container"></div>
</div></div></div>`;
const search = `<div class="search-page-wrapper"><div class="home-page-wrapper"><div class="container"><div class="center-content">
  <div class="tab tab-dark"><div class="floating-buttons"><div class="back-btn"><svg class="back-icon"></svg></div></div>
    <div class="card-tab-wrapper"><div class="card-tab"><a class="tab-item active" href="#user">人</a></div></div>
  </div>
  <div class="search-tab-content"><div class="user-wrap"><div class="fuzzy-user-card-list"><div class="usercard-component fuzzy"><a class="name-wrap">相关推荐</a></div></div></div></div>
  <div class="thread-container"></div>
</div></div></div></div>`;

const item = (id, followed = true) => ({ id, businessInfo: { forum_is_liked: followed ? '1' : '0' } });

function mockFeed(root, initial) {
  const callbacks = new Map();
  let list = initial;
  let loading = false;
  const vm = {
    get feedList() { return list; },
    set feedList(value) { list = value; queueMicrotask(() => callbacks.get('feedList')?.()); },
    get initLoading() { return loading; },
    set initLoading(value) { loading = value; queueMicrotask(() => callbacks.get('loading')?.()); },
    initError: false,
    loadMoreLoading: false,
    hasMore: false,
    calls: 0,
    $watch(key, fn) {
      const name = typeof key === 'function' ? 'loading' : key;
      callbacks.set(name, fn);
      return () => callbacks.delete(name);
    },
    handleReload() { vm.calls++; vm.initLoading = true; },
  };
  root.__vue__ = vm;
  return vm;
}

test('home refresh accepts a replacement batch in site order and keeps the configured filter', async (t) => {
  let vm;
  const env = createEnv({ html: home, cfg: { feedMode: 'follow' }, prepare({ window }) {
    vm = mockFeed(window.document.querySelector('.home-page-wrapper'), [item(1), item(2, false)]);
  } });
  t.after(() => env.window.close());
  env.flush();
  const btn = env.doc.querySelector('#tn-feed-refresh');
  const tools = btn.closest('.center-content').firstElementChild;
  assert.equal(tools.id, 'tn-feed-tools');
  assert.equal(env.window.getComputedStyle(tools).position || 'static', 'static');
  assert.deepEqual(Array.from(vm.feedList, x => x.id), [1]);

  vm.loadMoreLoading = true;
  env.click(btn);
  assert.equal(vm.calls, 0);
  vm.loadMoreLoading = false;
  btn.click();
  env.click(btn);
  assert.equal(vm.calls, 1);
  assert.ok(btn.disabled);
  assert.match(btn.nextElementSibling.textContent, /正在刷新/);

  env.doc.querySelector('.thread-container').remove();
  vm.feedList = [item(7, false), item(8), item(3)];
  vm.initLoading = false;
  await waitFor(() => !btn.disabled, { label: 'refresh completed' });
  assert.deepEqual(Array.from(vm.feedList, x => x.id), [8, 3]);
  env.saveSettings({ feedMode: 'all' });
  assert.deepEqual(Array.from(vm.feedList, x => x.id), [7, 8, 3]);
  assert.match(btn.nextElementSibling.textContent, /贴吧默认排序/);
  env.doc.body.innerHTML = search;
  env.flush();
  assert.equal(env.doc.querySelector('#tn-feed-tools'), null);
});

test('failed home refresh can be retried without losing the previous filter', async (t) => {
  let vm;
  const env = createEnv({ html: home, cfg: { feedMode: 'follow' }, prepare({ window }) {
    vm = mockFeed(window.document.querySelector('.home-page-wrapper'), [item(1), item(2, false)]);
  } });
  t.after(() => env.window.close());
  env.flush();
  const btn = env.doc.querySelector('#tn-feed-refresh');
  btn.click();
  vm.initError = true;
  vm.initLoading = false;
  await waitFor(() => !btn.disabled, { label: 'failed refresh completed' });
  assert.match(btn.nextElementSibling.textContent, /刷新失败/);
  assert.deepEqual(Array.from(vm.feedList, x => x.id), [1]);

  btn.click();
  vm.initError = false;
  vm.feedList = [item(9), item(10, false)];
  vm.initLoading = false;
  await waitFor(() => !btn.disabled, { label: 'retry completed' });
  assert.equal(vm.calls, 2);
  assert.deepEqual(Array.from(vm.feedList, x => x.id), [9]);
});

test('search retains native back and tabs, protects user names, and restores native colors', (t) => {
  const env = createEnv({ html: search, url: 'https://tieba.baidu.com/f/search/res?tab=user', captureNavigation: true,
    prepare({ window }) {
      mockFeed(window.document.querySelector('.home-page-wrapper'), [item(1)]);
    },
  });
  t.after(() => env.window.close());
  env.flush();
  assert.equal(env.doc.querySelector('#tn-feed-tools'), null);
  assert.equal(env.doc.querySelector('.usercard-component').closest('[data-tn-hide]'), null);
  let back = 0;
  let tabs = 0;
  env.doc.querySelector('.back-btn').addEventListener('click', () => back++);
  env.doc.querySelector('.tab-item').addEventListener('click', () => tabs++);
  env.click('.back-btn');
  env.click('.tab-item');
  assert.deepEqual([back, tabs, env.navigations.length], [1, 1, 0]);
  const style = env.doc.getElementById('tn-style');
  assert.match(style.textContent, /\.fuzzy-user-card-list/);
  env.saveSettings({ bgOn: false });
  assert.doesNotMatch(style.textContent, /\.fuzzy-user-card-list/);
  assert.match(style.textContent, /\.search-page-wrapper \.tab > \.floating-buttons/);
});

test('search keeps a native back-to-top inserted on scroll out of the tab layout', (t) => {
  const env = createEnv({ html: search, url: 'https://tieba.baidu.com/f/search/res?tab=user' });
  t.after(() => env.window.close());
  env.flush();
  const scrollerSelector = '.search-page-wrapper .home-page-wrapper > .container';
  const scroller = env.doc.querySelector(scrollerSelector);
  const tools = scroller.querySelector('.tab > .floating-buttons');
  const rules = () => [...env.doc.getElementById('tn-style').sheet.cssRules];
  const styleFor = selector => rules().find(rule => rule.selectorText === selector)?.style;
  const prefix = '.search-page-wrapper .tab > .floating-buttons';
  assert.equal(styleFor(scrollerSelector).getPropertyValue('padding-top'), '0px');
  assert.equal(styleFor(prefix).display, 'contents');
  const backTopStyle = styleFor(`${prefix} > .back-top`);
  assert.equal(backTopStyle.position, 'fixed');
  assert.match(backTopStyle.getPropertyValue('inset'), /auto auto 22px max\(.*--tn-search-tab-left.*--tn-fab/);

  const tab = tools.parentElement;
  const back = tools.querySelector('.back-btn');
  const root = env.doc.documentElement;
  const gutterClass = 'tn-search-back-gutter';
  Object.defineProperty(back, 'offsetWidth', { value: 40 });
  tab.getClientRects = () => [{ left: 620 }];
  tab.getBoundingClientRect = () => ({ left: 620 });
  scroller.getBoundingClientRect = () => ({ left: 576 });
  env.flush();
  assert.ok(root.classList.contains(gutterClass));
  const gutterBack = styleFor(`html.${gutterClass} ${prefix} > .back-btn`);
  assert.equal(gutterBack.position, 'absolute');
  assert.match(gutterBack.getPropertyValue('inset'), /^var\(--tn-search-row-top\)/);
  assert.equal(styleFor(`html.${gutterClass} .search-page-wrapper .tab`).getPropertyValue('padding-block-start'), 'var(--tn-search-row-top)');
  assert.equal(styleFor('.search-page-wrapper .tab .card-tab .tab-item').getPropertyValue('min-height'), 'var(--tn-search-control-size)');
  const rootStyle = root.style;
  assert.equal(rootStyle.getPropertyValue('--tn-search-tab-left'), '620px');
  assert.equal(rootStyle.getPropertyValue('--tn-search-scroll-left'), '578px');

  scroller.scrollTop = 1200;
  const control = env.doc.createElement('div');
  control.className = 'back-top';
  control.addEventListener('click', () => { scroller.scrollTop = 0; control.remove(); });
  tools.appendChild(control);
  env.flush();
  assert.equal(tools.lastElementChild, control);
  env.click(control);
  assert.equal(scroller.scrollTop, 0);
  assert.equal(tools.querySelector('.back-top'), null);

  scroller.getBoundingClientRect = () => ({ left: 602 });
  env.saveSettings({ wide: false });
  assert.ok(!root.classList.contains(gutterClass));
  assert.equal(styleFor(`${prefix} > .back-btn`).position, 'static');
  assert.equal(styleFor(scrollerSelector), undefined);
  assert.equal(styleFor(`${prefix} > .back-top`).position, 'fixed');

  env.doc.body.innerHTML = home;
  env.flush();
  assert.equal(rootStyle.getPropertyValue('--tn-search-tab-left'), '');
  assert.equal(rootStyle.getPropertyValue('--tn-search-scroll-left'), '');
});
