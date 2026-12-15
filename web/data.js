// Deterministic examples. No vendor prices or fund holdings are distributed.
const seed = (() => {
  let n = 731;
  const random = () => {
    n = (Math.imul(1664525, n) + 1013904223) >>> 0;
    return n / 4294967296;
  };
  const days = [];
  for (let t = Date.UTC(2025, 11, 31); days.length < 504; t -= 86400000) {
    const date = new Date(t);
    if (![0, 6].includes(date.getUTCDay()))
      days.unshift(date.toISOString().slice(0, 10));
  }
  const quotes = {};
  const starts = {
    QQQ: 370,
    SPY: 440,
    "510300.SS": 3.7,
    NVDA: 90,
    AAPL: 195,
    MSFT: 345,
    TSLA: 245,
    GOOGL: 160,
    AMZN: 150,
    META: 460,
    VOO: 405,
    XLK: 100,
  };
  for (const [symbol, start] of Object.entries(starts)) {
    let p = start;
    const rows = days.map((day) => {
      p *= Math.exp(0.00055 + (random() + random() - 1) * 0.034);
      return [day, +p.toFixed(5), Math.round((random() + 0.35) * 30000000)];
    });
    quotes[symbol] = {
      name: symbol,
      unit: symbol.endsWith(".SS") ? "CNY" : "USD",
      rows,
      demo: true,
    };
  }
  const funds = {
    SPY: {
      date: days.at(-1),
      weights: {
        AAPL: 12,
        MSFT: 10,
        NVDA: 9,
        AMZN: 8,
        GOOGL: 8,
        META: 7,
        TSLA: 6,
        JPM: 9,
        V: 8,
        PG: 8,
        KO: 8,
        XOM: 7,
      },
    },
    XLK: {
      date: days.at(-1),
      weights: {
        MSFT: 23,
        AAPL: 21,
        NVDA: 18,
        AVGO: 10,
        AMD: 8,
        CRM: 6,
        ORCL: 5,
        ADBE: 4,
        IBM: 3,
        CSCO: 2,
      },
    },
  };
  return { quotes, funds };
})();
