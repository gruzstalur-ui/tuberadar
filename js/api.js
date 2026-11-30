'use strict';
/* Обёртка над YouTube Data API v3 + кэш + учёт квоты + подсказки поиска (без ключа) */
const API = {
  BASE: 'https://www.googleapis.com/youtube/v3/',
  DAILY_QUOTA: 10000,

  get key() { return U.store.get('tr_key', ''); },
  set key(v) { U.store.set('tr_key', String(v || '').trim()); },
  settings() { return Object.assign({ region: 'RU', lang: 'ru' }, U.store.get('tr_settings', {})); },
  saveSettings(s) { U.store.set('tr_settings', Object.assign(API.settings(), s)); },

  quota: {
    _day() { return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' }); },
    used() { const q = U.store.get('tr_quota', {}); return q.date === this._day() ? q.used : 0; },
    add(n) {
      const used = this.used() + n;
      U.store.set('tr_quota', { date: this._day(), used });
      window.App && App.renderQuota();
    },
  },

  cache: {
    P: 'trc:',
    get(k) {
      const e = U.store.get(this.P + k);
      if (!e) return null;
      if (Date.now() > e.exp) { U.store.del(this.P + k); return null; }
      return e.data;
    },
    set(k, data, ttlMs) {
      const v = { exp: Date.now() + ttlMs, data };
      if (!U.store.set(this.P + k, v)) { this.clear(); U.store.set(this.P + k, v); }
    },
    clear() { Object.keys(localStorage).filter(k => k.startsWith(this.P)).forEach(k => localStorage.removeItem(k)); },
    size() { return Object.keys(localStorage).filter(k => k.startsWith(this.P)).length; },
  },

  /** Базовый вызов. cost — стоимость в единицах квоты, ttlMin — время жизни кэша */
  async call(endpoint, params, cost = 1, ttlMin = 360, keyOverride) {
    const key = keyOverride || API.key;
    if (!key) {
      const e = new Error('Не задан API-ключ YouTube. Он бесплатный — получение занимает ~3 минуты.');
      e.code = 'NO_KEY'; throw e;
    }
    const clean = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
    const qs = new URLSearchParams(clean).toString();
    const ck = endpoint + '?' + qs;
    if (!keyOverride) { const hit = API.cache.get(ck); if (hit) return hit; }
    let res, data;
    try {
      res = await fetch(API.BASE + endpoint + '?' + qs + '&key=' + encodeURIComponent(key));
      data = await res.json();
    } catch (e) {
      throw new Error('Не удалось связаться с YouTube API (' + e.message + '). Проверьте интернет.');
    }
    API.quota.add(cost);
    if (!res.ok || data.error) throw API.err(data.error);
    if (!keyOverride) API.cache.set(ck, data, ttlMin * 60000);
    return data;
  },

  err(e) {
    const reason = e?.errors?.[0]?.reason || '';
    const msg = e?.message || '';
    const map = {
      quotaExceeded: 'Дневная квота YouTube API исчерпана (10 000 единиц). Она обновится в полночь по тихоокеанскому времени (около 10–11 утра по Москве).',
      dailyLimitExceeded: 'Дневной лимит исчерпан. Попробуйте завтра.',
      keyInvalid: 'API-ключ недействителен. Проверьте его в настройках.',
      accessNotConfigured: 'Для ключа не включён «YouTube Data API v3». Включите его в Google Cloud Console (см. Настройки).',
      ipRefererBlocked: 'Ключ ограничен по сайтам/IP. Добавьте этот адрес в ограничения ключа или снимите их.',
      videoChartNotFound: 'Для этой категории в выбранной стране нет чарта трендов.',
    };
    let text = map[reason];
    if (!text && /API key not valid/i.test(msg)) text = map.keyInvalid;
    if (!text && /has not been used|is disabled/i.test(msg)) text = map.accessNotConfigured;
    const er = new Error(text || msg || 'Ошибка YouTube API');
    er.code = reason; return er;
  },

  /* ---------- высокоуровневые методы ---------- */
  async videos(ids, part = 'snippet,statistics,contentDetails') {
    ids = U.uniq(ids).filter(Boolean);
    const out = [];
    for (const c of U.chunk(ids, 50)) {
      const d = await API.call('videos', { part, id: c.join(','), hl: 'ru' }, 1, 60);
      out.push(...(d.items || []));
    }
    const pos = new Map(ids.map((id, i) => [id, i]));
    return out.sort((a, b) => pos.get(a.id) - pos.get(b.id));
  },
  async channels(ids, part = 'snippet,statistics,contentDetails') {
    ids = U.uniq(ids).filter(Boolean);
    const out = [];
    for (const c of U.chunk(ids, 50)) {
      const d = await API.call('channels', { part, id: c.join(',') }, 1, 360);
      out.push(...(d.items || []));
    }
    return out;
  },
  channelMap(list) { return Object.fromEntries(list.map(c => [c.id, c])); },
  /** search.list стоит 100 единиц — кэшируем на 12 часов */
  search(params) {
    return API.call('search', Object.assign({ part: 'snippet', type: 'video', maxResults: 25 }, params), 100, 720);
  },
  async resolveChannel(input) {
    const ref = typeof input === 'string' ? U.channelRef(input) : input;
    if (!ref) throw new Error('Введите ссылку на канал, @handle или ID');
    const part = 'snippet,statistics,contentDetails,brandingSettings,topicDetails';
    let d;
    if (ref.type === 'id') d = await API.call('channels', { part, id: ref.value });
    else if (ref.type === 'handle') d = await API.call('channels', { part, forHandle: ref.value });
    else if (ref.type === 'username') d = await API.call('channels', { part, forUsername: ref.value });
    else {
      const h = ref.value.replace(/\s+/g, '');
      if (/^[\w.-]{3,30}$/.test(h)) d = await API.call('channels', { part, forHandle: '@' + h });
      if (!d?.items?.length) {
        const s = await API.call('search', { part: 'snippet', type: 'channel', q: ref.value, maxResults: 1 }, 100, 720);
        const id = s.items?.[0]?.id?.channelId;
        if (id) d = await API.call('channels', { part, id });
      }
    }
    const ch = d?.items?.[0];
    if (!ch) throw new Error('Канал не найден. Попробуйте ссылку вида youtube.com/@имя или ID канала (UC…).');
    return ch;
  },
  /** ID последних загрузок канала */
  async uploads(playlistId, max = 50) {
    const ids = []; let pageToken;
    while (ids.length < max) {
      const d = await API.call('playlistItems', { part: 'contentDetails', playlistId, maxResults: 50, pageToken }, 1, 60);
      ids.push(...(d.items || []).map(i => i.contentDetails.videoId));
      pageToken = d.nextPageToken;
      if (!pageToken) break;
    }
    return ids.slice(0, max);
  },
  categories(region) { return API.call('videoCategories', { part: 'snippet', regionCode: region, hl: 'ru' }, 1, 10080); },
  trending(region, cat, pageToken) {
    return API.call('videos', { part: 'snippet,statistics,contentDetails', chart: 'mostPopular', regionCode: region, videoCategoryId: cat || undefined, maxResults: 50, hl: 'ru', pageToken }, 1, 60);
  },

  /* ---------- Подсказки YouTube (бесплатно, без ключа, JSONP) ---------- */
  _sugCache: new Map(),
  suggest(q, lang = 'ru', region = '') {
    const ck = lang + '|' + region + '|' + q;
    if (API._sugCache.has(ck)) return Promise.resolve(API._sugCache.get(ck));
    return new Promise((resolve, reject) => {
      const cb = '__trs' + Date.now().toString(36) + Math.random().toString(36).slice(2);
      const s = document.createElement('script');
      const timer = setTimeout(() => { done(); reject(new Error('timeout')); }, 8000);
      function done() { clearTimeout(timer); delete window[cb]; s.remove(); }
      window[cb] = data => {
        done();
        const list = (data?.[1] || []).map(x => (Array.isArray(x) ? x[0] : x)).filter(Boolean);
        API._sugCache.set(ck, list);
        resolve(list);
      };
      s.charset = 'utf-8';
      s.onerror = () => { done(); reject(new Error('Подсказки недоступны')); };
      s.src = 'https://suggestqueries.google.com/complete/search?client=youtube&ds=yt&ie=utf-8&oe=utf-8'
        + '&hl=' + encodeURIComponent(lang) + (region ? '&gl=' + encodeURIComponent(region) : '')
        + '&q=' + encodeURIComponent(q) + '&callback=' + cb;
      document.head.appendChild(s);
    });
  },
  /** Расширенный сбор подсказок: запрос + буквы алфавита + вопросы */
  async related(q, lang = 'ru', region = '', onProgress) {
    q = q.trim().toLowerCase();
    const letters = (lang === 'ru' || lang === 'uk') ? 'абвгдежзийклмнопрстуфхцчшэюя' : 'abcdefghijklmnopqrstuvwxyz';
    const pre = (lang === 'ru' || lang === 'uk')
      ? ['как ', 'что такое ', 'почему ', 'зачем ', 'лучший ', 'топ ', 'где ', 'сколько ']
      : ['how to ', 'what is ', 'why ', 'best ', 'top ', 'where ', 'how much '];
    const queries = [q, q + ' ', ...letters.split('').map(l => q + ' ' + l), ...pre.map(p => p + q)];
    const map = new Map(); let done = 0;
    await U.pool(queries, 6, async (qq, i) => {
      try {
        const list = await API.suggest(qq, lang, region);
        list.forEach((t, j) => {
          const k = t.toLowerCase().trim();
          const w = (i <= 1 ? 100 : 45) - j * 3;
          const cur = map.get(k);
          if (cur) { cur.score += w; cur.hits++; } else map.set(k, { t: k, score: w, hits: 1 });
        });
      } catch {}
      onProgress && onProgress(++done, queries.length);
    });
    map.delete(q);
    const arr = [...map.values()].sort((a, b) => b.score - a.score);
    const max = arr[0]?.score || 1;
    arr.forEach(a => a.pop = Math.round(a.score / max * 100));
    return arr;
  },
};
