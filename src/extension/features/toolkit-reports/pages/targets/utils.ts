/**
 * Pure helpers for the Targets report. Nothing in here touches YNAB's live app, so it can be
 * unit tested; `data.ts` is the only file that reads from YNAB and turns it into these inputs.
 * All amounts are YNAB "milliunits" (1000 = 1.00 in the plan's currency).
 */

/** YNAB's internal target type codes (`ynab.constants.SubCategoryGoalType`). */
export const TargetType = {
  MonthlyFunding: 'MF',
  Needed: 'NEED',
  TargetBalance: 'TB',
  TargetBalanceOnDate: 'TBD',
  DebtPayment: 'DEBT',
} as const;

const TARGET_TYPE_LABELS: Record<string, string> = {
  [TargetType.MonthlyFunding]: 'Monthly Savings Builder',
  [TargetType.Needed]: 'Needed For Spending',
  [TargetType.TargetBalance]: 'Savings Balance',
  [TargetType.TargetBalanceOnDate]: 'Savings Balance By Date',
  [TargetType.DebtPayment]: 'Monthly Debt Payment',
};

/** One category's figures for the selected month, as read from YNAB. */
export type TargetCategoryInput = {
  id: string;
  name: string;
  groupId: string;
  groupName: string;
  /** `null` when the category has no target. */
  goalType: string | null;
  goalTargetAmount: number;
  /** ISO date (`YYYY-MM-DD`) or `null` when the target has no date. */
  goalTargetDate: string | null;
  goalCadence: number | null;
  goalCadenceFrequency: number | null;
  isGoalSnoozed: boolean;
  /** Whether the target applies to the selected month (a target can start in a later month). */
  isGoalValidForMonth: boolean;
  assigned: number;
  activity: number;
  available: number;
  /** What YNAB asks you to assign this month to stay on track (YNAB's `goalTarget`). */
  neededThisMonth: number;
  /** What is still missing for this month (YNAB's `goalUnderFunded`). */
  underfunded: number;
  /** 0–100, or `null` when YNAB doesn't report it. */
  percentComplete: number | null;
};

export type TargetRow = TargetCategoryInput & {
  hasTarget: boolean;
  targetLabel: string;
};

export type Totals = {
  assigned: number;
  activity: number;
  available: number;
  neededThisMonth: number;
  underfunded: number;
};

export type TargetGroup = {
  id: string;
  name: string;
  rows: TargetRow[];
  totals: Totals;
};

export type TargetsReportData = {
  groups: TargetGroup[];
  totals: Totals;
  categoriesWithTarget: number;
  categoriesWithoutTarget: number;
};

export type BuildOptions = {
  showCategoriesWithoutTarget: boolean;
  /** Category ids the user unticked in the report's category filter. */
  excludedCategoryIds?: Set<string>;
};

const emptyTotals = (): Totals => ({
  assigned: 0,
  activity: 0,
  available: 0,
  neededThisMonth: 0,
  underfunded: 0,
});

function addToTotals(totals: Totals, row: TargetRow) {
  totals.assigned += row.assigned;
  totals.activity += row.activity;
  totals.available += row.available;
  totals.neededThisMonth += row.neededThisMonth;
  totals.underfunded += row.underfunded;
}

/**
 * Describes how often a target repeats, following YNAB's public API docs for `goal_cadence`:
 * 0 = none, 1 = monthly, 2 = weekly and 13 = yearly repeat every `frequency` periods;
 * 3–12 mean "every 2–11 months" and 14 means "every 2 years" (frequency is ignored for those).
 */
export function describeCadence(cadence: number | null, frequency: number | null): string | null {
  if (cadence === null || cadence === undefined || cadence === 0) {
    return null;
  }

  const every = frequency && frequency > 1 ? frequency : 1;
  switch (cadence) {
    case 1:
      return every === 1 ? 'Monthly' : `Every ${every} months`;
    case 2:
      return every === 1 ? 'Weekly' : `Every ${every} weeks`;
    case 13:
      return every === 1 ? 'Yearly' : `Every ${every} years`;
    case 14:
      return 'Every 2 years';
    default:
      if (cadence >= 3 && cadence <= 12) {
        return `Every ${cadence - 1} months`;
      }
      return null;
  }
}

