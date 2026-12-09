import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error
from statsmodels.tsa.holtwinters import ExponentialSmoothing


def summary(frame):
    f = frame.set_index("date").asfreq("D")
    rows = []
    for name in f.columns:
        s = f[name]
        rows.append({"variable": name, "jours_attendus": len(s), "jours_valides": int(s.count()),
                     "couverture_pct": float(s.notna().mean()*100), "moyenne": s.mean(),
                     "minimum": s.min(), "maximum": s.max()})
    return pd.DataFrame(rows)


def temporal_models(series, horizon=7, folds=3):
    s = series.asfreq("D")
    if s.isna().any():
        raise ValueError("La série doit être quotidienne et complète. Aucune imputation automatique pour les modèles.")
    if len(s) < 800:
        raise ValueError("Au moins 800 jours complets sont requis pour ce benchmark.")
    results, predictions = [], []
    for fold in range(folds):
        cut = len(s) - horizon * (folds-fold)
        train, test = s.iloc[:cut], s.iloc[cut:cut+horizon]
        x = pd.DataFrame({"y": train})
        for lag in [1, 2, 7, 14, 365]:
            x[f"lag_{lag}"] = train.shift(lag)
        x["sin"] = np.sin(2*np.pi*x.index.dayofyear/365.25)
        x["cos"] = np.cos(2*np.pi*x.index.dayofyear/365.25)
        x = x.dropna()
        model = HistGradientBoostingRegressor(max_iter=100, max_leaf_nodes=15, random_state=42)
        model.fit(x.drop(columns="y"), x.y)
        history = train.tolist()
        ml = []
        for date in test.index:
            row = {f"lag_{lag}": history[-lag] for lag in [1, 2, 7, 14, 365]}
            row.update(sin=np.sin(2*np.pi*date.dayofyear/365.25), cos=np.cos(2*np.pi*date.dayofyear/365.25))
            value = float(model.predict(pd.DataFrame([row])[x.drop(columns="y").columns])[0])
            ml.append(value)
            history.append(value)
        candidates = {"Persistance": np.repeat(train.iloc[-1], horizon),
                      "Saisonnier 365 jours": np.array([train.loc[d-pd.Timedelta(days=365)] for d in test.index]),
                      "ETS": np.asarray(ExponentialSmoothing(train, trend="add", seasonal="add", seasonal_periods=365, initialization_method="estimated").fit().forecast(horizon)),
                      "Gradient boosting récursif": np.array(ml)}
        for name, pred in candidates.items():
            results.append({"pli": fold+1, "modele": name, "MAE": mean_absolute_error(test,pred),
                            "RMSE": np.sqrt(mean_squared_error(test,pred)), "biais": np.mean(pred-test.to_numpy())})
            for lead, (date, truth, p) in enumerate(zip(test.index, test.values, pred), 1):
                predictions.append({"date": date, "origine": train.index[-1], "horizon": lead,
                                    "modele": name, "reference_reanalyse": truth, "prediction": p})
    return pd.DataFrame(results), pd.DataFrame(predictions)
