import { createSelector } from '@reduxjs/toolkit';
import type { RootState } from './index';
import { getActualSpendingByCategory, getTotalActualSpending, getTotalPlannedSpending, filterReceiptsForMonth } from '../utils/finance/spending';
import { getAvailableBudget, getProjectedSpending, getProjectedBalance, getBudgetUtilization, getBudgetStatus, type BudgetSnapshot } from '../utils/finance/budget';
import { currentMonthIso } from '../utils/formatting/date';

const selectBudgetState = (state: RootState) => state.budget;
const selectReceiptsState = (state: RootState) => state.receipts;
const selectPlanningState = (state: RootState) => state.planning;
const selectProductsState = (state: RootState) => state.products;

/**
 * Memoized with createSelector — returns a fresh object every time it's
 * recomputed, so without memoization useSelector would see a new reference
 * on every store update and warn about (or cause) unnecessary rerenders.
 */
export const selectBudgetSnapshot = createSelector(
  [selectBudgetState, selectReceiptsState, selectPlanningState],
  (budget, receipts, planning): BudgetSnapshot => {
    const month = budget.currentBudget?.month ?? currentMonthIso();
    const receiptsThisMonth = filterReceiptsForMonth(receipts.receipts, month);
    const planItems = planning.plans.find((p) => p.id === planning.activePlanId)?.items ?? [];

    return {
      monthlyBudget: budget.currentBudget?.monthlyAmount ?? 0,
      actualSpending: getTotalActualSpending(receiptsThisMonth),
      plannedSpending: getTotalPlannedSpending(planItems),
    };
  },
);

export const selectBudgetDerived = createSelector([selectBudgetSnapshot], (snapshot) => ({
  snapshot,
  availableBudget: getAvailableBudget(snapshot),
  projectedSpending: getProjectedSpending(snapshot),
  projectedBalance: getProjectedBalance(snapshot),
  utilizationPercent: getBudgetUtilization(snapshot),
  status: getBudgetStatus(snapshot),
}));

export const selectCategorySpending = createSelector(
  [selectReceiptsState, selectProductsState],
  (receipts, products) => {
    const categoryOfProduct = (productId: string) => products.products.find((p) => p.id === productId)?.categoryId;
    return getActualSpendingByCategory(receipts.receipts, receipts.itemsByReceiptId, categoryOfProduct);
  },
);
