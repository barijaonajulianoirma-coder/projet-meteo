import pandas as pd


def descriptive_stats(series: pd.Series) -> pd.DataFrame:
    s = series.dropna()
    if s.empty:
        return pd.DataFrame()
    return pd.DataFrame({
        "statistique": ["count", "mean", "std", "min", "25%", "50%", "75%", "max"],
        "valeur": [s.count(), s.mean(), s.std(), s.min(), s.quantile(0.25), s.median(), s.quantile(0.75), s.max()],
    })


def monthly_aggregate(df: pd.DataFrame, value_col: str) -> pd.DataFrame:
    if df.empty or value_col not in df.columns:
        return pd.DataFrame()
    d = df.copy()
    d["date"] = pd.to_datetime(d["date"])
    d["mois"] = d["date"].dt.month
    return d.groupby("mois", as_index=False)[value_col].agg(["mean", "min", "max", "sum"]).reset_index()


def annual_aggregate(df: pd.DataFrame, value_col: str) -> pd.DataFrame:
    if df.empty or value_col not in df.columns:
        return pd.DataFrame()
    d = df.copy()
    d["date"] = pd.to_datetime(d["date"])
    d["annee"] = d["date"].dt.year
    return d.groupby("annee", as_index=False)[value_col].agg(["mean", "min", "max", "sum"]).reset_index()


def hottest_periods(df: pd.DataFrame, n: int = 5) -> pd.DataFrame:
    if df.empty or "temperature_2m_max" not in df.columns:
        return pd.DataFrame()
    return df.nlargest(n, "temperature_2m_max")[["date", "temperature_2m_max"]]


def wettest_periods(df: pd.DataFrame, n: int = 5) -> pd.DataFrame:
    if df.empty or "precipitation_sum" not in df.columns:
        return pd.DataFrame()
    return df.nlargest(n, "precipitation_sum")[["date", "precipitation_sum"]]
