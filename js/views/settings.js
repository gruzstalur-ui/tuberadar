'use strict';
App.register('settings', {
  title: 'Настройки',
  render(root) {
    const st = API.settings();
    const key = API.key;
    root.innerHTML = `
      <div class="page-head"><h1>⚙️ Настройки</h1></div>
      <div class="grid two">
        <div class="card">
          <h2>API-ключ YouTube</h2>
          <p class="muted">Ключ хранится только в этом браузере (localStorage) и отправляется только в Google.</p>
          <div class="toolbar" style="margin:12px 0">
            <input id="key" type="password" value="${U.esc(key)}" placeholder="AIza…" autocomplete="off" spellcheck="false" aria-label="API-ключ">
            <button class="btn" id="show" type="button">👁</button>
            <button class="btn primary" id="save" type="button">Сохранить и проверить</button>
          </div>
          <div id="keyMsg"></div>
          <h3 style="margin-top:16px">Квота</h3>
          <p>Сегодня использовано <b>${U.num(API.quota.used())}</b> из 10 000 единиц (сброс в полночь по тихоокеанскому времени).</p>
          <ul class="insights small muted">
            <li>Анализ ключевого слова / поиск выстреливших видео — ~102 ед.</li>
            <li>Анализ видео — ~4 ед., анализ канала — 3–8 ед., тренды — 1–2 ед.</li>
          </ul>
          <p class="muted small">В кэше ${API.cache.size()} ответов. <button class="btn sm" id="clr">Очистить кэш</button></p>
          <h3 style="margin-top:16px">По умолчанию</h3>
          <div class="toolbar">${UI.regionSelect(st.region)} ${UI.langSelect(st.lang)}</div>
          <h3 style="margin-top:8px">Данные</h3>
          <div class="row"><button class="btn sm" id="exp">Экспорт настроек</button><label class="btn sm">Импорт<input type="file" id="imp" accept="application/json" hidden></label></div>
        </div>
        <div class="card">
          <h2>Как получить бесплатный ключ (≈3 минуты)</h2>
          <ol class="steps">
            <li>Откройте <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noopener">Google Cloud Console</a> и создайте проект (любое название, например «tuberadar»). Банковская карта не нужна.</li>
            <li>Откройте страницу <a href="https://console.cloud.google.com/apis/library/youtube.googleapis.com" target="_blank" rel="noopener">YouTube Data API v3</a> и нажмите <b>«Включить» (Enable)</b>.</li>
            <li>Перейдите в <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener">Учётные данные (Credentials)</a> → <b>Создать учётные данные → Ключ API</b>.</li>
            <li>Скопируйте ключ (начинается с <code>AIza</code>) и вставьте слева.</li>
            <li>Рекомендуется: в настройках ключа выберите <b>«Ограничения API» → YouTube Data API v3</b>, чтобы ключ работал только для YouTube.</li>
          </ol>
          <div class="alert info"><b>Бесплатно навсегда</b>Google даёт 10 000 единиц квоты в день на каждый проект. Если не хватает — создайте ещё один проект и ключ.</div>
        </div>
      </div>`;
    const $ = id => U.$('#' + id, root);
    $('show').onclick = () => { $('key').type = $('key').type === 'password' ? 'text' : 'password'; };
    $('save').onclick = async () => {
      const k = $('key').value.trim();
      const msg = $('keyMsg');
      if (!k) { API.key = ''; App.renderQuota(); msg.innerHTML = '<div class="alert warn">Ключ удалён.</div>'; return; }
      msg.innerHTML = UI.spinner('Проверяем ключ…');
      try {
        await API.call('videoCategories', { part: 'snippet', regionCode: 'US' }, 1, 0, k);
        API.key = k; App.renderQuota();
        msg.innerHTML = '<div class="alert info"><b>✅ Ключ работает и сохранён</b>Теперь доступны все функции. <a href="#/">На главную →</a></div>';
      } catch (e) { msg.innerHTML = UI.error(e); }
    };
    $('clr').onclick = () => { API.cache.clear(); U.toast('Кэш очищен'); App.render(); };
    U.$$('select', root).forEach(s => s.onchange = () => { API.saveSettings({ [s.name]: s.value }); U.toast('Сохранено'); });
    $('exp').onclick = () => U.download('tuberadar-settings.json', JSON.stringify({
      settings: API.settings(), competitors: U.store.get('tr_competitors', []), desc: U.store.get('tr_desc', {}),
    }, null, 2), 'application/json');
    $('imp').onchange = async e => {
      try {
        const d = JSON.parse(await e.target.files[0].text());
        if (d.settings) U.store.set('tr_settings', d.settings);
        if (Array.isArray(d.competitors)) U.store.set('tr_competitors', d.competitors);
        if (d.desc) U.store.set('tr_desc', d.desc);
        U.toast('Импортировано'); App.render();
      } catch { U.toast('Неверный файл'); }
    };
  },
});
