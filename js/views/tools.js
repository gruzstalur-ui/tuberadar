'use strict';
App.register('tools', {
  title: 'Инструменты',
  async render(root, p) {
    const tab = p.tab || 'tags';
    const tabs = [['tags', '🏷️ Генератор тегов'], ['title', '✍️ Оценка заголовка'], ['desc', '📝 Шаблон описания'], ['money', '💰 Калькулятор дохода']];
    root.innerHTML = `<div class="tabs" style="margin-bottom:16px">${tabs.map(([k, l]) => `<a class="tab ${k === tab ? 'active' : ''}" href="#/tools?tab=${k}">${l}</a>`).join('')}</div><div id="toolBody"></div>`;
    const body = U.$('#toolBody', root);
    document.title = (tabs.find(t => t[0] === tab)?.[1].slice(3) || 'Инструменты') + ' — TubeRadar';
    await (this[tab] || this.tags).call(this, body, p);
  },

  /* ---------- Генератор тегов ---------- */
  async tags(body, p) {
    const st = API.settings();
    const q = (p.q || '').trim(), lang = p.lang || st.lang;
    body.innerHTML = `
      <div class="page-head"><h1>Генератор тегов</h1><p class="muted">Теги на основе реальных подсказок поиска YouTube. Нажмите на тег, чтобы включить/выключить его. Лимит YouTube — 500 символов.</p></div>
      <form class="toolbar" id="tgForm" autocomplete="off"><input name="q" value="${U.esc(q)}" placeholder="Ключевое слово или заголовок видео" required aria-label="Ключевое слово">
        ${UI.langSelect(lang)}<button class="btn primary">Сгенерировать</button></form>
      <div id="tgOut"></div>`;
    App.bindForm(U.$('#tgForm', body), d => App.go('tools', { tab: 'tags', q: d.q.trim(), lang: d.lang }));
    if (!q) return;
    const out = U.$('#tgOut', body);
    out.innerHTML = UI.spinner('Собираем подсказки YouTube…');

    const words = U.words(q);
    const base = words.length > 4 ? words.slice(0, 4).join(' ') : q.toLowerCase();
    const seeds = U.uniq([base, ...(words.length > 1 ? [words.slice(0, 2).join(' '), words[0]] : [])]);
    const lists = await Promise.all(seeds.map(s => API.related(s, lang).catch(() => [])));
    const pool = new Map();
    const add = (t, score) => { t = t.toLowerCase().trim(); if (!t || t.length > 100) return; pool.set(t, Math.max(pool.get(t) || 0, score)); };
    add(base, 1000);
    if (q.toLowerCase() !== base && q.length <= 100) add(q.toLowerCase(), 999);
    lists.forEach((l, i) => l.slice(0, 40).forEach(x => add(x.t, x.pop - i * 15)));
    words.forEach(w => add(w, 5));
    let tags = [...pool].sort((a, b) => b[1] - a[1]).map(([t]) => ({ t, on: false }));

    const autoSelect = () => {
      let len = 0;
      tags.forEach(x => { const add = x.t.length + (x.t.includes(' ') ? 2 : 0) + (len ? 1 : 0); x.on = len + add <= 480; if (x.on) len += add; });
    };
    autoSelect();
    const draw = () => {
      const sel = tags.filter(x => x.on).map(x => x.t);
      const len = U.tagsLength(sel);
      out.innerHTML = `<div class="card">
        <div class="card-head"><h2>Теги (${sel.length} выбрано из ${tags.length})</h2>
          <div class="row"><span class="counter ${len > 500 ? 'over' : ''}">${len}/500 символов</span>
            <button class="btn sm" id="auto">Авто-подбор</button><button class="btn sm" id="none">Снять все</button>
            <button class="btn sm" id="deep" title="Добавить теги из топ-видео по запросу (100 единиц квоты)">+ Теги конкурентов</button>
            <button class="btn primary sm" id="cp">Копировать выбранные</button></div></div>
        <div class="chips">${tags.map((x, i) => `<span class="chip ${x.on ? '' : 'off'}" data-i="${i}">${U.esc(x.t)}</span>`).join('')}</div>
        <p class="muted small" style="margin-top:12px">Совет: первым ставьте точную ключевую фразу, затем её вариации, затем более широкие темы. Хэштеги лучше добавлять в описание.</p></div>`;
      U.$$('.chip', out).forEach(c => c.onclick = () => { tags[+c.dataset.i].on = !tags[+c.dataset.i].on; draw(); });
      U.$('#cp', out).onclick = () => U.copy(sel.join(', '));
      U.$('#auto', out).onclick = () => { autoSelect(); draw(); };
      U.$('#none', out).onclick = () => { tags.forEach(x => x.on = false); draw(); };
      U.$('#deep', out).onclick = async e => {
        e.target.disabled = true; e.target.textContent = 'Загрузка…';
        try {
          const s = await API.search({ q: base, relevanceLanguage: lang, maxResults: 15 });
          const vids = await API.videos(s.items.map(i => i.id.videoId), 'snippet');
          const freq = new Map();
          vids.forEach(v => (v.snippet.tags || []).forEach(t => { t = t.toLowerCase().trim(); freq.set(t, (freq.get(t) || 0) + 1); }));
          const have = new Set(tags.map(x => x.t));
          const extra = [...freq].filter(([t, c]) => c >= 2 && !have.has(t) && t.length <= 100).sort((a, b) => b[1] - a[1]).map(([t]) => ({ t, on: false }));
          tags = tags.concat(extra);
          U.toast(extra.length ? `Добавлено ${extra.length} тегов конкурентов` : 'Новых тегов не найдено');
          draw();
        } catch (er) { U.toast(er.code === 'NO_KEY' ? 'Нужен API-ключ (Настройки)' : er.message); e.target.disabled = false; e.target.textContent = '+ Теги конкурентов'; }
      };
    };
    if (!tags.length) { out.innerHTML = UI.empty('Подсказки не найдены. Попробуйте более короткий запрос.'); return; }
    draw();
  },

  /* ---------- Заголовок ---------- */
  title(body, p) {
    const st = API.settings();
    body.innerHTML = `
      <div class="page-head"><h1>Оценка заголовка</h1><p class="muted">Проверьте заголовок по критериям кликабельности и SEO, получите идеи по ключевому слову.</p></div>
      <div class="grid two">
        <div class="card">
          <div class="form-grid">
            <label>Заголовок видео <input id="tt" value="${U.esc(p.t || '')}" placeholder="Например: Как монтировать видео в CapCut за 10 минут"></label>
            <label>Ключевая фраза <span>необязательно — для проверки вхождения</span><input id="tk" value="${U.esc(p.q || '')}" placeholder="монтаж видео"></label>
          </div>
          <div id="tRes" style="margin-top:16px"></div>
        </div>
        <div class="card"><div class="card-head"><h2>Идеи заголовков</h2><span class="muted small">по ключевой фразе</span></div><div id="tIdeas" class="muted">Введите ключевую фразу.</div></div>
      </div>`;
    const tt = U.$('#tt', body), tk = U.$('#tk', body);
    const upd = () => {
      const r = Score.title(tt.value, tk.value);
      U.$('#tRes', body).innerHTML = tt.value.trim()
        ? `<div class="gauges">${UI.gauge(r.score, 'Оценка заголовка', { sub: [...tt.value].length + ' символов' })}</div>${UI.checks(r.checks)}`
        : '<p class="muted">Начните вводить заголовок — оценка обновится автоматически.</p>';
      const ideas = Score.titleIdeas(tk.value, st.lang);
      U.$('#tIdeas', body).innerHTML = ideas.length
        ? `<div class="kwlist">${ideas.map(i => `<div class="kwrow" data-t="${U.esc(i.t)}" title="Нажмите, чтобы проверить"><span class="kt">${U.esc(i.t)}</span><span class="badge ${U.scoreClass(i.s)}">${i.s}</span></div>`).join('')}</div>
           <p class="muted small">Это шаблоны — адаптируйте их под своё видео.</p>`
        : 'Введите ключевую фразу.';
      U.$$('#tIdeas .kwrow', body).forEach(r => r.onclick = () => { tt.value = r.dataset.t; upd(); });
    };
    tt.oninput = tk.oninput = upd;
    upd();
  },

  /* ---------- Описание ---------- */
  desc(body) {
    const saved = U.store.get('tr_desc', {});
    const f = (k, d = '') => U.esc(saved[k] ?? d);
    body.innerHTML = `
      <div class="page-head"><h1>Шаблон описания</h1><p class="muted">Заполните поля — получите SEO-описание с правильной структурой. Поля сохраняются в браузере.</p></div>
      <div class="grid two">
        <div class="card form-grid" id="dForm">
          <label>Ключевая фраза <input name="kw" value="${f('kw')}" placeholder="монтаж видео в capcut"></label>
          <label>О чём видео <span>2–3 предложения, первое — с ключевой фразой</span><textarea name="about" placeholder="В этом видео я покажу…">${f('about')}</textarea></label>
          <label>Таймкоды <span>каждый с новой строки: 0:00 Вступление</span><textarea name="chapters" placeholder="0:00 Вступление&#10;1:15 Основная часть">${f('chapters')}</textarea></label>
          <label>Призыв к действию <input name="cta" value="${f('cta', 'Подписывайтесь на канал и ставьте лайк — это очень помогает!')}"></label>
          <label>Ссылки <span>каждая с новой строки: Название — ссылка</span><textarea name="links" placeholder="Telegram — https://t.me/…">${f('links')}</textarea></label>
          <label>Хэштеги <span>через пробел, 2–3 штуки</span><input name="tags" value="${f('tags')}" placeholder="#монтаж #capcut"></label>
        </div>
        <div class="card"><div class="card-head"><h2>Готовое описание</h2><div class="row"><span class="counter" id="dCnt"></span><button class="btn primary sm" id="dCopy">Копировать</button></div></div>
          <textarea id="dOut" readonly style="min-height:460px"></textarea>
          <div id="dTips" style="margin-top:10px"></div></div>
      </div>`;
    const form = U.$('#dForm', body), out = U.$('#dOut', body);
    const build = () => {
      const d = Object.fromEntries(U.$$('input,textarea', form).map(i => [i.name, i.value.trim()]));
      U.store.set('tr_desc', d);
      const parts = [];
      if (d.about) parts.push(d.about);
      if (d.chapters) parts.push('⏱ Таймкоды:\n' + d.chapters);
      if (d.cta) parts.push('👉 ' + d.cta);
      if (d.links) parts.push('🔗 Полезные ссылки:\n' + d.links);
      const hs = d.tags.split(/[\s,]+/).filter(Boolean).map(h => h.startsWith('#') ? h : '#' + h);
      if (hs.length) parts.push(hs.join(' '));
      out.value = parts.join('\n\n');
      const cnt = out.value.length;
      U.$('#dCnt', body).textContent = cnt + '/5000';
      U.$('#dCnt', body).classList.toggle('over', cnt > 5000);
      const nk = U.norm(d.kw);
      U.$('#dTips', body).innerHTML = UI.checks([
        { label: 'Ключевая фраза в первых 150 символах', ok: !!nk && U.norm(out.value.slice(0, 150)).includes(nk) },
        { label: 'Описание от 250 символов', ok: cnt >= 250, val: cnt + ' симв.' },
        { label: 'Есть таймкоды (от 3, первый — 0:00)', ok: /^\s*0?0:00/m.test(d.chapters) && d.chapters.split('\n').filter(Boolean).length >= 3 },
        { label: 'Хэштеги: 1–15', ok: hs.length >= 1 && hs.length <= 15, val: hs.length },
      ]);
    };
    form.oninput = build;
    U.$('#dCopy', body).onclick = () => U.copy(out.value);
    build();
  },

  /* ---------- Калькулятор дохода ---------- */
  money(body) {
    const niches = [['Финансы / инвестиции', 4, 12], ['Технологии / софт', 2, 6], ['Образование', 1.5, 4], ['Бизнес / маркетинг', 3, 8],
      ['Красота / мода', 1, 3], ['Еда / рецепты', 0.8, 2.5], ['Путешествия', 1, 3], ['Игры', 0.4, 1.5], ['Развлечения / влоги', 0.3, 1.5], ['Музыка', 0.2, 1], ['Shorts', 0.02, 0.1]];
    body.innerHTML = `
      <div class="page-head"><h1>Калькулятор дохода</h1><p class="muted">Оценка дохода от рекламы YouTube. RPM — доход автора на 1000 просмотров (после доли YouTube). Сильно зависит от страны аудитории и ниши.</p></div>
      <div class="grid two">
        <div class="card form-grid">
          <label>Просмотров в день: <b id="vOut"></b><input type="range" id="views" min="2" max="7" step="0.01" value="4"></label>
          <label>Ниша <select id="niche">${niches.map((n, i) => `<option value="${i}">${n[0]} ($${n[1]}–${n[2]})</option>`).join('')}</select></label>
          <div class="row"><label style="flex:1">RPM мин., $ <input type="number" id="rmin" step="0.01" min="0"></label><label style="flex:1">RPM макс., $ <input type="number" id="rmax" step="0.01" min="0"></label></div>
          <p class="muted small">Учтите: монетизация доступна не во всех странах, а реальный RPM смотрите в YouTube Studio → Аналитика → Доход.</p>
        </div>
        <div class="card"><h2>Оценка дохода</h2><div class="grid stats" id="mOut"></div></div>
      </div>`;
    const $ = id => U.$('#' + id, body);
    const setNiche = () => { const n = niches[+$('niche').value]; $('rmin').value = n[1]; $('rmax').value = n[2]; };
    const calc = () => {
      const v = Math.round(10 ** +$('views').value);
      $('vOut').textContent = U.num(v);
      const a = +$('rmin').value || 0, b = +$('rmax').value || 0;
      const r = (k) => `${U.money(v * k / 1000 * a)} – ${U.money(v * k / 1000 * b)}`;
      $('mOut').innerHTML = UI.stat('В день', r(1)) + UI.stat('В месяц', r(30)) + UI.stat('В год', r(365)) + UI.stat('Просмотров в месяц', U.short(v * 30));
    };
    $('niche').onchange = () => { setNiche(); calc(); };
    $('views').oninput = $('rmin').oninput = $('rmax').oninput = calc;
    setNiche(); calc();
  },
});
