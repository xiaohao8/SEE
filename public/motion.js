/* SEE 沉浸层（motion layer）
   纯 DOM 观察者：不 import app.js，也不改它的状态，只在渲染结果上叠加动效。
   设计原则：
   1. 一律先看 prefers-reduced-motion，命中就退化成静态，不隐藏任何内容；
   2. 只动 transform / opacity / filter，不动布局，避免 CLS；
   3. 任何动效失败都不影响阅读——CSS 只在 <html data-motion="on"> 时才隐藏待入场元素。
*/

const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const raf = window.requestAnimationFrame.bind(window);
const html = document.documentElement;

const NAV_ITEMS = [
  { key: 'manifesto', selector: '.hero', label: '主张', scene: '先把话说明白：不排名，只呈现。', isTop: true },
  { key: 'islands', selector: '.line-map-panel', label: '群岛', scene: '岛与岛之间，线从共用词来。' },
  { key: 'discovery', selector: '.discovery-panel', label: '发现', scene: '最近被看见的，先给你看。' },

  { key: 'health', selector: '.health', label: '底盘', scene: '数字多大，边界也写多大。' },
];

function topbarBottom() {
  const topbar = document.querySelector('.topbar');
  return topbar ? Math.max(0, Math.round(topbar.getBoundingClientRect().bottom)) : 0;
}

function capsuleOffset() {
  const topbar = document.querySelector('.topbar');
  const height = topbar ? Math.round(topbar.offsetHeight) : 52;
  return Math.max(24, height + 16);
}

let cancelCameraScroll = null;
function cameraScrollTo(targetY) {
  if (cancelCameraScroll) cancelCameraScroll();
  if (reduced) {
    window.scrollTo(0, targetY);
    return;
  }
  const startY = window.scrollY;
  const distance = targetY - startY;
  if (Math.abs(distance) < 2) return;
  const duration = 560;
  let start = 0;
  let cancelled = false;
  const cleanup = () => {
    cancelled = true;
    window.removeEventListener('wheel', cancel, true);
    window.removeEventListener('touchstart', cancel, true);
    cancelCameraScroll = null;
  };
  const cancel = () => { if (!cancelled) cleanup(); };
  window.addEventListener('wheel', cancel, true);
  window.addEventListener('touchstart', cancel, true);
  cancelCameraScroll = cleanup;
  const step = (now) => {
    if (cancelled) return;
    if (!start) start = now;
    const t = Math.min(1, (now - start) / duration);
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    window.scrollTo(0, Math.round(startY + distance * eased));
    if (t < 1) raf(step);
    else cleanup();
  };
  raf(step);
}

function setNavCurrent(nav, index) {
  if (!nav || index < 0) return;
  const items = nav._items || [];
  const buttons = nav._buttons || [];
  buttons.forEach((button, i) => {
    button.classList.toggle('is-current', i === index);
    button.setAttribute('aria-current', i === index ? 'true' : 'false');
  });
  const current = items[index];
  if (current) {
    const name = nav.querySelector('.capsule-current-name');
    if (name) name.textContent = current.label;
    const count = nav.querySelector('.capsule-count');
    if (count) count.textContent = `${String(index + 1).padStart(2, '0')} / ${String(items.length).padStart(2, '0')}`;
    const caption = document.querySelector('.capsule-caption');
    if (caption) caption.textContent = current.scene;
    nav.dataset.currentKey = current.key;
  }
}

