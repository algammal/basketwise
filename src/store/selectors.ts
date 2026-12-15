import { createSelector } from '@reduxjs/toolkit';
import type { RootState } from './index';
import { getActualSpendingByCategory, getTotalActualSpending, getTotalPlannedSpending, filterReceiptsForMonth } from '../utils/finance/spending';
import { getAvailableBudget, getProjectedSpending, getProjectedBalance, getBudgetUtilization, getBudgetStatus, type BudgetSnapshot } from '../utils/finance/budget';
import {
  confirmedReceiptsForMonth,
  getCategorySpend,
  getDailyBurn,
  getEssentialsSharePercent,
  getPriceMovements,
  getProjectedSurplusPercent,
  getRecentReceipts,
  getSupermarketSpend,
  getWeeklySpend,
} from '../utils/finance/dashboard';
import { currentMonthIso } from '../utils/formatting/date';

const selectBudgetState = (state: RootState) => state.budget;
const selectReceiptsState = (state: RootState) => state.receipts;
const selectPlanningState = (state: RootState) => state.planning;
const selectProductsState = (state: RootState) => state.products;
const selectSupermarketsState = (state: RootState) => state.supermarkets;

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

/**
 * Everything the overview dashboard renders, computed entirely from scanned
 * receipts. With no receipts yet every figure is zero and every list empty,
 * which is what lets the screen show a genuine "nothing scanned yet" state
 * instead of placeholder numbers.
 */
export const selectDashboard = createSelector(
  [selectBudgetState, selectReceiptsState, selectProductsState, selectSupermarketsState],
  (budget, receipts, products, supermarkets) => {
    const month = budget.currentBudget?.month ?? currentMonthIso();
    const monthlyBudget = budget.currentBudget?.monthlyAmount ?? 0;

    const monthReceipts = confirmedReceiptsForMonth(receipts.receipts, month);
    const totalSpent = monthReceipts.reduce((sum, receipt) => sum + receipt.totalAmount, 0);
    const categorySpend = getCategorySpend(monthReceipts, receipts.itemsByReceiptId, products.products);

    return {
      month,
      hasReceipts: receipts.receipts.length > 0,
      monthlyBudget,
      totalSpent,
      remaining: monthlyBudget - totalSpent,
      spentPercent: monthlyBudget > 0 ? Math.min(100, (totalSpent / monthlyBudget) * 100) : 0,
      dailyBurn: getDailyBurn(totalSpent, month),
      projectedSurplusPercent: getProjectedSurplusPercent(totalSpent, monthlyBudget, month),
      weeklySpend: getWeeklySpend(receipts.receipts, month),
      categorySpend,
      topCategories: categorySpend.slice(0, 3),
      essentialsSharePercent: getEssentialsSharePercent(categorySpend),
      supermarketSpend: getSupermarketSpend(monthReceipts, supermarkets.supermarkets),
      priceMovements: getPriceMovements(products.priceObservations, products.products),
      recentReceipts: getRecentReceipts(receipts.receipts),
    };
  },
);
