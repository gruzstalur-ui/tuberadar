'use strict';
App.register('outliers', {
  title: 'Выстрелившие видео',
  async render(root, p) {
    const st = API.settings();
    const q = (p.q || '').trim(), period = p.period || '365', dur = p.dur || 'any', region = p.region || st.region, lang = p.lang || st.lang, min = +p.min || 1;
    const periods = [['7', 'За неделю'], ['30', 'За месяц'], ['90', 'За 3 месяца'], ['365', 'За год'], ['0', 'За всё время']];
    root.innerHTML = `
      <div class="page-head"><h1>🚀 Выстрелившие видео</h1>
        <p class="muted">Ищем видео, которые набрали намного больше просмотров, чем подписчиков у канала — это проверенные идеи, которые «зашли» аудитории, даже у маленьких авторов.</p></div>
      <form class="toolbar" id="oForm" autocomplete="off">
        <input name="q" value="${U.esc(q)}" placeholder="Тема или ниша: например, рецепты" required aria-label="Тема">
        <select name="period">${periods.map(([v, l]) => `<option value="${v}" ${v === period ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <select name="dur"><option value="any">Любая длина</option><option value="short" ${dur === 'short' ? 'selected' : ''}>&lt; 4 мин</option>
          <option value="medium" ${dur === 'medium' ? 'selected' : ''}>4–20 мин</option><option value="long" ${dur === 'long' ? 'selected' : ''}>&gt; 20 мин</option></select>
        <select name="min" title="Минимальный множитель">${[1, 2, 5, 10].map(x => `<option value="${x}" ${x === min ? 'selected' : ''}>от ×${x}</option>`).join('')}</select>
        ${UI.regionSelect(region)} ${UI.langSelect(lang)}
        <button class="btn primary">Найти</button>
      </form><div id="oBody"></div>`;
    App.bindForm(U.$('#oForm', root), d => App.go('outliers', { q: d.q.trim(), period: d.period, dur: d.dur === 'any' ? '' : d.dur, min: d.min === '1' ? '' : d.min, region: d.region, lang: d.lang }));
    const body = U.$('#oBody', root);
    if (!q) { body.innerHTML = UI.noKeyHint() || UI.empty('Введите тему. Поиск стоит 100 единиц квоты (~100 поисков в день бесплатно), результаты кэшируются на 12 часов.'); return; }
    body.innerHTML = UI.spinner('Ищем выстрелившие видео…');

    const params = { q, regionCode: region, relevanceLanguage: lang, maxResults: 50, order: 'viewCount' };
    if (period !== '0') params.publishedAfter = new Date(Date.now() - (+period) * 864e5).toISOString().replace(/\.\d+Z$/, 'Z');
    if (dur !== 'any') params.videoDuration = dur;
    const s = await API.search(params);
    const vids = await API.videos((s.items || []).map(i => i.id.videoId));
    const chMap = API.channelMap(await API.channels(vids.map(v => v.snippet.channelId), 'snippet,statistics'));
    let rows = vids.map(v => {
      const ch = chMap[v.snippet.channelId];
      const subs = ch?.statistics?.hiddenSubscriberCount ? null : +ch?.statistics?.subscriberCount || 0;
      const views = +v.statistics.viewCount || 0;
      return { v, views, subs, mult: subs ? views / subs : null };
    }).filter(r => r.mult != null && r.mult >= min).sort((a, b) => b.mult - a.mult);
    if (!rows.length) { body.innerHTML = UI.empty('Не нашли видео с таким множителем. Уменьшите минимальный множитель или расширьте период.'); return; }
    body.innerHTML = `<p class="muted small">Найдено ${rows.length}. Множитель = просмотры ÷ подписчики канала.</p>
      <div class="grid vids">${rows.map(r => UI.videoCard(r.v, {
        badge: `<span class="badge ${r.mult >= 5 ? 'hot' : ''}">×${r.mult >= 10 ? Math.round(r.mult) : r.mult.toFixed(1).replace('.', ',')}</span>`,
        extra: `<div class="vmeta">${U.short(r.subs)} подписчиков у канала</div>`,
      })).join('')}</div>`;
  },
});
