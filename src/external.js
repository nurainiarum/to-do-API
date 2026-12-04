// Workspace write access verified
'use strict';

const FETCH_TIMEOUT_MS = 4000;
const HOLIDAY_API_URL = 'https://date.nager.at/api/v3/PublicHolidays';
const WEATHER_API_URL = 'https://api.open-meteo.com/v1/forecast';
const holidayCache = new Map();

function isValidDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }

  const date = new Date(`${dateStr}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === dateStr;
}

async function safeFetch(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const response = await fetch(url, {
      ...options,
      signal: controller.signal,
    });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function getHoliday(dateStr) {
  if (!isValidDate(dateStr)) return { available: false };

  const year = dateStr.slice(0, 4);
  let holidays = holidayCache.get(year);
  if (!holidays) {
    holidays = await safeFetch(`${HOLIDAY_API_URL}/${year}/ID`, {
      headers: { Accept: 'application/json' },
    });
    if (!Array.isArray(holidays)) return { available: false };
    holidayCache.set(year, holidays);
  }

  return {
    available: true,
    holiday: holidays.find((holiday) => holiday && holiday.date === dateStr) || null,
  };
}

async function getWeather(dateStr) {
  if (!isValidDate(dateStr)) return { available: false };

  const params = new URLSearchParams({
    latitude: '-0.9',
    longitude: '119.87',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'Asia/Makassar',
    start_date: dateStr,
    end_date: dateStr,
  });
  const forecast = await safeFetch(`${WEATHER_API_URL}?${params}`);
  const daily = forecast && forecast.daily;
  const dateIndex = daily && Array.isArray(daily.time) ? daily.time.indexOf(dateStr) : -1;

  if (
    dateIndex === -1 ||
    !Array.isArray(daily.weather_code) ||
    !Array.isArray(daily.temperature_2m_max) ||
    !Array.isArray(daily.temperature_2m_min) ||
    !Array.isArray(daily.precipitation_probability_max)
  ) {
    return { available: false };
  }

  return {
    available: true,
    date: dateStr,
    weatherCode: daily.weather_code[dateIndex],
    temperatureMax: daily.temperature_2m_max[dateIndex],
    temperatureMin: daily.temperature_2m_min[dateIndex],
    precipitationProbabilityMax: daily.precipitation_probability_max[dateIndex],
  };
}

module.exports = {
  safeFetch,
  getHoliday,
  getWeather,
};
