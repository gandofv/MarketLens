// Pure decisions shared by the dashboard, investigation and brief. No I/O.
const Policy = (() => {
  const market = (s) => (/\.(SS|SZ)$/.test(s) ? "CN" : "US");
  const shift = (day, n) =>
    new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
  function close(region, day) {
    const holidays = sessions[region][day.slice(0, 4)] || "";
    if (
      [0, 6].includes(new Date(day).getUTCDay()) ||
      holidays.split(" ").includes(day.slice(5).replace("-", ""))
    )
      return null;
    return region === "CN" ? 15 : sessions.earlyUS.includes(day) ? 13 : 16;
  }
  function lastOpen(region, day) {
    while (!close(region, day)) day = shift(day, -1);
    return day;
  }
  function local(region, now) {
    return new Intl.DateTimeFormat("sv-SE", {
      timeZone: region === "CN" ? "Asia/Shanghai" : "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(now);
  }
  function calendar(region, now = new Date()) {
    const day = local(region, now).slice(0, 10),
      hour = close(region, day);
    if (!sessions[region][day.slice(0, 4)]) return "节假日待核实";
    return !hour
      ? "休市 · " + lastOpenForward(region, day).slice(5) + " 恢复交易"
      : hour === 13
        ? "提前收盘 13:00"
        : "常规收盘 " + hour + ":00";
  }
  function lastOpenForward(region, day) {
    do {
      day = shift(day, 1);
    } while (!close(region, day));
    return day;
  }
  function settled(friday, regions, now) {
    return regions.every((region) => {
      const end = lastOpen(region, friday);
      return local(region, now) >= end + " " + close(region, end) + ":20";
    });
  }
  // Same-market controls only. An industry ETF is never presented as a company.
  const sectors = [
    ["半导体", "SOXX", "MU WDC SNDK NVDA AMD AVGO INTC QCOM TXN MRVL TSM ASML"],
    ["银行", "KBE", "JPM BAC C WFC USB"],
    ["能源", "XLE", "XOM CVX COP OXY"],
    ["制药", "XPH", "LLY PFE MRK BMY ABBV"],
    ["软件", "IGV", "MSFT ORCL CRM ADBE NOW"],
    ["汽车", "CARZ", "TSLA GM F RIVN"],
    ["通信服务", "XLC", "GOOGL META GOOG NFLX"],
    ["零售", "XRT", "AMZN WMT COST TGT"],
    ["消费电子", "XLK", "AAPL DELL HPQ"],
  ];
  function sector(symbol) {
    for (const [name, etf, tickers] of sectors) {
      const members = tickers.split(" ");
      if (members.includes(symbol))
        return { name, etf, peer: members.find((x) => x !== symbol) };
    }
  }
  function sample(rows, selected) {
    if (rows.length <= 20) return rows;
    const chosen = new Set(),
      by = (k) => [...rows].sort((a, b) => (b[k] ?? 0) - (a[k] ?? 0));
    const ranked = by("change");
    const add = (x) => {
      if (x && chosen.size < 20) chosen.add(x);
    };
    for (const s of ["QQQ", "SPY", "510300.SS", selected])
      add(rows.find((x) => x.s === s));
    ranked.slice(0, 4).forEach(add);
    ranked.slice(-4).forEach(add);
    by("draw").reverse().slice(0, 3).forEach(add);
    by("volumeRatio")
      .filter((x) => x.volumeRatio > 1)
      .slice(0, 3)
      .forEach(add);
    // Fill gaps across the distribution, starting at the median.
    for (let n = 1; chosen.size < 20 && n < rows.length * 2; n *= 2)
      for (let i = 0; i < n && chosen.size < 20; i++)
        add(ranked[Math.floor(((i + 0.5) * rows.length) / n)]);
    return [...chosen];
  }
  // Reject unsupported certainty and mismatched cited figures. No semantic proof.
  function supported(text, sources) {
    if (!text.trim() || !sources.length) return false;
    if (
      /导致|由于|归因|引发|主因|因为|受.{1,35}影响|caused by|because|due to|driven by|triggered/i.test(
        text,
      )
    )
      return false;
    const details = sources.join(" ");
    const numbers = (s) =>
      [
        ...s
          .replace(/(?:下跌|下降|跌幅|回撤|跑输|跌)\s*(?=\d)/g, "-")
          .matchAll(/([+-]?\d+(?:\.\d+)?)\s*(%|％|个百分点|pp\b)/gi),
      ].map((m) => Number(m[1]) + (/[%％]/.test(m[2]) ? "%" : "pp"));
    const values = numbers(details);
    if (numbers(text).some((n) => !values.includes(n))) return false;
    for (const re of [
      /财报|业绩|earnings/i,
      /下调|downgrade/i,
      /裁员|layoff/i,
      /收购|acquisition/i,
      /营收|revenue/i,
      /低于预期|不及预期|missed expectations/i,
    ]) {
      if (re.test(text) && !re.test(details)) return false;
    }
    return true;
  }
  return {
    market,
    local,
    close,
    lastOpen,
    calendar,
    settled,
    sector,
    sample,
    supported,
  };
})();
