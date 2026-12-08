// ==UserScript==
// @name         選車（8891＋杰運 比價避雷）
// @namespace    xiaozyu.8891
// @version      3.0.0
// @description  啟動器：每次打開自動載入 xiaozyu/car-log 的最新版，不用再手動更新
// @match        https://*.8891.com.tw/*
// @updateURL    https://raw.githubusercontent.com/xiaozyu/car-log/main/car-picker.user.js
// @downloadURL  https://raw.githubusercontent.com/xiaozyu/car-log/main/car-picker.user.js
// @run-at       document-idle
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      xiaozyu.github.io
// @connect      auto.8891.com.tw
// @connect      www.jwincar.com.tw
// ==/UserScript==
(() => {
  'use strict';
  const URL_ = 'https://xiaozyu.github.io/car-log/car-app.js', KEY = 'cp_code', MARK = '/*car-app*/', old = GM_getValue(KEY, '');
  let done = false;
  const compile = code => new Function('GM_xmlhttpRequest', 'GM_getValue', 'GM_setValue', code);
  const run = fn => { if (done) return; done = true; fn(GM_xmlhttpRequest, GM_getValue, GM_setValue); };
  const runOld = () => { if (done || !old) return; try { run(compile(old)); } catch (e) { console.error('[選車]', e); } };
  // 新版 2.5 秒內沒到就先用上次的；新版照樣存起來，下次用
  if (old) setTimeout(runOld, 2500);
  GM_xmlhttpRequest({
    method: 'GET', url: URL_ + '?t=' + Date.now(), timeout: 20000,
    onload: r => {
      try {
        const code = r.responseText;
        if (r.status !== 200 || !code.startsWith(MARK)) throw new Error('HTTP ' + r.status);
        const fn = compile(code); // 語法壞掉會在這裡擋下，不會蓋掉能用的舊版
        if (code !== old) GM_setValue(KEY, code);
        run(fn);
      } catch (e) { console.warn('[選車] 新版載入失敗', e); runOld(); }
    },
    onerror: runOld, ontimeout: runOld,
  });
})();
