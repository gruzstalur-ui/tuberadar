'use strict';
/* Роутер и каркас приложения */
const App = {
  views: {},
  register(name, view) { App.views[name] = view; },
  parse() {
    const h = location.hash.replace(/^#\/?/, '');
    const i = h.indexOf('?');
    const path = i < 0 ? h : h.slice(0, i);
    const params = Object.fromEntries(new URLSearchParams(i < 0 ? '' : h.slice(i + 1)));
    return { path: decodeURIComponent(path), params };
  },
  go(path, params = {}) {
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== '' && v != null));
    const qs = new URLSearchParams(clean).toString();
    const next = '#/' + path + (qs ? '?' + qs : '');
    if (location.hash === next) App.render(); else location.hash = next;
  },
  async render() {
    const { path, params } = App.parse();
    const view = App.views[path] || App.views[''];
    const navKey = path === 'tools' ? 'tools:' + (params.tab || 'tags') : path;
    U.$$('#nav a').forEach(a => a.classList.toggle('active', a.dataset.route === navKey));
    document.body.classList.remove('nav-open');
    const host = U.$('#view');
    const root = document.createElement('div'); // новый контейнер — старые async-рендеры пишут в «отвязанный» узел
    host.replaceChildren(root);
    document.title = (view.title ? view.title + ' — ' : '') + 'TubeRadar';
    window.scrollTo(0, 0);
    try { await view.render(root, params); }
    catch (e) { console.error(e); root.insertAdjacentHTML('beforeend', UI.error(e)); }
  },
  /** Умный поиск: видео / канал / ключевое слово */
  smartSearch(q) {
    q = String(q || '').trim();
    if (!q) return;
    if (U.looksLikeVideo(q)) return App.go('video', { q: U.videoId(q) });
    if (U.looksLikeChannel(q)) return App.go('channel', { q });
    App.go('keywords', { q });
  },
  renderQuota() {
    const used = API.quota.used();
    const box = U.$('#quotaBox');
    if (!box) return;
    if (!API.key) { box.innerHTML = '🔑 Ключ API не задан<br><a href="#/settings">Добавить бесплатно →</a>'; return; }
    const p = Math.min(100, used / API.DAILY_QUOTA * 100);
    box.innerHTML = `Квота API сегодня: <b>${U.num(used)}</b> / 10 000<div class="bar"><span style="width:${p}%"></span></div>`;
  },
  /** Хелпер для форм внутри вьюх */
  bindForm(form, fn) {
    form.addEventListener('submit', e => { e.preventDefault(); fn(Object.fromEntries(new FormData(form))); });
  },
  /** Управление графиками Chart.js */
  charts: [],
  chart(canvas, config) {
    if (!window.Chart) { canvas.replaceWith(Object.assign(document.createElement('p'), { className: 'muted', textContent: 'График недоступен (не загрузилась библиотека Chart.js).' })); return null; }
    App.charts = App.charts.filter(c => { if (!document.body.contains(c.canvas)) { c.destroy(); return false; } return true; });
    const css = getComputedStyle(document.documentElement);
    Chart.defaults.color = css.getPropertyValue('--muted').trim();
    Chart.defaults.borderColor = css.getPropertyValue('--border').trim();
    Chart.defaults.font.family = 'system-ui, sans-serif';
    const c = new Chart(canvas, config);
    App.charts.push(c);
    return c;
  },
  start() {
    const theme = U.store.get('tr_theme', null) || (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark');
    document.documentElement.dataset.theme = theme;
    U.$('#themeBtn').onclick = () => {
      const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
      document.documentElement.dataset.theme = t; U.store.set('tr_theme', t); App.render();
    };
    U.$('#menuBtn').onclick = () => document.body.classList.toggle('nav-open');
    U.$('#backdrop').onclick = () => document.body.classList.remove('nav-open');
    const gs = U.$('#globalSearch');
    gs.addEventListener('submit', e => { e.preventDefault(); App.smartSearch(gs.q.value); gs.q.value = ''; gs.q.blur(); });
    window.addEventListener('hashchange', App.render);
    App.renderQuota();
    App.render();
  },
};
