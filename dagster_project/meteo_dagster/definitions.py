from dagster import Definitions, load_assets_from_modules

from meteo_dagster import assets  # noqa: TID252

all_assets = load_assets_from_modules([assets])

defs = Definitions(
    assets=all_assets,
    jobs=[assets.forecast_job, assets.archive_job],
    schedules=[assets.forecast_schedule, assets.archive_schedule],
)
