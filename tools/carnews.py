"""看車新聞：每款車抓 Google 新聞（台灣、近 30 天），寫 life/car/news.json。
車款 = life/index.html 的 CARS（整理好的）＋ life/car/watch.json 的 extra（只追新聞）＋ life/car/market.json（挑車用的市場車款）。"""
import json, re, time, html, datetime, urllib.request, urllib.parse, email.utils, xml.etree.ElementTree as ET

N = 'life/car/news.json'
TZ = datetime.timezone(datetime.timedelta(hours=8))
src = open('life/index.html', encoding='utf-8').read()
body = src[src.index('const CARS=['):]; body = body[:body.index('\n];') if '\n];' in body else body.index('}];') + 3]
cars = [(n, q) for n, q in re.findall(r"""["']?n["']?\s*:\s*["']([^"']+)["']\s*,\s*["']?q["']?\s*:\s*["']([^"']+)["']""", body)]
extra = [tuple(x) for x in json.load(open('life/car/watch.json', encoding='utf-8'))['extra']]
market = [(r[0], r[1]) for r in json.load(open('life/car/market.json', encoding='utf-8'))['cars']]
TAG = [('price', r'降價|漲價|調降|調漲|售價|開價|萬元起|萬起|預售|優惠|現折|零利率|購車金|價格'),
       ('new', r'上市|發表|改款|新年式|年式|接單|登台|導入|預告|送測|首發|開賣'),
       ('recall', r'召回|回廠|瑕疵|檢修|停售|停產'),
       ('test', r'試駕|實測|評測|長測|車主|開箱')]
try:
    old = json.load(open(N, encoding='utf-8'))
except Exception:
    old = {}
OK = old.get('m', {})


def rss(q, days=30):
    u = 'https://news.google.com/rss/search?' + urllib.parse.urlencode({'q': (f'"{q}"' if ' ' not in q or q[0].isascii() else q) + f' when:{days}d', 'hl': 'zh-TW', 'gl': 'TW', 'ceid': 'TW:zh-Hant'})
    for n in range(3):
        try:
            r = urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (car-log-life)'}), timeout=30).read()
            return ET.fromstring(r)
        except Exception as e:
            print('重試', q, e); time.sleep(4 * (n + 1))


def words(t):  # 同一則新聞被不同媒體轉載，用標題前 18 個字去重
    return re.sub(r'\W', '', t)[:18]


m, seen = {}, set()
for name, q in cars + extra + market:
    if q in seen: continue
    seen.add(q)
    x = rss(q)
    if x is None:
        if q in OK: m[q] = OK[q]
        continue
    out, dup = [], set()
    for it in x.iter('item'):
        t = html.unescape(it.findtext('title') or '')
        s = it.findtext('source') or ''
        if s and t.endswith(' - ' + s): t = t[:-len(s) - 3]
        key = re.sub(r'[\s-]', '', (q.split(None, 1)[1] if ' ' in q else q).lower())
        if key not in re.sub(r'[\s-]', '', t.lower()): continue  # 標題沒提到這台車（不含品牌名）就丟掉
        w = words(t)
        if w in dup: continue
        dup.add(w)
        try:
            d = email.utils.parsedate_to_datetime(it.findtext('pubDate')).astimezone(TZ)
        except Exception:
            continue
        out.append({'t': t, 's': s, 'u': it.findtext('link'), 'd': d.strftime('%Y-%m-%d %H:%M'), 'k': [k for k, r in TAG if re.search(r, t)]})
    out.sort(key=lambda a: a['d'], reverse=True)
    m[q] = {'n': name, 'x': out[:8]}
    time.sleep(1.5)
    print(name, len(out))

# ---- 找新車：近 14 天上市／發表／預售新聞裡，品牌有、但車款不在清單的 ----
BR = ['Toyota', 'Lexus', 'Honda', 'Nissan', 'Mazda', 'Mitsubishi', 'Suzuki', 'Subaru', 'Hyundai', 'Kia', 'Ford', 'Volkswagen', 'VW', 'Skoda', 'Škoda',
      'BMW', 'Mercedes-Benz', 'Benz', 'Audi', 'Volvo', 'Porsche', 'Tesla', 'MG', 'Luxgen', 'CMC', 'Foxtron', 'Peugeot', 'Citroen', 'Citroën', 'Jeep',
      'Alfa Romeo', 'Mini', 'MINI', 'Land Rover', 'BYD', 'Xpeng', 'Infiniti', 'Lotus', 'smart', 'Polestar', 'Zeekr', 'Kia']
known = [re.sub(r'[\s-]', '', (q.split(None, 1)[1] if ' ' in q else q).lower()) for _, q in cars + extra + market]
fresh, fk = [], set()
for fq in ['新車 上市 售價 萬', '新車 發表 預售', '國內 導入 新車 開賣', '改款 上市 萬元起']:
    x = rss(fq, 14)
    if x is None: continue
    for it in x.iter('item'):
        t = html.unescape(it.findtext('title') or ''); src_ = it.findtext('source') or ''
        if src_ and t.endswith(' - ' + src_): t = t[:-len(src_) - 3]
        flat = re.sub(r'[\s-]', '', t.lower())
        if any(k and k in flat for k in known): continue
        b = next((b for b in BR if re.search(r'(?<![A-Za-z])' + re.escape(b) + r'(?![A-Za-z])', t)), None)
        if not b: continue
        mm = re.search(re.escape(b) + r'\s*([A-Za-z0-9][A-Za-z0-9\-\. ]{0,18}[A-Za-z0-9])', t)
        if not mm: continue  # 只有品牌、沒有車款名就不算
        mdl = re.sub(r'\s+\d+(\.\d+)?$', '', mm.group(1).strip()).split()[:2]  # 去掉尾巴的價格數字，只留前兩個字
        guess = b + ' ' + ' '.join(mdl)
        if not re.search(r'國內|在台|台灣|登台|上市|售價|萬元|預售|接單|開賣|導入', t): continue
        if re.search(r'日本|美國|歐洲|中國|海外|外媒|日規|美規|童車', t) and not re.search(r'國內|在台|台灣|登台', t): continue
        key = ' '.join(guess.lower().split()[:2])
        if key in fk: continue
        try:
            d = email.utils.parsedate_to_datetime(it.findtext('pubDate')).astimezone(TZ)
        except Exception:
            continue
        if (datetime.datetime.now(TZ) - d).days > 14: continue
        fk.add(key)
        fresh.append({'g': guess, 't': t, 's': src_, 'u': it.findtext('link'), 'd': d.strftime('%Y-%m-%d %H:%M')})
    time.sleep(1.5)
fresh.sort(key=lambda a: a['d'], reverse=True)
print('新車候選', len(fresh), [f['g'] for f in fresh[:10]])

res = {'m': m, 'fresh': fresh[:20]}
if json.dumps(res, sort_keys=True) != json.dumps({'m': OK, 'fresh': old.get('fresh', [])}, sort_keys=True):
    res['at'] = int(time.time() * 1000)
    json.dump(res, open(N, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
    print('已更新', len(m), '款')
else:
    print('沒變')
