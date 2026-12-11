"""Versioned demonstration data in the application-owned Relate connection."""
import hashlib
import json
from collections import defaultdict
from datetime import datetime
from pathlib import Path

from . import repository

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {
    "conform-v59": "datasets/conform-v59.json",
    "school-match-v1": "datasets/school-match.json",
    "graph-operations-v1": "datasets/graph-operations.json",
}
LABELS = {
    "cases": "Case", "records": "Record", "sites": "Place",
    "signals": "Evidence", "people": "Person", "actions": "Action",
}
RELATIONS = {
    "LAST_SEEN_AT", "RECORDED_AT", "REPORTS", "OBSERVES",
    "TRANSFERRED_TO", "ABOUT", "CONCERNS", "DISCHARGES_FROM",
}
KEY = "conform-v59"
DASHBOARD = "people-v44-latest22"


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def digest(value):
    return hashlib.sha256(canonical(value).encode()).hexdigest()


def transaction(conn, operation):
    conn.autocommit = False
    try:
        result = operation()
        conn.commit()
    except BaseException:
        try:
            conn.rollback()
        except BaseException:
            conn.close()
            raise
        conn.autocommit = True
        raise
    conn.autocommit = True
    return result


def migration(conn):
    def load():
        for key, source in SOURCES.items():
            document = json.loads((ROOT / source).read_text(encoding="utf-8"))
            params = {"key": key, "version": 1, "hash": digest(document), "source": source}
            rows = conn.execute(
                "MATCH (n:RelifeAppDataset {key:$key, version:$version}) RETURN n.sha256 AS hash",
                params,
            ).data()
            if rows:
                if rows != [{"hash": params["hash"]}]:
                    raise RuntimeError(f"Conflicting demonstration dataset: {key}")
                continue
            if key == KEY:
                load_conform(conn, document)
                document = {"statistics": document["statistics"]}
            conn.execute(
                "CREATE (:RelifeAppDataset {key:$key, version:$version, sha256:$hash, "
                "source:$source, payload:$payload})",
                {**params, "payload": canonical(document)},
            )
        dashboard = conn.execute(
            "MATCH (n:DashboardDataset {id:$key}) RETURN n.count AS total", {"key": DASHBOARD},
        ).data()
        examples = dashboard_examples(conn)
        if dashboard or examples:
            if dashboard != [{"total": len(examples)}] or not examples:
                raise RuntimeError("Incomplete persisted Dashboard dataset")
            return
        items = json.loads((ROOT / "backend/dashboard_demo.json").read_text(encoding="utf-8"))
        conn.execute("CREATE (:DashboardDataset {id:$key, count:$total, synthetic:true})",
                     {"key": DASHBOARD, "total": len(items)})
        for item in items:
            conn.execute("CREATE (:DashboardExample {id:$id, position:$position, code:$code, "
                         "age:$age, identified:$identified, image:$image, name:$name, "
                         "reference:$reference, situation:$situation, dataset:$dataset})",
                         {**item, "dataset": DASHBOARD})
    transaction(conn, load)


def load_conform(conn, document):
    labels = {}
    for group, label in LABELS.items():
        rows = []
        for position, item in enumerate(document[group]):
            if item["id"] in labels:
                raise RuntimeError("Duplicate demonstration identifier")
            labels[item["id"]] = label
            rows.append({"id": item["id"], "position": position, "payload": canonical(item)})
        conn.execute(
            f"UNWIND $rows AS row CREATE (:RelifeDemo{label} "
            "{dataset:$key, version:1, id:row.id, position:row.position, payload:row.payload})",
            {"key": KEY, "rows": rows},
        )
    edges = defaultdict(list)
    links = list(document["links"])
    for action in document["actions"]:
        links.append([action["id"], action["personId"], "CONCERNS"])
        if action.get("relatedActionId"):
            links.append([action["id"], action["relatedActionId"], "DISCHARGES_FROM"])
    for position, (source, target, relation) in enumerate(links):
        if relation not in RELATIONS:
            raise RuntimeError("Unknown demonstration relationship")
        edges[labels[source], labels[target], relation].append(
            {"source": source, "target": target, "position": position}
        )
    for (left, right, relation), rows in edges.items():
        conn.execute(
            f"UNWIND $rows AS row MATCH (a:RelifeDemo{left} {{dataset:$key, version:1, id:row.source}}), "
            f"(b:RelifeDemo{right} {{dataset:$key, version:1, id:row.target}}) "
            f"CREATE (a)-[:DEMO_{relation} {{position:row.position}}]->(b)",
            {"key": KEY, "rows": rows},
        )


def dataset(conn, key):
    rows = conn.execute(
        "MATCH (n:RelifeAppDataset {key:$key, version:1}) RETURN n.payload AS payload",
        {"key": key},
    ).data()
    return json.loads(rows[0]["payload"])


def dashboard_examples(conn):
    return conn.execute(
        "MATCH (n:DashboardExample) WHERE n.dataset=$key OR n.dataset IS NULL "
        "RETURN n.id AS id, n.code AS code, n.age AS age, n.identified AS identified, "
        "n.image AS image, n.name AS name, n.reference AS reference, n.situation AS situation, n.position AS position "
        "ORDER BY n.position DESC", {"key": DASHBOARD},
    ).data()


def dashboard(conn):
    return {"dataset": DASHBOARD, "synthetic": True, "people": dashboard_examples(conn)}


def items(conn, group):
    return [json.loads(row["payload"]) for row in conn.execute(
        f"MATCH (n:RelifeDemo{LABELS[group]} {{dataset:$key, version:1}}) "
        "RETURN n.payload AS payload ORDER BY n.position", {"key": KEY},
    ).data()]


