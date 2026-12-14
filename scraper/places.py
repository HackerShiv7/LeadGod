"""
Overture Maps places lookup for LeadGod (https://overturemaps.org, places theme: CDLA Permissive 2.0).

Runs DuckDB against the public Parquet files on S3 and reads only the parts inside the requested box,
so nothing large is downloaded or stored. Memory is capped. Used through POST /places on the scraper sidecar.
"""
import re
import threading
import time
import urllib.request
import xml.etree.ElementTree as ET

import duckdb

BUCKET = "overturemaps-us-west-2"
_gate = threading.BoundedSemaphore(2)  # two lookups at once on one memory-capped DuckDB; more than that ran the container out of memory
_init = threading.Lock()
_con = None
_release = {"id": None, "at": 0.0}
PATTERN_OK = re.compile(r"^[a-z0-9_|().*+\- ]{1,240}$")


def latest_release() -> str:
    """The newest release folder in the public bucket, looked up at most twice a day."""
    if _release["id"] and time.time() - _release["at"] < 12 * 3600:
        return _release["id"]
    url = f"https://{BUCKET}.s3.amazonaws.com/?prefix=release/&delimiter=/"
    with urllib.request.urlopen(url, timeout=20) as r:
        root = ET.fromstring(r.read())
    ns = {"s": root.tag.split("}")[0].strip("{")}
    ids = sorted(p.text.split("/")[1] for p in root.findall(".//s:CommonPrefixes/s:Prefix", ns) if p.text)
    ids = [i for i in ids if re.match(r"^\d{4}-\d{2}-\d{2}", i)]
    if not ids:
        raise RuntimeError("No Overture release found")
    _release.update(id=ids[-1], at=time.time())
    return ids[-1]


def _connection():
    global _con
    with _init:
        if _con is None:
            c = duckdb.connect(":memory:")
            c.execute("SET memory_limit='170MB'; SET threads=2; SET preserve_insertion_order=false; SET enable_progress_bar=false;")
            c.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
            _con = c
        return _con


def places(bbox, pattern: str, limit: int, min_confidence: float, country: str | None, ordered: bool):
    """bbox = [west, south, east, north]. Pattern is a lowercase regex tested against the category path."""
    if not PATTERN_OK.match(pattern):
        raise ValueError("Bad category pattern")
    w, s, e, n = (float(x) for x in bbox)
    limit = max(1, min(int(limit), 200))
    where = [
        "bbox.xmin >= ?", "bbox.xmax <= ?", "bbox.ymin >= ?", "bbox.ymax <= ?",
        "len(websites) > 0", "confidence >= ?", "names.primary IS NOT NULL",
        "coalesce(operating_status, 'open') = 'open'",
        "regexp_matches(lower(array_to_string(taxonomy.hierarchy, '>')), ?)",
    ]
    args = [w, e, s, n, float(min_confidence), pattern]
    if country:
        if not re.match(r"^[A-Za-z]{2}$", country):
            raise ValueError("Bad country code")
        where.append("upper(addresses[1].country) = ?")
        args.append(country.upper())
    sql = f"""
      SELECT id, names.primary AS name, websites[1] AS website, emails[1] AS email, phones[1] AS phone,
             addresses[1].freeform AS address, addresses[1].locality AS city, addresses[1].region AS region,
             addresses[1].country AS country, (bbox.ymin + bbox.ymax) / 2 AS lat, (bbox.xmin + bbox.xmax) / 2 AS lon,
             taxonomy.primary AS category, confidence
      FROM read_parquet('s3://{BUCKET}/release/{latest_release()}/theme=places/type=place/*')
      WHERE {' AND '.join(where)}
      {'ORDER BY confidence DESC' if ordered else ''}
      LIMIT {limit}"""
    with _gate:
        cur = _connection().cursor()
        try:
            res = cur.execute(sql, args)
            cols = [d[0] for d in res.description]
            rows = [dict(zip(cols, r)) for r in res.fetchall()]
        finally:
            cur.close()
    return {"release": latest_release(), "rows": rows}
