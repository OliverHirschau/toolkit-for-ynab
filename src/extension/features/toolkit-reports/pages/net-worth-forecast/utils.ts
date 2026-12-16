/**
 * Pure helpers for the Net Worth Forecast report. Nothing here touches YNAB, so it can be unit
 * tested; `component.tsx` turns YNAB's transactions into the plain inputs used here.
 * Months are `YYYY-MM` strings and amounts are YNAB milliunits.
 */

export type ForecastMethod = 'scheduled' | 'trend';

/** A change to one account's balance in one month. */
export type Movement = {
  accountId: string;
  month: string;
  amount: number;
};

export type NetWorthPoint = {
  month: string;
  assets: number;
  /** Positive number: the total owed. */
  debts: number;
  netWorth: number;
  /** Debts as a percentage of assets (Infinity when there are no assets). */
  debtRatio: number;
  isForecast: boolean;
};

/** How many past months the trend method averages over. */
export const TREND_MONTHS = 12;

export type ForecastInput = {
  /** Actual (non-scheduled) transactions, including any dated in the future. */
  actual: Movement[];
  /** Upcoming occurrences of scheduled transactions, already expanded to their months. */
  scheduled: Movement[];
  /** The first month to show. May be in the past or the future. */
  fromMonth: string;
  /** This month: the last month of history and the starting point of the forecast. */
  currentMonth: string;
  /** The last month to show. Months after `currentMonth` are forecast. */
  forecastEndMonth: string;
  method: ForecastMethod;
  excludedAccountIds?: Set<string>;
};

/** `YYYY-MM` plus `count` months (count may be negative). */
export function addMonths(month: string, count: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const index = year * 12 + (monthNumber - 1) + count;
  const newYear = Math.floor(index / 12);
  const newMonth = (index % 12) + 1;
  return `${newYear}-${String(newMonth).padStart(2, '0')}`;
}

/** Number of months from `from` to `to` (0 when they're the same month). */
export function monthsBetween(from: string, to: string): number {
  const [fromYear, fromMonth] = from.split('-').map(Number);
  const [toYear, toMonth] = to.split('-').map(Number);
  return (toYear - fromYear) * 12 + (toMonth - fromMonth);
}

function toPoint(month: string, balances: Map<string, number>, isForecast: boolean): NetWorthPoint {
  let assets = 0;
  let debts = 0;
  balances.forEach((balance) => {
    if (balance > 0) {
      assets += balance;
    } else {
      debts -= balance;
    }
  });

  return {
    month,
    assets,
    debts,
    netWorth: assets - debts,
    debtRatio: (debts / assets) * 100,
    isForecast,
  };
}

function groupByMonth(movements: Movement[], excluded?: Set<string>) {
  const byMonth = new Map<string, Movement[]>();
  movements.forEach((movement) => {
    if (excluded?.has(movement.accountId)) return;
    if (!byMonth.has(movement.month)) byMonth.set(movement.month, []);
    byMonth.get(movement.month)!.push(movement);
  });
  return byMonth;
}

function applyMovements(balances: Map<string, number>, movements: Movement[] = []) {
  movements.forEach(({ accountId, amount }) => {
    balances.set(accountId, (balances.get(accountId) ?? 0) + amount);
  });
}

/**
 * Builds month-end assets, debts and net worth for every month from `fromMonth` to
 * `forecastEndMonth`. Months up to `currentMonth` are history (from actual transactions); later
 * months are a forecast:
 * - `scheduled`: each account's balance moves by its upcoming scheduled transactions plus any
 *   actual transactions already entered with a future date.
 * - `trend`: each account keeps changing by its average monthly change over the last
 *   `TREND_MONTHS` months (including this one), whatever period is shown.
 * As in the Net Worth report, an account with a positive balance counts as an asset and one with
 * a negative balance as a debt, month by month.
 */
export function buildNetWorthForecast({
  actual,
  scheduled,
  fromMonth,
  currentMonth,
  forecastEndMonth,
  method,
  excludedAccountIds,
}: ForecastInput): NetWorthPoint[] {
  if (forecastEndMonth < fromMonth) {
    return [];
  }

  const actualByMonth = groupByMonth(actual, excludedAccountIds);
  const scheduledByMonth = groupByMonth(scheduled, excludedAccountIds);
  const trendStart = addMonths(currentMonth, -(TREND_MONTHS - 1));
  // Walk history from whichever comes first: the months shown or the trend's base period.
  const walkStart = [fromMonth, trendStart, currentMonth].sort()[0];

  // Balances before the walk starts, from every earlier transaction.
  const balances = new Map<string, number>();
  actualByMonth.forEach((movements, month) => {
    if (month < walkStart) applyMovements(balances, movements);
  });

  const points: NetWorthPoint[] = [];
  let balancesBeforeTrend = new Map(balances);
  for (let month = walkStart; month <= currentMonth; month = addMonths(month, 1)) {
    if (month === trendStart) balancesBeforeTrend = new Map(balances);
    applyMovements(balances, actualByMonth.get(month));
    points.push(toPoint(month, balances, false));
  }

  // Average monthly change per account over the trend's base period.
  const monthlyTrend = new Map<string, number>();
  balances.forEach((balance, accountId) => {
    const change = balance - (balancesBeforeTrend.get(accountId) ?? 0);
    monthlyTrend.set(accountId, change / TREND_MONTHS);
  });

  for (
    let month = addMonths(currentMonth, 1);
    month <= forecastEndMonth;
    month = addMonths(month, 1)
  ) {
    if (method === 'trend') {
      monthlyTrend.forEach((change, accountId) => {
        balances.set(accountId, (balances.get(accountId) ?? 0) + change);
      });
    } else {
      if (month === addMonths(currentMonth, 1)) {
        // Scheduled transactions still due this month aren't part of this month's (actual)
        // history, so they first show up in the first forecast month.
        scheduledByMonth.forEach((movements, scheduledMonth) => {
          if (scheduledMonth <= currentMonth) applyMovements(balances, movements);
        });
      }
      applyMovements(balances, actualByMonth.get(month));
      applyMovements(balances, scheduledByMonth.get(month));
    }
    points.push(toPoint(month, balances, true));
  }

  return points.filter((point) => point.month >= fromMonth && point.month <= forecastEndMonth);
}
