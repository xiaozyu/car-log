// ==UserScript==
// @name         選車（8891＋杰運 比價避雷）
// @namespace    xiaozyu.8891
// @version      2.2.0
// @description  手機／平板／電腦共用：跨站找車、同款行情、芭樂價偵測、收藏比較、降價紀錄、丟 Claude 分析。自用，按了才抓。
// @match        https://*.8891.com.tw/*
// @updateURL    https://raw.githubusercontent.com/xiaozyu/car-log/main/car-picker.user.js
// @downloadURL  https://raw.githubusercontent.com/xiaozyu/car-log/main/car-picker.user.js
// @run-at       document-idle
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      auto.8891.com.tw
// @connect      www.jwincar.com.tw
// ==/UserScript==
(() => {
  'use strict';
  if (window.__car8891) return;
  window.__car8891 = true;

  const YEAR = new Date().getFullYear();
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const hasGM = typeof GM_xmlhttpRequest === 'function', AUTO = location.hostname === 'auto.8891.com.tw';
  const load = (k, d) => { try { return (hasGM ? GM_getValue(k) : JSON.parse(localStorage.getItem(k))) ?? d; } catch { return d; } };
  const save = (k, v) => { try { if (hasGM) GM_setValue(k, v); else localStorage.setItem(k, JSON.stringify(v)); } catch { /* 不存 */ } };
  const BASE = 'https://auto.8891.com.tw/', JW = 'https://www.jwincar.com.tw/';
  const MOBILE = /Android|Mobi/.test(navigator.userAgent);
  const DESK = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
  function getText(url) {
    const cross = new URL(url).origin !== location.origin;
    if (!hasGM && cross) return Promise.reject(new Error('需要 Tampermonkey 才能跨站'));
    if (!hasGM || (!cross && !MOBILE)) return fetch(url).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); });
    return new Promise((ok, no) => GM_xmlhttpRequest({
      method: 'GET', url, timeout: 20000, headers: MOBILE ? { 'User-Agent': DESK } : {}, // 等同「檢視電腦版網站」
      onload: r => (r.status === 200 ? ok(r.responseText) : no(new Error('HTTP ' + r.status))),
      onerror: () => no(new Error('連線失敗')), ontimeout: () => no(new Error('逾時')),
    }));
  }
  const quant = (a, q) => { const s = [...a].sort((x, y) => x - y), i = (s.length - 1) * q, l = Math.floor(i); return s[l] + ((s[l + 1] ?? s[l]) - s[l]) * (i - l); };

  function parseKm(t) { const m = (t || '').replace(/,/g, '').match(/([\d.]+)\s*(萬)?\s*公里/); return m ? Math.round(+m[1] * (m[2] ? 1e4 : 1)) : null; }
  function parseTitle(t) {
    const m = clean(t).match(/^(.*?)\s*(\d{4})年產\s*(.*)$/);
    return m ? { model: m[1], y: +m[2], trim: m[3] } : null;
  }
  function parseCard(a) {
    const ti = parseTitle(a.querySelector('[class*="ib-it-text"]')?.textContent);
    const id = (a.pathname || a.getAttribute('href') || '').match(/infos-(\d+)/)?.[1];
    const p = parseFloat(clean(a.querySelector('[class*="ib-price"]')?.textContent).replace(/,/g, ''));
    if (!ti || !id || !(p > 0)) return null;
    const right = a.querySelector('[class*="ib-extra"]')?.textContent || '';
    return {
      ...ti, id, p, km: parseKm(right), cc: ti.trim.match(/([\d.]+)L\b/)?.[1] || '',
      ad: clean(a.querySelector('[class*="oldtitle"]')?.textContent) + ' ' + right, strict: /售價真實/.test(a.textContent),
    };
  }

  /* ---------- 同款行情：點了才查，每款最多 4 個請求，快取 6 小時 ---------- */
  async function fetchCars(key, page) {
    const u = new URL(BASE);
    u.searchParams.set('key', key);
    u.searchParams.set('page', page);
    const h = await getText(u.href), d = new DOMParser().parseFromString(h, 'text/html'), extra = {};
    // 頁面內嵌 JSON 帶縮圖與刊登日
    for (const m of h.matchAll(/\\?"image\\?":\\?"(https:[^"\\]+)\\?"[^{}]*?\\?"itemId\\?":(\d+)[^{}]*?\\?"itemPostDate\\?":\\?"([\d-]{10})/g)) extra[m[2]] = { img: m[1], post: m[3] };
    const rows = [...d.querySelectorAll('a.row-item')];
    const out = rows.map(a => {
      const c = parseCard(a);
      return c && { ...c, ...extra[c.id], src: '8891', loc: clean(a.querySelector('[class*="ib-ii-item"]')?.textContent), shop: /實體車行/.test(a.textContent), url: BASE + 'usedauto-infos-' + c.id + '.html' };
    }).filter(Boolean);
    out.total = +(d.body.textContent.match(/共找到\s*(\d+)/)?.[1] || 0);
    out.full = rows.length >= 40;
    return out;
  }
  async function market(car) {
    const CK = 'car8891_mkt_v1', all = load(CK, {}), k = car.model + '|' + car.y, now = Date.now();
    for (const x in all) if (now - all[x].at > 6 * 36e5) delete all[x];
    if (!all[k]) {
      const same = c => c.model === car.model;
      const one = await fetchCars(car.model + ' ' + car.y, 1);
      let got = one.filter(c => same(c) && c.y === car.y);
      if (one.full) { await sleep(400); got.push(...(await fetchCars(car.model + ' ' + car.y, 2)).filter(c => same(c) && c.y === car.y)); }
      if (got.length < 6) for (const y of [car.y - 1, car.y + 1]) { await sleep(400); got.push(...(await fetchCars(car.model + ' ' + y, 1)).filter(c => same(c) && c.y === y)); }
      all[k] = { at: now, cars: [...new Map(got.map(c => [c.id, { id: c.id, y: c.y, p: c.p, km: c.km, cc: c.cc, trim: c.trim, strict: c.strict }])).values()] };
      save(CK, all);
    }
    return stats(car, all[k].cars);
  }
  function stats(car, list) {
    let l = list.filter(c => c.id !== car.id && c.p > 3);
    const cc = l.filter(c => c.cc === car.cc);
    if (car.cc && cc.length >= 5) l = cc;
    if (l.length < 5) return { n: l.length, list: l };
    const p = l.map(c => c.p), med = quant(p, .5);
    return { n: l.length, list: l, lo: quant(p, .25), med, hi: quant(p, .75), strict: l.filter(c => c.strict).length, diff: car.p / med - 1 };
  }

  /* ---------- 判讀：w = 權重；>=3 高風險、>=1.5 要查證 ---------- */
  const LOAN = /全額貸|超額貸|免頭款|[0零]元|信用瑕疵|債務|月繳|月付|零用金|過件|呆帳|勞保薪轉|免聯徵|增貸/;
  function judge(c, mk) {
    const f = [], age = Math.max(1, YEAR - c.y), add = (w, t) => f.push({ w, t });
    if (mk?.med) {
      const d = Math.round(-mk.diff * 100);
      if (mk.diff <= -.3) add(3, `疑似芭樂價：比同款中位價 ${mk.med.toFixed(1)} 萬低 ${d}%`);
      else if (mk.diff <= -.15) add(1.5, `價格偏低：比同款中位價低 ${d}%，要問出原因`);
    }
    if (c.newP && age <= 6) {
      const r = c.p / c.newP, lim = [0, .7, .6, .52, .45, .4, .35][age];
      if (r < lim) add(2, `${age} 年車只剩新車價的 ${Math.round(r * 100)}%，折舊異常快（電動車、冷門豪華車除外）`);
    }
    const loan = (c.ad || '').match(LOAN);
    if (loan) add(1.5, `貸款話術「${loan[0]}」：標價常是誘餌，重點在賣你貸款`);
    if (/加\s*LINE/i.test(c.ad || '')) add(.5, '導去私下加 LINE，對話不留在平台');
    if (c.km != null && age >= 3 && c.km / age < 4000) add(1, `年均才 ${Math.round(c.km / age).toLocaleString()} km，要原廠保養紀錄佐證沒調錶`);
    if (c.detail) {
      if (c.shopRate != null && c.shopRate < 70) add(c.shopRate < 50 ? 1.5 : 1, `車行在店率 ${c.shopRate}%${c.shopRate === 0 ? '（也可能是沒資料）' : ''}，去了可能沒車`);
      if (!c.kmPhoto) add(.5, '沒有里程實拍');
      if (!c.noCrash) add(1.5, '沒聲明「無重大事故」');
      if (!c.noFlood) add(1.5, '沒聲明「無泡水」');
      if (!c.realShop) add(.5, '沒有「實體車行」標示');
      if (c.biz) add(1, '曾為營業／租賃車');
    }
    const s = f.reduce((a, x) => a + x.w, 0) - (c.strict ? 1 : 0); // 嚴選有平台不實賠付，降一級風險
    return { flags: f.sort((a, b) => b.w - a.w), lv: s >= 3 ? 2 : s >= 1.5 || f.some(x => x.w >= 1.5) ? 1 : 0 };
  }
  const LV = [['未見明顯異常', '#2b6b45'], ['要查證', '#8a5a00'], ['高風險', '#b3201f']];

  /* ---------- 列表頁：看得到的車自動排隊查行情，一次一款 ---------- */
  let hide = load('car8891_hide', false), running = false, stopped = '';
  const known = new Map(), queue = new Set();
  const seen = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) queue.add(e.target); else queue.delete(e.target); }), { rootMargin: '200px' });
  async function work() {
    if (running || stopped || document.hidden) return;
    running = true;
    try {
      for (const box of [...queue]) {
        if (document.hidden || stopped) break;
        const c = box._car;
        if (!box.isConnected) { queue.delete(box); continue; }
        if (!queue.has(box) || known.has(c.id)) continue;
        const cached = !!load('car8891_mkt_v1', {})[c.model + '|' + c.y];
        try { known.set(c.id, await market(c)); }
        catch (e) {
          known.set(c.id, { fail: e.message });
          if (/403|429/.test(e.message)) stopped = '8891 限制查詢，已暫停';
        }
        if (box.isConnected) paint(box, box.parentElement, box._car);
        if (!cached) await sleep(1000);
      }
    } finally { running = false; }
  }
  function chip(a, c) {
    let box = a.querySelector(':scope > .c8-chip');
    if (!box) {
      box = document.createElement('div');
      box.className = 'c8-chip';
      box.innerHTML = '<b></b><div><strong></strong><span></span></div><button type="button">Claude 分析</button>';
      box.addEventListener('click', e => {
        e.preventDefault(); e.stopPropagation();
        if (!e.target.closest('button')) return;
        const x = box._car, m = known.get(x.id);
        const pr = promptOf({ ...x, title: `${x.model} ${x.y}年 ${x.trim}` }, m, judge(x, m), a.href.split('?')[0]), q = encodeURIComponent(pr);
        navigator.clipboard?.writeText(pr).catch(() => {});
        window.open('https://claude.ai/new' + (q.length < 6000 ? '?q=' + q : ''), '_blank', 'noopener');
      });
      a.append(box);
      box._car = c;
      seen.observe(box);
    }
    box._car = c;
    paint(box, a, c);
  }
  function paint(box, a, c) {
    const m = known.get(c.id), j = judge(c, m);
    let pr = stopped || '查行情中…';
    if (m?.fail) pr = '行情查詢失敗：' + m.fail;
    else if (m?.med) { const d = Math.round(m.diff * 100); pr = `同款 ${m.lo.toFixed(1)}–${m.hi.toFixed(1)} 萬（${m.n} 台），這台${d === 0 ? '＝中位價' : (d < 0 ? '低 ' : '高 ') + Math.abs(d) + '%'}`; }
    else if (m) pr = `同款只有 ${m.n} 台，樣本不足`;
    const why = j.flags.map(x => x.t).concat(c.strict ? ['8891 嚴選'] : []).join('；');
    const done = m && !m.fail;
    const name = j.lv ? LV[j.lv][0] : done ? (m.med ? '未見異常' : '無行情') : '…';
    const col = j.lv || (done && m.med) ? LV[j.lv][1] : '#6b7680';
    const sig = c.id + name + pr + why;
    if (box.dataset.sig !== sig) {
      box.dataset.sig = sig;
      const b = box.querySelector('b');
      b.textContent = name; b.style.background = col; box.style.borderColor = col;
      box.querySelector('strong').textContent = pr;
      box.querySelector('span').textContent = why;
    }
    const want = hide && j.lv === 2 ? 'none' : '';
    if (a.style.display !== want) a.style.display = want;
    a.dataset.c8 = j.lv;
  }
  function scan() {
    if (!AUTO || document.hidden || /usedauto-infos/.test(location.pathname) || document.documentElement.classList.contains('c8-on')) return;
    const rows = [...document.querySelectorAll('a.row-item')];
    let bad = 0, any = 0;
    for (const a of rows) {
      try { const c = parseCard(a); if (c) { chip(a, c); any++; if (a.dataset.c8 === '2') bad++; } } catch (e) { console.warn('[8891 照妖鏡]', e); }
    }
    if (!any) return;
    let bar = document.getElementById('c8-bar');
    if (!bar) {
      bar = document.createElement('button');
      bar.id = 'c8-bar'; bar.type = 'button';
      bar.onclick = () => { hide = !hide; save('car8891_hide', hide); scan(); };
      document.body.append(bar);
    }
    const txt = `本頁高風險 ${bad} 台｜${hide ? '顯示' : '隱藏'}`;
    if (bar.textContent !== txt) bar.textContent = txt;
    work();
  }
  const st = document.createElement('style');
  st.textContent = `.c8-chip{clear:both;display:flex;gap:12px;align-items:center;padding:10px 12px;margin:6px 0 12px;background:#f6f8fa;border-left:5px solid #6b7680;border-radius:6px;font-size:15px;line-height:1.5;color:#333;cursor:default}
  .c8-chip b{white-space:nowrap;color:#fff;padding:4px 10px;border-radius:5px;min-width:76px;text-align:center}.c8-chip>div{flex:1}.c8-chip strong{display:block;color:#1c2733}.c8-chip span{font-size:14px;color:#52616f}
  .c8-chip button{border:1px solid #1d3f75;background:#fff;border-radius:5px;padding:5px 12px;cursor:pointer;color:#1d3f75;white-space:nowrap}
  #c8-bar{position:fixed;left:16px;bottom:24px;z-index:99998;border:0;border-radius:20px;padding:10px 18px;background:#22303f;color:#fff;font-size:14px;cursor:pointer}`;
  document.head.append(st);

  /* ---------- 單車頁 ---------- */
  function parseDetail(force) {
    const full = document.body.innerText, i = full.indexOf('當前位置');
    // 一般版有「車況說明」、嚴選版有「車況如實描述」、個人車可能都沒有
    if (i < 0 || (!force && !/車況說明|車況如實描述/.test(full))) return null;
    const j = full.indexOf('猜你喜歡', i), t = full.slice(i, j > 0 ? j : undefined);
    const lines = t.split('\n').map(clean).filter(Boolean), n = lines.findIndex(x => parseTitle(x));
    const price = t.match(/(?:^|\n)\s*([\d.]+)\s*萬\s*(?:\n|$)/);
    if (n < 0 || !price) return null;
    const ti = parseTitle(lines[n]), rate = t.match(/在店率：\s*(\d+)\s*%/);
    return {
      detail: true, id: location.pathname.match(/infos-(\d+)/)[1], title: lines[n], ad: lines[n + 1] || '', ...ti, p: +price[1],
      km: parseKm(t.match(/([\d.,]+\s*萬?\s*公里)\s*\n\s*(?:里程|行駛)/)?.[1] || t), strict: /嚴選專區/.test(document.title) || t.includes('車況如實描述'), cc: t.match(/([\d.]+)L\s*\n\s*排氣量/)?.[1] || '', newP: +(t.match(/新車價：\s*([\d.]+)\s*萬/)?.[1] || 0),
      reg: t.match(/(\d{4}\/\d{2})領牌/)?.[1] || '', shopRate: rate ? +rate[1] : null, kmPhoto: t.includes('里程實拍'), realShop: t.includes('實體車行'),
      noCrash: t.includes('無重大事故'), noFlood: t.includes('無泡水'), biz: /(?<!非)(營業車|租賃車)/.test(t), owner: /一手車/.test(t),
    };
  }
  const ASK = [
    '這台車今天在店嗎？可以用 LINE 拍行照（遮個資）加儀表板里程和今天日期給我嗎？',
    '網頁標的價格，現金一次付清、不貸款，就是這個價嗎？還有沒有代辦費、整備費、過戶費？',
    '契約能寫明「非重大事故、非泡水、里程保證，不符全額退款」嗎？',
    '能讓我牽去我指定的保養廠或第三方鑑定嗎？',
    '可以給原廠保養紀錄，或車身號碼讓我自己查嗎？',
  ];
  const WALK = ['說車剛賣掉，要你看別台', '現金價比貸款價貴，或一定要綁他們的貸款', '不讓你找第三方驗車', '要先匯訂金才留車', '契約只寫「依現況交車」，不寫事故泡水里程', '到店後冒出網頁沒寫的費用'];
  const LOOK = ['核對行照、車身號碼、車主，和契約賣方一致', '冷車發動聽聲音：請他先別熱車', '門框、水箱架、後廂底板、避震座：看焊點和螺絲有沒有動過', '安全帶拉到底、座椅滑軌、地毯下：看泥沙水痕', '試車：低速換檔頓挫、直線放手偏不偏、重煞抖不抖', 'OBD 讀故障碼，也看是不是剛清過碼', '保養紀錄的里程逐筆對到現在', '輪胎、煞車、電瓶年份：都是砍價依據'];
  const SIGN = ['先付第三方鑑定費驗車，再談訂金', '契約賣方要有公司名、統編、大章', '寫明：非重大事故、非泡水、里程保證、違反可解約退款', '查動產擔保（全國動產擔保交易公示網）和欠稅罰單', '貸款自己找銀行比利率，簽名前看清總額和期數，不簽空白文件', '匯款只匯公司帳戶，匯完拿收據'];

  function promptOf(c, m, j, url = location.origin + location.pathname) {
    return [
      '評估這台 8891 中古車。先上網查目前行情，繁中、直接給數字，附來源。', '', '【車輛】' + c.title,
      `開價 ${c.p} 萬${c.newP ? `（新車價 ${c.newP} 萬）` : ''}／${c.km ?? '?'} km／領牌 ${c.reg || c.y}／${c.cc}L`, '廣告詞：' + c.ad.slice(0, 60),
      url,
      m?.med ? `8891 同款 ${m.n} 台：25%位 ${m.lo.toFixed(1)}、中位 ${m.med.toFixed(1)}、75%位 ${m.hi.toFixed(1)} 萬（可能混有芭樂價）` : '',
      j.flags.length ? '插件警示：' + j.flags.map(x => x.t).join('；') : '', '', '【請回答】',
      '1. 結論：去看／先查證／別去', '2. 是不是芭樂價：分「查得到」和「推測」', '3. 合理價：低中高、建議出價、上限',
      '4. 車子介紹：動力、油耗、優缺點、對手', '5. 好不好修：通病、召回、未來2年維修項目與金額', '6. 一年稅金保養費', '7. 這台看車要特別查哪裡',
    ].filter((x, i, a) => x || a[i - 1]).join('\n');
  }
  function panel(c) {
    document.getElementById('c8-host')?.remove();
    const host = document.createElement('div');
    host.id = 'c8-host';
    const root = host.attachShadow({ mode: 'open' });
    document.body.append(host);
    let open = load('car8891_open', true), m = null, busy = true, err = '';
    const ul = a => '<ul>' + a.map(x => `<li>${esc(x)}</li>`).join('') + '</ul>';
    function draw() {
      const j = judge(c, m), [name, col] = LV[j.lv], prompt = promptOf(c, m, j), q = encodeURIComponent(prompt);
      const price = busy ? '查同款行情中…' : err ? '行情查詢失敗：' + err : !m.med ? `同款只有 ${m.n} 台，樣本不足`
        : `同款 ${m.n} 台：<b>${m.lo.toFixed(1)}–${m.hi.toFixed(1)} 萬</b>，中位 ${m.med.toFixed(1)} 萬<br>這台 ${c.p} 萬，${Math.abs(Math.round(m.diff * 100))}% ${m.diff < 0 ? '低於' : '高於'}中位`;
      const next = ['可以約看，照下面的問題先打電話。', '先打電話，把下面的問題問完再決定去不去。', '先別去，也別付訂金。電話問題有一題不肯答就換下一台。'][j.lv];
      root.innerHTML = `<style>*{box-sizing:border-box}.w{position:fixed;left:14px;top:80px;width:335px;max-height:calc(100vh - 110px);overflow:auto;z-index:99999;background:#fff;color:#1c2733;border:1px solid #c9d2db;border-radius:10px;font:14px/1.55 "Microsoft JhengHei",sans-serif;box-shadow:0 4px 18px rgba(0,0,0,.16)}
      .h{position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;padding:9px 13px;background:${col};color:#fff;font-size:16px;font-weight:700}.h button{background:none;border:0;color:#fff;font:inherit;font-size:14px;cursor:pointer}
      .b{padding:11px 13px}.b p{margin:0 0 9px}ul{margin:4px 0 10px;padding-left:19px}li{margin-bottom:4px}summary{cursor:pointer;font-weight:700;padding:6px 0}
      .a{display:flex;gap:7px;margin:10px 0}.a>*{flex:1;text-align:center;padding:8px;border-radius:6px;border:1px solid #1d3f75;background:#fff;color:#1d3f75;font:inherit;cursor:pointer;text-decoration:none}.a .m{background:#1d3f75;color:#fff}</style>
      <div class="w"><div class="h"><span>${name}</span><button>${open ? '收合' : '展開'}</button></div>${open ? `<div class="b"><p><b>${next}</b></p><p>${price}</p>
      ${j.flags.length ? ul(j.flags.map(x => x.t)) : '<p>沒抓到紅旗，但網頁看不出實際車況。</p>'}
      <div class="a"><a class="m" target="_blank" rel="noopener" href="https://claude.ai/new${q.length < 6000 ? '?q=' + q : ''}">用 Claude 分析</a><button data-ask>複製電話問題</button></div>
      <details open><summary>1. 先打電話問</summary>${ul(ASK)}</details><details><summary>2. 遇到這些就走</summary>${ul(WALK)}</details>
      <details><summary>3. 現場看車</summary>${ul(LOOK)}</details><details><summary>4. 付錢簽約前</summary>${ul(SIGN)}</details></div>` : ''}</div>`;
      root.querySelector('.h button').onclick = () => { open = !open; save('car8891_open', open); draw(); };
      if (!open) return;
      root.querySelector('a.m').onclick = () => { navigator.clipboard?.writeText(prompt).catch(() => {}); };
      root.querySelector('[data-ask]').onclick = async e => {
        const b = e.currentTarget;
        try { await navigator.clipboard.writeText(ASK.map((x, i) => `${i + 1}. ${x}`).join('\n')); b.textContent = '已複製'; } catch { b.textContent = '複製失敗'; }
      };
    }
    draw();
    market(c).then(r => { m = r; }).catch(e => { err = esc(e.message); }).finally(() => { busy = false; draw(); });
  }

  setInterval(scan, 1000);
  scan();
  if (AUTO && /usedauto-infos-\d+/.test(location.pathname)) (async () => {
    for (let i = 0; i < 30; i++) { const c = parseDetail(i > 12); if (c) return panel(c); await sleep(500); }
    console.warn('[8891 照妖鏡] 讀不到車輛資料，網站可能改版');
  })();

  /* ==================== 選車 App ==================== */
  const today = () => new Date().toLocaleDateString('sv-SE');
  const days = d => (d ? Math.max(0, Math.round((Date.now() - new Date(d)) / 864e5)) : null);
  const safeUrl = u => (/^https:\/\/(auto\.8891\.com\.tw|www\.jwincar\.com\.tw)\//.test(u) ? u : '#');
  const safeImg = u => (/^https:\/\/([\w-]+\.8891\.com\.tw|www\.jwincar\.com\.tw)\//.test(u || '') ? u : '');
  const A = {
    tab: 'find', cars: [], busy: false, msg: '', limit: 60,
    q: { key: '', y: '', p: '', km: '', jw: true, strict: false, hideRed: true, sort: 'best', ...load('cp_q', {}) },
    watch: load('cp_watch', ['Nissan X-Trail', 'Nissan Kicks']), fav: load('cp_fav', {}),
  };
  const hist = load('cp_hist', {});
  for (const k in hist) if (days(hist[k].l) > 90) delete hist[k];
  function record(list) {
    const t = today();
    for (const c of list) {
      const h = hist[c.id] ||= { s: t, l: t, h: [] };
      h.l = t;
      if (h.h.at(-1)?.[1] !== c.p) h.h = [...h.h, [t, c.p]].slice(-8);
      if (A.fav[c.id]) Object.assign(A.fav[c.id], { p: c.p, km: c.km, seen: t });
    }
    save('cp_hist', hist); save('cp_fav', A.fav);
  }
  const change = c => { const h = hist[c.id]?.h; return h?.length > 1 ? +(c.p - h[0][1]).toFixed(2) : 0; };

  const norm = t => t.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '');
  const hit = (title, key) => { const n = norm(title).replace(/\s/g, ''); return norm(key).split(/\s+/).filter(Boolean).every(w => n.includes(w)); };

  /* ---------- 品牌／車款：內建常見款，搜尋時再自動補上沒列到的 ---------- */
  const CAT = [
    ['Toyota', '豐田', { 休旅: 'Corolla Cross,RAV4,Yaris Cross,C-HR,Sienta,Wish,Innova,Sienna,Alphard,Town Ace,Fortuner', 轎車掀背: 'Corolla Altis,Vios,Yaris,Camry,Corolla Sport,Auris,Prius,Crown,86,GR86,GR Yaris,Supra', 電動: 'bZ4X' }],
    ['Nissan', '日產', { 休旅: 'X-Trail,Kicks,Qashqai,Juke,Livina,Rogue,Murano', 轎車掀背: 'Sentra,Tiida,March,Altima,Teana,Leaf,370Z,GT-R', 電動: 'Ariya' }],
    ['Honda', '本田', { 休旅: 'CR-V,HR-V,ZR-V,Odyssey', 轎車掀背: 'Fit,Civic,City,Accord,Insight' }],
    ['Mazda', '馬自達', { 休旅: 'CX-3,CX-30,CX-5,CX-60,CX-80,CX-9,5', 轎車掀背: '3,2,6,MX-5' }],
    ['Ford', '福特', { 休旅: 'Kuga,EcoSport,Territory,Tourneo,Ranger,Explorer', 轎車掀背: 'Focus,Fiesta,Mondeo,Mustang', 電動: 'Mustang Mach-E' }],
    ['Mitsubishi', '三菱', { 休旅: 'Outlander,Eclipse Cross,Xforce,ASX,Zinger,Delica,Savrin', 轎車掀背: 'Colt Plus,Grand Lancer,Lancer,Fortis' }],
    ['Hyundai', '現代', { 休旅: 'Tucson,Venue,Kona,Santa Fe,Custin,Staria,Grand Starex,Porter,ix35', 轎車掀背: 'Elantra,Verna,i30,Ioniq', 電動: 'Ioniq 5,Ioniq 6,Inster' }],
    ['Kia', '起亞', { 休旅: 'Sportage,Sorento,Carnival,Stonic,Niro,Carens', 轎車掀背: 'Picanto,Morning,Rio,Ceed,Stinger', 電動: 'EV6,EV9,EV5,EV3' }],
    ['Lexus', '凌志', { 休旅: 'NX,RX,UX,LBX,LX,LM,GX', 轎車掀背: 'ES,IS,CT,GS,LS,RC,LC', 電動: 'RZ' }],
    ['M-Benz', '賓士', { 休旅: 'GLA-Class,GLB-Class,GLC-Class,GLE-Class,GLS-Class,G-Class,GLK-Class,V-Class,Vito', 轎車掀背: 'A-Class,B-Class,C-Class,E-Class,S-Class,CLA-Class,CLS-Class,SLK-Class', 電動: 'EQA,EQB,EQC,EQE,EQS' }],
    ['BMW', '寶馬', { 休旅: 'X1,X2,X3,X4,X5,X6,X7', 轎車掀背: '1-Series,2-Series,3-Series,4-Series,5-Series,7-Series,M2,M3,M4,Z4', 電動: 'i3,i4,i5,i7,iX,iX1,iX2,iX3' }],
    ['Audi', '奧迪', { 休旅: 'Q2,Q3,Q5,Q7,Q8', 轎車掀背: 'A1,A3,A4,A5,A6,A7,A8,TT', 電動: 'e-tron,Q4 e-tron' }],
    ['Volkswagen', '福斯', { 休旅: 'Tiguan,T-Cross,T-Roc,Touran,Touareg,Caddy,Sharan,Tayron', 轎車掀背: 'Golf,Polo,Passat,Arteon,Beetle,Scirocco', 電動: 'ID.4,ID.5,ID.Buzz' }],
    ['Skoda', '斯柯達', { 休旅: 'Kodiaq,Karoq,Kamiq,Yeti', 轎車掀背: 'Octavia,Superb,Fabia,Scala,Rapid', 電動: 'Enyaq' }],
    ['Volvo', '富豪', { 休旅: 'XC40,XC60,XC90', 轎車掀背: 'S60,S90,V40,V60,V90', 電動: 'EX30,EX40,EC40,EX90' }],
    ['Subaru', '速霸陸', { 休旅: 'Forester,XV,Crosstrek,Outback', 轎車掀背: 'Impreza,Levorg,WRX,Legacy,BRZ', 電動: 'Solterra' }],
    ['Suzuki', '鈴木', { 休旅: 'Vitara,Jimny,S-Cross,SX4,Grand Vitara,Carry,Ertiga', 轎車掀背: 'Swift,Ignis,Baleno,Alto' }],
    ['Luxgen', '納智捷', { 休旅: 'U6,U5,URX,U7,M7,V7', 轎車掀背: 'S3,S5', 電動: 'n7' }],
    ['Tesla', '特斯拉', { 電動: 'Model Y,Model 3,Model X,Model S' }],
    ['MG', '名爵', { 休旅: 'HS,ZS,G50 Plus', 電動: 'MG4' }],
    ['Peugeot', '寶獅', { 休旅: '2008,3008,5008,Rifter', 轎車掀背: '208,308,508' }],
    ['Mini', '迷你', { 休旅: 'Countryman', 轎車掀背: 'Cooper,Clubman,Hatch' }],
    ['Porsche', '保時捷', { 休旅: 'Macan,Cayenne', 轎車掀背: 'Panamera,718,911,Boxster,Cayman', 電動: 'Taycan' }],
    ['Land Rover', '荒原路華', { 休旅: 'Range Rover Evoque,Discovery Sport,Range Rover Sport,Range Rover Velar,Defender,Discovery,Range Rover' }],
    ['Infiniti', '英菲尼迪', { 休旅: 'QX30,QX50,QX60,QX70,FX', 轎車掀背: 'Q30,Q50,Q60,G' }],
    ['Jaguar', '捷豹', { 休旅: 'F-Pace,E-Pace', 轎車掀背: 'XE,XF,XJ,F-Type', 電動: 'I-Pace' }],
    ['Maserati', '瑪莎拉蒂', { 休旅: 'Levante,Grecale', 轎車掀背: 'Ghibli,Quattroporte,GranTurismo' }],
    ['Citroen', '雪鐵龍', { 休旅: 'C3 Aircross,C5 Aircross,Berlingo', 轎車掀背: 'C3,C4' }],
    ['CMC', '中華', { 休旅: 'J-Space,Zinger,Veryca,Delica' }],
    ['Foxtron', '鴻華', { 電動: 'Bria' }],
  ].map(([k, n, g]) => ({ k, n, g: Object.fromEntries(Object.entries(g).map(([x, v]) => [x, v.split(',')])) }));
  const sq = t => norm(String(t)).replace(/\s/g, '');
  const learned = load('cp_learn', {});
  const brand = k => CAT.find(b => b.k === k);
  const models = b => [...Object.values(b.g).flat(), ...(learned[b.k] || [])];
  // 取最長相符：Yaris Cross 不會被算成 Yaris
  function modelOf(b, full) {
    const t = sq(full), p = sq(b.k);
    if (!t.startsWith(p)) return '';
    const r = t.slice(p.length);
    return models(b).filter(m => { const x = sq(m); return r.startsWith(x) && !(/\d$/.test(x) && /^\d/.test(r.slice(x.length))) && !(/^[a-z]{1,2}$/.test(x) && /^[a-z]/.test(r.slice(x.length))); }).sort((a, c) => sq(c).length - sq(a).length)[0] || '';
  }
  const brandOfKey = key => CAT.find(b => sq(key).startsWith(sq(b.k)));
  function pickOf(key) { const b = brandOfKey(key); return b ? { b: b.k, m: sq(key) === sq(b.k) ? '' : models(b).find(m => sq(b.k + m) === sq(key)) ?? null } : null; }
  function learn(list) {
    let ch = false;
    for (const c of list) {
      const b = c.model && brandOfKey(c.model);
      if (!b || modelOf(b, c.model)) continue;
      const n = clean(c.model.slice(b.k.length));
      if (n && n.length < 25 && (learned[b.k] ||= []).length < 60) { learned[b.k].push(n); ch = true; }
    }
    if (ch) save('cp_learn', learned);
  }
  function go(key) { if (!key || A.busy) return; A.q.key = key; A.pick = ''; A.open = false; A.yx = 0; A.loc = ''; save('cp_q', A.q); return search(); }

  async function jwCars(key) {
    const words = key.trim().split(/\s+/), kw0 = words.length > 1 ? words.slice(1).join(' ') : words[0], short = words.length > 1 && sq(kw0).length < 3, kw = short ? words[0] : kw0;
    const out = [];
    for (let p = 1; p <= 3; p++) {
      const u = new URL('p1_buy.php', JW);
      u.searchParams.set('Keywords', kw); u.searchParams.set('Page', p);
      const d = new DOMParser().parseFromString(await getText(u.href), 'text/html'), rows = [...d.querySelectorAll('.buy-grid .row.item')];
      for (const el of rows) {
        const id = el.querySelector('a[href*="detail_PKey="]')?.getAttribute('href').match(/detail_PKey=(\d+)/)?.[1], f = {};
        el.querySelectorAll('.info p').forEach(x => { const l = clean(x.querySelector('span')?.textContent), v = clean(x.textContent); if (l) f[l] = v.slice(l.length); else if (v.includes('萬')) f.p = v; });
        const raw = clean(el.querySelector('.title')?.textContent), t = clean(raw.replace(/^【.*?】/, ''));
        let y = parseInt(f['年份'], 10); if (y < 100) y += 2000;
        const p2 = parseFloat(f.p);
        if (!id || !y || !(p2 > 0) || f['車輛狀態'] !== '在庫' || (short ? !new RegExp(sq(key) + '(?![a-z])').test(sq(t)) : !hit(t, kw))) continue;
        out.push({ id: 'jw' + id, src: '杰運', model: '', y, trim: t, p: p2, km: parseKm(f['里程數']), cc: t.match(/(?<![\d.])(\d\.\d)(?!\d)/)?.[1] || '', ad: '', strict: false, shop: true,
          loc: (raw.match(/^【杰運(.*?)】/) || [])[1] || '', img: JW + (el.querySelector('img')?.getAttribute('src') || ''), url: JW + 'p1_buy_detail.php?detail_PKey=' + id });
      }
      if (rows.length < 12) break;
      await sleep(400);
    }
    return out;
  }
  async function search() {
    const key = clean(A.q.key);
    if (!key || A.busy) return;
    if (A.q.npKey !== key) { A.q.np = ''; A.q.npKey = key; save('cp_q', A.q); }
    A.busy = true; A.cars = []; A.limit = 60; A.msg = '查詢中…'; draw();
    const pk = pickOf(key), pb = pk && brand(pk.b);
    const map = new Map(), warn = [];
    let total = 0;
    try {
      for (let p = 1; p <= 6; p++) {
        const l = await fetchCars(key, p);
        if (p === 1) total = l.total;
        learn(l);
        l.filter(c => (pk?.m ? modelOf(pb, c.model) === pk.m : pk?.m === '' ? sq(c.model).startsWith(sq(pk.b)) : hit(c.model + ' ' + c.trim, key))).forEach(c => map.set(c.id, c));
        A.msg = `8891 第 ${p} 頁，${map.size} 台`; status();
        if (!l.full || (total && p * 40 >= total)) break;
        if (p === 6) warn.push(`8891 共 ${total} 台，只抓前 240 台`);
        await sleep(500);
      }
    } catch (e) { warn.push('8891 中斷：' + e.message); }
    if (A.q.jw) {
      try { (await jwCars(key)).forEach(c => map.set(c.id, c)); } catch (e) { warn.push('杰運：' + e.message); }
    }
    const all = [...map.values()];
    for (const c of all) {
      // 杰運標題不分車款欄，改拿同年份全部比；8891 只比同車款
      const pool = y => all.filter(x => Math.abs(x.y - c.y) <= y && (!c.model || !x.model || x.model === c.model));
      let m = stats(c, pool(0));
      if (!m.med) m = stats(c, pool(1));
      const j = judge(c, m);
      Object.assign(c, { lv: j.lv, flags: j.flags.map(x => x.t), med: m.med, lo: m.lo, hi: m.hi, n: m.n, diff: m.diff });
    }
    record(all);
    A.cars = all; A.busy = false;
    A.msg = [all.length ? '' : '沒找到。按「選車款」→ 品牌 →「全部車款」看 8891 上有哪些', ...warn].filter(Boolean).join('；');
    draw();
  }
  const SORT = {
    best: ['推薦', c => c.lv * 1e3 + (c.med ? Math.max(c.diff, -.12) * 100 : 5) + (c.km ?? 1e5) / 2e4 - (c.strict ? 6 : 0)],
    p: ['價格低→高', c => c.p], km: ['里程少→多', c => c.km ?? 1e9], y: ['年份新→舊', c => -c.y], drop: ['降價多→少', c => change(c)], diff: ['低於行情', c => c.diff ?? 9],
  };
  const ZONE = { 北部: '台北新北基隆桃園新竹宜蘭', 中部: '苗栗台中彰化南投雲林', 南部: '嘉義台南高雄屏東', 東部離島: '花蓮台東澎湖金門連江' };
  const zone = l => { const x = (l || '').replace('臺', '台').replace(/濱江|北投|南港/, '台北').slice(0, 2); return Object.keys(ZONE).find(k => x && ZONE[k].includes(x)) || ''; };
  const PR = [['不限', '', ''], ['20 萬下', '', 20], ['20–30', 20, 30], ['30–50', 30, 50], ['50–80', 50, 80], ['80–150', 80, 150], ['150 上', 150, '']];
  function shown() {
    const q = A.q;
    return A.cars.filter(c => (!A.yx || c.y === A.yx) && (!A.loc || zone(c.loc) === A.loc) && (!q.p1 || c.p >= +q.p1) && (!q.y || c.y >= +q.y) && (!q.p || c.p <= +q.p) && (!q.km || (c.km != null && c.km <= q.km * 1e4)) && (!q.strict || c.strict) && (!q.hideRed || c.lv < 2))
      .sort((a, b) => (SORT[q.sort] || SORT.best)[1](a) - (SORT[q.sort] || SORT.best)[1](b));
  }
  function depTable() {
    const g = {};
    A.cars.forEach(c => { if (c.lv < 2) (g[c.y] ||= []).push(c.p); });
    const r = Object.keys(g).filter(y => g[y].length >= 3).sort().reverse().map(y => ({ y: +y, p: quant(g[y], .5), n: g[y].length }));
    const np = +A.q.np > 0 ? +A.q.np : 0;
    if (!r.length) return '';
    return `<details class="box" ${np ? 'open' : ''}><summary><b>各年份行情與折舊</b></summary><div class="tw"><table class="d"><tr><th>年份</th><td>中位價</td><td>${np ? '比新車便宜' : '比新一年便宜'}</td><td>剩新車價</td></tr>${r.map((x, i) => `<tr><th>${x.y}</th><td>${x.p.toFixed(1)} 萬（${x.n} 台）</td><td>${np ? (np - x.p).toFixed(1) + ' 萬' : i ? (r[i - 1].p - x.p).toFixed(1) + ' 萬' : '—'}</td><td>${np ? Math.round(x.p / np * 100) + '%' : '填新車價'}</td></tr>`).join('')}</table></div><p class="s">各等級混在一起算，是開價中位數；% 用現在新車價比。</p></details>`;
  }
  const name = c => (c.model ? `${c.model} ${c.y} ${c.trim}` : c.trim);
  const kmT = v => (v == null ? '里程不明' : v >= 1e4 ? (v / 1e4).toFixed(1) + ' 萬km' : v + ' km');
  const mkt = c => (c.med ? `行情 ${c.lo.toFixed(1)}–${c.hi.toFixed(1)} 萬（${c.n} 台），${Math.abs(c.diff) < .005 ? '＝中位' : (c.diff < 0 ? '低 ' : '高 ') + Math.abs(Math.round(c.diff * 100)) + '%'}` : '樣本不足，無行情');
  const line = c => `${name(c).slice(0, 60)}｜${c.p}萬｜${c.km ?? '?'}km｜${c.src} ${c.loc}｜${c.med ? `同款中位 ${c.med.toFixed(1)} 萬` : '無行情'}${c.flags?.length ? '｜警示：' + c.flags.join('、').slice(0, 80) : ''}｜${c.url}`;
  function claude(text) {
    const q = encodeURIComponent(text);
    navigator.clipboard?.writeText(text).catch(() => {});
    window.open('https://claude.ai/new' + (q.length < 6000 ? '?q=' + q : ''), '_blank', 'noopener');
  }
  const ONE = c => ['評估這台台灣中古車。先上網查目前行情，繁中、直接給數字，附來源。', '', line(c), '', '1. 結論：去看／先查證／別去', '2. 合理價：低中高、建議出價、上限', '3. 為何這個價：分「查得到」和「推測」', '4. 車子介紹：動力、油耗、優缺點、對手', '5. 好不好修：通病、召回、未來2年維修項目與金額', '6. 一年稅金保養費', '7. 看車要特別查哪裡'].join('\n');

  const wrap = document.createElement('div');
  wrap.id = 'c8-app';
  const R = wrap.attachShadow({ mode: 'open' });
  document.documentElement.append(wrap);
  // 手機切「電腦版網站」時畫面寬約 980px，等比放大回手機可讀大小
  const coarse = matchMedia('(pointer:coarse)').matches;
  const fit = () => (coarse ? Math.min(3, Math.max(1, innerWidth / screen.width)) : 1);
  R.innerHTML = `<style>
  :host{all:initial}*{box-sizing:border-box}[hidden]{display:none!important}
  .open{position:fixed;left:16px;bottom:76px;z-index:2147483000;border:0;border-radius:26px;padding:13px 22px;background:#1d3f75;color:#fff;font:700 16px "Microsoft JhengHei","Noto Sans TC",sans-serif;cursor:pointer;box-shadow:0 3px 12px rgba(0,0,0,.3)}
  .app{position:fixed;inset:0;z-index:2147483600;background:#eef1f4;color:#1c2733;font:15px/1.5 "Microsoft JhengHei","Noto Sans TC",system-ui,sans-serif;display:flex;flex-direction:column}
  nav{display:flex;background:#1d3f75;flex:none}nav button{flex:1;border:0;background:none;color:#c9d6ea;font:inherit;padding:13px 4px;cursor:pointer;white-space:nowrap;border-bottom:3px solid transparent}nav button.on{color:#fff;font-weight:700;border-color:#ffb338}nav .x{flex:0 0 52px}
  main{flex:1;overflow:auto;padding:12px;-webkit-overflow-scrolling:touch}.in{max-width:1500px;margin:0 auto}
  input,select,textarea,.b{font:inherit;color:inherit;border:1px solid #b9c5d1;border-radius:8px;background:#fff;min-height:42px;padding:0 11px}input:not([type=checkbox]),select{min-width:0}textarea{width:100%;height:130px;padding:10px}
  .b{display:inline-flex;align-items:center;justify-content:center;cursor:pointer;text-decoration:none;white-space:nowrap}.pri{background:#1d3f75;color:#fff;border-color:#1d3f75}.b:disabled{opacity:.5}
  :focus-visible{outline:2px solid #e08a00;outline-offset:1px}
  .r{display:flex;gap:8px;margin-bottom:9px;flex-wrap:wrap;align-items:center}.r .g{flex:1}.r .n{flex:1 1 92px;max-width:160px}
  label{display:inline-flex;gap:6px;align-items:center;min-height:36px;margin-right:8px;white-space:nowrap}input[type=checkbox]{width:19px;height:19px;min-height:0}
  .chip{display:inline-flex;background:#fff;border:1px solid #b9c5d1;border-radius:20px;overflow:hidden}.chip button{border:0;background:none;font:inherit;color:inherit;padding:7px 4px 7px 14px;cursor:pointer}.chip button+button{padding:7px 12px 7px 6px;color:#6b7680}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,310px),1fr));gap:11px}
  .card{background:#fff;border-radius:10px;overflow:hidden;display:flex;flex-direction:column;border:1px solid #d5dde6}
  .top{display:flex;gap:11px;padding:11px;color:inherit;text-decoration:none}.top img,.top i{width:118px;height:89px;object-fit:cover;border-radius:7px;background:#dde3e9;flex:none}.top>div{min-width:0}
  .t{font-weight:600;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.p{font-size:21px;font-weight:700;color:#b3201f}.s{color:#52616f;font-size:14px}.down{color:#1f7a44;font-size:14px;font-weight:700}.up{color:#8a5a00;font-size:14px}
  .v{padding:0 11px 8px;font-size:14px;flex:1}.v b{color:#fff;border-radius:5px;padding:2px 8px;margin-right:6px}.act{display:flex;border-top:1px solid #e6ebf0}.act>*{flex:1;border:0;background:none;font:inherit;color:#1d3f75;padding:11px 4px;cursor:pointer;text-align:center;text-decoration:none}.act>*+*{border-left:1px solid #e6ebf0}.act .on{background:#fff3d9;font-weight:700}
  .tw{overflow-x:auto;background:#fff;border-radius:10px}table{border-collapse:collapse}th,td{padding:9px 11px;border-bottom:1px solid #e6ebf0;text-align:left;vertical-align:top;min-width:172px;font-weight:400}th{position:sticky;left:0;min-width:76px;background:#f3f6f9;color:#52616f}td.best{background:#e7f5ec;font-weight:700}td img{width:150px;height:112px;object-fit:cover;border-radius:7px;display:block}
  .box{background:#fff;border-radius:10px;padding:13px 15px;margin-bottom:11px}.box h3{margin:0 0 7px;font-size:16px}.box p{margin:0 0 9px}li{margin-bottom:6px}ul{margin:0;padding-left:21px}.msg{padding:5px 2px 9px;color:#52616f}
  .bg{display:grid;grid-template-columns:repeat(auto-fill,minmax(98px,1fr));gap:8px}.bg button,.mg button{font:inherit;color:inherit;background:#f3f6f9;border:1px solid #d5dde6;border-radius:9px;cursor:pointer;min-height:58px;padding:6px}.bg b{display:block}.bg span{font-size:12px;color:#52616f}.mg{display:grid;grid-template-columns:repeat(auto-fill,minmax(106px,1fr));gap:8px;margin:4px 0 12px}.mg button{min-height:46px}.hs{display:flex;gap:7px;overflow-x:auto;margin:0 -12px 8px;padding:0 12px;scrollbar-width:none}.hs::-webkit-scrollbar{display:none}.hs .b{flex:none;min-height:38px;border-radius:19px}.b.on{background:#dfe9f7;border-color:#1d3f75;font-weight:700}
  table.d th,table.d td{min-width:84px}summary{cursor:pointer}
  </style><button class="open">選車</button><div class="app" hidden><nav></nav><main><div class="in"></div></main></div>`;
  const el = s => R.querySelector(s), app = el('.app'), view = el('.in');

  function card(c) {
    const d = change(c), dd = days(c.post), img = safeImg(c.img), [t, col] = LV[c.lv || 0];
    return `<div class="card"><a class="top" target="_blank" rel="noopener" href="${esc(safeUrl(c.url))}">${img ? `<img loading="lazy" alt="" referrerpolicy="no-referrer-when-downgrade" src="${esc(img)}">` : '<i></i>'}<div><div class="t">${esc(name(c))}</div>
      <span class="p">${esc(c.p)} 萬</span> ${d ? `<span class="${d < 0 ? 'down' : 'up'}">${d < 0 ? '降' : '漲'} ${Math.abs(d)} 萬</span>` : ''}
      <div class="s">${esc(c.y)} 年・${esc(kmT(c.km))}・${esc(c.loc)}</div><div class="s">${esc(c.src)}${c.strict ? ' 嚴選' : ''}${dd != null ? `・刊登 ${dd} 天` : ''}</div></div></a>
      <div class="v"><b style="background:${c.med || c.lv ? col : '#6b7680'}">${c.med || c.lv ? t : '無行情'}</b>${esc(mkt(c))}${c.flags?.length ? `<div class="s">${esc(c.flags.join('；'))}</div>` : ''}</div>
      <div class="act"><button data-fav="${esc(c.id)}" class="${A.fav[c.id] ? 'on' : ''}">${A.fav[c.id] ? '★ 已收藏' : '☆ 收藏'}</button><button data-ai="${esc(c.id)}">Claude 分析</button></div></div>`;
  }
  function picker() {
    const b = A.pick && brand(A.pick);
    const w = A.watch.length ? `<div class="s">追蹤中</div><div class="r">${A.watch.map((x, i) => `<span class="chip"><button data-w="${i}">${esc(x)}</button><button data-wx="${i}" aria-label="移除 ${esc(x)}">✕</button></span>`).join('')}</div>` : '';
    if (!b) return `<div class="box">${w}<div class="s">選品牌</div><div class="bg">${CAT.map(x => `<button data-bk="${esc(x.k)}"><b>${esc(x.n)}</b><span>${esc(x.k)}</span></button>`).join('')}</div></div>`;
    const g = { ...b.g, ...(learned[b.k]?.length ? { 其他: learned[b.k] } : {}) };
    return `<div class="box"><div class="r"><button class="b" data-a="unbrand">‹ 品牌</button><b class="g">${esc(b.n)} ${esc(b.k)}</b><button class="b pri" data-go="${esc(b.k)}">全部車款</button></div>${Object.entries(g).map(([t, l]) => `<div class="s">${esc(t)}</div><div class="mg">${l.map(m => `<button data-go="${esc(b.k + ' ' + m)}">${esc(m)}</button>`).join('')}</div>`).join('')}</div>`;
  }
  function chips() {
    const box = R.getElementById('chips'), q = A.q;
    if (!box) return;
    if (!A.cars.length) { box.innerHTML = ''; return; }
    const cnt = f => A.cars.reduce((o, c) => { const k = f(c); if (k) o[k] = (o[k] || 0) + 1; return o; }, {});
    const pk = pickOf(clean(q.key)), bar = h => `<div class="hs">${h}</div>`;
    const ms = pk?.m === '' ? cnt(c => c.model && modelOf(brand(pk.b), c.model)) : {}, ys = cnt(c => c.y), zs = cnt(c => zone(c.loc));
    box.innerHTML = (Object.keys(ms).length ? bar(Object.entries(ms).sort((a, b) => b[1] - a[1]).map(([m, n]) => `<button class="b" data-go="${esc(pk.b + ' ' + m)}">${esc(m)} ${n}</button>`).join('')) : '')
      + bar(PR.map(([t, x, y], i) => `<button class="b ${String(q.p1 ?? '') === String(x) && String(q.p ?? '') === String(y) ? 'on' : ''}" data-pr="${i}">${t}</button>`).join(''))
      + bar(`<button class="b ${A.yx ? '' : 'on'}" data-yx="0">全部年份</button>` + Object.keys(ys).sort().reverse().map(y => `<button class="b ${A.yx === +y ? 'on' : ''}" data-yx="${y}">${y}（${ys[y]}）</button>`).join(''))
      + bar(`<button class="b ${A.loc ? '' : 'on'}" data-lo="">全台</button>` + Object.keys(ZONE).filter(z => zs[z]).map(z => `<button class="b ${A.loc === z ? 'on' : ''}" data-lo="${z}">${z}（${zs[z]}）</button>`).join(''));
  }
  function results() {
    if (A.open) return;
    const keep = [...R.querySelectorAll('.hs')].map(x => x.scrollLeft);
    chips();
    R.querySelectorAll('.hs').forEach((x, i) => { x.scrollLeft = keep[i] || 0; });
    const l = shown(), red = A.cars.filter(c => c.lv === 2).length;
    const box = R.getElementById('res');
    if (box) box.innerHTML = `<div class="msg" id="msg">${A.cars.length ? `符合 ${l.length}／${A.cars.length} 台，高風險 ${red} 台${A.q.hideRed && red ? '（已隱藏）' : ''}。` : ''}${esc(A.msg)}</div>${depTable()}
      <div class="grid">${l.slice(0, A.limit).map(card).join('')}</div>${l.length > A.limit ? '<div class="r" style="margin-top:12px"><button class="b g" data-a="more">再顯示 60 台</button></div>' : ''}`;
  }
  const status = () => { const m = R.getElementById('msg'); if (m) m.textContent = A.msg; };
  const VIEW = {
    find() {
      const q = A.q, key = clean(q.key), pk = key ? pickOf(key) : null;
      if (A.open == null) A.open = !A.cars.length && !A.busy;
      view.innerHTML = `<div class="r"><button class="b ${A.open ? 'on' : 'pri'}" data-a="brands">${A.open ? '收起' : '選車款'}</button><input class="g" data-q="key" enterkeyhint="search" placeholder="或打字，例 Nissan Kicks" value="${esc(q.key)}"><button class="b pri" data-a="go" ${A.busy ? 'disabled' : ''}>找</button></div>
        ${A.open ? picker() : `${pk ? `<div class="r"><button class="b" data-bk="${esc(pk.b)}">${esc(brand(pk.b).n)} ${esc(pk.b)}</button>${pk.m ? `<b>›　${esc(pk.m)}</b>` : ''}${A.watch.includes(key) ? '' : '<button class="b" data-a="watch">＋追蹤</button>'}</div>` : key && !A.watch.includes(key) ? '<div class="r"><button class="b" data-a="watch">＋追蹤這款</button></div>' : ''}<div id="chips"></div>
        <div class="r"><select class="g" data-q="sort" aria-label="排序">${Object.entries(SORT).map(([k, v]) => `<option value="${k}" ${q.sort === k ? 'selected' : ''}>${v[0]}</option>`).join('')}</select><button class="b" data-a="filt">篩選 ${A.filt ? '▲' : '▼'}</button></div>
        ${A.filt ? `<div class="box"><div class="r"><input class="n" type="number" inputmode="numeric" data-q="y" placeholder="最舊 年份" value="${esc(q.y)}"><input class="n" type="number" inputmode="decimal" data-q="km" placeholder="最多 萬km" value="${esc(q.km)}"><input class="n" type="number" inputmode="decimal" data-q="np" placeholder="新車價 萬" value="${esc(q.np || '')}"></div>
        <div class="r"><label><input type="checkbox" data-q="hideRed" ${q.hideRed ? 'checked' : ''}>隱藏高風險</label><label><input type="checkbox" data-q="strict" ${q.strict ? 'checked' : ''}>只看 8891 嚴選</label><label><input type="checkbox" data-q="jw" ${q.jw ? 'checked' : ''}>含杰運（重找才生效）</label></div>${key ? '<button class="b" data-a="newcar">該買新車還是中古？</button>' : ''}</div>` : ''}`}<div id="res"></div>`;
      results();
    },
    fav() {
      const l = Object.values(A.fav);
      if (!l.length) { view.innerHTML = '<div class="box">還沒有收藏。到「找車」按 ☆ 收藏，這裡會並排比較。</div>'; return; }
      const py = c => (c.km == null ? null : Math.round(c.km / Math.max(1, YEAR - c.y)));
      const best = (f, sg = 1) => { const v = l.map(f).filter(x => x != null); return v.length > 1 ? sg * Math.min(...v.map(x => x * sg)) : NaN; };
      const row = (h, f, txt, sg) => { const b = f && best(f, sg); return `<tr><th>${h}</th>${l.map(c => `<td class="${f && f(c) === b ? 'best' : ''}">${txt(c)}</td>`).join('')}</tr>`; };
      view.innerHTML = `<div class="r"><button class="b pri" data-a="cmp">丟 Claude 幫我選（前 5 台）</button><span class="s">綠底＝該項最好</span></div><div class="tw"><table>
        ${row('', 0, c => `${safeImg(c.img) ? `<img alt="" src="${esc(c.img)}">` : ''}<a target="_blank" rel="noopener" href="${esc(safeUrl(c.url))}">${esc(name(c).slice(0, 40))}</a>`)}
        ${row('價格', c => c.p, c => `<span class="p">${esc(c.p)} 萬</span>${change(c) ? `<div class="s">首次看到後 ${change(c) > 0 ? '+' : ''}${change(c)} 萬</div>` : ''}`)}
        ${row('判定', 0, c => LV[c.lv || 0][0])}${row('行情', c => c.diff, c => esc(mkt(c)))}
        ${row('年份', c => c.y, c => esc(c.y), -1)}${row('里程', c => c.km, c => esc(kmT(c.km)))}${row('年均里程', 0, c => (py(c) == null ? '—' : py(c).toLocaleString()))}
        ${row('來源', 0, c => esc(`${c.src}${c.strict ? ' 嚴選' : ''} ${c.loc}`))}${row('警示', 0, c => esc((c.flags || []).join('；')) || '無')}${row('收藏時間', 0, c => esc(c.added || ''))}
        ${row('', 0, c => `<button class="b" data-fav="${esc(c.id)}">移除</button>`)}</table></div>`;
    },
    tips() {
      const sec = (h, a) => `<div class="box"><h3>${h}</h3><ul>${a.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>`;
      view.innerHTML = '<div class="r"><button class="b pri" data-a="ask">複製電話問題</button></div>' + sec('1. 先打電話問', ASK) + sec('2. 遇到這些就走', WALK) + sec('3. 現場看車', LOOK) + sec('4. 付錢簽約前', SIGN);
    },
    sync() {
      view.innerHTML = `<div class="box"><h3>帶到另一台裝置</h3><p>資料存在各裝置裡。按「複製」，用 LINE Keep 傳到另一台，貼在下面按「合併」。</p><div class="r"><button class="b pri" data-a="exp">複製收藏與追蹤</button></div><textarea id="imp" placeholder="貼上另一台複製的內容"></textarea><div class="r" style="margin-top:9px"><button class="b" data-a="imp">合併</button><span id="impmsg" class="s"></span></div></div>
        <div class="box"><h3>判定怎麼來</h3><ul><li>行情＝這次搜到的同款同年開價，取中間 50%，不是成交價，沒校正里程和配備。</li><li>低於中位 30% 或多個警訊疊加＝高風險。綠色只代表網頁沒紅旗。</li><li>降價從你這台裝置第一次看到那天算起。</li></ul></div>`;
    },
  };
  function draw() {
    if (app.hidden) return;
    const n = Object.keys(A.fav).length;
    el('nav').innerHTML = [['find', '找車'], ['fav', '比較' + (n ? ` ${n}` : '')], ['tips', '避雷'], ['sync', '同步']].map(([k, t]) => `<button data-t="${k}" class="${A.tab === k ? 'on' : ''}">${t}</button>`).join('') + '<button class="x" data-a="close" aria-label="關閉">✕</button>';
    VIEW[A.tab]();
  }
  function toggle(on) {
    app.hidden = !on; el('.open').hidden = on;
    document.documentElement.classList.toggle('c8-on', on);
    document.documentElement.style.overflow = on ? 'hidden' : '';
    app.style.zoom = fit(); el('.open').style.zoom = fit();
    const u = location.pathname + location.search;
    if (on && location.hash !== '#car') history.replaceState(history.state, '', u + '#car');
    if (!on && location.hash === '#car') history.replaceState(history.state, '', u);
    draw();
  }
  addEventListener('resize', () => { app.style.zoom = fit(); el('.open').style.zoom = fit(); });
  el('.open').onclick = () => toggle(true);
  R.addEventListener('input', e => {
    const k = e.target.dataset?.q;
    if (!k) return;
    A.q[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    save('cp_q', A.q);
    if (k === 'np') A.q.npKey = clean(A.q.key);
    if (k !== 'key' && k !== 'jw') results();
  });
  R.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.dataset?.q === 'key') { e.target.blur(); go(clean(A.q.key)); } e.stopPropagation(); });
  R.addEventListener('click', async e => {
    const b = e.target.closest('button');
    if (!b) return;
    const d = b.dataset;
    if (d.t) { A.tab = d.t; draw(); el('main').scrollTop = 0; return; }
    if (d.w) return go(A.watch[+d.w]);
    if (d.go) return go(d.go);
    if (d.bk) { A.pick = d.bk; A.open = true; draw(); el('main').scrollTop = 0; return; }
    if (d.pr) { const [, x, y] = PR[+d.pr]; A.q.p1 = x; A.q.p = y; save('cp_q', A.q); return results(); }
    if (d.yx != null) { A.yx = +d.yx; return results(); }
    if (d.lo != null) { A.loc = d.lo; return results(); }
    if (d.wx) { A.watch.splice(+d.wx, 1); save('cp_watch', A.watch); return draw(); }
    if (d.fav) {
      if (A.fav[d.fav]) delete A.fav[d.fav];
      else { const c = A.cars.find(x => x.id === d.fav); if (c) A.fav[d.fav] = { ...c, added: today() }; }
      save('cp_fav', A.fav);
      if (A.tab === 'find') { const on = !!A.fav[d.fav]; b.className = on ? 'on' : ''; b.textContent = on ? '★ 已收藏' : '☆ 收藏'; const n = Object.keys(A.fav).length; R.querySelector('nav [data-t=fav]').textContent = '比較' + (n ? ` ${n}` : ''); return; }
      return draw();
    }
    if (d.ai) { const c = A.cars.find(x => x.id === d.ai) || A.fav[d.ai]; if (c) claude(ONE(c)); return; }
    const key = clean(A.q.key);
    switch (d.a) {
      case 'close': return toggle(false);
      case 'go': return go(key);
      case 'brands': A.open = !A.open; A.pick = ''; return draw();
      case 'unbrand': A.pick = ''; return draw();
      case 'filt': A.filt = !A.filt; return draw();
      case 'more': A.limit += 60; return results();
      case 'watch': if (key) A.watch.push(key); save('cp_watch', A.watch); return draw();
      case 'newcar': return claude(`我在考慮 ${key}，請上網查台灣目前資料後回答，繁中、直接給數字、附來源：\n1. 新車目前各等級售價、實際成交折扣、有沒有快改款\n2. 1 年／3 年／5 年中古行情和折舊率\n3. 同預算下新車和中古持有 5 年總成本比較（折舊、稅金、保養、保固外維修）\n4. 這款通病與召回\n5. 結論：買新車、買幾年中古，還是換別款（列 2 款）`);
      case 'cmp': return claude(['從下面幾台中古車幫我選一台。先上網查目前行情，繁中、直接給結論和數字，附來源。', '', ...Object.values(A.fav).slice(0, 5).map((c, i) => `${i + 1}. ${line(c)}`), '', '請回答：排名與理由、每台合理價與出價上限、可疑的地方、好不好修和 2 年維修費、最先打電話問哪台、問什麼。'].join('\n'));
      case 'ask': case 'exp': {
        const txt = d.a === 'ask' ? ASK.map((x, i) => `${i + 1}. ${x}`).join('\n') : JSON.stringify({ app: 'carpicker', watch: A.watch, fav: A.fav });
        try { await navigator.clipboard.writeText(txt); b.textContent = '已複製'; } catch { if (d.a === 'exp') { R.getElementById('imp').value = txt; R.getElementById('impmsg').textContent = '無法自動複製，請全選上面文字手動複製'; } else b.textContent = '複製失敗'; }
        return;
      }
      case 'imp': {
        const out = R.getElementById('impmsg');
        try {
          const j = JSON.parse(R.getElementById('imp').value);
          if (j.app !== 'carpicker' || typeof j.fav !== 'object' || !Array.isArray(j.watch)) throw 0;
          let n = 0;
          for (const [id, c] of Object.entries(j.fav)) {
            const num = x => (typeof x === 'number' && isFinite(x) ? x : undefined);
            if (A.fav[id] || !/^(jw)?\d+$/.test(id) || !num(c.p) || !num(c.y)) continue;
            A.fav[id] = { ...c, id, p: c.p, y: c.y, km: num(c.km), lv: [0, 1, 2].includes(c.lv) ? c.lv : 0, ...([c.med, c.lo, c.hi, c.n, c.diff].every(x => num(x) != null) ? {} : { med: undefined }), model: String(c.model ?? ''), trim: String(c.trim ?? ''), flags: (Array.isArray(c.flags) ? c.flags : []).map(String) };
            n++;
          }
          A.watch = [...new Set([...A.watch, ...j.watch.map(String)])].slice(0, 20);
          save('cp_fav', A.fav); save('cp_watch', A.watch);
          draw(); R.getElementById('impmsg').textContent = `已合併，新增 ${n} 台收藏`;
        } catch { out.textContent = '內容不對，請貼完整的複製內容'; }
      }
    }
  });
  if (location.hash === '#car') toggle(true);
  else { el('.open').style.zoom = fit(); }
})();
