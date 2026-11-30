'use strict';
/* Общие утилиты */
const STOP_WORDS = new Set(('и в во не что он на я с со как а то все она так его но да ты к у же вы за бы по только ее мне было вот от меня еще нет о из ему теперь когда даже ну вдруг ли если уже или ни быть был него до вас нибудь опять уж вам ведь там потом себя ничего ей может они тут где есть надо ней для мы тебя их чем была сам чтоб без будто чего раз тоже себе под будет ж тогда кто этот того потому этого какой совсем ним здесь этом один почти мой тем чтобы нее сейчас были куда зачем всех никогда можно при наконец два об другой хоть после над больше тот через эти нас про всего них какая много разве три эту моя впрочем хорошо свою этой перед иногда лучше чуть том нельзя такой им более всегда конечно всю между это the a an and or of to in on for with is are was be by at from as it this that your you how what why my our its into vs').split(' '));

const U = {
  $(sel, root = document) { return root.querySelector(sel); },
  $$(sel, root = document) { return [...root.querySelectorAll(sel)]; },
  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
  /** 1234567 -> "1,2 млн" */
  short(n) {
    if (n == null || n === '' || isNaN(n)) return '—';
    n = Number(n);
    const a = Math.abs(n);
    const f = v => (+v.toFixed(Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2)).toLocaleString('ru-RU');
    if (a >= 1e9) return f(n / 1e9) + ' млрд';
    if (a >= 1e6) return f(n / 1e6) + ' млн';
    if (a >= 1e3) return f(n / 1e3) + ' тыс.';
    return (+n.toFixed(a < 10 && n % 1 ? 1 : 0)).toLocaleString('ru-RU');
  },
  num(n) { return n == null || isNaN(n) ? '—' : Math.round(n).toLocaleString('ru-RU'); },
  pct(x, d = 1) { return x == null || !isFinite(x) ? '—' : (x * 100).toFixed(d).replace('.', ',') + '%'; },
  money(n) { return '$' + U.short(n); },
  parseDuration(iso) {
    const m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?/.exec(iso || '');
    if (!m) return 0;
    return (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0);
  },
  fmtDuration(s) {
    s = Math.round(s || 0);
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(sec).padStart(2, '0');
  },
  hoursSince(d) { return Math.max((Date.now() - new Date(d).getTime()) / 36e5, 1 / 60); },
  daysSince(d) { return U.hoursSince(d) / 24; },
  ago(d) {
    const h = U.hoursSince(d);
    if (h < 1) return Math.max(1, Math.round(h * 60)) + ' мин. назад';
    if (h < 24) return Math.round(h) + ' ч. назад';
    const dd = h / 24;
    if (dd < 30) return Math.round(dd) + ' дн. назад';
    if (dd < 365) return Math.round(dd / 30.4) + ' мес. назад';
    return (dd / 365).toFixed(1).replace('.', ',').replace(',0', '') + ' г. назад';
  },
  date(d) { return new Date(d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }); },
  median(a) {
    a = a.filter(x => x != null && isFinite(x));
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  },
  mean(a) { a = a.filter(x => x != null && isFinite(x)); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0; },
  sum(a) { return a.reduce((x, y) => x + (+y || 0), 0); },
  clamp(v, a = 0, b = 100) { return Math.min(b, Math.max(a, v)); },
  chunk(a, n) { const r = []; for (let i = 0; i < a.length; i += n) r.push(a.slice(i, i + n)); return r; },
  uniq(a) { return [...new Set(a)]; },

  /** Вытаскивает ID видео из ссылки или самого ID */
  videoId(input) {
    input = String(input || '').trim();
    if (/^[\w-]{11}$/.test(input)) return input;
    const m = input.match(/(?:[?&]v=|youtu\.be\/|\/shorts\/|\/embed\/|\/live\/|\/v\/)([\w-]{11})/);
    return m ? m[1] : null;
  },
  /** Похоже ли на ID видео (а не на обычное слово из 11 букв) */
  looksLikeVideo(input) {
    input = String(input || '').trim();
    if (/youtu\.?be/.test(input)) return !!U.videoId(input) && !/\/(@|channel\/|c\/|user\/)/.test(input);
    return /^[\w-]{11}$/.test(input) && /[A-Z0-9_-]/.test(input) && /[a-z]/.test(input);
  },
  looksLikeChannel(input) {
    input = String(input || '').trim();
    return /^@[^\s]+$/.test(input) || /^UC[\w-]{22}$/.test(input) || /youtube\.com\/(@|channel\/|c\/|user\/)/i.test(input);
  },
  /** Разбирает ввод канала: ID, @handle, ссылки */
  channelRef(input) {
    input = String(input || '').trim();
    if (!input) return null;
    let m;
    if ((m = input.match(/(UC[\w-]{22})/))) return { type: 'id', value: m[1] };
    if ((m = input.match(/youtube\.com\/@([^/?#\s]+)/i))) return { type: 'handle', value: '@' + decodeURIComponent(m[1]) };
    if (/^@[^/?#\s]+$/.test(input)) return { type: 'handle', value: input };
    if ((m = input.match(/youtube\.com\/user\/([^/?#\s]+)/i))) return { type: 'username', value: decodeURIComponent(m[1]) };
    if ((m = input.match(/youtube\.com\/c\/([^/?#\s]+)/i))) return { type: 'search', value: decodeURIComponent(m[1]) };
    return { type: 'search', value: input };
  },
  norm(s) {
    return String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
  },
  words(s) { return U.uniq(U.norm(s).split(' ').filter(w => w.length > 2 && !STOP_WORDS.has(w))); },
  /** Длина тегов по правилам YouTube: запятые + кавычки для тегов с пробелами */
  tagsLength(tags) {
    return tags.reduce((a, t) => a + t.length + (t.includes(' ') ? 2 : 0), 0) + Math.max(0, tags.length - 1);
  },
  scoreClass(v) { return v >= 70 ? 'good' : v >= 40 ? 'mid' : 'bad'; },
  level(v) { return v >= 80 ? 'Очень высокий' : v >= 60 ? 'Высокий' : v >= 40 ? 'Средний' : v >= 20 ? 'Низкий' : 'Очень низкий'; },

  async copy(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const t = document.createElement('textarea');
      t.value = text; document.body.appendChild(t); t.select();
      try { document.execCommand('copy'); } catch {}
      t.remove();
    }
    U.toast('Скопировано');
  },
  toast(msg) {
    const t = U.$('#toast');
    t.textContent = msg; t.classList.add('show');
    clearTimeout(U._tt); U._tt = setTimeout(() => t.classList.remove('show'), 1800);
  },
  /** Параллельная обработка с ограничением */
  async pool(items, limit, fn) {
    const out = new Array(items.length); let i = 0;
    const worker = async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } };
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
    return out;
  },
  store: {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
    del(k) { try { localStorage.removeItem(k); } catch {} },
  },
  csv(rows) {
    return '﻿' + rows.map(r => r.map(c => {
      const s = String(c ?? '');
      return /[",;\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }).join(';')).join('\n');
  },
  download(name, text, type = 'text/csv;charset=utf-8') {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  },
  thumb(sn, pref = ['medium', 'high', 'default']) {
    const t = sn?.thumbnails || {};
    for (const k of pref) if (t[k]) return t[k].url;
    return '';
  },
};
