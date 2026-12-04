'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { getHoliday, getWeather } = require('../src/external');

async function withMockFetch(mockFetch, run) {
  const originalFetch = global.fetch;
  global.fetch = mockFetch;
  try {
    await run();
  } finally {
    global.fetch = originalFetch;
  }
}

test('getHoliday menandai tidak tersedia ketika Nager.Date gagal diakses', async () => {
  await withMockFetch(
    async () => {
      throw new Error('Nager.Date tidak dapat diakses');
    },
    async () => {
      assert.deepEqual(await getHoliday('2027-01-01'), { available: false });
    }
  );
});

test('getWeather mengembalikan available false saat Open-Meteo merespons HTTP 400', async () => {
  let requestedUrl;
  await withMockFetch(
    async (url) => {
      requestedUrl = new URL(String(url));
      return { ok: false, status: 400 };
    },
    async () => {
      assert.deepEqual(await getWeather('2027-01-01'), { available: false });
      assert.equal(requestedUrl.hostname, 'api.open-meteo.com');
      assert.equal(requestedUrl.searchParams.get('start_date'), '2027-01-01');
    }
  );
});

test('getHoliday mengembalikan hari libur dari data tiruan dan memakai cache tahunan', async () => {
  let requestCount = 0;
  const holiday = {
    date: '2028-01-01',
    localName: 'Tahun Baru',
    name: "New Year's Day",
    countryCode: 'ID',
  };
  await withMockFetch(
    async (url) => {
      requestCount += 1;
      assert.match(String(url), /\/2028\/ID$/);
      return {
        ok: true,
        json: async () => [holiday],
      };
    },
    async () => {
      assert.deepEqual(await getHoliday('2028-01-01'), {
        available: true,
        holiday,
      });
      assert.deepEqual(await getHoliday('2028-01-02'), {
        available: true,
        holiday: null,
      });
      assert.equal(requestCount, 1);
    }
  );
});
