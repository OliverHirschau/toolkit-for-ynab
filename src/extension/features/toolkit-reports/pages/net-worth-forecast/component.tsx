import Highcharts from 'highcharts';
import moment from 'moment';
import * as React from 'react';
import { formatCurrency } from 'toolkit/extension/utils/currency';
import {
  getFirstMonthOfBudget,
  getToday,
  localizedMonthAndYear,
} from 'toolkit/extension/utils/date';
import { getToolkitStorageKey, l10n, setToolkitStorageKey } from 'toolkit/extension/utils/toolkit';
import { LabeledCheckbox } from 'toolkit/extension/features/toolkit-reports/common/components/labeled-checkbox';
import { AdditionalReportSettings } from 'toolkit/extension/features/toolkit-reports/common/components/additional-settings';
import { ReportContextType } from '../../common/components/report-context';
import { Legend } from '../net-worth/components/legend';
import { expandScheduledTransactionDates } from '../balance-over-time/utils';
import {
  addMonths,
  buildNetWorthForecast,
  ForecastMethod,
  monthsBetween,
  Movement,
  NetWorthPoint,
  TREND_MONTHS,
} from './utils';
import './styles.scss';

const STORAGE_KEYS = {
  inverseDebt: 'net-worth-forecast-inverse-debt',
  forecastMonths: 'net-worth-forecast-months',
  fromMonth: 'net-worth-forecast-from',
  method: 'net-worth-forecast-method',
  showPast: 'net-worth-forecast-show-past',
};

const CHART_ID = 'tk-net-worth-forecast-chart';
const MAX_FORECAST_MONTHS = 120;
const PRESETS = [
  { months: 6, label: '6 months' },
  { months: 12, label: '1 year' },
  { months: 24, label: '2 years' },
  { months: 60, label: '5 years' },
];

export type NetWorthForecastProps = Pick<
  ReportContextType,
  'filters' | 'allReportableTransactions' | 'allScheduledTransactions'
>;

const toMonth = (isoDate: string) => isoDate.slice(0, 7);

function monthLabel(month: string) {
  return localizedMonthAndYear(ynab.utilities.DateWithoutTime.createFromISOString(`${month}-01`));
}

function pointLabel(point: NetWorthPoint) {
  return point.isForecast ? `${monthLabel(point.month)} (forecast)` : monthLabel(point.month);
}

