"""Extract, audit, and pack the course archive. Requires Python 3.10+."""

import argparse
import csv
import hashlib
import io
import json
import math
from collections import Counter, defaultdict
from datetime import date, timedelta
from pathlib import Path, PurePosixPath
from itertools import combinations
from statistics import mean, median
from xml.etree import ElementTree
from zipfile import ZipFile


ROOT = Path(__file__).resolve().parents[1]
LANES = ("对抗路", "打野", "中路", "发育路", "游走")
INTERVALS = {
    "tianyuan": ("0-12分钟", "12-18分钟", "18分钟+"),
    "susu": ("12分钟之前", "12～18分钟", "18分钟以后"),
}
COMBAT_FIELDS = {
    "有效伤害": ("effectiveDamage", "%"),
    "经济转有效伤害": ("damagePerGold", None),
    "参团率": ("participation", "%"),
    "参与推塔": ("towerAssists", None),
    "参与控龙次数": ("objectiveAssists", None),
    "控制时长": ("controlSeconds", "S"),
}
KEYS = {
    "01": ("英雄编号",), "02": ("榜单日期", "英雄编号"),
    "03": ("当前英雄编号", "关联英雄编号"), "04": ("当前英雄编号", "关联英雄编号"),
    "05": ("当前英雄编号", "关联英雄编号"), "06": ("英雄编号",),
    "07": ("英雄编号", "选人顺位"), "08": ("英雄编号", "禁用顺位"),
    "09": ("英雄编号", "对局时长"), "10": ("英雄编号",),
    "11": ("英雄编号", "对局时长"), "13": ("英雄编号",), "14": ("来源编号",),
}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def write_json(path, value, *, readable=False):
    path.parent.mkdir(parents=True, exist_ok=True)
    body = json.dumps(
        value, ensure_ascii=False, allow_nan=False,
        indent=2 if readable else None, separators=None if readable else (",", ":"),
    )
    path.write_text(body + "\n", encoding="utf-8")


def extract(archive, work):
    work.mkdir(parents=True, exist_ok=True)
    work = work.resolve()
    roots = set()
    inventory = Counter()
    with ZipFile(archive) as bundle:
        for member in bundle.infolist():
            path = PurePosixPath(member.filename)
            if path.is_absolute() or ".." in path.parts or "\\" in member.filename or ":" in member.filename:
                raise ValueError(f"Archive member escapes the data directory: {member.filename}")
            dest = work.joinpath(*path.parts).resolve()
            if not dest.is_relative_to(work) or dest == archive.resolve():
                raise ValueError(f"Invalid extraction path: {member.filename}")
            roots.add(path.parts[0])
            if member.is_dir():
                dest.mkdir(parents=True, exist_ok=True)
                continue
            inventory[str(PurePosixPath(*path.parts[1:-1]))] += 1
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(bundle.read(member))
    if len(roots) != 1:
        raise ValueError("Expected a course archive with a single root directory")
    return work / roots.pop(), dict(inventory)


def read_tables(raw):
    tables = {}
    audit = {}
    catalog = read_json(raw / "数据目录.json")
    sources = read_json(raw / "英雄数据.json")
    for entry in catalog["tables"]:
        filename = entry["file"]
        key = filename[:2]
        with (raw / "数据表" / filename).open(encoding="utf-8-sig", newline="") as source:
            reader = csv.DictReader(source)
            rows = list(reader)
        if reader.fieldnames != entry["columns"] or len(rows) != entry["rows"]:
            raise ValueError(f"Catalog does not match {filename}")
        if len(sources[entry["name"]]) != len(rows):
            raise ValueError(f"Consolidated JSON row count differs for {filename}")
        fields = KEYS.get(key, tuple(reader.fieldnames))
        identities = {tuple(row[field] for field in fields) for row in rows}
        if len(identities) != len(rows):
            raise ValueError(f"Duplicate table key: {filename}")
        for field in entry["rateColumns"]:
            for row in rows:
                rate(row[field])
        tables[key] = rows
        audit[key] = {
            "file": filename, "rows": len(rows), "columns": reader.fieldnames,
            "rateColumns": entry["rateColumns"], "scope": entry["scope"],
            "empty": {field: count for field in reader.fieldnames if
                      (count := sum(row[field] == "" for row in rows))},
        }
    provenance = {row["来源编号"] for row in tables["14"]}
    for key, rows in tables.items():
        if any(row["来源编号"] not in provenance for row in rows):
            raise ValueError(f"Unmapped source in table {key}")
    return tables, audit, catalog["date"]


def rate(value):
    if value == "" or value is None:
        return None
    number = float(value)
    if not 0 <= number <= 1:
        raise ValueError(f"Rate out of range: {value}")
    return number


