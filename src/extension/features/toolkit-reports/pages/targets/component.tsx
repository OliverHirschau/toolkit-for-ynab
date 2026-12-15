import * as React from 'react';
import classnames from 'classnames';
import { formatCurrency } from 'toolkit/extension/utils/currency';
import { getToday, localizedMonthAndYear } from 'toolkit/extension/utils/date';
import { getToolkitStorageKey, setToolkitStorageKey } from 'toolkit/extension/utils/toolkit';
import { LabeledCheckbox } from 'toolkit/extension/features/toolkit-reports/common/components/labeled-checkbox';
import { AdditionalReportSettings } from 'toolkit/extension/features/toolkit-reports/common/components/additional-settings';
import type { DateWithoutTime } from 'toolkit/types/ynab/window/ynab-utilities';
import { getTargetCategories } from './data';
import { buildTargetsReport, TargetRow, toCsv, Totals } from './utils';
import './styles.scss';

const SHOW_WITHOUT_TARGET_KEY = 'targets-report-show-without-target';
const SHOW_HIDDEN_KEY = 'targets-report-show-hidden';

export type TargetsComponentProps = {
  categoryFilterIds: Set<string>;
};

const Amount = ({ value, className }: { value: number; className?: string }) => (
  <td className={classnames('tk-targets__amount', className)}>{formatCurrency(value)}</td>
);

function formatTargetDate(isoDate: string | null) {
  if (!isoDate) {
    return '';
  }

  const date = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(date.getTime())) {
    return isoDate;
  }

  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

function downloadCsv(contents: string, fileName: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

const TotalsCells = ({ totals }: { totals: Totals }) => (
  <>
    <Amount value={totals.assigned} />
    <Amount value={totals.activity} />
    <Amount value={totals.available} />
    <Amount value={totals.neededThisMonth} />
    <Amount
      value={totals.underfunded}
      className={classnames({ 'tk-targets__amount--underfunded': totals.underfunded > 0 })}
    />
    <td />
  </>
);

const CategoryRow = ({ row }: { row: TargetRow }) => (
  <tr className={classnames('tk-targets__row', { 'tk-targets__row--no-target': !row.hasTarget })}>
    <td className="tk-targets__name">{row.name}</td>
    <td className="tk-targets__type">
      {row.hasTarget ? row.targetLabel : 'No target'}
      {row.isGoalSnoozed && <span className="tk-targets__badge">Snoozed</span>}
    </td>
    <td className="tk-targets__amount">
      {row.hasTarget ? formatCurrency(row.goalTargetAmount) : ''}
    </td>
    <td className="tk-targets__date">{formatTargetDate(row.goalTargetDate)}</td>
    <Amount value={row.assigned} />
    <Amount value={row.activity} />
    <Amount
      value={row.available}
      className={classnames({ 'tk-targets__amount--negative': row.available < 0 })}
    />
    <Amount value={row.neededThisMonth} />
    <Amount
      value={row.underfunded}
      className={classnames({ 'tk-targets__amount--underfunded': row.underfunded > 0 })}
    />
    <td className="tk-targets__progress">
      {row.percentComplete === null ? '' : `${Math.round(row.percentComplete)}%`}
    </td>
  </tr>
);

export const TargetsComponent = ({ categoryFilterIds }: TargetsComponentProps) => {
  const [month, setMonth] = React.useState<DateWithoutTime>(() => getToday().startOfMonth());
  const [showWithoutTarget, setShowWithoutTarget] = React.useState<boolean>(() =>
    getToolkitStorageKey(SHOW_WITHOUT_TARGET_KEY, true),
  );
  const [showHidden, setShowHidden] = React.useState<boolean>(() =>
    getToolkitStorageKey(SHOW_HIDDEN_KEY, false),
  );

  const data = React.useMemo(
    () =>
      buildTargetsReport(getTargetCategories(month, { includeHidden: showHidden }), {
        showCategoriesWithoutTarget: showWithoutTarget,
        excludedCategoryIds: categoryFilterIds,
      }),
    [month, showHidden, showWithoutTarget, categoryFilterIds],
  );

  const isCurrentMonth = month.equalsByMonth(getToday());
  const buttonClasses = 'tk-button tk-button--hollow tk-button--small tk-button--text';

  return (
    <div className="tk-targets tk-flex tk-flex-column tk-flex-grow">
      <AdditionalReportSettings>
        <div className="tk-targets__month-picker tk-flex tk-align-items-center">
          <button
            className={buttonClasses}
            aria-label="Previous month"
            onClick={() => setMonth((current) => current.clone().subtractMonths(1))}
          >
            ‹
          </button>
          <span className="tk-targets__month-label">{localizedMonthAndYear(month)}</span>
          <button
            className={buttonClasses}
            aria-label="Next month"
            onClick={() => setMonth((current) => current.clone().addMonths(1))}
          >
            ›
          </button>
          {!isCurrentMonth && (
            <button className={buttonClasses} onClick={() => setMonth(getToday().startOfMonth())}>
              This month
            </button>
          )}
        </div>
        <LabeledCheckbox
          id="tk-targets-show-without-target"
          checked={showWithoutTarget}
          label="Show categories without a target"
          onChange={(e) => {
            setShowWithoutTarget(e.currentTarget.checked);
            setToolkitStorageKey(SHOW_WITHOUT_TARGET_KEY, e.currentTarget.checked);
          }}
        />
        <LabeledCheckbox
          id="tk-targets-show-hidden"
          checked={showHidden}
          label="Show hidden categories"
          onChange={(e) => {
            setShowHidden(e.currentTarget.checked);
            setToolkitStorageKey(SHOW_HIDDEN_KEY, e.currentTarget.checked);
          }}
        />
        <button
          className={classnames(buttonClasses, 'tk-targets__download')}
          onClick={() => downloadCsv(toCsv(data), `ynab-targets-${month.format('YYYY-MM')}.csv`)}
        >
          Download CSV
        </button>
      </AdditionalReportSettings>

      <div className="tk-targets__summary">
        {data.categoriesWithTarget} categories with a target, {data.categoriesWithoutTarget} without
      </div>

      <div className="tk-targets__table-container">
        <table className="tk-targets__table">
          <thead>
            <tr>
              <th className="tk-targets__name">Category</th>
              <th>Target</th>
              <th className="tk-targets__amount">Target Amount</th>
              <th>Target Date</th>
              <th className="tk-targets__amount">Assigned</th>
              <th className="tk-targets__amount">Activity</th>
              <th className="tk-targets__amount">Available</th>
              <th className="tk-targets__amount">Needed This Month</th>
              <th className="tk-targets__amount">Underfunded</th>
              <th className="tk-targets__amount">Progress</th>
            </tr>
          </thead>
          {data.groups.map((group) => (
            <tbody key={group.id}>
              <tr className="tk-targets__group-row">
                <td className="tk-targets__name" colSpan={4}>
                  {group.name}
                </td>
                <TotalsCells totals={group.totals} />
              </tr>
              {group.rows.map((row) => (
                <CategoryRow key={row.id} row={row} />
              ))}
            </tbody>
          ))}
          <tfoot>
            <tr className="tk-targets__total-row">
              <td className="tk-targets__name" colSpan={4}>
                Total
              </td>
              <TotalsCells totals={data.totals} />
            </tr>
          </tfoot>
        </table>
        {data.groups.length === 0 && (
          <div className="tk-targets__empty">No categories match the current settings.</div>
        )}
      </div>
    </div>
  );
};
