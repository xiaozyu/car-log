"""抓台鐵公開時刻表（免金鑰），整理成 tra.json 給生活台用。"""
import json, re, time, urllib.request, datetime, collections

BASE = 'https://ods.railway.gov.tw'
LIST = BASE + '/tra-ods-web/ods/download/dataResource/railway_schedule/JSON/list'
DAYS = 45
# 車種代碼 -> [票價等級, 名稱]
CLS = {'1101': [1, '太魯閣'], '1107': [2, '普悠瑪'], '110G': [11, '自強 3000'], '110H': [11, '自強 3000'], '110K': [11, '自強 3000'], '1132': [10, '區間快']}
odd = collections.Counter()


def get(u):
    for n in range(4):
        try:
            return urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'car-log-life (github.com/xiaozyu/car-log)'}), timeout=90).read().decode('utf-8-sig')
        except Exception as e:
            print('重試', u[-40:], e); time.sleep(5 * (n + 1))
    raise SystemExit('抓不到 ' + u)


def kind(c):
    odd[c] += 1
    return CLS.get(c) or ([3, '自強'] if c.startswith('110') else [4, '莒光'] if c.startswith('111') else [6, '區間'] if c.startswith('113') else [7, '普快'])


def train(t, names):
    p, stops = 0, []
    for x in sorted(t['TimeInfos'], key=lambda x: int(x['Order'])):
        r = []
        for s in (x.get('ARRTime') or x['DEPTime'], x.get('DEPTime') or x['ARRTime']):
            m = int(s[:2]) * 60 + int(s[3:5])
            while m < p: m += 1440
            p = m; r.append(m)
        stops.append([x['Station'], *r])
    c, n = kind(t['CarClass'])
    return [t['Train'], str(c), n, '往' + names.get(stops[-1][0], ''), 1 if t.get('Bike') == 'Y' else 0, stops]


names = {k: v[0] for k, v in json.load(open('life/rail/base.json'))['s'].items()}
files = {d: u for u, d in re.findall(r'href="([^"]+)"[^>]*>\s*(\d{8})\.json', get(LIST))}
today = (datetime.datetime.utcnow() + datetime.timedelta(hours=8)).date()
ix, lines, days = {}, [], {}
for n in range(DAYS):
    d = today + datetime.timedelta(days=n)
    u = files.get(d.strftime('%Y%m%d'))
    if not u: continue
    j = json.loads(get(BASE + u))['TrainInfos']
    if len(j) < 500: raise SystemExit(f'{d} 只有 {len(j)} 班，資料不對')
    l = []
    for t in j:
        if len(t['TimeInfos']) < 2: continue
        s = json.dumps(train(t, names), ensure_ascii=False, separators=(',', ':'))
        if s not in ix: ix[s] = len(lines); lines.append(s)
        l.append(ix[s])
    days[d.isoformat()] = l
    time.sleep(.5)
if len(days) < 7: raise SystemExit(f'只抓到 {len(days)} 天')
order = sorted(range(len(lines)), key=lambda i: (json.loads(lines[i])[0].zfill(5), lines[i]))
pos = {o: n for n, o in enumerate(order)}
ds = ',\n'.join(json.dumps(d) + ':' + json.dumps(sorted(pos[i] for i in l), separators=(',', ':')) for d, l in days.items())
open('tra.json', 'w').write('{"t":[\n' + ',\n'.join(lines[i] for i in order) + '\n],\n"d":{\n' + ds + '\n}}\n')
print(len(lines), '種班次', len(days), '天', '車種', dict(odd), '可帶單車', sum(json.loads(x)[4] for x in lines))
print('不在站表', {s[0] for x in lines for s in json.loads(x)[5]} - set(names))