def read_heroes(tables):
    latest = tables["01"]
    snapshot, = {r["榜单日期"] for r in latest}
    earlier = str(date.fromisoformat(snapshot) - timedelta(days=7))
    history = {
        int(r["英雄编号"]): rate(r["出场率"])
        for r in tables["02"] if r["榜单日期"] == earlier
    }
    directory = {int(r["英雄编号"]): r for r in tables["13"]}
    heroes = []
    for row in latest:
        key, base = int(row["英雄编号"]), int(row["基础英雄编号"])
        lanes = row["分路"].split("/")
        if not set(lanes) <= set(LANES):
            raise ValueError(f"Unexpected lane for {key}: {lanes}")
        pick, ban, win, contest = (rate(row[field]) for field in ("出场率", "禁用率", "胜率", "禁选率"))
        if abs(contest - (pick + ban)) > 0.00011:
            raise ValueError(f"Unexpected contest rate for {key}")
        previous = history.get(key)
        heroes.append({
            "id": key, "baseId": base, "name": row["英雄"],
            "lanes": lanes, "directoryPlacement": directory.get(base, {}).get("分路或定位"),
            "win": win, "pick": pick, "ban": ban, "contest": contest,
            "pickDelta": round(pick - previous, 5) if previous is not None else None,
        })
    if any(hero["baseId"] not in {r["id"] for r in heroes} for hero in heroes):
        raise ValueError("A form is missing its base hero")
    return sorted(heroes, key=lambda r: r["id"]), snapshot, earlier


def read_pairs(rows, hero_ids):
    result = defaultdict(dict)
    for row in rows:
        a, b = int(row["当前英雄编号"]), int(row["关联英雄编号"])
        matches = int(row["场数"])
        if a == b or a not in hero_ids or b not in hero_ids or matches <= 0:
            raise ValueError(f"Invalid pair: {a}, {b}, {matches}")
        win = rate(row["当前英雄胜率"])
        if win is not None:
            result[a][b] = (win, matches)
    return result


def pair_baselines(opponents):
    result = {}
    for hero, pairs in opponents.items():
        games = sum(n for _, n in pairs.values())
        result[hero] = round(math.fsum(win * n for win, n in pairs.values()) / games, 7)
    return result


def read_durations(rows, intervals, ids):
    by_hero = defaultdict(lambda: [None] * len(intervals))
    for row in rows:
        id_ = int(row["英雄编号"])
        if id_ not in ids:
            raise ValueError(f"Unmapped duration hero: {id_}")
        index = intervals.index(row["对局时长"])
        win, share = rate(row["胜率"]), rate(row["对局占比"])
        if share != 0 and win is not None:
            by_hero[id_][index] = {"win": win, "share": share}
    return dict(by_hero)


def read_average_times(rows, ids):
    def seconds(value):
        if not value:
            return None
        number = float(value)
        if not math.isfinite(number) or number < 0:
            raise ValueError(f"Invalid average duration: {value}")
        return number if number > 0 else None

    result = {}
    for row in rows:
        id_ = int(row["英雄编号"])
        if id_ not in ids:
            raise ValueError(f"Unmapped average duration hero: {id_}")
        result[id_] = {
            "won": seconds(row["获胜平均时长（秒）"]),
            "lost": seconds(row["失败平均时长（秒）"]),
        }
    return result


def estimate_control_seconds(samples, target):
    """Use a local robust fit on log seconds. Only source observations enter the fit."""
    near = sorted(samples, key=lambda p: (abs(p[0] - target), p[0]))[:11]
    points = [(rank, math.log(value)) for rank, value in near]
    slopes = [(v - u) / (b - a) for (a, u), (b, v) in combinations(points, 2) if a != b]
    if not slopes:
        return None
    slope = min(0.0, median(slopes))
    predicted = median(y + slope * (target - x) for x, y in points)
    return round(math.exp(predicted), 1)


def control_estimates(heroes, rankings):
    samples = [(rank, heroes[i]["controlSeconds"]) for i, rank in rankings.items()
               if heroes[i].get("controlSeconds", 0) > 0]
    estimates = {}
    for hero_id, rank in rankings.items():
        if "controlSeconds" in heroes[hero_id]:
            continue
        seconds = estimate_control_seconds(samples, rank)
        if seconds is not None:
            estimates[hero_id] = {"rank": rank, "seconds": seconds}
    return estimates


def read_combat(raw, ids, source):
    folder = raw / "原始响应" / "susu_raw"
    heroes, dates, rankings = {}, set(), {}
    for id_ in sorted(ids):
        path = folder / f"{id_}.json"
        if not path.is_file():
            continue
        info = read_json(path).get("data", {}).get("heroInfo", {})
        sections = info.get("performance", [])
        if not sections or not sections[0]:
            continue
        if int(info["id"]) != id_:
            raise ValueError(f"Combat profile does not match hero {id_}")
        values = {}
        for entry in sections[0]:
            field = COMBAT_FIELDS.get(entry["title"])
            value = entry["value"]
            if field is None or type(value) not in (int, float) or not math.isfinite(value):
                continue
            key, unit = field
            if key in values or entry["unit"] != unit or value < 0 or (unit == "%" and value > 100):
                raise ValueError(f"Invalid combat metric {key} for hero {id_}")
            values[key] = round(value / 100, 6) if unit == "%" else value
        if values:
            heroes[id_] = values
            if len(sections) > 2:
                rank = next((row.get("index") for row in sections[2]
                             if row.get("title") == "控制时长"), None)
                if type(rank) is int and rank > 0:
                    rankings[id_] = rank
            dates.add(date.fromisoformat(info["updated_at"]).isoformat())
    if not heroes:
        return None
    snapshot, = dates
    return {"source": source, "date": snapshot, "heroes": heroes,
            "controlEstimates": control_estimates(heroes, rankings)}


