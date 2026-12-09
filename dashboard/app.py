from datetime import date, timedelta
from pathlib import Path
import json
import sqlite3

import pandas as pd
import streamlit as st
import plotly.express as px
import plotly.graph_objects as go

from services.data_access import read_table, list_tables, DB_PATH
from analytics.climate import descriptive_stats, monthly_aggregate, annual_aggregate, hottest_periods, wettest_periods
from utils.export import to_excel_bytes, to_pdf_bytes

st.set_page_config(page_title="METEO ANALYTICS — Weather Monitoring System", layout="wide", page_icon="🌤")

st.markdown('''<style>
  .main .block-container { padding-top: 1.0rem; }
  [data-testid="stSidebar"] { background: linear-gradient(180deg,#0b1220 0%,#0f1b33 100%); }
  .kpi-card { background: radial-gradient(circle at top right, rgba(56,189,248,.18), transparent 60%), #111a2e;
              border: 1px solid rgba(56,189,248,.25); border-radius: 14px; padding: 16px 18px;
              box-shadow: 0 0 24px rgba(56,189,248,.08); margin-bottom: 8px; }
  .kpi-label { color: #94a3b8; font-size: .78rem; text-transform: uppercase; letter-spacing: .08em; }
  .kpi-value { color: #e2e8f0; font-size: 1.7rem; font-weight: 700; }
  .hero { background: linear-gradient(135deg, rgba(56,189,248,.15), rgba(167,139,250,.12));
          border: 1px solid rgba(148,163,184,.15); border-radius: 18px; padding: 20px 24px; margin-bottom: 14px; }
  .hero h1 { margin: 0; font-size: 1.6rem; }
  .hero p { margin: 4px 0 0; color: #94a3b8; }
  .glass { background: rgba(17,26,46,.6); backdrop-filter: blur(8px); border: 1px solid rgba(148,163,184,.15);
           border-radius: 14px; padding: 14px; }
</style>''', unsafe_allow_html=True)

st.markdown('''<div class="hero"><h1>🌤 METEO ANALYTICS — WEATHER MONITORING SYSTEM</h1>
<p>Surveillance, analyse et visualisation météorologique — données validées produites par Dagster (SQLite). Aucune donnée inventée.</p></div>''', unsafe_allow_html=True)


def kpi(label, value, unit=""):
    st.markdown(f'<div class="kpi-card"><div class="kpi-label">{label}</div><div class="kpi-value">{value} {unit}</div></div>', unsafe_allow_html=True)


MENU = ["Dashboard", "Conditions météorologiques", "Prévisions météo", "Analyse historique",
        "Température", "Précipitations", "Humidité", "Vent", "Analyse climatique",
        "Cartographie", "Alertes météorologiques", "Rapports et exportations", "Paramètres"]

page = st.sidebar.radio("Navigation", MENU)

# ---------- helpers ----------
forecast = read_table("forecast_silver")
archive = read_table("archive_silver")
current_df = read_table("current_conditions")

# ---------- Dashboard ----------
if page == "Dashboard":
    st.subheader("Tableau de bord principal")
    col1, col2, col3 = st.columns([2, 1, 1])
    with col1:
        st.text_input("Rechercher une localité", placeholder="Antananarivo…")
    with col2:
        st.write("Date/heure :", pd.Timestamp.now().strftime("%Y-%m-%d %H:%M"))
    with col3:
        st.write("Source : Dagster / Open-Meteo (ERA5)")
        if st.button("Actualiser les données"):
            st.cache_data.clear()

    if not current_df.empty:
        c = current_df.iloc[-1]
        st.markdown("#### Conditions actuelles")
        cols = st.columns(4)
        items = [("temperature_2m", "Température", "°C"), ("apparent_temperature", "Ressentie", "°C"),
                 ("relative_humidity_2m", "Humidité", "%"), ("wind_speed_10m", "Vent", "km/h")]
        for col, (key, lab, unit) in zip(cols, items):
            val = c.get(key, "Indisponible")
            col.metric(lab, f"{val} {unit}" if val != "Indisponible" else "Indisponible")
        st.caption(f"Validité : {c.get('time')} — {c.get('timezone')} ; récupération UTC : {c.get('fetched_at_utc')}")

    st.markdown("#### Cartes KPI")
    if not forecast.empty:
        k1, k2, k3 = st.columns(3)
        with k1:
            kpi("Température moyenne", round(forecast["temperature_2m_mean"].mean(), 2), "°C")
            kpi("Température minimale", round(forecast["temperature_2m_min"].min(), 2), "°C")
        with k2:
            kpi("Température maximale", round(forecast["temperature_2m_max"].max(), 2), "°C")
            kpi("Précipitations totales", round(forecast["precipitation_sum"].sum(), 2), "mm")
        with k3:
            if "relative_humidity_2m" not in forecast.columns:
                kpi("Humidité moyenne", "N/A", "")
            else:
                kpi("Humidité moyenne", round(forecast["relative_humidity_2m"].mean(), 2), "%")
            if "wind_speed_10m" not in forecast.columns:
                kpi("Vent moyen", "N/A", "")
            else:
                kpi("Vent moyen", round(forecast["wind_speed_10m"].mean(), 2), "km/h")

    st.markdown("#### Aperçu")
    if not forecast.empty:
        fig = px.line(forecast, x="date", y=["temperature_2m_mean", "temperature_2m_max", "temperature_2m_min"],
                      labels={"value": "Température (°C)"})
        st.plotly_chart(fig, use_container_width=True)
        fig2 = px.bar(forecast, x="date", y="precipitation_sum", labels={"precipitation_sum": "Précipitations (mm)"})
        st.plotly_chart(fig2, use_container_width=True)

    st.markdown("#### Carte")
    if not current_df.empty:
        c = current_df.iloc[-1]
        lat = -18.8792
        lon = 47.5079
        mapdf = pd.DataFrame({"lat": [lat], "lon": [lon], "temp": [c.get("temperature_2m")]})
        figm = px.scatter_mapbox(mapdf, lat="lat", lon="lon", hover_name=["Antananarivo"],
                                 size=[10], color="temp", color_continuous_scale="Turbo", zoom=5, height=350)
        figm.update_layout(mapbox_style="carto-darkmatter", margin=dict(l=0, r=0, t=0, b=0))
        st.plotly_chart(figm, use_container_width=True)

