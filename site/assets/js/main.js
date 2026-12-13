// 截图展示数据：替换项 —— 换图时改这里（文件名 + 说明）
const GALLERY = {
  frontend: [
    ['01-home-listing.jpg', '首页：品牌主张、搜索入口与商品橱窗'],
    ['02-product-detail.jpg', '商品详情：价格、成色、卖家与交易入口'],
    ['03-product-grid.jpg', '商品网格：分类浏览与在售卡片'],
    ['04-search.jpg', '搜索：关键词、筛选与结果'],
    ['15-favorites.jpg', '我的收藏：心仪商品集中管理'],
    ['12-product-reviews.jpg', '商品评价：交易双方互评']
  ],
  social: [
    ['05-publish.jpg', '发布闲置：图片、描述、定价与分类'],
    ['14-messages.jpg', '站内私信：买家与卖家实时沟通'],
    ['07-user-homepage.jpg', '卖家主页：在售商品与评分'],
    ['06-profile.jpg', '个人中心：资料与账号设置'],
    ['09-admin-users.jpg', '用户管理：角色与状态治理'],
    ['16-admin-reviews.jpg', '评价治理：内容审核与维护']
  ],
  admin: [
    ['08-admin-dashboard.jpg', '管理后台：交易、用户、商品与趋势概览'],
    ['11-admin-orders.jpg', '订单管理：状态流转与处理记录'],
    ['10-admin-products.jpg', '商品管理：在售、隐藏与处置'],
    ['13-admin-disputes.jpg', '纠纷处理：一单一纠纷与裁决进度'],
    ['17-admin-feedback.jpg', '用户反馈：沟通工单跟踪与回复'],
    ['09-admin-users.jpg', '用户管理：角色与账号状态']
  ]
};

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const body = document.body;

/* 首屏入场 */
function markReady() { body.classList.remove('is-loading'); body.classList.add('is-ready'); }
if (reduceMotion) markReady(); else setTimeout(markReady, 60);

/* 截图展示 */
const mainImg = document.getElementById('gallery-main');
const caption = document.getElementById('gallery-caption');
const thumbs = document.getElementById('gallery-thumbs');
const stage = document.querySelector('.gallery__stage');
const gallery = document.querySelector('.gallery');
const tabs = [...document.querySelectorAll('.tab')];
let currentGroup = 'frontend';
let currentIndex = 0;
let timer = null;
const AUTOPLAY_MS = 3200;

function stopAuto() {
  if (timer) { clearInterval(timer); timer = null; }
}
function startAuto() {
  stopAuto();
  if (reduceMotion || !mainImg) return;
  timer = setInterval(() => {
    const list = GALLERY[currentGroup] || [];
    if (!list.length) return;
    select((currentIndex + 1) % list.length);
  }, AUTOPLAY_MS);
}

function select(index) {
  const list = GALLERY[currentGroup] || [];
  if (!list[index]) return;
  currentIndex = index;
  const [file, label] = list[index];
  stage.classList.add('is-switching');
  setTimeout(() => {
    mainImg.src = `assets/screenshots/${file}`;
    mainImg.alt = label;
    caption.textContent = label;
    stage.classList.remove('is-switching');
  }, reduceMotion ? 0 : 140);
  [...thumbs.children].forEach((el, i) => el.classList.toggle('is-active', i === index));
}

function go(index) {
  select(index);
  startAuto();
}

function renderGroup(group) {
  thumbs.innerHTML = '';
  (GALLERY[group] || []).forEach(([file, label], i) => {
    const btn = document.createElement('button');
    btn.className = 'thumb' + (i === 0 ? ' is-active' : '');
    btn.type = 'button';
    btn.setAttribute('aria-label', `查看截图：${label}`);
    btn.innerHTML = `<img src="assets/screenshots/${file}" alt="${label}" loading="lazy" />`;
    btn.addEventListener('click', () => go(i));
    thumbs.appendChild(btn);
  });
  select(0);
}

tabs.forEach(tab => {
  tab.addEventListener('click', () => {
    currentGroup = tab.dataset.group;
    tabs.forEach(t => {
      const active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', String(active));
    });
    renderGroup(currentGroup);
    startAuto();
  });
});

if (gallery) {
  gallery.addEventListener('mouseenter', stopAuto);
  gallery.addEventListener('mouseleave', startAuto);
  gallery.addEventListener('focusin', stopAuto);
  gallery.addEventListener('focusout', e => {
    if (!gallery.contains(e.relatedTarget)) startAuto();
  });
}

renderGroup(currentGroup);
startAuto();

/* 滚动显现 + 卡片错峰 */
document.querySelectorAll('.cards .card, .rows .row').forEach(el => {
  el.style.setProperty('--n', [...el.parentElement.children].indexOf(el));
});

const reveals = document.querySelectorAll('.reveal');
function activate(el) {
  el.classList.add('is-visible');
}
if (reduceMotion || !('IntersectionObserver' in window)) {
  reveals.forEach(activate);
} else {
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) { activate(entry.target); observer.unobserve(entry.target); }
    });
  }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
  reveals.forEach(el => observer.observe(el));
}

/* 顶部进度与导航抬升 */
const progress = document.getElementById('progress');
const nav = document.getElementById('nav');
let ticking = false;

function onScroll() {
  const max = document.documentElement.scrollHeight - window.innerHeight;
  progress.style.width = (max > 0 ? (window.scrollY / max) * 100 : 0) + '%';
  nav.classList.toggle('is-scrolled', window.scrollY > 8);
  ticking = false;
}
window.addEventListener('scroll', () => {
  if (!ticking) { requestAnimationFrame(onScroll); ticking = true; }
}, { passive: true });
onScroll();

/* 移动端菜单 */
const toggle = document.getElementById('nav-toggle');
const links = document.getElementById('nav-links');
function closeMenu() {
  links.classList.remove('is-open');
  toggle.setAttribute('aria-expanded', 'false');
}
toggle.addEventListener('click', () => {
  const open = links.classList.toggle('is-open');
  toggle.setAttribute('aria-expanded', String(open));
});
links.addEventListener('click', e => { if (e.target.tagName === 'A') closeMenu(); });
document.addEventListener('click', e => { if (!e.target.closest('.nav')) closeMenu(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenu(); });
