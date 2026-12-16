import { addMonths, buildNetWorthForecast, monthsBetween, Movement } from './utils';

const move = (accountId: string, month: string, amount: number): Movement => ({
  accountId,
  month,
  amount,
});

describe('addMonths / monthsBetween', () => {
  it('moves across year boundaries', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2027-01', -1)).toBe('2026-12');
    expect(addMonths('2026-06', 18)).toBe('2027-12');
  });

  it('counts months between two months', () => {
    expect(monthsBetween('2026-12', '2026-12')).toBe(0);
    expect(monthsBetween('2026-11', '2027-02')).toBe(3);
    expect(monthsBetween('2027-02', '2026-11')).toBe(-3);
  });
});

describe('buildNetWorthForecast', () => {
  const actual = [
    move('checking', '2026-09', 1000),
    move('savings', '2026-09', 5000),
    move('card', '2026-10', -400),
    move('checking', '2026-11', 200),
    move('checking', '2026-12', 300),
  ];

  const base = {
    actual,
    scheduled: [] as Movement[],
    fromMonth: '2026-10',
    currentMonth: '2026-12',
    forecastEndMonth: '2026-12',
    method: 'scheduled' as const,
  };

  it('builds month-end history from the start of the date range, counting earlier balances', () => {
    const points = buildNetWorthForecast(base);

    expect(points.map((p) => p.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    expect(points[0]).toMatchObject({ assets: 6000, debts: 400, netWorth: 5600 });
    expect(points[2]).toMatchObject({ assets: 6500, debts: 400, netWorth: 6100 });
    expect(points.every((p) => !p.isForecast)).toBe(true);
  });

  it('projects scheduled transactions month by month', () => {
    const points = buildNetWorthForecast({
      ...base,
      forecastEndMonth: '2027-02',
      scheduled: [
        // A monthly transfer: YNAB lists both sides, so both accounts move.
        move('checking', '2027-01', -1000),
        move('savings', '2027-01', 1000),
        move('checking', '2027-02', -1000),
        move('savings', '2027-02', 1000),
        move('card', '2027-02', 400),
      ],
    });

    const forecast = points.filter((p) => p.isForecast);
    expect(forecast.map((p) => p.month)).toEqual(['2027-01', '2027-02']);
    // Checking 1500 -> 500 -> -500 (becomes a debt), savings 5000 -> 6000 -> 7000, card paid off.
    expect(forecast[0]).toMatchObject({ assets: 6500, debts: 400, netWorth: 6100 });
    expect(forecast[1]).toMatchObject({ assets: 7000, debts: 500, netWorth: 6500 });
  });

  it('counts scheduled transactions still due this month in the first forecast month', () => {
    const points = buildNetWorthForecast({
      ...base,
      forecastEndMonth: '2027-01',
      scheduled: [move('checking', '2026-12', -100)],
    });

    expect(points.find((p) => p.month === '2026-12')!.netWorth).toBe(6100);
    expect(points.find((p) => p.month === '2027-01')!.netWorth).toBe(6000);
  });

  it('includes actual transactions entered with a future date', () => {
    const points = buildNetWorthForecast({
      ...base,
      actual: [...actual, move('savings', '2027-01', 250)],
      forecastEndMonth: '2027-01',
    });

    expect(points.find((p) => p.month === '2027-01')!.netWorth).toBe(6350);
  });

  it('continues each account at its average change over the last 12 months (trend)', () => {
    const points = buildNetWorthForecast({
      ...base,
      method: 'trend',
      forecastEndMonth: '2027-02',
      // Ignored by the trend method.
      scheduled: [move('checking', '2027-01', -99999)],
    });

    // Jan–Dec 2026: checking +1500, savings +5000, card -400 → each a twelfth per month.
    const forecast = points.filter((p) => p.isForecast);
    expect(forecast[0]).toMatchObject({ month: '2027-01' });
    expect(forecast[0].assets).toBeCloseTo(6500 + 6500 / 12);
    expect(forecast[0].debts).toBeCloseTo(400 + 400 / 12);
    expect(forecast[1].netWorth).toBeCloseTo(6100 + (2 * 6100) / 12);
  });

  it('bases the trend on the last 12 months even when an older period is shown', () => {
    const older = [move('savings', '2024-01', 100000), ...actual];
    const points = buildNetWorthForecast({
      ...base,
      actual: older,
      fromMonth: '2024-01',
      method: 'trend',
      forecastEndMonth: '2027-01',
    });

    expect(points[0]).toMatchObject({ month: '2024-01', netWorth: 100000 });
    // The 2024 deposit is outside the last 12 months, so it doesn't count as growth.
    expect(points[points.length - 1].netWorth).toBeCloseTo(106100 + 6100 / 12);
  });

  it('leaves out excluded accounts everywhere', () => {
    const points = buildNetWorthForecast({
      ...base,
      forecastEndMonth: '2027-01',
      scheduled: [move('savings', '2027-01', 1000)],
      excludedAccountIds: new Set(['savings']),
    });

    expect(points.map((p) => p.netWorth)).toEqual([600, 800, 1100, 1100]);
  });

  it('makes no forecast when the end month is not after this month', () => {
    const points = buildNetWorthForecast({ ...base, forecastEndMonth: '2026-12' });
    expect(points.some((p) => p.isForecast)).toBe(false);
  });

  it('shows only the chosen period when it starts in the future', () => {
    const points = buildNetWorthForecast({
      ...base,
      fromMonth: '2027-02',
      forecastEndMonth: '2027-03',
      scheduled: [move('savings', '2027-01', 1000), move('savings', '2027-03', 1000)],
    });

    expect(points.map((p) => p.month)).toEqual(['2027-02', '2027-03']);
    expect(points.every((p) => p.isForecast)).toBe(true);
    // January's transfer still counts towards February's balance.
    expect(points.map((p) => p.netWorth)).toEqual([7100, 8100]);
  });

  it('shows only the chosen period when it lies entirely in the past', () => {
    const points = buildNetWorthForecast({
      ...base,
      fromMonth: '2026-09',
      forecastEndMonth: '2026-10',
    });

    expect(points.map((p) => [p.month, p.netWorth])).toEqual([
      ['2026-09', 6000],
      ['2026-10', 5600],
    ]);
  });

  it('returns nothing when the period ends before it starts', () => {
    expect(
      buildNetWorthForecast({ ...base, fromMonth: '2027-05', forecastEndMonth: '2027-01' }),
    ).toEqual([]);
  });
});
