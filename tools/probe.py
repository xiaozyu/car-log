import urllib.request,re,json
H={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36','Accept-Language':'zh-TW'}
def g(u,h=H):
    r=urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=30);return r.read().decode('utf8','ignore')
s=g('https://newcar.u-car.com.tw/toyota/corolla%20cross/7183/equip')
for k in ['AEB自動緊急煞車','ABS防止','氣囊總數','車距維持']:
    i=s.find(k);print('EQ',k,re.sub(r'\s+',' ',s[i:i+700]))
i=s.find('title_block');print('HEAD',re.sub(r'\s+',' ',s[i:i+1500]))
for u in ['https://www.tncap.org.tw/SafetyRatings/Result','https://www.tncap.org.tw/SafetyRatings']:
    try:
        t=g(u);print('==',u,len(t));tt=re.sub(r'\s+',' ',re.sub(r'<script.*?</script>|<style.*?</style>','',t,flags=re.S))
        i=tt.find('評等結果');print(tt[i:i+3000])
        print('DET',re.findall(r'/SafetyRatings/Detail/[0-9a-f-]+',t)[:40])
        print('FORMS',re.findall(r'<form[^>]*>',t)[:5],re.findall(r'(?:url|action)\s*[:=]\s*["\']([^"\']+)',t)[:20])
    except Exception as e: print('ERR',u,e)
t=g('https://www.tncap.org.tw/SafetyRatings/Detail/04af08db-0a5b-4a40-a694-4523031df2be');tt=re.sub(r'\s+',' ',re.sub(r'<script.*?</script>|<style.*?</style>','',t,flags=re.S));i=tt.find('首頁 最新');print('DETAIL',re.sub('<[^>]+>',' ',tt)[:3500])
for u in ['https://www.euroncap.com/api/makes?vehicleTypeCode=CAR','https://www.euroncap.com/api/search?vehicleTypeCode=CAR&make=Toyota','https://www.euroncap.com/api/search?vehicleTypeCode=CAR']:
    try:
        t=g(u,{**H,'Accept':'application/json'});print('==',u,len(t),t[:1500])
    except Exception as e: print('ERR',u,e)
