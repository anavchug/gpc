const express = require('express');
const fetch = require('node-fetch');
const path = require('path');
const Data = require('../application/data/Data');

const router = express.Router();
const storeData = new Data().getData();
const apiCache = new Map();
const defaultCacheMs = 10 * 60 * 1000;
const storeCacheMs = 60 * 60 * 1000;
const maxCacheEntries = 200;
const validSortOptions = new Set(['DealRating', 'Title', 'Savings', 'Price', 'Metacritic', 'Reviews', 'ReviewCount', 'Release', 'Store', 'Recent']);

function setCacheValue(url, data, ttlMs) {
  if (apiCache.size >= maxCacheEntries) {
    const oldestKey = apiCache.keys().next().value;
    apiCache.delete(oldestKey);
  }

  apiCache.set(url, {
    data,
    expiresAt: Date.now() + ttlMs,
  });
}

async function getCachedJson(url, ttlMs = defaultCacheMs) {
  const cached = apiCache.get(url);
  const now = Date.now();

  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const data = await fetchJson(url);
  setCacheValue(url, data, ttlMs);

  return data;
}

async function fetchJson(url) {
  const response = await fetch(url, {
    timeout: 8000,
    headers: {
      'User-Agent': 'GalaxyGameSavers/2.0 (+https://github.com)',
      Accept: 'application/json',
    },
  });

  if (!response.ok) {
    const errorBody = await response.text();
    const error = new Error(`CheapShark request failed with status ${response.status}: ${errorBody}`);
    error.status = response.status;
    error.retryAfter = response.headers.get('retry-after');
    throw error;
  }

  return response.json();
}

function getNumberParam(value, fallback, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.min(Math.max(parsed, min), max);
}

function getBooleanParam(value, fallback = '0') {
  if (value === undefined || value === '') {
    return fallback;
  }

  return value === '1' || value === 'true' ? '1' : '0';
}

function getTextParam(value, maxLength = 80) {
  return String(value || '').trim().slice(0, maxLength);
}

router.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'galaxy-game-savers' });
});

router.get('/stores', async (req, res) => {
  try {
    const stores = await getCachedJson('https://www.cheapshark.com/api/1.0/stores', storeCacheMs);
    res.json(stores);
  } catch (error) {
    console.error(error);
    const status = error.status === 429 ? 429 : 502;
    res.status(status).json({ error: 'Unable to load store data right now.', retryAfter: error.retryAfter });
  }
});

router.get('/deals', async (req, res) => {
  try {
    const lowerPrice = getNumberParam(req.query.lowerPrice, 1, { min: 0, max: 50 });
    const upperPrice = getNumberParam(req.query.upperPrice, 20, { min: lowerPrice, max: 50 });
    const pageNumber = getNumberParam(req.query.pageNumber, 0, { min: 0 });
    const pageSize = getNumberParam(req.query.pageSize, 60, { min: 1, max: 60 });
    const requestedSortBy = String(req.query.sortBy || 'DealRating');
    const sortBy = validSortOptions.has(requestedSortBy) ? requestedSortBy : 'DealRating';
    const desc = getBooleanParam(req.query.desc);
    const onSale = getBooleanParam(req.query.onSale, '1');
    const title = getTextParam(req.query.title);
    const params = new URLSearchParams({
      lowerPrice: String(lowerPrice),
      upperPrice: String(upperPrice),
      pageNumber: String(pageNumber),
      pageSize: String(pageSize),
      sortBy,
      desc,
      onSale,
    });
    const numericFilters = {
      metacritic: { min: 0, max: 100 },
      steamRating: { min: 0, max: 100 },
      minimumReviewCount: { min: 0, max: 1000000 },
      maxAge: { min: 1, max: 2500 },
    };

    Object.entries(numericFilters).forEach(([filter, range]) => {
      if (req.query[filter] !== undefined && String(req.query[filter]).trim() !== '') {
        params.set(filter, String(getNumberParam(req.query[filter], range.min, range)));
      }
    });

    ['AAA', 'steamworks', 'exact'].forEach((filter) => {
      if (req.query[filter] !== undefined && String(req.query[filter]).trim() !== '') {
        params.set(filter, getBooleanParam(req.query[filter]));
      }
    });

    if (title) {
      params.set('title', title);
    }

    const deals = await getCachedJson(`https://www.cheapshark.com/api/1.0/deals?${params}`);

    const enrichedDeals = deals.map((deal) => {
      const store = storeData.find((item) => Number(item.storeID) === Number(deal.storeID));
      return {
        ...deal,
        storeName: store?.storeName || 'Unknown store',
        storeUrl: store?.storeUrl,
      };
    });

    res.json(enrichedDeals);
  } catch (error) {
    console.error(error);
    const status = error.status === 429 ? 429 : 502;
    res.status(status).json({ error: 'Unable to load deals right now.', retryAfter: error.retryAfter });
  }
});

router.get('/search', async (req, res) => {
  try {
    const query = getTextParam(req.query.query);
    if (!query) {
      return res.json([]);
    }

    const params = new URLSearchParams({ title: query });
    const games = await getCachedJson(`https://www.cheapshark.com/api/1.0/games?${params}`);
    const filteredGames = games
      .filter((game) => game.external.toLowerCase().includes(query.toLowerCase()))
      .slice(0, 8)
      .map((game) => ({
        gameID: game.gameID,
        external: game.external,
        thumb: game.thumb,
        cheapest: game.cheapest,
        cheapestDealID: game.cheapestDealID,
      }));

    res.json(filteredGames);
  } catch (error) {
    console.error(error);
    const status = error.status === 429 ? 429 : 502;
    res.status(status).json({ error: 'Unable to search games right now.', retryAfter: error.retryAfter });
  }
});

router.get('/prices', async (req, res) => {
  try {
    const gameId = req.query.gameId;
    if (!gameId || !/^\d+$/.test(String(gameId))) {
      return res.status(400).json({ error: 'gameId is required.' });
    }

    const params = new URLSearchParams({ id: String(gameId) });
    const gameData = await getCachedJson(`https://www.cheapshark.com/api/1.0/games?${params}`);

    const deals = gameData.deals.map((deal) => {
      const store = storeData.find((item) => Number(item.storeID) === Number(deal.storeID));
      return {
        storeName: store?.storeName || 'Unknown store',
        storeUrl: store?.storeUrl,
        storeID: deal.storeID,
        price: deal.price,
        retailPrice: deal.retailPrice,
        savings: deal.savings,
        dealID: deal.dealID,
      };
    });

    res.json({
      title: gameData.info.title,
      steamAppID: gameData.info.steamAppID,
      thumb: gameData.info.thumb,
      cheapestPriceEver: gameData.cheapestPriceEver,
      deals,
    });
  } catch (error) {
    console.error(error);
    const status = error.status === 429 ? 429 : 502;
    res.status(status).json({ error: 'Unable to load price data right now.', retryAfter: error.retryAfter });
  }
});

router.get('*', (req, res) => {
  if (process.env.NODE_ENV === 'production') {
    res.sendFile(path.resolve(__dirname, '../client/dist/index.html'));
  } else {
    res.status(404).json({ error: 'Route not found.' });
  }
});

module.exports = router;
