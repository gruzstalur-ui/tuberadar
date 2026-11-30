'use strict';
App.register('channel', {
  title: 'Анализ канала',
  async render(root, p) {
    const input = (p.q || '').trim();
    const n = Math.min(+p.n || 50, 200);
    root.innerHTML = `
      <div class="page-head"><h1>📺 Анализ канала</h1><p class="muted">Статистика любого канала: лучшие видео, частота публикаций, лучшие дни и часы, оценка дохода.</p></div>
      <form class="toolbar" id="cForm" autocomplete="off"><input name="q" value="${U.esc(input)}" placeholder="@handle, ссылка на канал или ID (UC…)" required aria-label="Канал">
        <select name="n" title="Сколько последних видео анализировать">${[50, 100, 200].map(x => `<option value="${x}" ${x === n ? 'selected' : ''}>Последние ${x} видео</option>`).join('')}</select>
        <button class="btn primary">Анализировать</button></form>
      <div id="cBody"></div>`;
    App.bindForm(U.$('#cForm', root), d => App.go('channel', { q: d.q.trim(), n: d.n === '50' ? '' : d.n }));
    const body = U.$('#cBody', root);
    if (!input) { body.innerHTML = UI.noKeyHint() || UI.empty('Введите @handle (например, <code>@YouTube</code>), ссылку на канал или ID.'); return; }
    body.innerHTML = UI.spinner('Загружаем канал…');

    const ch = await API.resolveChannel(input);
    const s = ch.snippet, st = ch.statistics;
    const ids = await API.uploads(ch.contentDetails.relatedPlaylists.uploads, n);
    const vids = await API.videos(ids);
    document.title = s.title + ' — TubeRadar';

    const subs = st.hiddenSubscriberCount ? null : +st.subscriberCount;
    const rows = vids.map(v => {
      const views = +v.statistics.viewCount || 0, likes = +v.statistics.likeCount || 0, comments = +v.statistics.commentCount || 0;
      const dur = U.parseDuration(v.contentDetails.duration);
      return { v, views, likes, comments, dur, er: views ? (likes + comments) / views : 0, date: new Date(v.snippet.publishedAt), age: U.daysSince(v.snippet.publishedAt), short: dur > 0 && dur <= 180, title: v.snippet.title };
    }).sort((a, b) => b.date - a.date);
    const med = U.median(rows.map(r => r.views));
    rows.forEach(r => r.mult = med ? r.views / med : 0);

    // частота загрузок
    const span = rows.length > 1 ? (rows[0].date - rows[rows.length - 1].date) / 864e5 : 0;
    const perWeek = span ? (rows.length - 1) / span * 7 : 0;
    const shortsShare = rows.length ? rows.filter(r => r.short).length / rows.length : 0;
    const longRows = rows.filter(r => !r.short), shortRows = rows.filter(r => r.short);
    const last30 = rows.filter(r => r.age <= 30);
    const views30 = U.sum(last30.map(r => r.views));
    const ageYears = U.daysSince(s.publishedAt) / 365;
    const avgMonthly = +st.viewCount / Math.max(ageYears * 12, 1);
    const tagFreq = new Map();
    rows.forEach(r => (r.v.snippet.tags || []).forEach(t => { const k = t.toLowerCase(); tagFreq.set(k, (tagFreq.get(k) || 0) + 1); }));
    const topTags = [...tagFreq].sort((a, b) => b[1] - a[1]).slice(0, 30);

    // лучшие дни/часы (медиана множителя, чтобы не зависеть от возраста видео)
    const DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    const byDay = DAYS.map((d, i) => { const g = rows.filter(r => (r.date.getDay() + 6) % 7 === i); return { label: d, value: U.median(g.map(r => r.mult)), text: g.length ? `×${U.median(g.map(r => r.mult)).toFixed(2)} (${g.length})` : '—' }; });
    const slots = [[0, 6, '0–6'], [6, 10, '6–10'], [10, 14, '10–14'], [14, 18, '14–18'], [18, 22, '18–22'], [22, 24, '22–24']];
    const byHour = slots.map(([a, b, l]) => { const g = rows.filter(r => r.date.getHours() >= a && r.date.getHours() < b); return { label: l, value: U.median(g.map(r => r.mult)), text: g.length ? `×${U.median(g.map(r => r.mult)).toFixed(2)} (${g.length})` : '—' }; });

    const competitors = U.store.get('tr_competitors', []);
    const tracked = competitors.some(c => c.id === ch.id);
    const banner = ch.brandingSettings?.image?.bannerExternalUrl;

    body.innerHTML = `
      ${banner ? `<div class="ch-banner" style="background-image:url('${U.esc(banner)}=w1280')"></div>` : ''}
      <div class="card"><div class="ch-head">
        <img class="avatar" src="${U.esc(U.thumb(s, ['medium', 'default']))}" alt="">
        <div style="flex:1;min-width:220px">
          <h2 style="font-size:22px;margin:0">${U.esc(s.title)}</h2>
          <p class="muted">${U.esc(s.customUrl || '')}${s.country ? ' · ' + U.esc(s.country) : ''} · создан ${U.date(s.publishedAt)}</p>
          <p class="small muted" style="max-height:60px;overflow:hidden">${U.esc((s.description || '').slice(0, 300))}</p>
        </div>
        <div class="row">
          <a class="btn" href="https://www.youtube.com/channel/${ch.id}" target="_blank" rel="noopener">Открыть на YouTube</a>
          <button class="btn ${tracked ? '' : 'primary'}" id="trackBtn">${tracked ? '✓ В конкурентах' : '+ В конкуренты'}</button>
        </div></div></div>

      <div class="grid stats" style="margin-top:16px">
        ${UI.stat('Подписчики', subs == null ? 'скрыто' : U.short(subs))}
        ${UI.stat('Всего просмотров', U.short(st.viewCount))}
        ${UI.stat('Видео', U.num(st.videoCount))}
        ${UI.stat('Медиана просмотров', U.short(med), `по последним ${rows.length} видео`)}
        ${UI.stat('Загрузок в неделю', perWeek.toFixed(1).replace('.', ','))}
        ${UI.stat('Вовлечённость', U.pct(U.median(rows.map(r => r.er)), 2), 'медиана')}
        ${UI.stat('Доля Shorts', U.pct(shortsShare, 0))}
        ${UI.stat('Просмотров/мес. (в среднем)', U.short(avgMonthly), 'за всю историю')}
        ${UI.stat('Новые видео за 30 дней', `${last30.length} шт. · ${U.short(views30)}`, 'просмотров на них')}
        ${UI.stat('Оценка дохода в месяц', `${U.money(avgMonthly / 1000 * 0.3)} – ${U.money(avgMonthly / 1000 * 3)}`, 'при RPM $0,3–3 (очень приблизительно)')}
      </div>

      <div class="card"><div class="card-head"><h2>Просмотры последних видео</h2><span class="muted small">Ярко — «выстрелившие» (×2 и выше от медианы)</span></div>
        <div class="chart-box"><canvas id="cChart"></canvas></div></div>

      <div class="grid two">
        <div class="card"><h2>Лучший день публикации</h2><p class="muted small">Медианный множитель просмотров к медиане канала (кол-во видео). Время — ваше локальное.</p>${UI.bars(byDay)}</div>
        <div class="card"><h2>Лучшее время публикации</h2><p class="muted small">Медианный множитель просмотров по часу загрузки.</p>${UI.bars(byHour)}</div>
      </div>

      ${longRows.length && shortRows.length ? `<div class="card"><h2>Shorts vs длинные видео</h2><div class="grid stats">
        ${UI.stat('Медиана: длинные', U.short(U.median(longRows.map(r => r.views))), longRows.length + ' видео')}
        ${UI.stat('Медиана: Shorts', U.short(U.median(shortRows.map(r => r.views))), shortRows.length + ' видео')}
        ${UI.stat('Вовлечённость: длинные', U.pct(U.median(longRows.map(r => r.er)), 2))}
        ${UI.stat('Вовлечённость: Shorts', U.pct(U.median(shortRows.map(r => r.er)), 2))}</div></div>` : ''}

      <div class="card"><div class="card-head"><h2>Самые частые теги канала</h2><button class="btn sm" id="cpTags">Копировать</button></div>
        ${UI.chips(topTags.map(t => t[0]), { counts: topTags.map(t => t[1]) })}</div>

      <div class="card"><div class="card-head"><h2>Видео (${rows.length})</h2><button class="btn sm" id="csvBtn">Скачать CSV</button></div><div id="cTbl"></div></div>`;

    U.$('#cpTags', body).onclick = () => U.copy(topTags.map(t => t[0]).join(', '));
    U.$('#trackBtn', body).onclick = e => {
      let list = U.store.get('tr_competitors', []);
      if (list.some(c => c.id === ch.id)) { list = list.filter(c => c.id !== ch.id); e.target.textContent = '+ В конкуренты'; e.target.classList.add('primary'); U.toast('Удалён из конкурентов'); }
      else { list.push({ id: ch.id, title: s.title, thumb: U.thumb(s, ['default']) }); e.target.textContent = '✓ В конкурентах'; e.target.classList.remove('primary'); U.toast('Добавлен в конкуренты'); }
      U.store.set('tr_competitors', list);
    };
    U.$('#csvBtn', body).onclick = () => U.download(`channel-${s.title}.csv`, U.csv([['Дата', 'Название', 'Просмотры', 'Лайки', 'Комментарии', 'Длительность, с', 'Вовлечённость', 'Множитель', 'Ссылка'],
      ...rows.map(r => [r.v.snippet.publishedAt, r.title, r.views, r.likes, r.comments, r.dur, r.er.toFixed(4), r.mult.toFixed(2), 'https://youtu.be/' + r.v.id])]));

    U.$('#cTbl', body).appendChild(UI.table([
      { key: 'title', label: 'Видео', fmt: r => UI.vidCell(r.v) },
      { key: 'date', label: 'Дата', num: true, get: r => +r.date, fmt: r => U.date(r.date) },
      { key: 'views', label: 'Просмотры', num: true, fmt: r => U.short(r.views) },
      { key: 'mult', label: 'К медиане', num: true, fmt: r => `<span class="badge ${r.mult >= 2 ? 'hot' : r.mult < 0.5 ? 'bad' : ''}">×${r.mult.toFixed(1).replace('.', ',')}</span>` },
      { key: 'likes', label: 'Лайки', num: true, fmt: r => U.short(r.likes) },
      { key: 'comments', label: 'Комм.', num: true, fmt: r => U.short(r.comments) },
      { key: 'er', label: 'ER', num: true, fmt: r => U.pct(r.er, 1) },
      { key: 'dur', label: 'Длит.', num: true, fmt: r => U.fmtDuration(r.dur) + (r.short ? ' <span class="badge">S</span>' : '') },
    ], rows, { sort: 'date' }));

    const ordered = [...rows].reverse();
    const css = getComputedStyle(document.documentElement);
    const acc = css.getPropertyValue('--accent').trim(), acc2 = css.getPropertyValue('--accent2').trim();
    App.chart(U.$('#cChart', body), {
      type: 'bar',
      data: {
        labels: ordered.map(r => r.date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })),
        datasets: [
          { label: 'Просмотры', data: ordered.map(r => r.views), backgroundColor: ordered.map(r => r.mult >= 2 ? acc : acc2 + '88'), borderRadius: 3 },
          { label: 'Медиана', type: 'line', data: ordered.map(() => med), borderColor: css.getPropertyValue('--muted').trim(), borderDash: [5, 5], pointRadius: 0, borderWidth: 1.5 },
        ],
      },
      options: {
        responsive: true, maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: it => ordered[it[0].dataIndex].title, label: it => ' ' + U.num(it.raw) + ' просмотров' } } },
        scales: { y: { ticks: { callback: v => U.short(v) } }, x: { ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 12 } } },
        onClick: (e, els) => { if (els[0]) App.go('video', { q: ordered[els[0].index].v.id }); },
      },
    });
  },
});
