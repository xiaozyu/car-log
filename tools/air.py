"""空汙：從環境部微型感測器（colife STA）抓全台最新 PM2.5，整理成小檔案給生活台用。
輸出 /tmp/air/now.json：{"at": 抓取時間毫秒, "p": [[經度, 緯度, PM2.5, 量測時間(分鐘，相對 at 往前)], ...]}，只留 1 小時內的資料。
網頁直接抓這個資料站要分 11 批、每批常常 20–45 秒，所以改在雲端抓好。"""
import json, time, os, urllib.request, urllib.parse, concurrent.futures as cf, datetime

API = 'https://sta.colife.org.tw/STA_AirQuality_EPAIoT/v1.0/Things'
EXP = "Locations($select=location),Datastreams($filter=name eq 'PM2.5';$select=name;$expand=Observations($orderby=phenomenonTime desc;$top=1;$select=result,phenomenonTime))"


def page(skip):
    q = urllib.parse.urlencode({'$select': '@iot.id', '$expand': EXP, '$count': 'true', '$top': '1000', '$skip': str(skip)}, quote_via=urllib.parse.quote)
    for n in range(3):
        try:
            return json.loads(urllib.request.urlopen(urllib.request.Request(API + '?' + q, headers={'User-Agent': 'car-log-life'}), timeout=120).read())
        except Exception as e:
            print('重試', skip, e); time.sleep(5 * (n + 1))


now = time.time()
first = page(0)
if not first: raise SystemExit('資料站連不上')
tot = first.get('@iot.count') or 0
with cf.ThreadPoolExecutor(6) as ex:
    rest = list(ex.map(page, range(1000, min(tot, 20000), 1000)))
pts, seen, bad = [], set(), sum(1 for r in rest if r is None)
ages = []
for r in [first] + rest:
    for x in (r or {}).get('value', []):
        try: ages.append((now - datetime.datetime.fromisoformat(x['Datastreams'][0]['Observations'][0]['phenomenonTime'].replace('Z', '+00:00')).timestamp()) / 3600)
        except Exception: pass
ages.sort()
if ages: print('最新資料距今（小時）：最小', round(ages[0], 2), '中位', round(ages[len(ages) // 2], 1), '1h 內', sum(a < 1 for a in ages), '6h 內', sum(a < 6 for a in ages), '筆數', len(ages))
print('樣本', json.dumps((first.get('value') or [{}])[0], ensure_ascii=False)[:600])
for r in [first] + rest:
    for x in (r or {}).get('value', []):
        try:
            o = x['Datastreams'][0]['Observations'][0]; c = x['Locations'][0]['location']['coordinates']
            t = datetime.datetime.fromisoformat(o['phenomenonTime'].replace('Z', '+00:00')).timestamp(); v = float(o['result'])
        except Exception:
            continue
        if x['@iot.id'] in seen or not (0 <= v < 500) or now - t > 3600: continue
        seen.add(x['@iot.id'])
        pts.append([round(c[0], 4), round(c[1], 4), round(v), round((now - t) / 60)])
print(f'感測器 {tot}，1 小時內有資料 {len(pts)}，失敗批數 {bad}')
if len(pts) < 500: raise SystemExit('有效資料太少，不更新')
os.makedirs('/tmp/air', exist_ok=True)
json.dump({'at': int(now * 1000), 'n': tot, 'bad': bad, 'p': pts}, open('/tmp/air/now.json', 'w'), separators=(',', ':'))
