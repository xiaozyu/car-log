"""生活台股票追蹤：抓 life/stock/watch.json 列的股票，寫 life/stock/quotes.json，到價就推 ntfy。
即時價：證交所 MIS（上市、上櫃都查）；抓不到改用 Yahoo。日線：Yahoo，每天補一次。
環境變數：NTFY_TOPIC 有設才推播；FORCE=1 不管開盤時間抓一次；LOOP=1 一路跑到收盤（GitHub 排程不準，所以一天只要叫醒一次）；COMMIT=1 有變就 commit+push。"""
import json, os, time, subprocess, datetime, urllib.request, urllib.parse, http.cookiejar

W, Q = 'life/stock/watch.json', 'life/stock/quotes.json'
TZ = datetime.timezone(datetime.timedelta(hours=8))
UA = {'User-Agent': 'Mozilla/5.0 (car-log-life; github.com/xiaozyu/car-log)', 'Accept-Language': 'zh-TW'}
jar = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))


def get(u, ref=None, tries=3):
    for n in range(tries):
        try:
            h = dict(UA, **({'Referer': ref} if ref else {}))
            return json.loads(jar.open(urllib.request.Request(u, headers=h), timeout=30).read().decode('utf-8-sig'))
        except Exception as e:
            print('重試', u[:70], e); time.sleep(3 * (n + 1))
    return None


def num(s):
    try:
        v = float(str(s).split('_')[0]); return v if v > 0 else None
    except Exception:
        return None



