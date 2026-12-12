"""Fetch DSE day-end prices into data/ for the scanner app.

Runs in GitHub Actions after the market closes. Stdlib only.
- data/history/YYYY.csv : every instrument, every day (unadjusted, as DSE publishes)
- data/scan.json        : last ~320 trading days, compact, for the phone app
- data/category.json    : category A trading codes (if DSE serves the list)
- data/status.json      : when it ran and what worked
"""
import csv, datetime as dt, html, json, os, re, sys, time, urllib.request

BASES = ["https://www.dsebd.org", "https://dsebd.org"]
ROOT = os.path.join(os.path.dirname(__file__), "..", "data")
HIST = os.path.join(ROOT, "history")
COLS = ["date", "code", "ltp", "high", "low", "open", "close", "ycp", "trade", "value_mn", "volume"]
UA = {"User-Agent": "Mozilla/5.0 (compatible; dse-scanner/1.0; personal use)"}
SCAN_DAYS = 320
log = []


def say(*a):
    msg = " ".join(str(x) for x in a)
    print(msg, flush=True)
    log.append(msg)


def get(path):
    last = None
    for base in BASES:
        url = base + path
        for attempt in range(3):
            try:
                req = urllib.request.Request(url, headers=UA)
                with urllib.request.urlopen(req, timeout=120) as r:
                    return r.read().decode("utf-8", "replace")
            except Exception as e:  # noqa: BLE001
                last = f"{url}: {e}"
                time.sleep(3 * (attempt + 1))
    raise RuntimeError(last)


def cells(tr):
    out = []
    for c in re.findall(r"<t[dh][^>]*>(.*?)</t[dh]>", tr, re.S | re.I):
        c = re.sub(r"<[^>]+>", " ", c)
        out.append(html.unescape(c).strip())
    return out


def num(s):
    s = s.replace(",", "").strip()
    return float(s) if s not in ("", "-", "--") else None


def parse_archive(text):
    rows = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", text, re.S | re.I):
        c = cells(tr)
        di = next((i for i, x in enumerate(c) if re.fullmatch(r"\d{4}-\d{2}-\d{2}", x)), None)
        if di is None or len(c) < di + 11:
            continue
        vals = [num(x) for x in c[di + 2: di + 11]]
        if any(v is None for v in vals):
            continue
        rows.append([c[di], c[di + 1].strip().upper()] + vals)
    return rows


def load_history():
    data = {}
    if not os.path.isdir(HIST):
        return data
    for f in sorted(os.listdir(HIST)):
        if f.endswith(".csv"):
            with open(os.path.join(HIST, f), newline="") as fh:
                for r in csv.DictReader(fh):
                    data[(r["date"], r["code"])] = [r[k] for k in COLS]
    return data


def save_history(data):
    os.makedirs(HIST, exist_ok=True)
    years = {}
    for (d, code), r in data.items():
        years.setdefault(d[:4], []).append(r)
    for y, rows in years.items():
        rows.sort(key=lambda r: (r[0], r[1]))
        with open(os.path.join(HIST, f"{y}.csv"), "w", newline="") as fh:
            w = csv.writer(fh)
            w.writerow(COLS)
            w.writerows(rows)
    return sorted(years)


def fetch_range(start, end):
    path = f"/day_end_archive.php?startDate={start}&endDate={end}&inst=All%20Instrument&archive=data"
    return parse_archive(get(path))


def fetch_category():
    for path in ["/latest_share_price_scroll_group.php?group=A", "/latest_share_price_scroll_by_group.php?group=A"]:
        try:
            t = get(path)
        except Exception as e:  # noqa: BLE001
            say("category fetch failed", path, e)
            continue
        codes = sorted(set(re.findall(r"displayCompany\.php\?name=([A-Za-z0-9&\-]+)", t)))
        if len(codes) >= 30:
            return [c.upper() for c in codes]
        say("category page had only", len(codes), "codes:", path)
    return None


def fmt(x):
    f = float(x)
    return int(f) if f == int(f) else round(f, 2)


def build_scan(data, cat):
    dates = sorted({d for d, _ in data})[-SCAN_DAYS:]
    keep = set(dates)
    di = {d: i for i, d in enumerate(dates)}
    s = {}
    for (d, code), r in data.items():
        if d not in keep:
            continue
        _, _, ltp, hi, lo, op, cl, ycp, trade, val, vol = r
        s.setdefault(code, []).append([di[d], fmt(op), fmt(hi), fmt(lo), fmt(cl), fmt(vol), fmt(val), fmt(ycp), fmt(ltp)])
    for v in s.values():
        v.sort()
    out = {"updated": dt.datetime.utcnow().isoformat(timespec="minutes") + "Z", "dates": dates, "s": s,
           "catA": cat or [], "cols": "dateIndex,open,high,low,close,volume,value_mn,ycp,ltp"}
    with open(os.path.join(ROOT, "scan.json"), "w") as fh:
        json.dump(out, fh, separators=(",", ":"))


def main():
    os.makedirs(ROOT, exist_ok=True)
    data = load_history()
    today = dt.date.today()
    if data:
        start = dt.date.fromisoformat(max(d for d, _ in data)) - dt.timedelta(days=3)
    else:
        start = today - dt.timedelta(days=int(os.environ.get("BACKFILL_DAYS", "1100")))
    say("have", len(data), "rows; fetching from", start)
    ok = fail = 0
    cur = start
    while cur <= today:
        end = min(cur + dt.timedelta(days=30), today)
        try:
            rows = fetch_range(cur.isoformat(), end.isoformat())
            for r in rows:
                data[(r[0], r[1])] = r
            say(cur, "to", end, ":", len(rows), "rows")
            ok += 1
        except Exception as e:  # noqa: BLE001
            say(cur, "to", end, "FAILED:", e)
            fail += 1
        cur = end + dt.timedelta(days=1)
        time.sleep(1.5)
    cat = fetch_category()
    catfile = os.path.join(ROOT, "category.json")
    if cat:
        with open(catfile, "w") as fh:
            json.dump({"date": today.isoformat(), "A": cat}, fh)
    elif os.path.exists(catfile):
        with open(catfile) as fh:
            cat = json.load(fh).get("A")
        say("using saved category list")
    years = save_history(data) if data else []
    if data:
        build_scan(data, cat)
    with open(os.path.join(ROOT, "status.json"), "w") as fh:
        json.dump({"ran": dt.datetime.utcnow().isoformat(timespec="minutes") + "Z", "rows": len(data),
                   "years": years, "chunks_ok": ok, "chunks_failed": fail, "catA": len(cat or []),
                   "log": log[-60:]}, fh, indent=1)
    if not data:
        sys.exit("No data fetched at all")


if __name__ == "__main__":
    main()