# ---------- Conditions météorologiques ----------
elif page == "Conditions météorologiques":
    st.subheader("Conditions météorologiques")
    if current_df.empty:
        st.warning("Aucune donnée courante disponible. Exécuter le pipeline Dagster.")
    else:
        c = current_df.iloc[-1]
        for key, lab, unit in [("temperature_2m", "Température", "°C"), ("apparent_temperature", "Ressentie", "°C"),
                               ("relative_humidity_2m", "Humidité", "%"), ("wind_speed_10m", "Vent", "km/h"),
                               ("precipitation", "Précipitations", "mm")]:
            st.metric(lab, f"{c.get(key)} {unit}")
        st.json(c.to_dict())

# ---------- Prévisions météo ----------
elif page == "Prévisions météo":
    st.subheader("Prévisions météo (7 jours)")
    if forecast.empty:
        st.warning("Aucune prévision disponible.")
    else:
        st.dataframe(forecast, hide_index=True)
        st.plotly_chart(px.line(forecast, x="date", y=["temperature_2m_min", "temperature_2m_mean", "temperature_2m_max"],
                                labels={"value": "Température (°C)"}), use_container_width=True)
        st.plotly_chart(px.bar(forecast, x="date", y="precipitation_sum", labels={"precipitation_sum": "Précipitations (mm)"}),
                        use_container_width=True)
        st.download_button("Exporter CSV", forecast.to_csv(index=False).encode("utf-8-sig"), "previsions.csv", "text/csv")

# ---------- Analyse historique ----------
elif page == "Analyse historique":
    st.subheader("Analyse historique (ERA5)")
    if archive.empty:
        st.warning("Aucune archive disponible. Exécuter le pipeline Dagster.")
    else:
        variable = st.selectbox("Variable", list(archive.columns[1:]))
        st.plotly_chart(px.line(archive, x="date", y=variable), use_container_width=True)
        st.write("Couverture (%)", round(archive[variable].notna().mean() * 100, 2))
        st.markdown("#### Statistiques descriptives")
        st.dataframe(descriptive_stats(archive[variable]), hide_index=True)
        st.markdown("#### Périodes les plus chaudes")
        st.dataframe(hottest_periods(archive), hide_index=True)
        st.markdown("#### Périodes les plus pluvieuses")
        st.dataframe(wettest_periods(archive), hide_index=True)
        st.markdown("#### Agrégation mensuelle")
        ma = monthly_aggregate(archive, variable)
        if not ma.empty:
            st.dataframe(ma, hide_index=True)
            st.plotly_chart(px.bar(ma, x="mois", y="mean", labels={"mean": "Moyenne", "mois": "Mois"}), use_container_width=True)
        st.markdown("#### Agrégation annuelle")
        aa = annual_aggregate(archive, variable)
        if not aa.empty:
            st.dataframe(aa, hide_index=True)

# ---------- Température ----------
elif page == "Température":
    st.subheader("Analyse des températures")
    src = archive if not archive.empty else forecast
    if src.empty:
        st.warning("Pas de données.")
    else:
        fig = px.line(src, x="date", y=["temperature_2m_min", "temperature_2m_mean", "temperature_2m_max"],
                      labels={"value": "Température (°C)"})
        st.plotly_chart(fig, use_container_width=True)
        st.plotly_chart(px.histogram(src, x="temperature_2m_mean", nbins=40, title="Distribution des températures moyennes"),
                        use_container_width=True)