def snapshot(conn):
    result = {group: items(conn, group) for group in LABELS}
    labels = ":" + "|".join("RelifeDemo" + item for item in LABELS.values())
    relations = ":" + "|".join("DEMO_" + item for item in sorted(RELATIONS))
    result["links"] = [[row["source"], row["target"], row["type"].removeprefix("DEMO_")]
                       for row in conn.execute(
        f"MATCH (a{labels})-[r{relations}]->(b{labels}) "
        "WHERE a.dataset=$key AND a.version=1 AND b.dataset=$key AND b.version=1 "
        "RETURN a.id AS source, b.id AS target, type(r) AS type ORDER BY r.position",
        {"key": KEY},
    ).data()]
    result["synthetic"] = True
    return result


def rank_stored_case(conn, case_id):
    """Find shared evidence by traversing the persisted demonstration graph."""
    rows = conn.execute(
        "MATCH (c:RelifeDemoCase)-[:DEMO_REPORTS]->(e:RelifeDemoEvidence)"
        "<-[:DEMO_OBSERVES]-(r:RelifeDemoRecord) "
        "WHERE c.id=$case_id AND c.dataset=$dataset AND c.version=1 "
        "AND e.dataset=$dataset AND e.version=1 AND r.dataset=$dataset AND r.version=1 "
        "RETURN DISTINCT r.id AS candidate, r.payload AS record, "
        "e.id AS evidence, e.payload AS signal ORDER BY candidate, evidence",
        {"case_id": case_id, "dataset": KEY},
    ).data()
    records = {}
    observations = defaultdict(list)
    for row in rows:
        candidate = row["candidate"]
        if candidate not in records:
            records[candidate] = json.loads(row["record"])
        signal = json.loads(row["signal"])
        observations[candidate].append({"id": row["evidence"], "label": signal["label"],
                                        "type": signal["type"], "weight": signal["points"]})
    return _rank_observations(records.values(), observations)


def ranks(graph, case_id):
    if not any(item["id"] == case_id for item in graph["cases"]):
        return []
    reported = {b for a, b, relation in graph["links"] if a == case_id and relation == "REPORTS"}
    signals = {item["id"]: item for item in graph["signals"] if item["id"] in reported}
    observations = defaultdict(list)
    for source, target, relation in graph["links"]:
        if relation == "OBSERVES" and target in signals:
            signal = signals[target]
            observations[source].append({"id": target, "label": signal["label"],
                                         "type": signal["type"], "weight": signal["points"]})
    return _rank_observations(graph["records"], observations)


def _rank_observations(records, observations):
    candidates = []
    for item in records:
        evidence = sorted(observations[item["id"]], key=lambda value: value["id"])
        if evidence:
            candidates.append({"id": item["id"], "kind": item["kind"], "evidence": evidence,
                               "score": sum(row["weight"] for row in evidence),
                               "blocked": any(row["weight"] < 0 for row in evidence)})
    return sorted(candidates, key=lambda item: (item["blocked"], -item["score"], item["id"]))


def review_history(conn, owner):
    return [json.loads(row["payload"]) for row in conn.execute(
        "MATCH (n:RelifeDemoReview {dataset:$key, version:1, owner:$owner}) "
        "RETURN n.payload AS payload ORDER BY n.at DESC, n.id", {"key": KEY, "owner": owner},
    ).data()]


def normalize_review(entry, graph):
    keys = {"caseId", "recordId", "decision", "reason", "at"}
    if not isinstance(entry, dict) or set(entry) != keys or any(
        not isinstance(value, str) or not value.strip() or len(value) > 4000 for value in entry.values()
    ):
        return None
    try:
        date = datetime.fromisoformat(entry["at"])
        if date.tzinfo is None:
            return None
    except ValueError:
        return None
    match = next((item for item in ranks(graph, entry["caseId"]) if item["id"] == entry["recordId"]), None)
    if not match:
        return None
    referral = "Referred to forensic team" if match["kind"] == "Forensic" else "Referred to search team"
    if entry["decision"] not in {"Under review", "Dismissed"} and (
        entry["decision"] != referral or match["blocked"]
    ):
        return None
    return entry


def save_reviews(conn, owner, entries, graph):
    def store():
        pending = []
        for index, entry in enumerate(entries):
            if normalize_review(entry, graph) is None:
                pending.append(index)
                continue
            conn.execute(
                "MERGE (n:RelifeDemoReview {dataset:$key, version:1, owner:$owner, id:$id}) "
                "ON CREATE SET n.at=$at, n.payload=$payload",
                {"key": KEY, "owner": owner, "id": digest(entry), "at": entry["at"], "payload": canonical(entry)},
            )
        return {"audit": review_history(conn, owner), "pending": pending}
    return transaction(conn, store)


def statistics(conn, metric_id=None):
    metrics = dataset(conn, KEY)["statistics"]
    people = {item["id"]: {**item, "personId": item["id"]} for item in items(conn, "people")}
    actions = items(conn, "actions")
    if metric_id is None:
        return [{**metric, "value": len(people) if metric["kind"] == "people" else sum(
            action["metricCategory"] == metric["metricCategory"] for action in actions
        )} for metric in metrics]
    metric = next((item for item in metrics if item["id"] == metric_id), None)
    if metric is None:
        raise repository.DomainError("unknown_demo_metric", 404)
    if metric["kind"] == "people":
        return sorted(people.values(), key=lambda item: item["personId"])
    return sorted([
        {**people[action["personId"]], "actionId": action["id"], "actionType": action["type"],
         "summary": action["summary"], "actionSource": action["source"],
         "confirmation": action.get("confirmation"), "relatedActionId": action.get("relatedActionId")}
        for action in actions if action["metricCategory"] == metric["metricCategory"]
    ], key=lambda item: item["personId"])
