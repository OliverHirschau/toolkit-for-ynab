import type { DateWithoutTime } from '../window/ynab-utilities';

export interface YNABSubCategory {
  entityId?: string;
  masterCategoryId?: string;
  note: string;
  sortableIndex: number;
  /** Target type code (`ynab.constants.SubCategoryGoalType`), `null` when there is no target. */
  goalType?: string | null;
  goalTargetAmount?: number;
  goalTargetDate?: DateWithoutTime | null;
  /** See `describeCadence` in toolkit-reports/pages/targets/utils.ts for the meaning of values. */
  goalCadence?: number | null;
  goalCadenceFrequency?: number | null;
  isHidden?: boolean;
  isTombstone: boolean;
  internalName: string;
  name: string;
}

/** A category's figures for one month. Verified live (Dec 2026) to match the Plan screen. */
export interface YNABMonthlySubCategoryBudgetCalculation {
  budgeted: number;
  /** Equals the Plan screen's "Activity". */
  outflows: number;
  /** Equals the Plan screen's "Available". */
  balance: number;
  /** Amount to assign this month to stay on target. */
  goalTarget: number;
  goalUnderFunded: number;
  goalPercentageComplete: number;
  goalOverallLeft: number;
  isGoalValidForMonth: boolean;
}

export interface YNABMonthlySubCategoryBudget {
  /** Formatted as `mcb/YYYY-MM/<subCategoryId>`. */
  entityId: string;
  subCategoryId: string;
  monthlyBudgetId: string;
  budgeted: number;
  isGoalSnoozed: boolean;
  monthlySubCategoryBudgetCalculation?: YNABMonthlySubCategoryBudgetCalculation | null;
}
