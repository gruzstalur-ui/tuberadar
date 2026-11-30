'use strict';
App.register('trends', {
  title: 'Тренды',
  async render(root, p) {
    const st = API.settings();
    const region = p.region || st.region, cat = p.cat || '', sort = p.sort || 'rank', fmt = p.fmt || 'all';
    root.innerHTML = `
      <div class="page-head"><h1>🔥 Тренды</h1><p class="muted">Популярные видео YouTube по странам и категориям. Сортируйте по скорости набора просмотров, чтобы найти самые «горячие».</p></div>
      <form class="toolbar" id="tForm">${UI.regionSelect(region)}
        <select name="cat" id="catSel" title="Категория"><option value="">Все категории</option></select>
        <select name="sort" title="Сортировка">
          <option value="rank" ${sort === 'rank' ? 'selected' : ''}>Порядок YouTube</option>
          <option value="vph" ${sort === 'vph' ? 'selected' : ''}>Просмотров в час</option>
          <option value="views" ${sort === 'views' ? 'selected' : ''}>Просмотры</option>
          <option value="er" ${sort === 'er' ? 'selected' : ''}>Вовлечённость</option>
          <option value="new" ${sort === 'new' ? 'selected' : ''}>Самые новые</option></select>
        <select name="fmt" title="Формат"><option value="all">Любая длина</option><option value="long" ${fmt === 'long' ? 'selected' : ''}>Только длинные</option><option value="short" ${fmt === 'short' ? 'selected' : ''}>Только короткие (≤3 мин)</option></select>
      </form>
      <div id="tBody">${UI.spinner()}</div>`;
    const form = U.$('#tForm', root), body = U.$('#tBody', root);
    form.onchange = () => { const d = Object.fromEntries(new FormData(form)); App.go('trends', { region: d.region, cat: d.cat, sort: d.sort === 'rank' ? '' : d.sort, fmt: d.fmt === 'all' ? '' : d.fmt }); };

    API.categories(region).then(c => {
      const sel = U.$('#catSel', root);
      (c.items || []).filter(i => i.snippet.assignable).forEach(i => sel.insertAdjacentHTML('beforeend', `<option value="${i.id}" ${i.id === cat ? 'selected' : ''}>${U.esc(i.snippet.title)}</option>`));
    }).catch(() => {});

    const d = await API.trending(region, cat);
    let rows = (d.items || []).map((v, i) => {
      const views = +v.statistics.viewCount || 0;
      const dur = U.parseDuration(v.contentDetails.duration);
      return { v, rank: i + 1, views, vph: views / U.hoursSince(v.snippet.publishedAt), er: views ? ((+v.statistics.likeCount || 0) + (+v.statistics.commentCount || 0)) / views : 0, t: +new Date(v.snippet.publishedAt), dur };
    });
    if (fmt === 'short') rows = rows.filter(r => r.dur <= 180);
    if (fmt === 'long') rows = rows.filter(r => r.dur > 180);
    const key = { rank: r => -r.rank, vph: r => r.vph, views: r => r.views, er: r => r.er, new: r => r.t }[sort];
    rows.sort((a, b) => key(b) - key(a));
    if (!rows.length) { body.innerHTML = UI.empty('Нет видео для выбранных фильтров.'); return; }
    body.innerHTML = `<p class="muted small">${rows.length} видео · медиана ${U.short(U.median(rows.map(r => r.vph)))} просмотров в час</p>
      <div class="grid vids">${rows.map(r => UI.videoCard(r.v, {
        badge: `<span class="badge hot">#${r.rank}</span>`,
        extra: `<div class="row small"><span class="badge">${U.short(r.vph)}/час</span><span class="badge">ER ${U.pct(r.er, 1)}</span></div>`,
      })).join('')}</div>`;
  },
});
