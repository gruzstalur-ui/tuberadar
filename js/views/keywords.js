'use strict';
App.register('keywords', {
  title: 'Ключевые слова',
  async render(root, p) {
    const st = API.settings();
    const q = (p.q || '').trim(), lang = p.lang || st.lang, region = p.region || st.region;
    root.innerHTML = `
      <div class="page-head"><h1>🔑 Исследование ключевых слов</h1>
        <p class="muted">Оценка спроса и конкуренции по реальной выдаче YouTube, похожие запросы, вопросы и популярные теги.</p></div>
      <form class="toolbar" id="kwForm" autocomplete="off">
        <input name="q" value="${U.esc(q)}" placeholder="Например: монтаж видео" required aria-label="Ключевое слово">
        ${UI.langSelect(lang)} ${UI.regionSelect(region)}
        <button class="btn primary">Анализировать</button>
      </form>
      <div id="kwBody"></div>`;
    App.bindForm(U.$('#kwForm', root), d => App.go('keywords', { q: d.q.trim(), lang: d.lang, region: d.region }));
    const body = U.$('#kwBody', root);
    if (!q) {
      body.innerHTML = UI.empty(`<b>Как пользоваться</b>
        <p>Введите тему будущего видео. Вы получите:</p>
        <ul class="insights"><li><b>Объём поиска</b> — насколько активно смотрят видео по запросу;</li>
        <li><b>Конкуренция</b> — насколько сильные каналы и оптимизированные видео в топе;</li>
        <li><b>Общая оценка</b> — стоит ли снимать видео под этот запрос (чем выше, тем лучше);</li>
        <li>сотни <b>похожих запросов</b> из подсказок YouTube (бесплатно, без ключа) и теги конкурентов.</li></ul>
        <p class="muted small">Один полный анализ расходует ~102 единицы квоты API (≈ 95 анализов в день бесплатно). Повторные запросы берутся из кэша.</p>`);
      return;
    }
    body.innerHTML = `
      <div class="grid two-1">
        <div class="card" id="kwScore">${UI.spinner('Анализируем выдачу YouTube…')}</div>
        <div class="card" id="kwRel">${UI.spinner('Собираем подсказки…')}</div>
      </div>
      <div id="kwTop"></div>`;
    this.related(U.$('#kwRel', root), q, lang, region);
    this.score(root, q, lang, region);
  },

  async related(box, q, lang, region) {
    const list = await API.related(q, lang, region, (d, t) => {
      const l = U.$('.loading', box); if (l) l.lastChild.textContent = `Собираем подсказки… ${d}/${t}`;
    });
    if (!list.length) { box.innerHTML = '<h2>Похожие запросы</h2><p class="muted">Подсказки не найдены (или сервис подсказок недоступен).</p>'; return; }
    const questions = list.filter(x => Score.QUESTION.test(x.t));
    const longTail = list.filter(x => x.t.split(' ').length >= 4);
    let tab = 'all';
    const draw = () => {
      const data = tab === 'q' ? questions : tab === 'long' ? longTail : list;
      box.innerHTML = `
        <div class="card-head"><h2>Похожие запросы</h2>
          <div class="row"><button class="btn sm" data-a="copy">Копировать</button><button class="btn sm" data-a="csv">CSV</button></div></div>
        <div class="tabs">
          <button class="tab ${tab === 'all' ? 'active' : ''}" data-t="all">Все (${list.length})</button>
          <button class="tab ${tab === 'q' ? 'active' : ''}" data-t="q">Вопросы (${questions.length})</button>
          <button class="tab ${tab === 'long' ? 'active' : ''}" data-t="long">Длинный хвост (${longTail.length})</button>
        </div>
        <p class="muted small">Полоска — популярность подсказки. Нажмите на запрос, чтобы проанализировать его.</p>
        <div class="kwlist">${data.length ? data.map(x => `<div class="kwrow" data-q="${U.esc(x.t)}"><span class="kt">${U.esc(x.t)}</span>
          <span class="kb" title="Популярность ${x.pop}/100"><span style="width:${x.pop}%"></span></span></div>`).join('') : '<p class="muted">Пусто</p>'}</div>`;
      U.$$('.tab', box).forEach(b => b.onclick = () => { tab = b.dataset.t; draw(); });
      U.$$('.kwrow', box).forEach(r => r.onclick = () => App.go('keywords', { q: r.dataset.q, lang, region }));
      U.$('[data-a=copy]', box).onclick = () => U.copy(data.map(x => x.t).join('\n'));
      U.$('[data-a=csv]', box).onclick = () => U.download(`keywords-${q}.csv`, U.csv([['Запрос', 'Популярность'], ...data.map(x => [x.t, x.pop])]));
    };
    draw();
  },

  async score(root, q, lang, region) {
    const box = U.$('#kwScore', root), topBox = U.$('#kwTop', root);
    try {
      const s = await API.search({ q, regionCode: region, relevanceLanguage: lang, maxResults: 25, order: 'relevance' });
      const ids = (s.items || []).map(i => i.id.videoId).filter(Boolean);
      if (!ids.length) { box.innerHTML = '<h2>Оценка</h2><p class="muted">По запросу ничего не найдено.</p>'; return; }
      const vids = await API.videos(ids);
      const chs = await API.channels(vids.map(v => v.snippet.channelId), 'snippet,statistics');
      const r = Score.keyword(q, vids, API.channelMap(chs));

      box.innerHTML = `
        <div class="card-head"><h2>«${U.esc(q)}»</h2><span class="badge">${UI.REGIONS.find(x => x[0] === region)?.[1] || region} · ${lang}</span></div>
        <div class="gauges">
          ${UI.gauge(r.overall, 'Общая оценка', { sub: r.overall >= 60 ? 'Хорошая тема' : r.overall >= 40 ? 'Можно пробовать' : 'Сложная тема' })}
          ${UI.gauge(r.volume, 'Объём поиска', { sub: U.level(r.volume) })}
          ${UI.gauge(r.competition, 'Конкуренция', { invert: true, sub: U.level(r.competition) })}
        </div>
        <div class="grid stats" style="margin-top:16px">
          ${UI.stat('Медиана просмотров (топ-10)', U.short(r.medViews))}
          ${UI.stat('Просмотров в день (медиана)', U.short(r.medVPD))}
          ${UI.stat('Подписчиков у каналов (медиана)', U.short(r.medSubs))}
          ${UI.stat('Точная фраза в заголовках', U.pct(r.matchRatio, 0))}
          ${UI.stat('Видео моложе 6 мес.', U.pct(r.recent, 0))}
          ${UI.stat('Результатов в YouTube', '~' + U.short(s.pageInfo?.totalResults))}
        </div>
        ${r.insights.length ? `<h3 style="margin-top:16px">Выводы</h3><ul class="insights">${r.insights.map(i => `<li>${U.esc(i)}</li>`).join('')}</ul>` : ''}`;

      topBox.innerHTML = `
        <div class="card"><div class="card-head"><h2>Популярные теги в топе</h2><button class="btn sm" id="cpTags">Копировать теги</button></div>
          ${UI.chips(r.topTags.map(t => t[0]), { counts: r.topTags.map(t => t[1]) })}</div>
        <div class="card"><div class="card-head"><h2>Топ-${r.rows.length} видео по запросу</h2><button class="btn sm" id="csvTop">CSV</button></div><div id="topTbl"></div></div>`;
      U.$('#cpTags', topBox).onclick = () => U.copy(r.topTags.map(t => t[0]).join(', '));
      U.$('#csvTop', topBox).onclick = () => U.download(`top-${q}.csv`, U.csv([['#', 'Название', 'Канал', 'Подписчики', 'Просмотры', 'Просм./день', 'Дней', 'Ссылка'],
        ...r.rows.map(x => [x.rank, x.v.snippet.title, x.v.snippet.channelTitle, x.subs, x.views, Math.round(x.vpd), Math.round(x.age), 'https://youtu.be/' + x.v.id])]));
      U.$('#topTbl', topBox).appendChild(UI.table([
        { key: 'rank', label: '#', num: true },
        { key: 'title', label: 'Видео', get: x => x.v.snippet.title, fmt: x => UI.vidCell(x.v) },
        { key: 'subs', label: 'Подписчики', num: true, fmt: x => x.subs == null ? 'скрыто' : U.short(x.subs) },
        { key: 'views', label: 'Просмотры', num: true, fmt: x => U.short(x.views) },
        { key: 'vpd', label: 'В день', num: true, fmt: x => U.short(x.vpd) },
        { key: 'ratio', label: 'Просм./подп.', num: true, fmt: x => x.ratio == null ? '—' : `<span class="badge ${x.ratio >= 3 ? 'good' : ''}">×${x.ratio >= 10 ? Math.round(x.ratio) : x.ratio.toFixed(1)}</span>` },
        { key: 'age', label: 'Возраст', num: true, fmt: x => U.ago(x.v.snippet.publishedAt) },
        { key: 'match', label: 'Фраза в заголовке', get: x => +x.match, fmt: x => x.match ? '✅' : '—' },
      ], r.rows, { sort: 'rank', desc: false }));
    } catch (e) {
      box.innerHTML = UI.error(e);
    }
  },
});
