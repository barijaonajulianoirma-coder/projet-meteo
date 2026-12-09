@echo off
cd /d %~dp0dagster_project
echo Lancement de Dagster...
python -m dagster dev
pause
