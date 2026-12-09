import requests
import pandas as pd

VARIABLES = "temperature_2m_mean,temperature_2m_max,temperature_2m_min,precipitation_sum"

def fetch(kind, latitude, longitude, start=None, end=None):
    if not -90 <= latitude <= 90 or not -180 <= longitude <= 180:
        raise ValueError("Coordonnées invalides")
    params = dict(latitude=latitude, longitude=longitude, daily=VARIABLES, timezone="auto")
    if kind == "archive":
        if not start or not end or start > end:
            raise ValueError("Période invalide")
        url = "https://archive-api.open-meteo.com/v1/archive"
        params.update(start_date=str(start), end_date=str(end), models="era5")
    else:
        url = "https://api.open-meteo.com/v1/forecast"
        params.update(forecast_days=7, current="temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,wind_speed_10m")
    response = requests.get(url, params=params, timeout=60)
    response.raise_for_status()
    payload = response.json()
    if payload.get("error"):
        raise ValueError(payload.get("reason", "Erreur API"))
    daily = payload.get("daily", {})
    if not daily.get("time"):
        raise ValueError("Aucune série quotidienne")
    n = len(daily["time"])
    if any(len(daily.get(v, [])) != n for v in VARIABLES.split(",")):
        raise ValueError("Séries désalignées")
    frame = pd.DataFrame(daily).rename(columns={"time": "date"})
    frame["date"] = pd.to_datetime(frame["date"])
    if frame["date"].duplicated().any():
        raise ValueError("Dates dupliquées")
    payload["fetched_at_utc"] = pd.Timestamp.now(tz="UTC").isoformat()
    return frame.sort_values("date"), payload