/* —— 胶囊镜头线：把长页面收拢成 6 段一条镜头线，用户始终知道自己在哪一段 —— */
function initCapsuleNav() {
  if (document.querySelector('.capsule-nav')) return;

  const items = NAV_ITEMS.map((item) => ({ ...item, el: document.querySelector(item.selector) })).filter((item) => item.el);
  if (!items.length) return;

  const nav = document.createElement('nav');
  nav.className = 'capsule-nav';
  nav.setAttribute('aria-label', '镜头线导航');
  nav._items = items;

  const status = document.createElement('span');
  status.className = 'capsule-status';
  status.innerHTML = '<span class="capsule-live-dot" aria-hidden="true"></span>正在看 · <b class="capsule-current-name"></b>';

  const track = document.createElement('div');
  track.className = 'capsule-track';
  track.setAttribute('role', 'group');
  track.setAttribute('aria-label', '段落胶囊');

  const buttons = items.map((item, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'capsule-item';
    button.title = `${item.scene}`;
    button.setAttribute('aria-label', `第 ${index + 1} 段：${item.label}。${item.scene}`);

    const num = document.createElement('span');
    num.className = 'capsule-num';
    num.textContent = String(index + 1).padStart(2, '0');
    num.setAttribute('aria-hidden', 'true');

    const word = document.createElement('span');
    word.className = 'capsule-word';
    word.textContent = item.label;

    button.append(num, word);
    button.addEventListener('click', () => {
      setNavCurrent(nav, index);
      if (item.isTop) {
        cameraScrollTo(0);
        return;
      }
      item.el.classList.add('is-in');
      const top = item.el.getBoundingClientRect().top + window.scrollY - capsuleOffset();
      cameraScrollTo(Math.max(0, Math.round(top)));
    });
    track.append(button);
    return button;
  });
  nav._buttons = buttons;

  const count = document.createElement('span');
  count.className = 'capsule-count';
  count.setAttribute('aria-hidden', 'true');

  const topButton = document.createElement('button');
  topButton.type = 'button';
  topButton.className = 'capsule-top';
  topButton.textContent = '↑';
  topButton.title = '直达顶部';
  topButton.setAttribute('aria-label', '回到页面顶部');
  topButton.addEventListener('click', () => {
    cameraScrollTo(0);
  });

  nav.append(status, track, count, topButton);
  document.body.append(nav);

  const caption = document.createElement('div');
  caption.className = 'capsule-caption';
  caption.setAttribute('aria-hidden', 'true');
  document.body.append(caption);

  html.dataset.capsule = 'on';
  html.classList.add('capsule-dock-on');
  const syncChrome = () => {
    const tbBottom = topbarBottom();
    html.style.setProperty('--topbar-bottom', `${tbBottom}px`);
    html.classList.toggle('capsule-top-clear', tbBottom > 4);
  };
  syncChrome();
  setNavCurrent(nav, 0);

  const computeIndex = () => {
    const y = window.scrollY;
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    if (y <= 60) return 0;
    if (maxScroll - y <= 80) return items.length - 1;
    const probe = y + capsuleOffset() + Math.min(window.innerHeight * 0.2, 180);
    let active = 0;
    items.forEach((item, index) => {
      const docTop = item.el.getBoundingClientRect().top + window.scrollY;
      if (docTop <= probe) active = index;
    });
    return active;
  };

  let scheduled = false;
  let lastScrollY = window.scrollY;
  const syncOnScroll = () => {
    if (scheduled) return;
    scheduled = true;
    raf(() => {
      scheduled = false;
      syncChrome();
      setNavCurrent(nav, computeIndex());

      /* 往下读时把胶囊坞收起来，避免它一直压在正文上；上滑或停住即回来。 */
      const y = window.scrollY;
      const delta = y - lastScrollY;
      const nearTop = y < 120;
      const nearBottom = y + window.innerHeight >= document.documentElement.scrollHeight - 80;
      if (Math.abs(delta) > 8) {
        nav.classList.toggle('is-hidden', delta > 0 && !nearTop && !nearBottom);
        lastScrollY = y;
      } else if (nearTop || nearBottom) {
        nav.classList.remove('is-hidden');
      }
    });
  };
  window.addEventListener('scroll', syncOnScroll, { passive: true });
  window.addEventListener('resize', () => { syncChrome(); syncOnScroll(); }, { passive: true });
  nav.addEventListener('focusin', () => nav.classList.remove('is-hidden'));
  syncOnScroll();
}

