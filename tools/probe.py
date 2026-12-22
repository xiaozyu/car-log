import urllib.request,re,sys
H={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36','Accept-Language':'zh-TW'}
for u in ['https://newcar.u-car.com.tw/toyota/corolla%20cross/7183/overall','https://newcar.u-car.com.tw/toyota/corolla%20cross/7183/spec','https://newcar.u-car.com.tw/toyota/corolla%20cross/7183/specification']:
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers=H),timeout=30);s=r.read().decode('utf8','ignore')
        print('==',u,r.status,len(s))
        for k in ['spec','規格','車長','迴轉','離地','安全','NCAP','車重']:
            i=s.find(k);print(k,i,re.sub(r'\s+',' ',s[max(0,i-150):i+250]) if i>=0 else '')
        print('LINKS',sorted(set(re.findall(r'href="(/[^"]*7183[^"]*)"',s)))[:40])
    except Exception as e: print('ERR',u,e)
