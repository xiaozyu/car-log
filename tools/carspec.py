# 車款規格＋安全評等：U-CAR 規格／配備頁（全部在售車款）、TNCAP（台灣）、Euro NCAP（歐規參考）
import json, re, time, html, urllib.request, urllib.parse, datetime, sys
H = {'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36', 'Accept-Language': 'zh-TW'}
def get(u, h=H, tries=3):
    for i in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(u, headers=h), timeout=40).read().decode('utf8', 'ignore')
        except Exception as e:
            if i == tries - 1: print('ERR', u, e); return ''
            time.sleep(3)
clean = lambda s: re.sub(r'\s+', ' ', html.unescape(re.sub(r'<[^>]+>', ' ', s))).strip()
def table(s):
    trims = [(clean(a), clean(b)) for a, b in re.findall(r'<td class="title_block"[^>]*>\s*<p class="text_type">(.*?)</p>\s*<p class="text_number">(.*?)</p>', s, re.S)]
    rows = {}
    for m in re.finditer(r'<td class="list"[^>]*>(.*?)</td>(.*?)</tr>', s, re.S):
        k = clean(m.group(1)).rstrip('：:')
        cells = []
        for c in re.finditer(r'<td([^>]*)>(.*?)</td>', m.group(2), re.S):
            span = re.search(r'colspan="(\d+)"', c.group(1)); txt = clean(c.group(2))
            st = 's' if '標準配備' in c.group(2) else 'o' if '選' in ''.join(re.findall(r'alt="([^"]*)"', c.group(2))) else ''
            v = (st + '|' + txt) if st else txt
            cells += [v] * (int(span.group(1)) if span else 1)
        rows[k] = cells[:len(trims) or None]
    return trims, rows
SPEC = ['車身型式','乘客數','車長','車寬','車高','軸距','車重','行李容積','迴轉半徑','輪胎尺寸','最小離地高度','離地高度','油箱容量','前輪懸吊','後輪懸吊','動力系統','能源','平均油耗','能源效率等級','排氣量','引擎最大馬力','引擎最大扭力','最大綜效馬力','最大綜效扭力','變速系統','傳動方式','電池總容量','純電池里程','純電行程','DC充電最大功率','加速','極速','產地','製造廠','風阻係數']
EQ = ['氣囊總數','AEB自動緊急煞車','車距維持巡航系統','車道偏移','ESC電子穩定控制系統','預警防護','盲點偵測','盲點偵測系統','倒車攝影系統','停車雷達系統','擡頭顯示器','Keyless感應門鎖','行動裝置無線充電','駕駛座椅電動調整','皮質座椅','自動停車']
cat = json.load(open('life/car/catalog.json'))
out = {'upd': datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8))).strftime('%Y-%m-%d'), 'car': {}, 'tncap': [], 'euro': {}}
try: old = json.load(open('life/car/spec.json'))
except Exception: old = {}
MODE = sys.argv[1] if len(sys.argv) > 1 else 'all'
if MODE != 'all': out = {**old, 'euro': {}}
for r in (cat['cars'] if MODE == 'all' else []):
    b, n, u = r[0], r[1], r[8]
    key = f'{b} {n}'
    s1 = get(u.replace('/overall', '/spec')); time.sleep(.6)
    s2 = get(u.replace('/overall', '/equip')); time.sleep(.6)
    if not s1:
        if key in old.get('car', {}): out['car'][key] = old['car'][key]
        continue
    tr, sp = table(s1); _, eq = table(s2) if s2 else ([], {})
    out['car'][key] = {'t': tr, 's': {k: sp[k] for k in SPEC if k in sp and any(sp[k])}, 'e': {k: eq[k] for k in EQ if k in eq}, 'ek': [k for k in eq][:0]}
    if len(out['car']) == 1: print('EQKEYS', list(eq.keys()))
print('cars', len(out['car']))
# TNCAP
t = get('https://www.tncap.org.tw/SafetyRatings/Result') if MODE == 'all' else ''
if False: t = get('https://www.tncap.org.tw/SafetyRatings/Result')
ids = list(dict.fromkeys(re.findall(r'/SafetyRatings/Detail/([0-9a-f-]{36})', t)))
for i in ids:
    d = get('https://www.tncap.org.tw/SafetyRatings/Detail/' + i); time.sleep(.5)
    if not d: continue
    nm = re.search(r'受評車型</th>\s*<td>(.*?)</td>', d, re.S); yr = re.search(r'評等年份</th>\s*<td>(.*?)</td>', d, re.S)
    st = re.search(r'stars s(\d)', d)
    pc = [clean(x) for x in re.findall(r'<div class="text[^"]*">\s*(\d+%)\s*</div>', d)][:4]
    if not pc:
        tt = clean(d); pc = re.findall(r'(成人保護|兒童保護|弱勢道路使用者保護|安全輔助)\s+(\d+%)', tt)[:4]; pc = [p[1] for p in pc]
    out['tncap'].append({'n': clean(nm.group(1)) if nm else '', 'y': clean(yr.group(1)) if yr else '', 'st': int(st.group(1)) if st else None, 'pc': pc, 'id': i})
print('tncap', out['tncap'][:3])
# Euro NCAP：先搜車款拿 makeCode/modelCode，再查評等
eh = {**H, 'Accept': 'application/json', 'Accept-Language': 'en'}
def ej(u):
    x = get(u, eh, 1)
    try: return json.loads(x) if x else None
    except Exception: return None
probe = MODE == 'probe'
for r in cat['cars'][:3 if probe else 9999]:
    q = f'{r[0]} {r[1]}'
    j = ej('https://www.euroncap.com/api/search?vehicleTypeCode=CAR&q=' + urllib.parse.quote(q)); time.sleep(.3)
    it = [i for i in (j or {}).get('items', []) if i.get('type') == 'model']
    if not it: continue
    fp = it[0]['filterParams']
    if probe:
        for u in [f"https://www.euroncap.com/api/assessments?vehicleTypeCode=CAR&makeCode={fp['makeCode']}&modelCode={fp['modelCode']}",
                  f"https://www.euroncap.com/api/assessments?makeCode={fp['makeCode']}&modelCode={fp['modelCode']}",
                  f"https://www.euroncap.com/api/ratings?vehicleTypeCode=CAR&makeCode={fp['makeCode']}&modelCode={fp['modelCode']}",
                  f"https://www.euroncap.com/en/assessments?makeCode={fp['makeCode']}&modelCode={fp['modelCode']}"]:
            x = get(u, eh, 1); print('PROBE', u, len(x), x[:2500].replace('\n', ' '))
        continue
    a = ej(f"https://www.euroncap.com/api/assessments?vehicleTypeCode=CAR&makeCode={fp['makeCode']}&modelCode={fp['modelCode']}"); time.sleep(.3)
    if a: out['euro'][q] = {'m': it[0].get('value'), 'raw': json.dumps(a)[:3000]}
if probe: sys.exit()
json.dump(out, open('life/car/spec.json', 'w'), ensure_ascii=False, separators=(',', ':'))