# ---------- Précipitations ----------
elif page == "Précipitations":
    st.subheader("Analyse des précipitations")
    src = archive if not archive.empty else forecast
    if src.empty:
        st.warning("Pas de données.")
    else:
        st.plotly_chart(px.bar(src, x="date", y="precipitation_sum", labels={"precipitation_sum": "Précipitations (mm)"}),
                        use_container_width=True)
        st.write("Cumul total (mm)", round(src["precipitation_sum"].sum(), 2))
        st.write("Jours avec précipitations ≥ 1 mm", int((src["precipitation_sum"].fillna(0) >= 1).sum()))

# ---------- Humidité ----------
elif page == "Humidité":
    st.subheader("Analyse de l'humidité")
    st.info("L'humidité n'est pas présente dans les archives ERA5 actuelles.")
    if not current_df.empty and "relative_humidity_2m" in current_df.columns:
        st.metric("Humidité actuelle", f"{current_df.iloc[-1]['relative_humidity_2m']} %")

# ---------- Vent ----------
elif page == "Vent":
    st.subheader("Analyse du vent")
    st.info("Le vent n'est pas présent dans les archives ERA5 actuelles.")
    if not current_df.empty and "wind_speed_10m" in current_df.columns:
        st.metric("Vitesse du vent actuelle", f"{current_df.iloc[-1]['wind_speed_10m']} km/h")

# ---------- Analyse climatique ----------
elif page == "Analyse climatique":
    st.subheader("Analyse climatique")
    if archive.empty:
        st.warning("Pas d'archives.")
    else:
        a = archive.copy()
        a["date"] = pd.to_datetime(a["date"])
        a["mois"] = a["date"].dt.month
        monthly = a.groupby("mois", as_index=False)["temperature_2m_mean"].mean()
        st.plotly_chart(px.bar(monthly, x="mois", y="temperature_2m_mean",
                               labels={"temperature_2m_mean": "Température moyenne (°C)", "mois": "Mois"}),
                        use_container_width=True)
        yearly = a.groupby(a["date"].dt.year, as_index=False)["temperature_2m_mean"].mean()
        st.plotly_chart(px.line(yearly, x="date", y="temperature_2m_mean", labels={"temperature_2m_mean": "°C", "date": "Année"}),
                        use_container_width=True)

# ---------- Cartographie ----------
elif page == "Cartographie":
    st.subheader("Cartographie interactive")
    lat, lon = -18.8792, 47.5079
    temp = current_df.iloc[-1].get("temperature_2m") if not current_df.empty else None
    mdf = pd.DataFrame({"lat": [lat], "lon": [lon], "temp": [temp]})
    fig = px.scatter_mapbox(mdf, lat="lat", lon="lon", hover_name=["Antananarivo"],
                            color="temp", color_continuous_scale="Turbo", zoom=5, height=450)
    fig.update_layout(mapbox_style="carto-darkmatter", margin=dict(l=0, r=0, t=0, b=0))
    st.plotly_chart(fig, use_container_width=True)

# ---------- Alertes météorologiques ----------
elif page == "Alertes météorologiques":
    st.subheader("Alertes météorologiques (basées sur les données)")
    if forecast.empty:
        st.warning("Pas de données.")
    else:
        f = forecast.copy()
        alerts = []
        if (f["temperature_2m_max"] > 35).any():
            alerts.append("Température maximale > 35 °C détectée.")
        if (f["precipitation_sum"] > 50).any():
            alerts.append("Précipitations > 50 mm détectées.")
        if not alerts:
            st.success("Aucune alerte détectée sur l'horizon disponible.")
        else:
            for a in alerts:
                st.warning(a)

# ---------- Rapports et exportations ----------
elif page == "Rapports et exportations":
    st.subheader("Rapports et exportations")
    src_name = st.selectbox("Source", ["forecast_silver", "archive_silver"])
    df = read_table(src_name)
    if df.empty:
        st.warning("Aucune donnée.")
    else:
        st.dataframe(df.head(50), hide_index=True)
        st.download_button("Exporter CSV", df.to_csv(index=False).encode("utf-8-sig"), f"{src_name}.csv", "text/csv")
        st.download_button("Exporter Excel", to_excel_bytes(df, src_name), f"{src_name}.xlsx",
                           "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        pdf = to_pdf_bytes("Rapport METEO ANALYTICS", [f"Source: {src_name}", f"Lignes: {len(df)}", f"Colonnes: {', '.join(df.columns)}"])
        st.download_button("Exporter PDF", pdf, f"{src_name}.pdf", "application/pdf")
    if DB_PATH.exists():
        st.download_button("Télécharger la base SQLite", DB_PATH.read_bytes(), "meteo.db", "application/octet-stream")

# ---------- Paramètres ----------
elif page == "Paramètres":
    st.subheader("Paramètres")
    st.write("Chemin de la base de données :", str(DB_PATH))
    st.write("Tables disponibles :", list_tables())
    st.caption("Les données sont produites par Dagster. Actualisez via 'dagster dev' puis relancez les assets.")