export const NetWorthForecastComponent = ({
  filters,
  allReportableTransactions,
  allScheduledTransactions,
}: NetWorthForecastProps) => {
  const [inverseDebt, setInverseDebt] = React.useState<boolean>(() =>
    getToolkitStorageKey(STORAGE_KEYS.inverseDebt, false),
  );
  const currentMonth = toMonth(getToday().toISOString());
  const firstMonth = toMonth(getFirstMonthOfBudget().toISOString());
  const lastMonth = addMonths(currentMonth, MAX_FORECAST_MONTHS);
  const clampMonth = (month: string) =>
    month < firstMonth ? firstMonth : month > lastMonth ? lastMonth : month;

  // "Until" is kept relative to this month (e.g. 12 = a year ahead) so it moves with time;
  // "From" is a fixed month.
  const [forecastMonths, setForecastMonths] = React.useState<number>(() =>
    getToolkitStorageKey(STORAGE_KEYS.forecastMonths, 12),
  );
  const [storedFromMonth, setFromMonth] = React.useState<string>(() =>
    getToolkitStorageKey(STORAGE_KEYS.fromMonth, firstMonth),
  );
  const [method, setMethod] = React.useState<ForecastMethod>(() =>
    getToolkitStorageKey(STORAGE_KEYS.method, 'scheduled'),
  );
  const [showPast, setShowPast] = React.useState<boolean>(() =>
    getToolkitStorageKey(STORAGE_KEYS.showPast, true),
  );
  const [hoveredIndex, setHoveredIndex] = React.useState<number | null>(null);

  const forecastEndMonth = clampMonth(addMonths(currentMonth, forecastMonths));
  const fromMonth = clampMonth(storedFromMonth);
  // With past months hidden, the chart starts at this month: today's balance is the starting
  // point and everything after it is forecast.
  const shownFromMonth = showPast ? fromMonth : currentMonth;

  const points = React.useMemo(() => {
    if (!filters) return [];

    const actual: Movement[] = allReportableTransactions.map((transaction) => ({
      accountId: transaction.accountId,
      month: toMonth(transaction.date.toISOString()),
      amount: transaction.amount,
    }));

    // Every upcoming occurrence of each schedule, from today up to the end of the forecast.
    // Split sub-transactions are skipped: their amount is already in the split's total.
    const fromUTC = moment.utc().startOf('day').valueOf() - 1;
    const endOfForecast = moment.utc(`${forecastEndMonth}-01`).endOf('month');
    const scheduled: Movement[] = [];
    allScheduledTransactions
      .filter((transaction) => !transaction.isScheduledSubTransaction)
      .forEach((transaction) => {
        expandScheduledTransactionDates(transaction, fromUTC, endOfForecast).forEach((dateUTC) => {
          scheduled.push({
            accountId: transaction.accountId,
            month: moment.utc(dateUTC).format('YYYY-MM'),
            amount: transaction.amount,
          });
        });
      });

    return buildNetWorthForecast({
      actual,
      scheduled,
      fromMonth: shownFromMonth,
      currentMonth,
      forecastEndMonth,
      method,
      excludedAccountIds: filters.accountFilterIds,
    });
  }, [
    filters,
    allReportableTransactions,
    allScheduledTransactions,
    shownFromMonth,
    currentMonth,
    forecastEndMonth,
    method,
  ]);

  React.useEffect(() => {
    if (!points.length) return undefined;

    const lastHistoryIndex = points.filter((point) => !point.isForecast).length - 1;
    const hasForecast = lastHistoryIndex < points.length - 1;
    const pointHover = {
      events: {
        mouseOver(this: Highcharts.Point) {
          setHoveredIndex(this.index);
        },
      },
    };
    const columnData = (values: number[], color: string, forecastColor: string) =>
      values.map((y, index) => ({ y, color: points[index].isForecast ? forecastColor : color }));

    const chart = new Highcharts.Chart({
      credits: { enabled: false },
      chart: { backgroundColor: 'transparent', renderTo: CHART_ID },
      legend: { enabled: false },
      title: { text: '' },
      tooltip: { enabled: false },
      xAxis: {
        categories: points.map((point) => monthLabel(point.month)),
        labels: { style: { color: 'var(--labelPrimary)' } },
        plotBands: hasForecast
          ? [
              {
                from: lastHistoryIndex + 0.5,
                to: points.length - 0.5,
                color: 'rgba(128,128,128,0.08)',
                label: { text: 'Forecast', style: { color: 'var(--labelSecondary)' } },
              },
            ]
          : [],
      },
      yAxis: {
        title: { text: '' },
        labels: {
          formatter() {
            return formatCurrency(this.value);
          },
          style: { color: 'var(--labelPrimary)' },
        },
      },
      plotOptions: { series: { states: { inactive: { enabled: false } } } },
      series: [
        {
          id: 'debts',
          type: 'column',
          name: l10n('toolkit.debts', 'Debts'),
          data: columnData(
            points.map((point) => (inverseDebt ? -point.debts : point.debts)),
            'rgba(234,106,81,1)',
            'rgba(234,106,81,0.4)',
          ),
          pointPadding: 0,
          point: pointHover,
        },
        {
          id: 'assets',
          type: 'column',
          name: l10n('toolkit.assets', 'Assets'),
          data: columnData(
            points.map((point) => point.assets),
            'rgba(142,208,223,1)',
            'rgba(142,208,223,0.4)',
          ),
          pointPadding: 0,
          point: pointHover,
        },
        {
          id: 'networth',
          type: 'area',
          name: l10n('toolkit.netWorth', 'Net Worth'),
          fillColor: 'rgba(244,248,226,0.5)',
          negativeFillColor: 'rgba(247, 220, 218, 0.5)',
          data: points.map((point) => point.netWorth),
          zoneAxis: 'x',
          zones: [{ value: lastHistoryIndex }, { dashStyle: 'Dash' }],
          point: pointHover,
        },
      ],
    });

    return () => chart.destroy();
  }, [points, inverseDebt]);

  const hovered = points[hoveredIndex ?? points.length - 1];
  const previous = points[(hoveredIndex ?? points.length - 1) - 1];

  const saveFromMonth = (month: string) => {
    setFromMonth(month);
    setToolkitStorageKey(STORAGE_KEYS.fromMonth, month);
  };

  const chooseUntilMonth = (month: string) => {
    const months = monthsBetween(currentMonth, month);
    setForecastMonths(months);
    setToolkitStorageKey(STORAGE_KEYS.forecastMonths, months);
    // Keep the period the right way round.
    if (fromMonth > month) saveFromMonth(month);
    setHoveredIndex(null);
  };

  const chooseFromMonth = (month: string) => {
    saveFromMonth(month);
    if (month > forecastEndMonth) chooseUntilMonth(month);
    setHoveredIndex(null);
  };

  const chooseShowPast = (show: boolean) => {
    setShowPast(show);
    setToolkitStorageKey(STORAGE_KEYS.showPast, show);
    // A forecast needs an end month after this month; pick a year ahead if it's in the past.
    if (!show && forecastEndMonth <= currentMonth) chooseUntilMonth(addMonths(currentMonth, 12));
    setHoveredIndex(null);
  };

  // Every month that can be picked, oldest first.
  const allMonths = Array.from({ length: monthsBetween(firstMonth, lastMonth) + 1 }, (_, index) =>
    addMonths(firstMonth, index),
  );
  const futureMonths = allMonths.filter((month) => month > currentMonth);
  const monthOptions = (months: string[]) =>
    months.map((month) => (
      <option key={month} value={month}>
        {monthLabel(month)}
        {month === currentMonth ? ' (this month)' : ''}
      </option>
    ));

  const buttonClasses = 'tk-button tk-button--hollow tk-button--small tk-button--text';

  return (
    <div className="tk-net-worth-forecast tk-flex-grow tk-flex tk-flex-column">
      <AdditionalReportSettings>
        <LabeledCheckbox
          id="tk-net-worth-forecast-inverse-debt"
          checked={inverseDebt}
          label="Flip Debt"
          onChange={(e) => {
            setInverseDebt(e.currentTarget.checked);
            setToolkitStorageKey(STORAGE_KEYS.inverseDebt, e.currentTarget.checked);
          }}
        />
        <LabeledCheckbox
          id="tk-net-worth-forecast-show-past"
          checked={showPast}
          label="Show past months"
          onChange={(e) => chooseShowPast(e.currentTarget.checked)}
        />
        <label className="tk-net-worth-forecast__control">
          Forecast using
          <select
            value={method}
            onChange={(e) => {
              const newMethod = e.currentTarget.value as ForecastMethod;
              setMethod(newMethod);
              setToolkitStorageKey(STORAGE_KEYS.method, newMethod);
            }}
          >
            <option value="scheduled">Scheduled transactions</option>
            <option value="trend">Average monthly trend</option>
          </select>
        </label>
        <label className="tk-net-worth-forecast__control">
          From
          <select
            value={shownFromMonth}
            disabled={!showPast}
            title={showPast ? undefined : 'Turn on “Show past months” to choose a start month'}
            onChange={(e) => chooseFromMonth(e.currentTarget.value)}
          >
            {monthOptions(showPast ? allMonths : [currentMonth])}
          </select>
        </label>
        <label className="tk-net-worth-forecast__control">
          Until
          <select
            value={forecastEndMonth}
            onChange={(e) => chooseUntilMonth(e.currentTarget.value)}
          >
            {monthOptions(showPast ? allMonths : futureMonths)}
          </select>
        </label>
        <div className="tk-net-worth-forecast__presets">
          {PRESETS.map((preset) => (
            <button
              key={preset.months}
              className={buttonClasses}
              title={`Forecast until ${monthLabel(addMonths(currentMonth, preset.months))}`}
              disabled={forecastEndMonth === addMonths(currentMonth, preset.months)}
              onClick={() => chooseUntilMonth(addMonths(currentMonth, preset.months))}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </AdditionalReportSettings>
      <div className="tk-flex tk-flex-column tk-flex-grow">
        <div className="tk-flex tk-justify-content-end">
          {hovered && (
            <Legend
              label={pointLabel(hovered)}
              assets={hovered.assets}
              debts={hovered.debts}
              debtRatio={hovered.debtRatio}
              netWorth={hovered.netWorth}
              changePreviousMonth={previous ? hovered.netWorth - previous.netWorth : 0}
            />
          )}
        </div>
        <div className="tk-highcharts-report-container" id={CHART_ID} />
        <div className="tk-net-worth-forecast__note">
          {method === 'scheduled'
            ? 'The forecast adds your upcoming scheduled transactions (and any transactions already entered with a future date) to each account’s current balance. Investment growth, interest and unscheduled spending are not included.'
            : `The forecast continues each account’s average monthly change over the last ${TREND_MONTHS} months.`}
        </div>
      </div>
    </div>
  );
};
