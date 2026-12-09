import sqlite3
import sys
from datetime import date, timedelta
from pathlib import Path

import pandas as pd
from dagster import asset, Output, define_asset_job, ScheduleDefinition

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT / "dashboard") not in sys.path:
    sys.path.insert(0, str(ROOT / "dashboard"))

from services import fetch, VARIABLES  # noqa: E402

DATA_DIR = ROOT / "data"
DATA_DIR.mkdir(exist_ok=True)
DB_PATH = DATA_DIR / "meteo.db"


def _write_table(frame: pd.DataFrame, table: str):
    with sqlite3.connect(DB_PATH) as conn:
        frame.to_sql(table, conn, if_exists="replace", index=False)


def _validate_forecast(frame: pd.DataFrame):
    if frame.empty:
        raise ValueError("Forecast vide")
    if frame["date"].duplicated().any():
        raise ValueError("Dates dupliquées (forecast)")
    for col in ["temperature_2m_min", "temperature_2m_mean", "temperature_2m_max"]:
        if col in frame.columns:
            pass
    if {"temperature_2m_min", "temperature_2m_mean", "temperature_2m_max"}.issubset(frame.columns):
        bad = frame[
            (frame["temperature_2m_min"] > frame["temperature_2m_mean"])
            | (frame["temperature_2m_mean"] > frame["temperature_2m_max"])
        ]
        if not bad.empty:
            raise ValueError("Incohérence min <= moyenne <= max (forecast)")


def _validate_archive(frame: pd.DataFrame):
    if frame.empty:
        raise ValueError("Archive vide")
    if frame["date"].duplicated().any():
        raise ValueError("Dates dupliquées (archive)")
    if {"temperature_2m_min", "temperature_2m_mean", "temperature_2m_max"}.issubset(frame.columns):
        bad = frame[
            (frame["temperature_2m_min"] > frame["temperature_2m_mean"])
            | (frame["temperature_2m_mean"] > frame["temperature_2m_max"])
        ]
        if not bad.empty:
            raise ValueError("Incohérence min <= moyenne <= max (archive)")


# ---------- BRONZE ----------

@asset
def forecast_raw():
    """Bronze : données brutes prévisions Open-Meteo (7 jours)."""
    frame, payload = fetch("forecast", -18.8792, 47.5079)
    raw = frame.copy()
    raw["fetched_at_utc"] = payload.get("fetched_at_utc")
    _write_table(raw, "forecast_raw")
    # Conditions courantes (snapshot séparé, même pipeline)
    current = payload.get("current", {})
    if current:
        cdf = pd.DataFrame([current])
        cdf["fetched_at_utc"] = payload.get("fetched_at_utc")
        cdf["timezone"] = payload.get("timezone")
        _write_table(cdf, "current_conditions")
    out = DATA_DIR / "forecast_raw.parquet"
    raw.to_parquet(out, index=False)
    return Output(
        value=raw,
        metadata={"rows": len(raw), "table": "forecast_raw", "path": str(out)},
    )


@asset
def archive_raw():
    """Bronze : données brutes ERA5 sur 6 années complètes."""
    end = date.today() - timedelta(days=6)
    start = date(end.year - 6, 1, 1)
    frame, payload = fetch("archive", -18.8792, 47.5079, start, end)
    raw = frame.copy()
    raw["fetched_at_utc"] = payload.get("fetched_at_utc")
    _write_table(raw, "archive_raw")
    out = DATA_DIR / "archive_raw.parquet"
    raw.to_parquet(out, index=False)
    return Output(
        value=raw,
        metadata={"rows": len(raw), "table": "archive_raw", "start": str(start), "end": str(end)},
    )


# ---------- SILVER ----------

@asset
def forecast_snapshot(forecast_raw):
    """Silver : prévisions nettoyées et validées."""
    frame = forecast_raw.drop(columns=["fetched_at_utc"], errors="ignore").copy()
    _validate_forecast(frame)
    frame["date"] = pd.to_datetime(frame["date"])
    frame = frame.sort_values("date").drop_duplicates("date").reset_index(drop=True)
    _write_table(frame, "forecast_silver")
    out = DATA_DIR / "forecast_snapshot.parquet"
    frame.to_parquet(out, index=False)
    return Output(
        value=frame,
        metadata={"rows": len(frame), "table": "forecast_silver", "path": str(out)},
    )


@asset
def archive_snapshot(archive_raw):
    """Silver : archives ERA5 nettoyées et validées."""
    frame = archive_raw.drop(columns=["fetched_at_utc"], errors="ignore").copy()
    _validate_archive(frame)
    frame["date"] = pd.to_datetime(frame["date"])
    frame = frame.sort_values("date").drop_duplicates("date").reset_index(drop=True)
    _write_table(frame, "archive_silver")
    out = DATA_DIR / "archive_snapshot.parquet"
    frame.to_parquet(out, index=False)
    return Output(
        value=frame,
        metadata={"rows": len(frame), "table": "archive_silver", "path": str(out)},
    )


# ---------- JOBS / SCHEDULES ----------

forecast_job = define_asset_job("forecast_job", selection=["forecast_raw", "forecast_snapshot"])
archive_job = define_asset_job("archive_job", selection=["archive_raw", "archive_snapshot"])

forecast_schedule = ScheduleDefinition(job=forecast_job, cron_schedule="0 */6 * * *", name="forecast_every_6h")
archive_schedule = ScheduleDefinition(job=archive_job, cron_schedule="0 2 * * 1", name="archive_weekly")
