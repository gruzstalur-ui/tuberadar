'use strict';
/* Переиспользуемые HTML-компоненты */
const UI = {
  REGIONS: [['RU', 'Россия'], ['UA', 'Украина'], ['BY', 'Беларусь'], ['KZ', 'Казахстан'], ['UZ', 'Узбекистан'], ['US', 'США'],
    ['GB', 'Великобритания'], ['DE', 'Германия'], ['FR', 'Франция'], ['ES', 'Испания'], ['IT', 'Италия'], ['PL', 'Польша'],
    ['TR', 'Турция'], ['IN', 'Индия'], ['BR', 'Бразилия'], ['MX', 'Мексика'], ['ID', 'Индонезия'], ['JP', 'Япония'], ['KR', 'Корея'], ['CA', 'Канада'], ['AU', 'Австралия']],
  LANGS: [['ru', 'Русский'], ['uk', 'Українська'], ['en', 'English'], ['de', 'Deutsch'], ['es', 'Español'], ['fr', 'Français'], ['pt', 'Português'], ['tr', 'Türkçe'], ['kk', 'Қазақ'], ['uz', 'Oʻzbek']],

  regionSelect(val, name = 'region') {
    return `<select name="${name}" title="Страна">${UI.REGIONS.map(([c, n]) => `<option value="${c}" ${c === val ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  },
  langSelect(val, name = 'lang') {
    return `<select name="${name}" title="Язык">${UI.LANGS.map(([c, n]) => `<option value="${c}" ${c === val ? 'selected' : ''}>${n}</option>`).join('')}</select>`;
  },
  spinner(t = 'Загрузка…') { return `<div class="loading"><span class="spin"></span>${U.esc(t)}</div>`; },
  error(e) {
    const noKey = e && e.code === 'NO_KEY';
    return `<div class="alert ${noKey ? 'warn' : 'err'}"><b>${noKey ? '🔑 Нужен бесплатный API-ключ YouTube' : '⚠️ Ошибка'}</b>
      <p>${U.esc(e?.message || e)}</p>${noKey ? '<a class="btn primary" href="#/settings">Добавить ключ</a>' : ''}</div>`;
  },
  empty(text) { return `<div class="alert info">${text}</div>`; },
  gauge(value, label, { invert = false, sub = '' } = {}) {
    const v = Math.round(U.clamp(value || 0));
    const cls = U.scoreClass(invert ? 100 - v : v);
    const r = 42, c = 2 * Math.PI * r;
    return `<div class="gauge ${cls}"><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="${r}" class="track"/>
      <circle cx="50" cy="50" r="${r}" class="bar" stroke-dasharray="${(c * v / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 50 50)"/></svg>
      <div class="gv"><b>${v}</b><small>/100</small></div><div class="gl">${U.esc(label)}</div>${sub ? `<div class="gs">${U.esc(sub)}</div>` : ''}</div>`;
  },
  stat(label, value, hint = '') {
    return `<div class="stat"><div class="sl">${label}</div><div class="sv">${value}</div>${hint ? `<div class="sh">${hint}</div>` : ''}</div>`;
  },
  checks(list) {
    return `<ul class="checks">${list.map(c => {
      const st = c.ok ? 'ok' : c.partial ? 'part' : 'no';
      return `<li class="${st}"><span class="ci">${c.ok ? '✓' : c.partial ? '!' : '✕'}</span><div><div>${U.esc(c.label)}${c.val != null ? ` <span class="muted">· ${U.esc(c.val)}</span>` : ''}</div>${!c.ok && c.tip ? `<div class="tip">${U.esc(c.tip)}</div>` : ''}</div></li>`;
    }).join('')}</ul>`;
  },
  /** Теги-чипы; клик по тегу — анализ ключевого слова */
  chips(tags, { counts = null, link = true } = {}) {
    if (!tags.length) return '<p class="muted">Нет тегов</p>';
    return `<div class="chips">${tags.map((t, i) => {
      const inner = `${U.esc(t)}${counts ? ` <small>${counts[i]}</small>` : ''}`;
      return link ? `<a class="chip" href="#/keywords?q=${encodeURIComponent(t)}" title="Анализировать как ключевое слово">${inner}</a>` : `<span class="chip">${inner}</span>`;
    }).join('')}</div>`;
  },
  videoCard(v, { badge = '', extra = '' } = {}) {
    const s = v.snippet, st = v.statistics || {};
    const dur = U.parseDuration(v.contentDetails?.duration);
    return `<div class="vcard">
      <a class="vthumb" href="#/video?q=${v.id}"><img loading="lazy" src="${U.esc(U.thumb(s))}" alt="">
        ${dur ? `<span class="dur">${U.fmtDuration(dur)}</span>` : ''}${badge ? `<span class="mult">${badge}</span>` : ''}</a>
      <div class="vbody">
        <a class="vtitle" href="#/video?q=${v.id}" title="${U.esc(s.title)}">${U.esc(s.title)}</a>
        <a class="vmeta" href="#/channel?q=${s.channelId}">${U.esc(s.channelTitle)}</a>
        <div class="vmeta">${U.short(st.viewCount)} просм. · ${U.ago(s.publishedAt)}</div>
        ${extra}
      </div></div>`;
  },
  vidCell(v) {
    return `<div class="tv"><a href="#/video?q=${v.id}"><img loading="lazy" src="${U.esc(U.thumb(v.snippet, ['default', 'medium']))}" alt=""></a>
      <div><a href="#/video?q=${v.id}">${U.esc(v.snippet.title)}</a><div class="muted small">${U.esc(v.snippet.channelTitle || '')}</div></div></div>`;
  },
  /** Сортируемая таблица. cols: [{key,label,num,get(row),fmt(row),nosort}] */
  table(cols, rows, { sort = null, desc = true } = {}) {
    const wrap = document.createElement('div');
    wrap.className = 'table-wrap';
    let sk = sort, sd = desc;
    const draw = () => {
      const col = cols.find(c => c.key === sk);
      const data = [...rows];
      if (col) {
        const g = col.get || (r => r[col.key]);
        data.sort((a, b) => {
          const x = g(a), y = g(b);
          let r;
          if (x == null && y == null) r = 0; else if (x == null) r = -1; else if (y == null) r = 1;
          else r = typeof x === 'string' ? x.localeCompare(y, 'ru') : x - y;
          return sd ? -r : r;
        });
      }
      wrap.innerHTML = `<table class="tbl"><thead><tr>${cols.map(c => `<th data-k="${c.key}" class="${c.num ? 'num' : ''} ${c.key === sk ? 'sorted ' + (sd ? 'desc' : 'asc') : ''}">${c.label}</th>`).join('')}</tr></thead>
        <tbody>${data.map(r => `<tr>${cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.fmt ? c.fmt(r) : U.esc(r[c.key])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
      U.$$('th', wrap).forEach(th => th.onclick = () => {
        const k = th.dataset.k, c = cols.find(x => x.key === k);
        if (c.nosort) return;
        if (sk === k) sd = !sd; else { sk = k; sd = true; }
        draw();
      });
    };
    draw();
    return wrap;
  },
  /** Мини-гистограмма: [{label, value, text}] */
  bars(items) {
    const max = Math.max(...items.map(i => i.value), 1);
    const best = items.reduce((b, i) => (i.value > (b?.value ?? -1) ? i : b), null);
    return `<div class="bars">${items.map(i => `<div class="b ${i === best && i.value > 0 ? 'best' : ''}"><span>${U.esc(i.label)}</span>
      <div class="t"><span style="width:${(i.value / max * 100).toFixed(1)}%"></span></div><span class="num muted">${i.text}</span></div>`).join('')}</div>`;
  },
  noKeyHint() {
    return API.key ? '' : `<div class="alert warn"><b>🔑 Для этого раздела нужен бесплатный API-ключ YouTube</b>
      <p>Ключ хранится только в вашем браузере. Получение занимает ~3 минуты.</p><a class="btn primary" href="#/settings">Как получить ключ</a></div>`;
  },
};
