'use strict';
App.register('competitors', {
  title: 'Конкуренты',
  async render(root) {
    root.innerHTML = `
      <div class="page-head"><h1>⚔️ Конкуренты</h1><p class="muted">Добавьте каналы конкурентов (или свой) и сравнивайте их. Список хранится в вашем браузере.</p></div>
      <form class="toolbar" id="addForm" autocomplete="off"><input name="q" placeholder="@handle, ссылка на канал или ID" required aria-label="Канал">
        <button class="btn primary">Добавить</button></form>
      <div id="compBody"></div>`;
    const body = U.$('#compBody', root);
    App.bindForm(U.$('#addForm', root), async d => {
      try {
        const ch = await API.resolveChannel(d.q);
        const list = U.store.get('tr_competitors', []);
        if (!list.some(c => c.id === ch.id)) list.push({ id: ch.id, title: ch.snippet.title, thumb: U.thumb(ch.snippet, ['default']) });
        U.store.set('tr_competitors', list);
        U.toast('Добавлено: ' + ch.snippet.title);
        App.render();
      } catch (e) { body.insertAdjacentHTML('afterbegin', UI.error(e)); }
    });
    const list = U.store.get('tr_competitors', []);
    if (!list.length) { body.innerHTML = UI.noKeyHint() + UI.empty('Список пуст. Добавьте канал выше или нажмите «+ В конкуренты» на странице анализа канала.'); return; }
    body.innerHTML = UI.spinner('Обновляем статистику…');

    const chs = await API.channels(list.map(c => c.id), 'snippet,statistics,contentDetails');
    // последние видео каждого канала — для медианы и частоты
    const extra = {};
    await U.pool(chs, 4, async ch => {
      try {
        const ids = await API.uploads(ch.contentDetails.relatedPlaylists.uploads, 20);
        const vids = await API.videos(ids, 'snippet,statistics');
        const dates = vids.map(v => new Date(v.snippet.publishedAt)).sort((a, b) => b - a);
        const span = dates.length > 1 ? (dates[0] - dates[dates.length - 1]) / 864e5 : 0;
        extra[ch.id] = { med: U.median(vids.map(v => +v.statistics.viewCount || 0)), perWeek: span ? (dates.length - 1) / span * 7 : 0, last: dates[0] };
      } catch { extra[ch.id] = {}; }
    });
    const rows = chs.map(ch => {
      const st = ch.statistics, x = extra[ch.id] || {};
      return {
        ch, title: ch.snippet.title, subs: st.hiddenSubscriberCount ? null : +st.subscriberCount, views: +st.viewCount, videos: +st.videoCount,
        vpv: +st.viewCount / Math.max(+st.videoCount, 1), med: x.med, perWeek: x.perWeek, last: x.last ? +x.last : null,
        age: U.daysSince(ch.snippet.publishedAt) / 365,
      };
    });
    body.innerHTML = `<div class="card"><div class="card-head"><h2>Сравнение (${rows.length})</h2>
      <div class="row"><button class="btn sm" id="csv">CSV</button><button class="btn sm" id="ref">Обновить</button></div></div><div id="tbl"></div></div>`;
    U.$('#tbl', body).appendChild(UI.table([
      { key: 'title', label: 'Канал', fmt: r => `<div class="ch"><img src="${U.esc(U.thumb(r.ch.snippet, ['default']))}" alt=""><a href="#/channel?q=${r.ch.id}">${U.esc(r.title)}</a></div>` },
      { key: 'subs', label: 'Подписчики', num: true, fmt: r => r.subs == null ? 'скрыто' : U.short(r.subs) },
      { key: 'views', label: 'Просмотры', num: true, fmt: r => U.short(r.views) },
      { key: 'videos', label: 'Видео', num: true, fmt: r => U.num(r.videos) },
      { key: 'vpv', label: 'Просм./видео (всё время)', num: true, fmt: r => U.short(r.vpv) },
      { key: 'med', label: 'Медиана (20 посл.)', num: true, fmt: r => U.short(r.med) },
      { key: 'perWeek', label: 'Видео/нед.', num: true, fmt: r => r.perWeek == null ? '—' : r.perWeek.toFixed(1).replace('.', ',') },
      { key: 'last', label: 'Последнее видео', num: true, fmt: r => r.last ? U.ago(r.last) : '—' },
      { key: 'age', label: 'Возраст', num: true, fmt: r => r.age.toFixed(1).replace('.', ',') + ' г.' },
      { key: 'del', label: '', nosort: true, fmt: r => `<button class="btn sm" data-del="${r.ch.id}" title="Удалить">✕</button>` },
    ], rows, { sort: 'subs' }));
    body.addEventListener('click', e => {
      const id = e.target.dataset?.del;
      if (!id) return;
      U.store.set('tr_competitors', U.store.get('tr_competitors', []).filter(c => c.id !== id));
      App.render();
    });
    U.$('#ref', body).onclick = () => { API.cache.clear(); App.render(); };
    U.$('#csv', body).onclick = () => U.download('competitors.csv', U.csv([['Канал', 'Подписчики', 'Просмотры', 'Видео', 'Медиана', 'Видео/нед', 'Ссылка'],
      ...rows.map(r => [r.title, r.subs, r.views, r.videos, Math.round(r.med || 0), (r.perWeek || 0).toFixed(1), 'https://youtube.com/channel/' + r.ch.id])]));
  },
});
