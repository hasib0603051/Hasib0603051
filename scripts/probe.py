import re, urllib.request
UA={"User-Agent":"Mozilla/5.0"}
b=urllib.request.urlopen(urllib.request.Request("https://old.dsebd.org/latest_share_price_scroll_group.php?group=A",headers=UA),timeout=60).read().decode('utf-8','replace')
for m in re.finditer(r'(?i)(category|group)',b):
    pass
i=b.find('<table');print(len(b));
for kw in ['Category','group=','Group']:
    for m in list(re.finditer(kw,b))[:8]:print('--',kw,m.start(),re.sub(r'\s+',' ',b[max(0,m.start()-200):m.start()+300]))
t=b.find('displayCompany');print('FIRST ROW',re.sub(r'\s+',' ',b[t-1500:t+800]))
print('TABLES',[(m.start(),re.sub(r'\s+',' ',b[m.start():m.start()+200])) for m in re.finditer('<table',b)][:10])
print('H',[re.sub(r'<[^>]+>|\s+',' ',x)[:120] for x in re.findall(r'<h[1-6][^>]*>.*?</h[1-6]>',b,re.S)][:20])
