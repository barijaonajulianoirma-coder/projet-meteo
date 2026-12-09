# METEO ANALYTICS

## Structure

- `dashboard/` : application Streamlit (analytics).
- `dagster_project/` : pipeline Dagster (ETL).
- `data/` : données partagées (SQLite + Parquet).
- `config/` : configuration.

## Lancement

Scripts Windows :
- `run_dagster.bat`
- `run_dashboard.bat`

Dashboard :
```
cd dashboard
python -m streamlit run app.py
```

Dagster :
```
cd dagster_project
pip install -e .
dagster dev
```

Tests :
```
cd dashboard && python -m pytest -q
cd dagster_project && python -m pytest -q
```