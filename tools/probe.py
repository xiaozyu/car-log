import urllib.request,re,json
H={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36','Accept-Language':'zh-TW'}
def g(u):
    r=urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=30);return r.read().decode('utf8','ignore')
for u in ['https://newcar.u-car.com.tw/toyota/corolla%20cross/7183/spec','https://newcar.u-car.com.tw/toyota/corolla%20cross/7183/equip']:
    s=g(u);print('==',u)
    print('TRIMS',re.findall(r'<th[^>]*>(.*?)</th>',s,re.S)[:12])
    for m in re.finditer(r'<td class="list"[^>]*>(.*?)</td>(.*?)</tr>',s,re.S):
        cells=re.findall(r'<td[^>]*>(.*?)</td>',m.group(2),re.S)
        print('ROW',re.sub('<[^>]+>','',m.group(1)).strip(),'|',[re.sub(r'<[^>]+>|\s+',' ',c).strip()[:25] for c in cells][:3])
for u in ['https://www.euroncap.com/en/ratings-rewards/latest-safety-ratings/','https://www.euroncap.com/en/results/toyota/corolla-cross/','https://www.aseancap.org/','https://www.tncap.org.tw/','https://www.vscc.org.tw/']:
    try:
        s=g(u);print('==',u,len(s));print(re.sub(r'\s+',' ',re.sub('<[^>]+>',' ',s))[:600])
        print('API',sorted(set(re.findall(r'["\'](/[^"\']*(?:api|json|Rating)[^"\']*)["\']',s)))[:15])
    except Exception as e: print('ERR',u,e)
