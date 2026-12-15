import type { YNABAccount } from '../../data/account';
import type { YNABPayeeCollection } from '../../data/payee-collection';
import type { YNABTransaction } from '../../data/transaction';
import type { YNABTransactionCollection } from '../../data/transaction-collection';
import type { YNABMasterCategory } from '../../data/master-category';
import type { YNABMonthlySubCategoryBudget, YNABSubCategory } from '../../data/sub-category';
import type { DateWithoutTime } from '../ynab-utilities';

export interface YNABEntityManager {
  getAccountById(entityId: string): YNABAccount;
  getAllMonthlyBudgets(): { entityId: string }[];
  getMonthlyBudgetCalculationByMonthlyBudgetId(monthlyBudgetId: string): any;
  getAllNonTombstonedMasterCategories(): YNABMasterCategory[];
  getSubCategoriesByMasterCategoryId(masterCategoryId: string): YNABSubCategory[];
  getMonthlySubCategoryBudgetsByMonth(month: DateWithoutTime): YNABMonthlySubCategoryBudget[];
  getTransactionById(transactionId: string): YNABTransaction;
  getSubTransactionsBySubCategoryId(subCategoryId: string): YNABTransaction[];
  getTransactionsBySubCategoryId(subCategoryId: string): YNABTransaction[];
  transactionsCollection: YNABTransactionCollection;
  payeesCollection: YNABPayeeCollection;
  performAsSingleChangeSet(changeSetFunction: () => void): void;
}
