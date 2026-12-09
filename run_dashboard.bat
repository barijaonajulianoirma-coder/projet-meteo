@echo off
cd /d %~dp0dashboard
echo Lancement du dashboard Streamlit...
python -m streamlit run app.py
pause
