import { expect, test, type Page } from '@playwright/test';

/**
 * Vérifie le build publié sur GitHub Pages : le frontend est servi sous
 * `/projet-meteo/`, sans serveur Express, et interroge Open-Meteo directement.
 * Aucune requête réelle vers Open-Meteo : les routes sont simulées ici.
 */

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

function dayList(start: string, count: number): string[] {
  const base = Date.parse(`${start}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) =>
    new Date(base + index * 86_400_000).toISOString().slice(0, 10),
  );
}

function forecastBody(latitude: number, longitude: number) {
  const dates = dayList('2026-12-10', 7);
  const hours = Array.from({ length: 24 }, (_, index) => `2026-12-10T${pad(index)}:00`);
  return {
    latitude,
    longitude,
    timezone: 'Indian/Antananarivo',
    timezone_abbreviation: 'EAT',
    utc_offset_seconds: 10800,
    current_units: { temperature_2m: '°C', wind_speed_10m: 'km/h' },
    current: {
      time: '2026-12-10T12:00',
      interval: 900,
      temperature_2m: 24.5,
      relative_humidity_2m: 72,
      apparent_temperature: 25.2,
      precipitation: 0,
      weather_code: 1,
      wind_speed_10m: 12.3,
    },
    hourly_units: { temperature_2m: '°C' },
    hourly: {
      time: hours,
      temperature_2m: hours.map(() => 23.1),
      relative_humidity_2m: hours.map(() => 70),
      precipitation_probability: hours.map(() => 10),
      precipitation: hours.map(() => 0),
      wind_speed_10m: hours.map(() => 9),
    },
    daily_units: { temperature_2m_mean: '°C', precipitation_sum: 'mm' },
    daily: {
      time: dates,
      temperature_2m_mean: dates.map(() => 22.3),
      temperature_2m_max: dates.map(() => 27.4),
      temperature_2m_min: dates.map(() => 17.9),
      precipitation_sum: dates.map(() => 0),
    },
  };
}

function archiveBody(latitude: number, longitude: number, start: string, end: string) {
  const span = Math.min(45, Math.max(1, (Date.parse(end) - Date.parse(start)) / 86_400_000 + 1));
  const dates = dayList(start, span);
  return {
    latitude,
    longitude,
    timezone: 'Indian/Antananarivo',
    timezone_abbreviation: 'EAT',
    utc_offset_seconds: 10800,
    daily_units: {
      temperature_2m_mean: '°C',
      temperature_2m_max: '°C',
      temperature_2m_min: '°C',
      precipitation_sum: 'mm',
    },
    daily: {
      time: dates,
      temperature_2m_mean: dates.map((_, index) => 21.5 + (index % 7) * 0.2),
      temperature_2m_max: dates.map(() => 27.1),
      temperature_2m_min: dates.map(() => 16.8),
      precipitation_sum: dates.map((_, index) => (index % 5 === 0 ? 4.2 : 0)),
    },
  };
}

interface StaticTraffic {
  forecast: string[];
  archive: string[];
  api: string[];
}

async function installOpenMeteoMocks(page: Page): Promise<StaticTraffic> {
  const traffic: StaticTraffic = { forecast: [], archive: [], api: [] };

  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname.startsWith('/projet-meteo/api/')) traffic.api.push(request.url());
  });

  await page.route('**/v1/forecast**', async (route) => {
    const url = new URL(route.request().url());
    traffic.forecast.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        forecastBody(Number(url.searchParams.get('latitude')), Number(url.searchParams.get('longitude'))),
      ),
    });
  });

  await page.route('**/v1/archive**', async (route) => {
    const url = new URL(route.request().url());
    traffic.archive.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(
        archiveBody(
          Number(url.searchParams.get('latitude')),
          Number(url.searchParams.get('longitude')),
          url.searchParams.get('start_date') ?? '2024-01-01',
          url.searchParams.get('end_date') ?? '2024-01-10',
        ),
      ),
    });
  });

  return traffic;
}

function collectConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

test('site statique : tableau de bord alimenté en direct par Open-Meteo', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  const traffic = await installOpenMeteoMocks(page);

  // Chemins absolus : Playwright résout « / » à la racine de l'origine.
  await page.goto('/projet-meteo/');
  await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible();
  await expect(page.getByText(/24,5/).first()).toBeVisible();
  await expect(page.getByText('Open-Meteo direct').first()).toBeVisible();

  // Les prévisions partent bien vers l'API publique, jamais vers /api.
  expect(traffic.forecast.length).toBeGreaterThan(0);
  expect(new URL(traffic.forecast[0]!).hostname).toBe('api.open-meteo.com');
  expect(traffic.api).toEqual([]);

  expect(errors).toEqual([]);
});

test('site statique : l’historique ERA5 se charge aussi sans serveur', async ({ page }) => {
  const errors = collectConsoleErrors(page);
  const traffic = await installOpenMeteoMocks(page);

  // Lien profond sous /projet-meteo/ (repli SPA).
  await page.goto('/projet-meteo/historique');
  await expect(page.getByRole('heading', { level: 1, name: 'Analyse historique' })).toBeVisible();
  await expect(page).toHaveURL(/\/projet-meteo\/historique$/);

  await page.getByRole('button', { name: '2000–2020' }).click();
  await page.getByRole('button', { name: 'Charger' }).click();

  await expect(page.getByText('Statistiques sur la période filtrée')).toBeVisible();
  expect(traffic.archive.length).toBeGreaterThan(0);
  expect(new URL(traffic.archive[0]!).hostname).toBe('archive-api.open-meteo.com');
  expect(traffic.api).toEqual([]);

  expect(errors).toEqual([]);
});