/* —— 滚动揭示：每块面板进场时轻微上浮，块内元素按序延迟 —— */
function initReveal() {
  const targets = [...document.querySelectorAll('.shell > section')];
  if (!targets.length || reduced || typeof IntersectionObserver !== 'function') return;

  targets.forEach((section) => {
    section.classList.add('reveal');
    const children = [...section.querySelectorAll('.panel, .hero-copy > *, .hero-stats > div')];
    children.slice(0, 8).forEach((child, index) => {
      child.style.setProperty('--reveal-delay', `${Math.min(index, 7) * 55}ms`);
      child.classList.add('reveal-child');
    });
  });
  html.dataset.motion = 'on';

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        observer.unobserve(entry.target);
      });
    },
    { rootMargin: '320px 0px -6% 0px', threshold: 0.01 },
  );
  targets.forEach((section) => observer.observe(section));

  /* 跨段跳转（锚点 / scrollIntoView / 搜索定位）时没有逐段滚动的过程，
     逐块等观察器会让画面停在半透明状态；一次性点亮，避免「打开就是灰的」。 */
  const revealAll = () => targets.forEach((section) => section.classList.add('is-in'));
  let lastY = window.scrollY;
  window.addEventListener(
    'scroll',
    () => {
      const y = window.scrollY;
      if (Math.abs(y - lastY) > window.innerHeight * 0.9) revealAll();
      lastY = y;
    },
    { passive: true },
  );
  window.addEventListener('hashchange', revealAll);
}

/* —— 数字滚动：59 不许是「啪」一下出现的 —— */
const NUMBER_PATTERN = /^(\s*)(\d+)(\s*\/\s*)(\d+)?(\s*)$/;

function animateCounter(el, duration = 720) {
  const raw = el.textContent.trim();
  if (!raw || el.dataset.motionBusy === '1') return;

  const simple = raw.match(/^(\d+)$/);
  const paired = raw.match(NUMBER_PATTERN);
  if (!simple && !(paired && paired[4])) return;

  const target = simple ? Number(simple[1]) : Number(paired[4]);
  if (!Number.isFinite(target) || target <= 0) return;
  if (el.dataset.motionValue === String(target)) return;
  el.dataset.motionValue = String(target);
  el.dataset.motionBusy = '1';

  const start = performance.now();
  const prefix = simple ? '' : `${paired[2]}/`;
  const step = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const value = progress === 1 ? target : Math.round(target * eased);
    el.textContent = simple ? String(value) : `${prefix}${value}`;
    if (progress < 1) {
      raf(step);
      return;
    }
    el.textContent = simple ? String(target) : `${prefix}${target}`;
    el.dataset.motionBusy = '0';
  };
  raf(step);
}

function initCounters() {
  const stats = document.querySelector('#hero-stats, .hero-stats');
  if (!stats || reduced) return;

  const run = () => {
    ['#hero-total', '#hero-pages', '#hero-connected'].forEach((selector) => {
      const el = document.querySelector(selector);
      if (el) animateCounter(el);
    });
  };

  run();
  if (typeof MutationObserver !== 'function') return;
  let timer = 0;
  const observer = new MutationObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(run, 260);
  });
  observer.observe(stats, { childList: true, subtree: true, characterData: true });
}

/* —— 视角切换：轨道 / 关系两套视图之间做一次「镜头切换」 —— */
function initCameraCut() {
  const map = document.querySelector('#line-map');
  if (!map || reduced || typeof MutationObserver !== 'function') return;
  const panel = map.closest('.line-map-panel') || map.parentElement;
  let timer = 0;

  const observer = new MutationObserver(() => {
    panel.classList.remove('camera-cut');
    void panel.offsetWidth;
    panel.classList.add('camera-cut');
    clearTimeout(timer);
    timer = setTimeout(() => panel.classList.remove('camera-cut'), 620);
  });
  observer.observe(map, { attributes: true, attributeFilter: ['class'] });
}

/* —— 首屏轻视差：只移动装饰轨道，不移动正文，避免首屏抖动与布局变化 —— */
function initHeroParallax() {
  const hero = document.querySelector('.hero-archipelago');
  if (!hero || reduced || !window.matchMedia('(pointer: fine)').matches) return;

  let targetX = 0;
  let targetY = 0;
  let currentX = 0;
  let currentY = 0;
  let frame = 0;

  const tick = () => {
    currentX += (targetX - currentX) * 0.12;
    currentY += (targetY - currentY) * 0.12;
    hero.style.setProperty('--hero-px', `${(currentX * 18).toFixed(2)}px`);
    hero.style.setProperty('--hero-py', `${(currentY * 14).toFixed(2)}px`);
    if (Math.abs(targetX - currentX) > 0.01 || Math.abs(targetY - currentY) > 0.01) {
      frame = raf(tick);
    } else {
      frame = 0;
    }
  };

  const schedule = () => {
    if (!frame) frame = raf(tick);
  };

  const reset = () => {
    targetX = 0;
    targetY = 0;
    schedule();
  };

  hero.addEventListener('pointermove', (event) => {
    const rect = hero.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    targetX = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
    targetY = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
    schedule();
  }, { passive: true });
  hero.addEventListener('pointerleave', reset, { passive: true });
  window.addEventListener('blur', reset, { passive: true });
}

