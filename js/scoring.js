'use strict';
/* Алгоритмы оценок: ключевые слова, SEO видео, заголовки */
const Score = {
  POWER: ['лучш', 'секрет', 'быстр', 'прост', 'легк', 'полн', 'бесплат', 'ошибк', 'топ', 'нов', 'шок', 'невероят',
    'никогда', 'всегда', 'правд', 'гайд', 'руководств', 'урок', 'обзор', 'против', 'реальн', 'лайфхак', 'идеальн',
    'главн', 'важн', 'опасн', 'запрещ', 'забуд', 'перестань', 'срочн', 'впервые', 'наконец', 'честн', 'тест', 'сравн',
    'best', 'secret', 'easy', 'fast', 'free', 'ultimate', 'guide', 'top', 'new', 'proven', 'mistake', 'never', 'tutorial',
    'review', ' vs', 'insane', 'shocking', 'truth', 'honest', 'stop', 'why', 'how', 'complete', 'beginner', 'step'],
  QUESTION: /^(как|что|почему|зачем|где|когда|какой|какая|какое|какие|кто|сколько|стоит ли|можно ли|нужно ли|чем|чей|how|what|why|when|where|which|who|can|is|are|does|do|should)\b/i,

  /* ---------- Ключевое слово ---------- */
  keyword(kw, videos, chMap) {
    const nk = U.norm(kw);
    const rows = videos.map((v, i) => {
      const views = +v.statistics?.viewCount || 0;
      const age = U.daysSince(v.snippet.publishedAt);
      const ch = chMap[v.snippet.channelId];
      const subs = ch?.statistics?.hiddenSubscriberCount ? null : (+ch?.statistics?.subscriberCount || 0);
      return {
        v, rank: i + 1, views, age, vpd: views / Math.max(age, 1), subs,
        ratio: subs ? views / subs : null,
        match: U.norm(v.snippet.title).includes(nk),
        tagMatch: (v.snippet.tags || []).some(t => U.norm(t) === nk),
        likes: +v.statistics?.likeCount || 0, comments: +v.statistics?.commentCount || 0,
        dur: U.parseDuration(v.contentDetails?.duration),
      };
    });
    const top = rows.slice(0, 10);
    const n = top.length || 1;
    const medVPD = U.median(top.map(r => r.vpd));
    const medViews = U.median(top.map(r => r.views));
    const medSubs = U.median(top.map(r => r.subs).filter(x => x != null));
    const matchRatio = top.filter(r => r.match).length / n;
    const recent = top.filter(r => r.age <= 180).length / n;
    const smallWins = top.filter(r => r.subs != null && r.subs < 10000 && r.views > 10000).length;

    const volume = Math.round(U.clamp(18 * Math.log10(medVPD + 1) + 4 + (recent * 8)));
    const subsScore = U.clamp((Math.log10(medSubs + 1) - 2) * 20);
    const viewsScore = U.clamp((Math.log10(medViews + 1) - 2) * 16.7);
    const competition = Math.round(U.clamp(0.45 * subsScore + 0.3 * viewsScore + 0.25 * matchRatio * 100 - smallWins * 3));
    let overall = 0.6 * volume + 0.4 * (100 - competition);
    if (volume < 15) overall = Math.min(overall, volume * 2);
    overall = Math.round(U.clamp(overall));

    const insights = [];
    if (volume >= 60) insights.push('🔥 Высокий спрос: видео по запросу набирают в среднем ' + U.short(medVPD) + ' просмотров в день.');
    else if (volume < 25) insights.push('🧊 Низкий спрос: возможно, стоит взять более широкий или популярный запрос.');
    if (matchRatio < 0.4) insights.push('🎯 Только ' + Math.round(matchRatio * 100) + '% видео из топ-10 содержат точную фразу в заголовке — шанс выделиться точным вхождением.');
    else if (matchRatio >= 0.8) insights.push('⚔️ Почти все видео в топе оптимизированы под эту фразу — нужна сильная обложка и заголовок.');
    if (smallWins) insights.push('🌱 ' + smallWins + ' видео маленьких каналов (<10 тыс. подписчиков) в топ-10 — нишу можно пробить и новичку.');
    if (medSubs > 1e6) insights.push('🏰 В топе доминируют крупные каналы (медиана ' + U.short(medSubs) + ' подписчиков).');
    if (recent < 0.3) insights.push('🕰️ Большинство видео в топе старше 6 месяцев — свежий контент может быстро подняться.');
    else if (recent > 0.7) insights.push('⚡ Топ быстро обновляется — тема актуальна прямо сейчас.');
    const shorts = top.filter(r => r.dur && r.dur <= 180).length;
    if (shorts >= 5) insights.push('📱 В выдаче много Shorts (' + shorts + ' из 10) — попробуйте короткий формат.');

    // частотность тегов в топе
    const tagCount = new Map();
    rows.forEach(r => (r.v.snippet.tags || []).forEach(t => {
      const k = t.toLowerCase().trim(); if (!k) return;
      tagCount.set(k, (tagCount.get(k) || 0) + 1);
    }));
    const topTags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);

    return { volume, competition, overall, medVPD, medViews, medSubs, matchRatio, recent, smallWins, rows, insights, topTags };
  },

  /* ---------- SEO видео ---------- */
  video(v) {
    const s = v.snippet, st = v.statistics || {}, cd = v.contentDetails || {};
    const title = s.title || '', desc = s.description || '', tags = s.tags || [];
    const tl = [...title].length;
    const tw = U.words(title);
    const tagText = ' ' + U.norm(tags.join(' ')) + ' ';
    const dn = U.norm(desc), first = U.norm(desc.slice(0, 200));
    const cov = (txt) => tw.length ? tw.filter(w => txt.includes(w)).length / tw.length : 0;
    const covTags = cov(tagText), covDesc = cov(dn), covFirst = cov(first);
    const tagLen = U.tagsLength(tags);
    const hashtags = (desc.match(/#[\p{L}\p{N}_]+/gu) || []).length + (title.match(/#[\p{L}\p{N}_]+/gu) || []).length;
    const chapters = (desc.match(/^\s*\(?\d{1,2}:\d{2}(?::\d{2})?\)?\s/gm) || []).length;
    const links = (desc.match(/https?:\/\/\S+/g) || []).length;
    const views = +st.viewCount || 0, likes = +st.likeCount || 0, comments = +st.commentCount || 0;
    const er = views ? (likes + comments) / views : 0;
    const dur = U.parseDuration(cd.duration);

    const checks = [
      { label: 'Длина заголовка 30–70 символов', ok: tl >= 30 && tl <= 70, partial: tl >= 20 && tl <= 100, w: 8, val: tl + ' симв.', tip: tl > 70 ? 'Длинный заголовок обрезается в выдаче — главное слово ставьте в начало.' : 'Добавьте в заголовок ключевую фразу и выгоду для зрителя.' },
      { label: 'Теги заполнены (5+)', ok: tags.length >= 5, partial: tags.length > 0, w: 10, val: tags.length + ' шт.', tip: 'Добавьте 8–15 тегов: главная фраза, её вариации и смежные темы.' },
      { label: 'Используется лимит тегов (500 симв.)', ok: tagLen >= 300, partial: tagLen >= 150, w: 6, val: tagLen + '/500', tip: 'Заполните теги хотя бы на 300 символов.' },
      { label: 'Слова заголовка есть в тегах', ok: covTags >= 0.6, partial: covTags >= 0.3, w: 12, val: U.pct(covTags, 0), tip: 'Продублируйте ключевые слова заголовка в тегах.' },
      { label: 'Описание от 250 символов', ok: desc.length >= 250, partial: desc.length >= 100, w: 10, val: desc.length + ' симв.', tip: 'Напишите 2–3 абзаца о видео с ключевыми словами.' },
      { label: 'Ключевые слова в первых строках описания', ok: covFirst >= 0.5, partial: covFirst >= 0.25, w: 10, val: U.pct(covFirst, 0), tip: 'Первые 150–200 символов видны в поиске — повторите там суть заголовка.' },
      { label: 'Слова заголовка встречаются в описании', ok: covDesc >= 0.7, partial: covDesc >= 0.4, w: 6, val: U.pct(covDesc, 0) },
      { label: 'Таймкоды (главы) в описании', ok: chapters >= 3, partial: chapters > 0, w: dur > 240 ? 8 : 2, val: chapters + ' шт.', tip: 'Добавьте главы: 00:00 Введение, 01:23 … — это улучшает удержание и даёт доп. выдачу в Google.' },
      { label: 'Хэштеги (1–15)', ok: hashtags >= 1 && hashtags <= 15, w: 5, val: hashtags + ' шт.', tip: 'Добавьте 2–3 хэштега в конец описания.' },
      { label: 'Ссылки в описании', ok: links > 0, w: 4, val: links + ' шт.', tip: 'Ссылки на соцсети, плейлисты и связанные видео удерживают зрителя.' },
      { label: 'Загружены субтитры', ok: cd.caption === 'true', w: 6, tip: 'Загрузите или проверьте субтитры — YouTube лучше понимает содержание.' },
      { label: 'Превью высокого качества', ok: !!s.thumbnails?.maxres, w: 5, tip: 'Загрузите свою обложку 1280×720.' },
      { label: 'Вовлечённость от 3%', ok: er >= 0.03, partial: er >= 0.015, w: 10, val: U.pct(er, 2), tip: 'Просите зрителей лайкнуть и ответить на вопрос в комментариях.' },
    ];
    const total = U.sum(checks.map(c => c.w));
    const got = U.sum(checks.map(c => c.ok ? c.w : c.partial ? c.w * 0.5 : 0));
    return { score: Math.round(got / total * 100), checks, er, tagLen, dur, views, likes, comments };
  },

  /* ---------- Заголовок ---------- */
  title(title, kw = '') {
    title = String(title || '').trim();
    const tl = [...title].length;
    const nt = U.norm(title), nk = U.norm(kw);
    const words = title.split(/\s+/).filter(Boolean);
    const caps = words.filter(w => w.length > 2 && w === w.toUpperCase() && /\p{L}/u.test(w)).length;
    const hasPower = Score.POWER.some(p => (' ' + title.toLowerCase()).includes(p));
    const checks = [
      { label: 'Оптимальная длина (40–70 символов)', ok: tl >= 40 && tl <= 70, partial: tl >= 25 && tl <= 100, w: 20, val: tl + ' симв.', tip: tl > 70 ? 'Сократите — на мобильных видно ~60 символов.' : 'Сделайте заголовок информативнее.' },
      { label: 'Есть цифра или год', ok: /\d/.test(title), w: 10, tip: 'Цифры повышают кликабельность: «5 способов…», «за 10 минут», «2026».' },
      { label: 'Есть «сильные» слова', ok: hasPower, w: 15, tip: 'Добавьте эмоцию или выгоду: «лучший», «простой», «ошибки», «секрет».' },
      { label: 'Есть уточнение в скобках / после двоеточия', ok: /[([|:—–-]/.test(title), w: 10, tip: 'Пример: «Монтаж в CapCut (для новичков)».' },
      { label: 'Не перебор с КАПСОМ', ok: caps <= 1, partial: caps <= 2, w: 10, val: caps + ' слов', tip: 'Выделяйте капсом максимум одно слово.' },
      { label: 'Вопрос или интрига', ok: /[?!…]/.test(title) || Score.QUESTION.test(nt), w: 10, tip: 'Вопрос или недосказанность вызывают любопытство.' },
    ];
    if (nk) {
      checks.push({ label: 'Содержит ключевую фразу', ok: nt.includes(nk), partial: U.words(kw).every(w => nt.includes(w)), w: 20, tip: 'Используйте ключевую фразу дословно.' });
      checks.push({ label: 'Ключевая фраза в начале', ok: nt.includes(nk) && nt.indexOf(nk) <= Math.max(10, nt.length * 0.35), w: 10, tip: 'Перенесите ключевую фразу ближе к началу.' });
    }
    const total = U.sum(checks.map(c => c.w));
    const got = U.sum(checks.map(c => c.ok ? c.w : c.partial ? c.w / 2 : 0));
    return { score: title ? Math.round(got / total * 100) : 0, checks };
  },

  titleIdeas(kw, lang = 'ru') {
    const k = kw.trim(); if (!k) return [];
    const K = k[0].toUpperCase() + k.slice(1);
    const y = new Date().getFullYear();
    const ru = [
      `${K}: полное руководство для новичков (${y})`, `Как ${k} за 10 минут — пошагово`, `${K} — 7 ошибок, которые совершают все`,
      `Я попробовал ${k} 30 дней. Вот что получилось`, `${K}: лучшие способы в ${y} году`, `${K} — честный обзор без воды`,
      `Почему ваш ${k} не работает (и как исправить)`, `${K} vs альтернативы: что выбрать?`, `Секреты ${k}, о которых молчат профи`,
      `${K} с нуля — самый простой способ`, `ТОП-5 фишек ${k}, которые сэкономят часы`, `${K}: что нужно знать до начала`,
    ];
    const en = [
      `${K}: The Complete Beginner's Guide (${y})`, `How to ${k} in 10 Minutes (Step by Step)`, `7 ${K} Mistakes Everyone Makes`,
      `I Tried ${K} for 30 Days — Here's What Happened`, `Best ${K} Tips in ${y}`, `${K} — Honest Review`,
      `Why Your ${K} Isn't Working (And How to Fix It)`, `${K} vs Alternatives: Which Is Better?`, `${K} Secrets the Pros Don't Tell You`,
      `${K} From Scratch — The Easiest Way`, `Top 5 ${K} Tricks That Save Hours`, `${K}: What You Need to Know First`,
    ];
    return (lang === 'ru' || lang === 'uk' ? ru : en).map(t => ({ t, s: Score.title(t, k).score })).sort((a, b) => b.s - a.s);
  },
};
