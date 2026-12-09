import pandas as pd
from analysis import summary

def test_missing_days_counted():
    f=pd.DataFrame({"date":pd.to_datetime(["2020-01-01","2020-01-03"]),"temperature_2m_mean":[10.,20.]})
    result=summary(f).iloc[0]
    assert result.jours_attendus==3
    assert result.jours_valides==2
    assert result.moyenne==15

def test_null_not_zero():
    f=pd.DataFrame({"date":pd.date_range("2020-01-01",periods=2),"precipitation_sum":[None,4.]})
    assert summary(f).iloc[0]["moyenne"]==4
