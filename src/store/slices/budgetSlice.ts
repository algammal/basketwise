import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { HouseholdBudget } from '../../types/entities';
import { currentMonthIso } from '../../utils/formatting/date';

interface BudgetState {
  currentBudget: HouseholdBudget | null;
  history: HouseholdBudget[];
}

/**
 * A budget is something the user sets, not something scanned — so it starts
 * at zero for the current month (editable on the Budget screen) rather than
 * with an invented amount. All *spending* against it comes from receipts.
 */
const initialState: BudgetState = {
  currentBudget: {
    id: 'budget-current',
    userId: 'local',
    month: currentMonthIso(),
    monthlyAmount: 0,
    currency: 'EGP',
    categoryAllocations: [],
  },
  history: [],
};

const budgetSlice = createSlice({
  name: 'budget',
  initialState,
  reducers: {
    setBudget(state, action: PayloadAction<HouseholdBudget>) {
      if (state.currentBudget && state.currentBudget.month !== action.payload.month) {
        state.history.push(state.currentBudget);
      }
      state.currentBudget = action.payload;
    },
    updateMonthlyAmount(state, action: PayloadAction<number>) {
      if (state.currentBudget) {
        state.currentBudget.monthlyAmount = action.payload;
      }
    },
    updateCategoryAllocation(
      state,
      action: PayloadAction<{ categoryId: string; allocatedAmount: number }>,
    ) {
      if (!state.currentBudget) return;
      const existing = state.currentBudget.categoryAllocations.find(
        (c) => c.categoryId === action.payload.categoryId,
      );
      if (existing) {
        existing.allocatedAmount = action.payload.allocatedAmount;
      } else {
        state.currentBudget.categoryAllocations.push({
          categoryId: action.payload.categoryId as HouseholdBudget['categoryAllocations'][number]['categoryId'],
          allocatedAmount: action.payload.allocatedAmount,
        });
      }
    },
  },
});

export const { setBudget, updateMonthlyAmount, updateCategoryAllocation } = budgetSlice.actions;
export default budgetSlice.reducer;
