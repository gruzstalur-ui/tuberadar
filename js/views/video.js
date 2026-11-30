'use strict';
App.register('video', {
  title: 'Анализ видео',
  async render(root, p) {
    const input = (p.q || '').trim();
    root.innerHTML = `
      <div class="page-head"><h1>🎬 Анализ видео</h1><p class="muted">SEO-оценка, теги, вовлечённость и сравнение со средними показателями канала. Работает для любого публичного видео.</p></div>
      <form class="toolbar" id="vForm" autocomplete="off"><input name="q" value="${U.esc(input)}" placeholder="Ссылка на видео или ID: https://youtu.be/…" required aria-label="Видео">
        <button class="btn primary">Анализировать</button></form>
      <div id="vBody"></div>`;
    App.bindForm(U.$('#vForm', root), d => {
      const id = U.videoId(d.q);
      if (!id) return U.toast('Не удалось распознать ссылку на видео');
      App.go('video', { q: id });
    });
    const body = U.$('#vBody', root);
    if (!input) { body.innerHTML = UI.noKeyHint() || UI.empty('Вставьте ссылку на любое видео YouTube (обычное, Shorts или стрим).'); return; }
    const id = U.videoId(input);
    if (!id) { body.innerHTML = UI.error(new Error('Не удалось распознать ссылку на видео.')); return; }
    body.innerHTML = UI.spinner('Загружаем данные видео…');

    const [v] = await API.videos([id], 'snippet,statistics,contentDetails,status,topicDetails');
    if (!v) { body.innerHTML = UI.error(new Error('Видео не найдено, удалено или скрыто.')); return; }
    const s = v.snippet;
    const [ch] = await API.channels([s.channelId], 'snippet,statistics,contentDetails');
    const seo = Score.video(v);
    const ts = Score.title(s.title, (s.tags || [])[0] || '');
    const subs = ch?.statistics?.hiddenSubscriberCount ? null : +ch?.statistics?.subscriberCount;
    const hours = U.hoursSince(s.publishedAt);
    const vph = seo.views / hours;
    const tags = s.tags || [];
    const catName = await API.categories(API.settings().region).then(c => c.items?.find(i => i.id === s.categoryId)?.snippet?.title).catch(() => '');

    document.title = s.title + ' — TubeRadar';
    body.innerHTML = `
      <div class="card"><div class="v-head">
        <a href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener"><img src="${U.esc(U.thumb(s, ['maxres', 'standard', 'high', 'medium']))}" alt="Превью"></a>
        <div>
          <h2 style="font-size:20px">${U.esc(s.title)}</h2>
          <p><a href="#/channel?q=${s.channelId}">${U.esc(s.channelTitle)}</a> <span class="muted">· ${subs == null ? 'подписчики скрыты' : U.short(subs) + ' подписчиков'}</span></p>
          <p class="muted">Опубликовано ${U.date(s.publishedAt)} (${U.ago(s.publishedAt)}) · ${U.fmtDuration(seo.dur)}${catName ? ' · ' + U.esc(catName) : ''}${s.defaultAudioLanguage ? ' · язык: ' + U.esc(s.defaultAudioLanguage) : ''}</p>
          <div class="row" style="margin-top:10px">
            <a class="btn" href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">▶ Открыть на YouTube</a>
            <button class="btn" id="cpLink">Копировать ссылку</button>
            ${s.liveBroadcastContent && s.liveBroadcastContent !== 'none' ? '<span class="badge hot">LIVE</span>' : ''}
            ${seo.dur && seo.dur <= 180 ? '<span class="badge">Shorts</span>' : ''}
          </div>
        </div></div></div>

      <div class="grid stats" style="margin-top:16px">
        ${UI.stat('Просмотры', U.num(seo.views))}
        ${UI.stat('Просмотров в час', U.short(vph), 'в среднем с момента публикации')}
        ${UI.stat('Лайки', U.num(seo.likes))}
        ${UI.stat('Комментарии', v.statistics.commentCount == null ? 'выкл.' : U.num(seo.comments))}
        ${UI.stat('Вовлечённость', U.pct(seo.er, 2), '(лайки + комментарии) / просмотры')}
        ${UI.stat('Просмотры / подписчики', subs ? '×' + (seo.views / subs).toFixed(2).replace('.', ',') : '—')}
        <div id="chCmp" class="stat"><div class="sl">Сравнение с каналом</div><div class="sv"><span class="spin" style="display:inline-block;width:14px;height:14px"></span></div></div>
      </div>

      <div class="grid two" style="margin-top:16px">
        <div class="card">
          <div class="card-head"><h2>SEO-оценка</h2></div>
          <div class="gauges">${UI.gauge(seo.score, 'SEO-оценка')}${UI.gauge(ts.score, 'Заголовок')}</div>
          <div style="margin-top:12px">${UI.checks(seo.checks)}</div>
        </div>
        <div>
          <div class="card">
            <div class="card-head"><h2>Теги (${tags.length})</h2>
              <div class="row"><span class="counter ${seo.tagLen > 500 ? 'over' : ''}">${seo.tagLen}/500 симв.</span>
              <button class="btn sm" id="cpTags" ${tags.length ? '' : 'disabled'}>Копировать</button></div></div>
            ${tags.length ? UI.chips(tags) : '<p class="muted">Автор не указал теги. Это возможность: используйте <a href="#/tools?tab=tags&q=' + encodeURIComponent(s.title) + '">генератор тегов</a> для своего видео.</p>'}
          </div>
          <div class="card">
            <div class="card-head"><h2>Описание</h2><button class="btn sm" id="cpDesc">Копировать</button></div>
            <div class="desc-box">${U.esc(s.description || 'Описание отсутствует')}</div>
          </div>
          <div class="card">
            <h2>Превью (обложки)</h2>
            <div class="row">${['maxres', 'standard', 'high', 'medium', 'default'].filter(k => s.thumbnails?.[k]).map(k =>
              `<a class="btn sm" href="${U.esc(s.thumbnails[k].url)}" target="_blank" rel="noopener">${s.thumbnails[k].width}×${s.thumbnails[k].height}</a>`).join('')}</div>
          </div>
        </div>
      </div>`;
    U.$('#cpLink', body).onclick = () => U.copy('https://youtu.be/' + v.id);
    U.$('#cpDesc', body).onclick = () => U.copy(s.description || '');
    if (tags.length) U.$('#cpTags', body).onclick = () => U.copy(tags.join(', '));

    // Сравнение с медианой последних видео канала
    const cmp = U.$('#chCmp', body);
    try {
      const upl = ch?.contentDetails?.relatedPlaylists?.uploads;
      if (!upl) throw new Error();
      const ids = (await API.uploads(upl, 30)).filter(x => x !== v.id);
      const others = await API.videos(ids, 'snippet,statistics');
      const med = U.median(others.map(o => +o.statistics.viewCount || 0));
      const mult = med ? seo.views / med : 0;
      cmp.innerHTML = `<div class="sl">Сравнение с каналом</div><div class="sv" style="color:var(--${mult >= 1.5 ? 'good' : mult >= 0.7 ? 'text' : 'bad'})">×${mult.toFixed(2).replace('.', ',')}</div>
        <div class="sh">к медиане ${U.short(med)} просм. последних ${others.length} видео</div>`;
    } catch { cmp.innerHTML = '<div class="sl">Сравнение с каналом</div><div class="sv">—</div>'; }
  },
});
