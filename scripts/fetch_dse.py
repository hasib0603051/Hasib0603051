"""Fetch DSE day-end prices into data/ for the scanner app.

Runs in GitHub Actions after the market closes. Stdlib only.
- data/history/YYYY.csv : every instrument, every day (unadjusted, as DSE publishes)
- data/scan.json        : last ~320 trading days, compact, for the phone app
- data/category.json    : category A trading codes (if DSE serves the list)
- data/status.json      : when it ran and what worked
"""
import csv, datetime as dt, html, json, os, re, sys, time, urllib.request

BASES = ["https://old.dsebd.org"]  
ROOT = os.path.join(os.path.dirname(__file__), "..", "data")
HIST = os.path.join(ROOT, "history")
COLS = ["date", "code", "ltp", "high", "low", "open", "close", "ycp", "trade", "value_mn", "volume"]
UA = {"User-Agent": "Mozilla/5.0 (compatible; dse-scanner/1.0; personal use)"}
SCAN_DAYS = 260
log = []


def say(*a):
    msg = " ".join(str(x) for x in a)
    print(msg, flush=True)
    log.append(msg)


def get(path):
    last = None
    for base in BASES:
        url = base + path
        for attempt in range(2):
            try:
                req = urllib.request.Request(url, headers=UA)
                with urllib.request.urlopen(req, timeout=90) as r:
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
        a = t.find("Category - A")  # the page header has a ticker of every company; the A table starts here
        if a < 0:
            say("category marker not found:", path)
            continue
        b = t.find("ltp-group", a)
        t = t[a: b if b > 0 else len(t)]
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
        s.setdefault(code, []).append([di[d], fmt(op), fmt(hi), fmt(lo), fmt(cl), fmt(vol), fmt(val), fmt(ycp)])
    for v in s.values():
        v.sort()
    out = {"updated": dt.datetime.utcnow().isoformat(timespec="minutes") + "Z", "dates": dates, "s": s,
           "catA": cat or [], "cols": "dateIndex,open,high,low,close,volume,value_mn,ycp"}
    with open(os.path.join(ROOT, "scan.json"), "w") as fh:
        json.dump(out, fh, separators=(",", ":"))


T0 = time.time()
INCOMPLETE = []
BUDGET = int(os.environ.get("TIME_BUDGET", "2700"))  # seconds; save what we have and stop after this


def fetch_span(data, cur, stop, ok, fail):
    streak = 0
    while cur <= stop:
        if time.time() - T0 > BUDGET:
            say("time budget used up at", cur, "- the next run continues")
            INCOMPLETE.append(cur)
            break
        if streak >= 3:
            say("3 failures in a row, stopping this span at", cur)
            INCOMPLETE.append(cur)
            break
        end = min(cur + dt.timedelta(days=30), stop)
        try:
            rows = fetch_range(cur.isoformat(), end.isoformat())
            for r in rows:
                data[(r[0], r[1])] = r
            say(cur, "to", end, ":", len(rows), "rows")
            ok += 1
            streak = 0
        except Exception as e:  # noqa: BLE001
            say(cur, "to", end, "FAILED:", e)
            fail += 1
            streak += 1
        cur = end + dt.timedelta(days=1)
        time.sleep(1.5)
    return ok, fail


def main():
    os.makedirs(ROOT, exist_ok=True)
    data = load_history()
    today = dt.date.today()
    if data:
        start = dt.date.fromisoformat(max(d for d, _ in data)) - dt.timedelta(days=3)
    else:
        start = today - dt.timedelta(days=int(os.environ.get("HISTORY_DAYS", "1830")))
    ranges = []
    want_from = today - dt.timedelta(days=int(os.environ.get("HISTORY_DAYS", "1830")))  # about 5 years
    mark = os.path.join(ROOT, "backfill_done.txt")
    if data and not os.path.exists(mark):
        first = dt.date.fromisoformat(min(d for d, _ in data))
        if first > want_from + dt.timedelta(days=7):
            ranges.append((want_from, first - dt.timedelta(days=1)))
            say("backfilling older history from", want_from, "to", first)
    ranges.append((start, today))
    say("have", len(data), "rows; fetching from", start)
    ok = fail = 0
    # newest first, so the daily scan stays current even if older history runs out of time
    for cur, stop in reversed(ranges):
        ok, fail = fetch_span(data, cur, stop, ok, fail)
    if data and not os.path.exists(mark) and not INCOMPLETE:
        with open(mark, "w") as fh:
            fh.write(f"Older history requested back to {want_from} on {today}. Delete this file to try again.\n")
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