def audit_responses(raw):
    stats = {}
    for folder in ("pairs_raw", "side_raw", "period_raw", "susu_raw"):
        shapes = Counter()
        for path in sorted((raw / "原始响应" / folder).glob("*.json")):
            response = read_json(path)
            shapes[" / ".join(response)] += 1
        stats[folder] = dict(shapes)
    stats["side_period_hero_list"] = len(read_json(raw / "原始响应" / "side_period_hero_list_raw.json"))
    with ZipFile(raw / "王者荣耀英雄数据汇总.xlsx") as workbook:
        root = ElementTree.parse(io.BytesIO(workbook.read("xl/workbook.xml")))
        stats["workbookSheets"] = [node.attrib["name"] for node in root.findall(".//{*}sheet")]
    return stats


def prepare(archive, work, output):
    raw, inventory = extract(archive, work)
    tables, table_audit, collected = read_tables(raw)
    heroes, snapshot, earlier = read_heroes(tables)
    ids = {hero["id"] for hero in heroes}
    base = {hero["id"] for hero in heroes if hero["id"] == hero["baseId"]}
    synergy = read_pairs(tables["03"], base)
    opponents = read_pairs(tables["04"], base)
    lane_pairs = read_pairs(tables["05"], base)
    baselines = pair_baselines(opponents)
    durations = {
        "tianyuan": read_durations(tables["09"], INTERVALS["tianyuan"], ids),
        "susu": read_durations(tables["11"], INTERVALS["susu"], ids),
    }
    average_times = read_average_times(tables["10"], ids)
    sides = {int(r["英雄编号"]): {"blue": rate(r["蓝方胜率"]), "red": rate(r["红方胜率"])}
             for r in tables["06"]}
    scope = {
        "tianyuan": {"name": "天元之弈", "scope": tables["09"][0]["分段"],
                    "date": tables["09"][0]["采集日期"], "intervals": INTERVALS["tianyuan"]},
        "susu": {"name": "苏苏的荣耀助手", "scope": tables["11"][0]["分段"],
                 "date": tables["11"][0]["数据更新日"], "intervals": INTERVALS["susu"]},
    }
    combat = read_combat(raw, ids, scope["susu"]["name"])
    history_days = sorted({row["榜单日期"] for row in tables["02"]})
    write_json(output / "meta.json", {
        "schemaVersion": 1, "snapshot": snapshot, "collected": collected,
        "comparisonDate": earlier, "history": {"from": history_days[0], "to": history_days[-1],
                                               "days": len(history_days)},
        "heroes": heroes, "durationSources": scope, "sideDate": tables["06"][0]["统计截止日"],
    })
    write_json(output / "relations.json", {"baselines": baselines, "synergy": synergy, "opponents": opponents})
    profiles = {"durations": durations, "sides": sides, "averageSeconds": average_times}
    if combat:
        profiles["combat"] = combat
    write_json(output / "profiles.json", profiles)
    write_json(work / "audit.json", {
        "archiveSHA256": hashlib.sha256(archive.read_bytes()).hexdigest(),
        "filesByFolder": inventory, "tables": table_audit, "responses": audit_responses(raw),
        "dateRange": [history_days[0], history_days[-1]], "historyDays": len(history_days),
        "latestEntries": len(heroes), "draftHeroes": len(base), "sourceDirectoryRows": len(tables["13"]),
        "primaryLanes": {lane: {"count": len(picks), "meanPick": mean(picks)} for lane in LANES
                         if (picks := [h["pick"] for h in heroes if h["id"] in base and h["lanes"][0] == lane])},
        "pairs": {name: sum(map(len, pairs.values())) for name, pairs in
                  (("synergy", synergy), ("opponents", opponents), ("sameLane", lane_pairs))},
        "durationCoverage": {source: len(values) for source, values in durations.items()},
        "estimatedControlCount": len(combat["controlEstimates"]) if combat else 0,
        "combatCoverage": {key: sum(key in values for values in combat["heroes"].values()) if combat else 0
                           for key, _ in COMBAT_FIELDS.values()},
    }, readable=True)
    print(f"{len(heroes)} snapshot entries, {len(base)} draft heroes, {len(history_days)} publication dates")
    print(f"Frontend data: {output.resolve()} | Audit: {(work / 'audit.json').resolve()}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", required=True, type=Path, help="Original course archive")
    parser.add_argument("--work", type=Path, default=ROOT / "data" / "work")
    parser.add_argument("--output", type=Path, default=ROOT / "public" / "data")
    args = parser.parse_args()
    prepare(args.zip, args.work, args.output)


if __name__ == "__main__":
    main()
