# 三黨新聞：從 Google 新聞抓各家媒體標題，同一事件放在一起對照（看各家怎麼下標）
import json, re, time, html, datetime, urllib.request, urllib.parse, email.utils, xml.etree.ElementTree as ET
Q = {'dpp': ['民進黨', '賴清德', '行政院'], 'kmt': ['國民黨', '鄭麗文'], 'tpp': ['民眾黨', '黃國昌'], 'ly': ['立法院 三讀', '立法院 預算']}
def rss(q, days=3):
    u = 'https://news.google.com/rss/search?' + urllib.parse.urlencode({'q': f'{q} when:{days}d', 'hl': 'zh-TW', 'gl': 'TW', 'ceid': 'TW:zh-Hant'})
    for i in range(3):
        try:
            return ET.fromstring(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0 (car-log-life)'}), timeout=30).read())
        except Exception as e:
            print('retry', q, e); time.sleep(3)
    return None
def grams(s):
    s = re.sub(r'[^\u4e00-\u9fffA-Za-z0-9]', '', s)
    return {s[i:i+2] for i in range(len(s) - 1)}
out = {'upd': datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y-%m-%d %H:%M'), 'p': {}}
for k, qs in Q.items():
    seen, items = set(), []
    for q in qs:
        x = rss(q)
        if x is None: continue
        for it in x.iter('item'):
            t = html.unescape(it.findtext('title') or '')
            src = (it.find('source').text if it.find('source') is not None else '') or ''
            if src and t.endswith(' - ' + src): t = t[:-len(src) - 3]
            if not t or t in seen: continue
            seen.add(t)
            try: ts = int(email.utils.parsedate_to_datetime(it.findtext('pubDate')).timestamp())
            except Exception: ts = 0
            items.append({'t': t, 's': src.strip(), 'u': it.findtext('link'), 'ts': ts, 'g': grams(t)})
        time.sleep(1)
    items.sort(key=lambda a: -a['ts'])
    # 分群：標題 2 字詞重疊 ≥ 0.28 視為同一事件
    cl = []
    for a in items[:120]:
        for c in cl:
            if len(a['g'] & c['g']) / max(1, min(len(a['g']), len(c['g']))) >= 0.28 and a['s'] not in {b['s'] for b in c['a']}:
                c['a'].append(a); c['g'] |= a['g']; break
        else:
            cl.append({'a': [a], 'g': set(a['g'])})
    cl.sort(key=lambda c: (-len({b['s'] for b in c['a']}), -max(b['ts'] for b in c['a'])))
    out['p'][k] = [[{kk: b[kk] for kk in ('t', 's', 'u', 'ts')} for b in c['a'][:6]] for c in cl[:25]]
    print(k, len(items), 'items', len(cl), 'clusters')
json.dump(out, open('life/hist/pol.json', 'w'), ensure_ascii=False, separators=(',', ':'))