/* —— 星轨：偶尔划一颗，不抢内容 —— */
function initShootingStars() {
  const map = document.querySelector('#line-map');
  if (!map || reduced) return;

  let timer = 0;
  const shoot = () => {
    if (document.hidden || !map.isConnected) return;
    const star = document.createElement('span');
    star.className = 'shooting-star';
    star.setAttribute('aria-hidden', 'true');
    star.style.left = `${8 + Math.random() * 62}%`;
    star.style.top = `${4 + Math.random() * 40}%`;
    star.style.setProperty('--shoot-angle', `${18 + Math.random() * 22}deg`);
    star.style.setProperty('--shoot-length', `${90 + Math.random() * 70}px`);
    map.append(star);
    star.addEventListener('animationend', () => star.remove(), { once: true });
    setTimeout(() => star.remove(), 2600);
  };

  const schedule = (delay = 9000) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!document.hidden && Math.random() > 0.45) shoot();
      schedule();
    }, delay);
  };

  const syncVisibility = () => {
    if (document.hidden) {
      clearTimeout(timer);
      timer = 0;
      return;
    }
    schedule(900);
  };

  schedule(1600);
  document.addEventListener('visibilitychange', syncVisibility, { passive: true });
}

/* —— 车票抽屉：打开时做一次翻面，而不是直接弹出来 —— */
function initTicketFlip() {
  const drawer = document.querySelector('#ticket-drawer');
  if (!drawer || reduced) return;
  const sync = () => {
    const open = drawer.classList.contains('ticket-drawer-open')
      || document.body.classList.contains('ticket-drawer-open')
      || drawer.getAttribute('aria-hidden') === 'false';
    drawer.classList.toggle('is-flipping', open);
    if (open) {
      setTimeout(() => drawer.classList.remove('is-flipping'), 560);
    }
  };

  if (typeof MutationObserver === 'function') {
    new MutationObserver(sync).observe(drawer, { attributes: true, attributeFilter: ['class', 'aria-hidden'] });
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  }
}