/** A short human label such as "Needed For Spending · Yearly". Empty when there is no target. */
export function describeTarget(
  goalType: string | null,
  cadence: number | null,
  frequency: number | null,
): string {
  if (!goalType) {
    return '';
  }

  const typeLabel = TARGET_TYPE_LABELS[goalType] ?? goalType;
  const cadenceLabel = describeCadence(cadence, frequency);
  return cadenceLabel ? `${typeLabel} · ${cadenceLabel}` : typeLabel;
}

/**
 * Turns the raw per-category figures into report rows grouped by category group (keeping the
 * order the categories were given in), with per-group and overall totals.
 */
export function buildTargetsReport(
  categories: TargetCategoryInput[],
  { showCategoriesWithoutTarget, excludedCategoryIds }: BuildOptions,
): TargetsReportData {
  const groups = new Map<string, TargetGroup>();
  const totals = emptyTotals();
  let categoriesWithTarget = 0;
  let categoriesWithoutTarget = 0;

  for (const category of categories) {
    if (excludedCategoryIds?.has(category.id)) {
      continue;
    }

    const hasTarget = Boolean(category.goalType);
    if (hasTarget) {
      categoriesWithTarget++;
    } else {
      categoriesWithoutTarget++;
      if (!showCategoriesWithoutTarget) {
        continue;
      }
    }

    // A target that hasn't started yet (or no target at all) asks for nothing this month.
    const countsThisMonth = hasTarget && category.isGoalValidForMonth;
    const row: TargetRow = {
      ...category,
      neededThisMonth: countsThisMonth ? category.neededThisMonth : 0,
      underfunded: countsThisMonth ? category.underfunded : 0,
      percentComplete: hasTarget ? category.percentComplete : null,
      hasTarget,
      targetLabel: describeTarget(
        category.goalType,
        category.goalCadence,
        category.goalCadenceFrequency,
      ),
    };

    let group = groups.get(category.groupId);
    if (!group) {
      group = { id: category.groupId, name: category.groupName, rows: [], totals: emptyTotals() };
      groups.set(category.groupId, group);
    }

    group.rows.push(row);
    addToTotals(group.totals, row);
    addToTotals(totals, row);
  }

  return {
    groups: Array.from(groups.values()),
    totals,
    categoriesWithTarget,
    categoriesWithoutTarget,
  };
}

/** Milliunits as a plain decimal number for spreadsheets, e.g. 123450 -> "123.45". */
export function milliunitsToDecimalString(milliunits: number): string {
  // Divide via integers first so floating point doesn't produce things like 0.30000000000000004.
  const sign = milliunits < 0 ? '-' : '';
  const abs = Math.abs(Math.round(milliunits));
  const whole = Math.floor(abs / 1000);
  const fraction = String(abs % 1000)
    .padStart(3, '0')
    .replace(/0+$/, '');
  return `${sign}${whole}${fraction ? `.${fraction}` : ''}`;
}

function csvField(value: string): string {
  return /[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

export const CSV_HEADERS = [
  'Category Group',
  'Category',
  'Target Type',
  'Target Amount',
  'Target Date',
  'Assigned',
  'Activity',
  'Available',
  'Needed This Month',
  'Underfunded',
  'Percent Complete',
  'Snoozed',
];

/** Builds a CSV file (one line per category) from the report data. */
export function toCsv(data: TargetsReportData): string {
  const lines = [CSV_HEADERS.join(',')];

  for (const group of data.groups) {
    for (const row of group.rows) {
      lines.push(
        [
          group.name,
          row.name,
          row.targetLabel,
          row.hasTarget ? milliunitsToDecimalString(row.goalTargetAmount) : '',
          row.goalTargetDate ?? '',
          milliunitsToDecimalString(row.assigned),
          milliunitsToDecimalString(row.activity),
          milliunitsToDecimalString(row.available),
          milliunitsToDecimalString(row.neededThisMonth),
          milliunitsToDecimalString(row.underfunded),
          row.percentComplete === null ? '' : String(row.percentComplete),
          row.isGoalSnoozed ? 'Yes' : '',
        ]
          .map(csvField)
          .join(','),
      );
    }
  }

  return lines.join('\n');
}
