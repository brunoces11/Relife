"""Exemplos estáticos do Dashboard, mantidos fora do grafo operacional."""

import json
from pathlib import Path

SOURCE = Path(__file__).with_name("dashboard_demo.json")


def read_dataset():
    people = json.loads(SOURCE.read_text(encoding="utf-8"))
    return {"dataset": "people-v44-latest22", "synthetic": True, "people": people}