/* —— 加载叙事：星尘旋起 → 星点先亮 → 群岛落位（三幕由同一个 rAF 时钟驱动） —— */
function initLoadStory(onSettle) {
  if (reduced) {
    onSettle();
    return;
  }

  const heroTotal = Number.parseInt((document.querySelector('#hero-total') || {}).textContent || '59', 10);
  const total = Number.isFinite(heroTotal) && heroTotal > 0 ? Math.min(120, heroTotal) : 59;

  const overlay = document.createElement('div');
  overlay.className = 'load-story';
  overlay.setAttribute('role', 'status');
  overlay.setAttribute('aria-live', 'polite');

  const field = document.createElement('div');
  field.className = 'load-story-field';
  field.setAttribute('aria-hidden', 'true');

  const copy = document.createElement('div');
  copy.className = 'load-story-copy';
  const stageEl = document.createElement('p');
  stageEl.className = 'load-story-stage';
  stageEl.textContent = '星尘正在聚拢';
  const subEl = document.createElement('p');
  subEl.className = 'load-story-sub';
  subEl.textContent = '公开快照数据已就位';
  const meter = document.createElement('p');
  meter.className = 'load-story-meter';
  const bar = document.createElement('span');
  bar.className = 'load-story-bar';
  const fill = document.createElement('i');
  bar.append(fill);
  const countEl = document.createElement('span');
  countEl.className = 'load-story-count';
  countEl.textContent = `0 / ${total} 已亮`;
  meter.append(bar, countEl);
  copy.append(stageEl, subEl, meter);
  overlay.append(field, copy);
  document.body.append(overlay);
  html.dataset.loadStory = 'on';

  const stars = [];
  for (let i = 0; i < total; i += 1) {
    const el = document.createElement('i');
    el.className = 'load-star';
    field.append(el);
    stars.push(el);
  }

  let w = window.innerWidth;
  let h = window.innerHeight;
  const measure = () => {
    w = window.innerWidth;
    h = window.innerHeight;
  };
  measure();
  window.addEventListener('resize', measure);

  const cx = () => w * 0.5;
  const cy = () => h * 0.42;
  const DURATION = 1480;
  const PHASE_A = 480;
  const PHASE_B = 1000;
  const lerp = (a, b, t) => a + (b - a) * t;
  const easeOut = (t) => 1 - Math.pow(1 - t, 3);
  const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  const ringOf = (i) => i % 3;
  const indexInRing = (i) => Math.floor(i / 3);
  const countInRing = (r) => Math.ceil((total - r) / 3);

  const spiralPos = (i, p) => {
    const minSide = Math.min(w, h);
    const r0 = minSide * (0.16 + 0.2 * (i / Math.max(1, total - 1)));
    const radius = lerp(r0 * 2.1, r0, easeOut(p));
    const angle = i * 2.399963 - 1.3 + 3.2 * p;
    return [cx() + Math.cos(angle) * radius, cy() + Math.sin(angle) * radius * 0.76];
  };

  const orbitPos = (i, slowP = 0) => {
    const r = ringOf(i);
    const rx = Math.min(w, h) * (0.21 + 0.1 * r);
    const ry = rx * 0.58;
    const angle = (indexInRing(i) / countInRing(r)) * Math.PI * 2 - Math.PI / 2 + slowP * 0.35;
    return [cx() + Math.cos(angle) * rx, cy() + Math.sin(angle) * ry];
  };

  const place = (el, x, y, scale) => {
    el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
  };

  const positions = stars.map(() => [0, 0]);
  const setStage = (idx) => {
    const stages = [
      ['星尘正在聚拢', '公开快照数据已就位'],
      ['有的星，先被看见', '先亮起的，先被看见'],
      ['各归其轨', `平凡的作品，也值得摆出来看看 · ${total} 座岛各归其位`],
    ];
    overlay.dataset.phase = String(idx);
    stageEl.textContent = stages[idx][0];
    subEl.textContent = stages[idx][1];
  };
  setStage(0);

  let start = 0;
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    stars.forEach((el, i) => {
      const [x, y] = orbitPos(i, 1);
      el.style.opacity = '1';
      el.classList.add('is-bright');
      place(el, x, y, 1);
    });
    fill.style.width = '100%';
    countEl.textContent = `${total} / ${total} 已就位`;
    overlay.classList.add('is-done');
    html.dataset.loadStory = 'done';
    overlay.removeEventListener('click', finish);
    window.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', measure);
    onSettle();
    setTimeout(() => overlay.remove(), 480);
  };
  const onKey = (event) => {
    if (event.key === 'Escape') finish();
  };
  overlay.addEventListener('click', finish);
  window.addEventListener('keydown', onKey);
  const safety = setTimeout(finish, 2300);

  const tick = (now) => {
    if (finished) {
      clearTimeout(safety);
      return;
    }
    if (!start) start = now;
    const elapsed = now - start;
    if (elapsed >= DURATION) {
      clearTimeout(safety);
      finish();
      return;
    }

    if (elapsed < PHASE_A) {
      const p = elapsed / PHASE_A;
      stars.forEach((el, i) => {
        const [x, y] = spiralPos(i, p);
        positions[i] = [x, y];
        el.style.opacity = (0.16 + 0.24 * p).toFixed(2);
        place(el, x, y, 0.7 + 0.3 * p);
      });
    } else if (elapsed < PHASE_B) {
      const p = (elapsed - PHASE_A) / (PHASE_B - PHASE_A);
      let brightCount = 0;
      stars.forEach((el, i) => {
        const q = (p * 1.25) - (i / total) * 0.25;
        const lit = q >= 0.2;
        if (lit) brightCount += 1;
        const [x, y] = spiralPos(i, 1 + p * 0.16);
        positions[i] = [x, y];
        el.classList.toggle('is-bright', lit);
        el.style.opacity = lit ? '1' : '0.24';
        place(el, x, y, lit ? 1.15 : 0.92);
      });
      if (overlay.dataset.phase !== '1') setStage(1);
      fill.style.width = `${Math.round((brightCount / total) * 100)}%`;
      countEl.textContent = `${brightCount} / ${total} 已亮`;
    } else {
      const p = (elapsed - PHASE_B) / (DURATION - PHASE_B);
      const eased = easeInOut(p);
      if (overlay.dataset.phase !== '2') setStage(2);
      stars.forEach((el, i) => {
        const [tx, ty] = orbitPos(i, 1);
        const [sx, sy] = positions[i];
        el.classList.add('is-bright');
        el.style.opacity = '1';
        place(el, lerp(sx, tx, eased), lerp(sy, ty, eased), lerp(1.1, 1, eased));
      });
      fill.style.width = '100%';
      countEl.textContent = `${total} / ${total} 已亮`;
    }
    raf(tick);
  };
  raf(tick);
}

