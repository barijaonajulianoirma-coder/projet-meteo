import sqlite3
from pathlib import Path

import pandas as pd
import streamlit as st

DB_PATH = Path(__file__).resolve().parents[2] / "data" / "meteo.db"


def table_exists(name: str) -> bool:
    if not DB_PATH.exists():
        return False
    try:
        with sqlite3.connect(DB_PATH) as conn:
            cur = conn.execute(
                "SELECT 1 FROM sqlite_master WHERE type='table' AND name=?", (name,)
            )
            return cur.fetchone() is not None
    except Exception:
        return False


@st.cache_data(ttl=300, show_spinner=False)
def read_table(name: str) -> pd.DataFrame:
    """Lecture sécurisée d'une table SQLite (retourne DataFrame vide en cas d'erreur)."""
    if not table_exists(name):
        return pd.DataFrame()
    try:
        with sqlite3.connect(DB_PATH) as conn:
            return pd.read_sql_query(f"SELECT * FROM {name}", conn)
    except Exception:
        return pd.DataFrame()


def list_tables() -> list:
    if not DB_PATH.exists():
        return []
    try:
        with sqlite3.connect(DB_PATH) as conn:
            return [r[0] for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
            ).fetchall()]
    except Exception:
        return []
