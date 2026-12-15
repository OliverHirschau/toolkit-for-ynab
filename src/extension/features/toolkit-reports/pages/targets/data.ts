import { getEntityManager } from 'toolkit/extension/utils/ynab';
import type { DateWithoutTime } from 'toolkit/types/ynab/window/ynab-utilities';
import type { YNABMonthlySubCategoryBudget } from 'toolkit/types/ynab/data/sub-category';
import type { TargetCategoryInput } from './utils';

/**
 * Reads every visible category's target and monthly figures for `month` from YNAB's entity
 * manager. This works on any page (it doesn't need the Plan screen to be open), unlike the
 * budget service's `budgetMonthDisplayItems`. The fields used were checked against the live
 * Plan screen; every access is guarded because YNAB can rename them without warning.
 */
export function getTargetCategories(
  month: DateWithoutTime,
  { includeHidden }: { includeHidden: boolean },
): TargetCategoryInput[] {
  const entityManager = getEntityManager();
  if (!entityManager?.getAllNonTombstonedMasterCategories) {
    return [];
  }

  const monthBudgets = new Map<string, YNABMonthlySubCategoryBudget>();
  (entityManager.getMonthlySubCategoryBudgetsByMonth?.(month) ?? []).forEach((budget) => {
    monthBudgets.set(budget.subCategoryId, budget);
  });

  const masterCategories = entityManager
    .getAllNonTombstonedMasterCategories()
    .filter(
      (masterCategory) =>
        !masterCategory.isInternalMasterCategory?.() && !masterCategory.isHiddenMasterCategory?.(),
    )
    .sort((a, b) => a.sortableIndex - b.sortableIndex);

  const categories: TargetCategoryInput[] = [];
  for (const masterCategory of masterCategories) {
    const subCategories = (
      entityManager.getSubCategoriesByMasterCategoryId(masterCategory.entityId) ?? []
    )
      .filter((subCategory) => !subCategory.isTombstone && (includeHidden || !subCategory.isHidden))
      .sort((a, b) => a.sortableIndex - b.sortableIndex);

    for (const subCategory of subCategories) {
      if (!subCategory.entityId) {
        continue;
      }

      const monthBudget = monthBudgets.get(subCategory.entityId);
      const calculation = monthBudget?.monthlySubCategoryBudgetCalculation;

      categories.push({
        id: subCategory.entityId,
        name: subCategory.name,
        groupId: masterCategory.entityId,
        groupName: masterCategory.name,
        goalType: subCategory.goalType || null,
        goalTargetAmount: subCategory.goalTargetAmount ?? 0,
        goalTargetDate: subCategory.goalTargetDate?.toISOString?.() ?? null,
        goalCadence: subCategory.goalCadence ?? null,
        goalCadenceFrequency: subCategory.goalCadenceFrequency ?? null,
        isGoalSnoozed: Boolean(monthBudget?.isGoalSnoozed),
        isGoalValidForMonth: Boolean(calculation?.isGoalValidForMonth),
        assigned: calculation?.budgeted ?? monthBudget?.budgeted ?? 0,
        activity: calculation?.outflows ?? 0,
        available: calculation?.balance ?? 0,
        neededThisMonth: calculation?.goalTarget ?? 0,
        underfunded: calculation?.goalUnderFunded ?? 0,
        percentComplete:
          typeof calculation?.goalPercentageComplete === 'number'
            ? calculation.goalPercentageComplete
            : null,
      });
    }
  }

  return categories;
}