/* —— 链接感交互层：强度过滤滑块 + 悬停光子流光 + 邻岛换乘卡 + 连线悬停气泡 —— */
function initLaneInteraction() {
  const panel = document.querySelector('.line-map-panel');
  const map = document.querySelector('#line-map');
  if (!panel || !map || html.dataset.laneUx === 'on') return;
  html.dataset.laneUx = 'on';

  let filterLabel = panel.querySelector('.lane-filter');
  if (!filterLabel) {
    filterLabel = document.createElement('label');
    filterLabel.className = 'lane-filter';
    const text = document.createElement('span');
    text.textContent = '强度筛选';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.value = map.clientWidth < 720 ? '42' : '34';
    slider.setAttribute('aria-label', '相似强度筛选：默认只看较强候选边，往右拖只留更强的线，拖到 0 显示全部');
    const allBtn = document.createElement('button');
    allBtn.type = 'button';
    allBtn.className = 'lane-filter-all';
    allBtn.textContent = '全部';
    allBtn.title = '显示全部候选边（含低分弱线）';
    allBtn.addEventListener('click', (event) => {
      event.stopPropagation();
      slider.value = '0';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const count = document.createElement('em');
    count.className = 'lane-filter-count';
    filterLabel.append(text, slider, count, allBtn);
    const context = panel.querySelector('.map-context') || panel.querySelector('.section-lede');
    if (context) context.append(filterLabel);
  }
  const slider = filterLabel.querySelector('input');
  const countEl = filterLabel.querySelector('.lane-filter-count');

  const applyFilter = () => {
    const isRel = map.classList.contains('relation-islands');
    filterLabel.classList.toggle('is-relation', isRel);
    if (!isRel) return;
    const threshold = Number(slider.value) / 100;
    const all = [...map.querySelectorAll('.relation-link')];
    let shown = 0;
    all.forEach((path) => {
      const norm = Number(path.dataset.norm || 0);
      const visible = norm >= threshold;
      path.style.display = visible ? '' : 'none';
      if (visible) shown += 1;
    });
    if (countEl) countEl.textContent = `${shown}/${all.length} 条`;
  };
  slider.addEventListener('input', applyFilter);

  const photonsSvgNS = 'http://www.w3.org/2000/svg';
  let activeId = null;
  let photonRaf = 0;
  let photonGroup = null;
  let photons = [];
  let card = null;
  let hideTimer = 0;

  const shortTitleOf = (btn) => {
    if (!btn) return '';
    const listTitle = btn.querySelector('.node-list-title');
    if (listTitle && listTitle.textContent.trim()) return listTitle.textContent.trim();
    const aria = btn.getAttribute('aria-label') || btn.title || '';
    const parts = aria.split(' · ');
    return (parts[1] || btn.title || aria).trim();
  };

  const clearCard = () => {
    if (card) { card.remove(); card = null; }
  };

  const stopPhotons = () => {
    if (photonRaf) cancelAnimationFrame(photonRaf);
    photonRaf = 0;
    photons = [];
    if (photonGroup) { photonGroup.remove(); photonGroup = null; }
  };

  const deactivate = () => {
    activeId = null;
    stopPhotons();
    clearCard();
    map.classList.remove('lane-hover');
    map.querySelectorAll('.is-lane-hot, .is-lane-off, .is-lane-nbr, .is-lane-focus').forEach((el) => {
      el.classList.remove('is-lane-hot', 'is-lane-off', 'is-lane-nbr', 'is-lane-focus');
    });
  };

  const scheduleDeactivate = () => {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      const hovered = map.querySelector('.mini-station:hover, .mini-station:focus-visible');
      const cardHovered = card && (card.matches(':hover') || card.contains(document.activeElement));
      if (!hovered && !cardHovered) deactivate();
    }, 200);
  };

  const nodeButtonFor = (id) => map.querySelector(`.mini-station[data-topic-id="${id}"]`);

  const activate = (id) => {
    if (!id) return;
    clearTimeout(hideTimer);
    if (activeId === id) return;
    deactivate();
    activeId = id;
    map.classList.add('lane-hover');
    const targetBtn = nodeButtonFor(id);
    if (targetBtn) targetBtn.classList.add('is-lane-focus');

    const connected = [...map.querySelectorAll('path[data-lane]')]
      .filter((p) => p.dataset.from === String(id) || p.dataset.to === String(id))
      .sort((a, b) => Number(b.dataset.norm || 0) - Number(a.dataset.norm || 0));
    const topPaths = connected.slice(0, 8);
    const hotSet = new Set(topPaths);
    map.querySelectorAll('path[data-lane]').forEach((p) => {
      const rel = p.dataset.from === String(id) || p.dataset.to === String(id);
      p.classList.toggle('is-lane-hot', hotSet.has(p));
      p.classList.toggle('is-lane-off', !rel);
    });

    const neighborIds = new Set();
    connected.forEach((p) => {
      const other = p.dataset.from === String(id) ? p.dataset.to : p.dataset.from;
      neighborIds.add(other);
    });
    neighborIds.forEach((other) => nodeButtonFor(other)?.classList.add('is-lane-nbr'));

    // 换乘小卡：前 3 条最强关联，点一下直接换乘到邻岛
    card = document.createElement('div');
    card.className = 'lane-card';
    const head = document.createElement('p');
    head.className = 'lane-card-head';
    const curName = shortTitleOf(targetBtn).slice(0, 16);
    head.textContent = curName ? `从「${curName}」出发` : '相邻岛屿';
    card.append(head);
    const listEl = document.createElement('div');
    listEl.className = 'lane-card-list';
    connected.slice(0, 3).forEach((p) => {
      const otherId = p.dataset.from === String(id) ? p.dataset.to : p.dataset.from;
      const otherBtn = nodeButtonFor(otherId);
      if (!otherBtn) return;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'lane-card-item';
      item.dataset.target = otherId;
      const nameEl = document.createElement('span');
      nameEl.textContent = shortTitleOf(otherBtn).slice(0, 20);
      const metaEl = document.createElement('small');
      const terms = p.dataset.terms || '';
      metaEl.textContent = `${terms ? terms + ' · ' : ''}score ${Number(p.dataset.score || 0).toFixed(2)} →`;
      item.append(nameEl, metaEl);
      listEl.append(item);
    });
    const foot = document.createElement('small');
    foot.className = 'lane-card-foot';
    foot.textContent = '相似候选 · 未人工核验';
    card.append(listEl, foot);
    card.addEventListener('click', (event) => {
      event.stopPropagation();
      const item = event.target.closest('.lane-card-item');
      if (!item) return;
      const nextBtn = nodeButtonFor(item.dataset.target);
      if (nextBtn) {
        nextBtn.click();
        activate(item.dataset.target);
      }
    });
    map.append(card);

    // 光子流光：沿真实 SVG 路径走，方向从当前岛流向邻岛；reduced-motion 只亮线不出粒子
    if (reduced || !topPaths.length) return;
    const svg = topPaths[0].ownerSVGElement;
    if (!svg) return;
    photonGroup = document.createElementNS(photonsSvgNS, 'g');
    photonGroup.setAttribute('class', 'lane-photon-layer');
    photonGroup.setAttribute('aria-hidden', 'true');
    svg.append(photonGroup);
    topPaths.forEach((p) => {
      let len = 200;
      try { len = p.getTotalLength() || 200; } catch { len = 200; }
      const forward = p.dataset.from === String(id);
      for (let k = 0; k < 2; k += 1) {
        const c = document.createElementNS(photonsSvgNS, 'circle');
        c.setAttribute('r', '3');
        c.setAttribute('class', 'lane-photon');
        photonGroup.append(c);
        photons.push({ circle: c, path: p, len, forward, offset: k * 0.5 });
      }
    });
    const startAt = performance.now();
    const speed = 1500;
    const step = (now) => {
      if (!photons.length) return;
      const base = (now - startAt) / speed;
      photons.forEach((item) => {
        const u = (base + item.offset) % 1;
        const t = item.forward ? u : 1 - u;
        try {
          const pt = item.path.getPointAtLength(item.len * t);
          item.circle.setAttribute('cx', pt.x.toFixed(1));
          item.circle.setAttribute('cy', pt.y.toFixed(1));
          item.circle.setAttribute('opacity', Math.sin(u * Math.PI).toFixed(2));
        } catch { item.circle.setAttribute('opacity', '0'); }
      });
      photonRaf = requestAnimationFrame(step);
    };
    photonRaf = requestAnimationFrame(step);
  };

  panel.addEventListener('pointerover', (event) => {
    const btn = event.target.closest('.mini-station');
    if (btn) { activate(btn.dataset.topicId); return; }
    if (event.target.closest('.lane-card')) clearTimeout(hideTimer);
  });
  panel.addEventListener('pointerout', (event) => {
    const btn = event.target.closest('.mini-station');
    if (btn && btn.contains(event.relatedTarget)) return;
    if (event.target.closest('.lane-card') && event.target.closest('.lane-card').contains(event.relatedTarget)) return;
    if (btn || event.target.closest('.lane-card')) scheduleDeactivate();
  });
  panel.addEventListener('focusin', (event) => {
    const btn = event.target.closest('.mini-station');
    if (btn) activate(btn.dataset.topicId);
  });
  panel.addEventListener('focusout', () => scheduleDeactivate());

  // 连线悬停气泡
  const tip = document.createElement('div');
  tip.className = 'lane-tooltip';
  tip.setAttribute('role', 'tooltip');
  tip.hidden = true;
  panel.append(tip);
  panel.addEventListener('pointermove', (event) => {
    const path = event.target.closest('path[data-lane]');
    if (!path) { tip.hidden = true; return; }
    tip.textContent = path.querySelector('title')?.textContent || '';
    const rect = panel.getBoundingClientRect();
    const x = Math.min(rect.width - 290, Math.max(8, event.clientX - rect.left + 14));
    const y = Math.max(8, event.clientY - rect.top - 46);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
    tip.hidden = false;
  });
  panel.addEventListener('pointerleave', () => { tip.hidden = true; });

  // 重新渲染后同步滑块过滤；忽略自己插入的覆盖层，只有整图重建时才取消悬停
  let lastSvg = map.querySelector('svg');
  if (typeof MutationObserver === 'function') {
    let scheduled = false;
    new MutationObserver((records) => {
      const meaningful = records.some((rec) => [...rec.addedNodes, ...rec.removedNodes].some((n) => {
        if (n.nodeType !== 1) return false;
        return !n.classList.contains('lane-photon-layer') && !n.classList.contains('lane-card');
      }));
      if (!meaningful || scheduled) return;
      scheduled = true;
      requestAnimationFrame(() => {
        scheduled = false;
        applyFilter();
        const nowSvg = map.querySelector('svg');
        if (nowSvg !== lastSvg) { lastSvg = nowSvg; deactivate(); }
      });
    }).observe(map, { childList: true, subtree: true });
  }
  applyFilter();
}

function boot() {
  let settled = false;
  const settle = () => {
    if (settled) return;
    settled = true;
    try {
      initReveal();
      initCounters();
    } catch (error) {
      html.removeAttribute('data-motion');
    }
  };

  try {
    initCapsuleNav();
    initLaneInteraction();
    initCameraCut();
    initHeroParallax();
    initShootingStars();
    initTicketFlip();
  } catch (error) {
    console.warn('[see-motion] 跳过部分动效：', error);
  }

  try {
    initLoadStory(settle);
  } catch (error) {
    settle();
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', boot, { once: true });
} else {
  boot();
}
