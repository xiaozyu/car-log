import urllib.request,re,json
H={'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36','Accept-Language':'zh-TW'}
def g(u,h=H):
    r=urllib.request.urlopen(urllib.request.Request(u,headers=h),timeout=30);return r.read().decode('utf8','ignore')
t=g('https://www.tncap.org.tw/SafetyRatings/Detail/04af08db-0a5b-4a40-a694-4523031df2be')
i=t.find('星級評等結果</h');i=t.find('星級評等結果',i+10) if i<0 else i
for k in ['star','完整評等報告','評等年份']:
    for m in list(re.finditer(k,t))[:4]:print('TN',k,re.sub(r'\s+',' ',t[max(0,m.start()-300):m.start()+300]))
t=g('https://www.tncap.org.tw/SafetyRatings/Result')
for m in list(re.finditer(r'/SafetyRatings/Detail/',t))[:2]:print('RES',re.sub(r'\s+',' ',t[max(0,m.start()-800):m.start()+600]))
print('PAGES',re.findall(r'page[^"\']{0,30}',t)[:20])
s=g('https://www.euroncap.com/en/ratings-rewards/latest-safety-ratings/')
for m in list(re.finditer(r'api/search',s))[:3]:print('EN',s[max(0,m.start()-1500):m.start()+800])