def tick(force=False):
    now = datetime.datetime.now(TZ)
    today, ymd = now.strftime('%Y%m%d'), now.strftime('%Y-%m-%d')
    watch = json.load(open(W, encoding='utf-8'))['list']
    try:
        old = json.load(open(Q, encoding='utf-8'))
    except Exception:
        old = {}
    before = json.dumps({k: old.get(k) for k in ('q', 'side', 'fired', 'alerts', 'idx', 'news')}, sort_keys=True)
    idx, news = old.get('idx', {}), old.get('news', {})
    q, side, fired, alerts = old.get('q', {}), old.get('side', {}), old.get('fired', {}), old.get('alerts', [])
    codes = [str(w['code']) for w in watch]
    if not codes: print('watch.json 沒有股票'); return False
    open_hr = now.weekday() < 5 and (9, 0) <= (now.hour, now.minute) <= (13, 45)
    new_code = any(c not in q for c in codes)
    # GitHub 排程常晚好幾小時才跑：收盤後如果今天的收盤價還沒抓，就補抓一次；隔天開盤前補前一個交易日
    last_td = now if now.weekday() < 5 and (now.hour, now.minute) >= (13, 31) else None
    if last_td is None:
        last_td = now - datetime.timedelta(days=1)
        while last_td.weekday() >= 5: last_td -= datetime.timedelta(days=1)
    ltd = last_td.strftime('%Y%m%d')
    close_due = any((q.get(c) or {}).get('d', '') < ltd for c in codes) and (old.get('closeTry') or '') < now.strftime('%Y%m%d%H')
    if close_due: old['closeTry'] = now.strftime('%Y%m%d%H'); print('補抓收盤', ltd)
    if not (open_hr or new_code or force or close_due):
        print('沒開盤，不抓'); return False

    # ---- 即時價 ----
    mis = {}
    try:  # 先拿 cookie，MIS 有時沒 cookie 會回空
        jar.open(urllib.request.Request('https://mis.twse.com.tw/stock/index.jsp', headers=UA), timeout=20).read()
    except Exception as e:
        print('MIS 首頁', e)
    for i in range(0, len(codes), 40):
        ch = '|'.join(f'{e}_{c}.tw' for c in codes[i:i + 40] for e in ('tse', 'otc'))
        j = get('https://mis.twse.com.tw/stock/api/getStockInfo.jsp?' + urllib.parse.urlencode({'ex_ch': ch, 'json': 1, 'delay': 0, '_': int(time.time() * 1000)}), 'https://mis.twse.com.tw/stock/index.jsp')
        for x in (j or {}).get('msgArray', []):
            if x.get('c') and (num(x.get('y')) or num(x.get('z'))): mis[x['c']] = x


    def yahoo(c, rng='5d'):
        for sfx in ('.TW', '.TWO'):
            j = get(f'https://query1.finance.yahoo.com/v8/finance/chart/{c}{sfx}?interval=1d&range={rng}', tries=2)
            r = ((j or {}).get('chart') or {}).get('result')
            if r and r[0].get('timestamp'): return r[0], sfx
        return None, None


    for c in codes:
        o = q.setdefault(c, {})
        x = mis.get(c)
        if x:
            p = num(x.get('z')) or num(x.get('pz')) or (o.get('p') if o.get('d') == x.get('d') else None) or num(x.get('b')) or num(x.get('a')) or num(x.get('y'))
            o.update(n=x.get('n', c), ex=x.get('ex', ''), p=p, y=num(x.get('y')), o=num(x.get('o')), h=num(x.get('h')), l=num(x.get('l')),
                     v=int(num(x.get('v')) or 0), d=x.get('d', today), t=x.get('t', ''), up=num(x.get('u')), dn=num(x.get('w')), src='mis')
        # 日線一天補一次（也拿來當 MIS 失敗的備援）
        if o.get('histAt') != ymd or not x:
            r, sfx = yahoo(c, '6mo')
            if r:
                cl = r['indicators']['quote'][0]['close']
                days = [datetime.datetime.fromtimestamp(t, TZ).strftime('%Y-%m-%d') for t in r['timestamp']]
                o['hist'] = [[d, round(v, 2)] for d, v in zip(days, cl) if v][-120:]
                o['histAt'] = ymd; o.setdefault('ex', 'tse' if sfx == '.TW' else 'otc')
                if not x:
                    m = r['meta']; p = m.get('regularMarketPrice')
                    if p:
                        o.update(n=o.get('n', c), p=round(p, 2), y=m.get('chartPreviousClose') if len(o['hist']) < 2 else o['hist'][-2][1] if o['hist'][-1][0] == ymd else o['hist'][-1][1],
                                 d=today if days[-1] == ymd else days[-1].replace('-', ''), t=datetime.datetime.fromtimestamp(m.get('regularMarketTime', time.time()), TZ).strftime('%H:%M:%S'), src='yahoo')
        if not o.get('p'): print('抓不到', c)

    # ---- 大盤：加權指數、櫃買指數（MIS 即時＋Yahoo 日線）----
    j = get('https://mis.twse.com.tw/stock/api/getStockInfo.jsp?' + urllib.parse.urlencode({'ex_ch': 'tse_t00.tw|otc_o00.tw', 'json': 1, 'delay': 0, '_': int(time.time() * 1000)}), 'https://mis.twse.com.tw/stock/index.jsp')
    for x in (j or {}).get('msgArray', []):
        k = {'t00': 'TWSE', 'o00': 'OTC'}.get(x.get('c'))
        if not k: continue
        o = idx.setdefault(k, {})
        o.update(n=x.get('n', k), p=num(x.get('z')) or num(x.get('y')), y=num(x.get('y')), h=num(x.get('h')), l=num(x.get('l')), v=num(x.get('v')), d=x.get('d', today), t=x.get('t', ''))
    for k, sym in (('TWSE', '%5ETWII'), ('OTC', '%5ETWOII')):
        o = idx.setdefault(k, {})
        if o.get('histAt') == ymd: continue
        jj = get(f'https://query1.finance.yahoo.com/v8/finance/chart/{sym}?interval=1d&range=6mo', tries=2)
        r = ((jj or {}).get('chart') or {}).get('result')
        if r and r[0].get('timestamp'):
            cl = r[0]['indicators']['quote'][0]['close']
            o['hist'] = [[datetime.datetime.fromtimestamp(t, TZ).strftime('%Y-%m-%d'), round(v, 2)] for t, v in zip(r[0]['timestamp'], cl) if v][-120:]
            o['histAt'] = ymd
            if not o.get('p'): o.update(p=o['hist'][-1][1], y=o['hist'][-2][1] if len(o['hist']) > 1 else None, d=o['hist'][-1][0].replace('-', ''))
    # ---- 新聞：大盤＋每檔，一小時最多抓一次（Google 新聞） ----
    if news.get('_at', 0) < time.time() - 3500:
        import xml.etree.ElementTree as ET, html as H, email.utils as EU, re as RE
        def rss(qq):
            try:
                x = ET.fromstring(jar.open(urllib.request.Request('https://news.google.com/rss/search?' + urllib.parse.urlencode({'q': qq + ' when:3d', 'hl': 'zh-TW', 'gl': 'TW', 'ceid': 'TW:zh-Hant'}), headers=UA), timeout=30).read())
            except Exception as e:
                print('新聞', qq, e); return None
            L, seen = [], set()
            for it in x.iter('item'):
                t = H.unescape(it.findtext('title') or ''); sname = it.findtext('source') or ''
                if sname and t.endswith(' - ' + sname): t = t[:-len(sname) - 3]
                if RE.search(r'一覽表|排行榜|買超個股|賣超個股|漲幅排行|跌幅排行|熱門股排行|成交量排行', t): continue
                kk = RE.sub(r'\W', '', t)[:16]
                if kk in seen: continue
                seen.add(kk)
                try: d = EU.parsedate_to_datetime(it.findtext('pubDate')).astimezone(TZ).strftime('%Y-%m-%d %H:%M')
                except Exception: continue
                L.append({'t': t, 's': sname, 'u': it.findtext('link'), 'd': d})
            return sorted(L, key=lambda a: a['d'], reverse=True)[:6]
        m = rss('台股 加權指數 收盤')
        if m is not None: news['mkt'] = m
        for w in watch:
            nm = (w.get('name') or '').replace('*', '')
            r = rss(f'"{nm}" {w["code"]}') if nm else None
            if r is not None: news[str(w['code'])] = r
            time.sleep(1)
        news['_at'] = int(time.time())
    # ---- 提醒 ----
    def push(title, msg, c, up):
        alerts.insert(0, {'id': f'{c}-{int(time.time())}-{len(alerts)}', 'c': c, 't': int(time.time() * 1000), 'title': title, 'm': msg, 'up': up})
        tp = os.environ.get('NTFY_TOPIC', '').strip()
        if not tp: return
        body = json.dumps({'topic': tp, 'title': title, 'message': msg, 'priority': 4, 'tags': ['chart_with_upwards_trend' if up else 'chart_with_downwards_trend'],
                           'click': 'https://xiaozyu.github.io/car-log/life/#stock'}).encode()
        try:
            urllib.request.urlopen(urllib.request.Request('https://ntfy.sh/', body, {'Content-Type': 'application/json'}), timeout=20); print('推播', title)
        except Exception as e:
            print('推播失敗', e)


    for w in watch:
        c = str(w['code']); o = q.get(c) or {}; p, y = o.get('p'), o.get('y')
        if not p or o.get('d') != today: continue
        nm = w.get('name') or o.get('n', c)
        pos = w.get('pos') or {}
        tail = ''
        if pos.get('type') == 'sold' and pos.get('price'):
            tail = f"\n賣在 {pos['price']}，現在{'高' if p >= pos['price'] else '低'} {abs(p / pos['price'] - 1) * 100:.1f}%"
        elif pos.get('type') == 'hold' and pos.get('cost') and pos.get('shares'):
            tail = f"\n成本 {pos['cost'] / pos['shares']:.2f}，帳面 {p * pos['shares'] - pos['cost']:+,.0f}"
        chg = f"（今日 {(p - y) / y * 100:+.2f}%）" if y else ''
        s = side.setdefault(c, {})
        for L in w.get('lv', []):
            k = str(L); now_s = 1 if p >= L else -1
            if k in s and s[k] != now_s:
                push(f"{nm} {'突破' if now_s > 0 else '跌破'} {L}", f"現價 {p}{chg}{tail}", c, now_s > 0)
            s[k] = now_s
        for k in list(s):
            if float(k) not in [float(L) for L in w.get('lv', [])]: del s[k]
        pct = w.get('pct')
        if pct and y:
            r = (p - y) / y * 100; f = fired.setdefault(c, {})
            for dirn, hit in (('up', r >= pct), ('dn', r <= -pct)):
                if hit and f.get(dirn) != today:
                    f[dirn] = today; push(f"{nm} 今日{'大漲' if dirn == 'up' else '大跌'} {r:+.1f}%", f"現價 {p}{tail}", c, dirn == 'up')
        if o.get('up') and p >= o['up'] and fired.setdefault(c, {}).get('lu') != today:
            fired[c]['lu'] = today; push(f'{nm} 漲停 {p}', f'現價 {p}{tail}', c, True)
        if o.get('dn') and p <= o['dn'] and fired.setdefault(c, {}).get('ld') != today:
            fired[c]['ld'] = today; push(f'{nm} 跌停 {p}', f'現價 {p}{tail}', c, False)

    for c in list(q):
        if c not in codes: q.pop(c); side.pop(c, None); fired.pop(c, None)
    out = {'q': q, 'side': side, 'fired': fired, 'alerts': alerts[:60], 'idx': idx, 'news': {k: v for k, v in news.items() if k in codes or k in ('mkt', '_at')}}
    if json.dumps(out, sort_keys=True) != before:
        out['at'] = int(time.time() * 1000)
        json.dump(out, open(Q, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
        print(datetime.datetime.now(TZ).strftime('%H:%M'), '已更新', ', '.join(f"{c} {q[c].get('p')}" for c in codes)); return True
    else:
        print(datetime.datetime.now(TZ).strftime('%H:%M'), '沒變'); return False

def sh(*a):
    return subprocess.run(a, capture_output=True, text=True)


def commit():
    if sh('git', 'diff', '--quiet', '--', Q).returncode == 0: return
    sh('git', 'config', 'user.name', 'stock-bot'); sh('git', 'config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com')
    sh('git', 'add', Q); sh('git', 'commit', '-q', '-m', '股價更新')
    for _ in range(3):
        if sh('git', 'pull', '--rebase', '-q').returncode == 0 and sh('git', 'push', '-q').returncode == 0: return
        sh('git', 'rebase', '--abort'); time.sleep(5)
    print('push 失敗，丟掉這次，下一輪重抓'); sh('git', 'fetch', '-q'); sh('git', 'reset', '-q', '--hard', '@{u}')


if __name__ == '__main__':
    loop, cm = os.environ.get('LOOP'), os.environ.get('COMMIT')
    tick(bool(os.environ.get('FORCE')))
    if cm: commit()
    while loop:
        n = datetime.datetime.now(TZ); m = n.hour * 60 + n.minute
        if n.weekday() >= 5 or m > 13 * 60 + 36: break
        time.sleep(max(60, (9 * 60 - m) * 60) if m < 9 * 60 else 240)
        if cm: sh('git', 'pull', '--rebase', '-q')  # 拿到新的 watch.json
        tick()
        if cm: commit()
    print('結束')
