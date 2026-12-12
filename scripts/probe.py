"""One-off probe: where does the new DSE site serve its data from?"""
import re, urllib.request
UA={"User-Agent":"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}
def get(u):
    try:
        r=urllib.request.urlopen(urllib.request.Request(u,headers=UA),timeout=60);b=r.read().decode('utf-8','replace');return r.status,b
    except Exception as e: return str(e),''
pages=["https://old.dsebd.org/day_end_archive.php?startDate=2026-12-01&endDate=2026-12-10&inst=All%20Instrument&archive=data",
"https://old.dsebd.org/latest_share_price_scroll_group.php?group=A","https://www.dse.com.bd/","https://www.dse.com.bd/data-archives",
"https://www.dse.com.bd/markets/latest-share-price","https://www.dse.com.bd/company/ACI","https://www.dse.com.bd/circuit-breaker"]
js=set()
for u in pages:
    st,b=get(u);print("==",u,st,len(b));print("   rows:",len(re.findall(r'<tr',b,re.I)),"dates:",len(re.findall(r'\d{4}-\d{2}-\d{2}',b)))
    for m in sorted(set(re.findall(r'["\'](/?(?:api|_next/data|wp-json)[^"\'\s<>]{0,120})',b)))[:40]:print("   api?",m)
    for s in re.findall(r'<script[^>]+src="([^"]+)"',b):js.add(s if s.startswith('http') else 'https://www.dse.com.bd'+s)
    m=re.search(r'__NEXT_DATA__[^>]*>(.{0,600})',b,re.S)
    if m:print("   NEXT_DATA:",m.group(1)[:600])
    if 'old.dsebd' in u and b:print(b[:1500])
print("== scripts",len(js))
hits=set()
for s in sorted(js)[:60]:
    st,b=get(s)
    for m in re.findall(r'["\'`]((?:https?://[a-z0-9.\-]+)?/(?:api|v1|v2|graphql|feed|market|data)[A-Za-z0-9_/\-\.?=&${}]{2,120})["\'`]',b):hits.add(m)
    for m in re.findall(r'https?://[a-z0-9.\-]*(?:dse|dsebd|amar|stock)[a-z0-9.\-]*\.[a-z]{2,}[^"\'`\s]{0,80}',b):hits.add(m)
for h in sorted(hits)[:200]:print("  ",h)
