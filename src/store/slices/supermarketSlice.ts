import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Supermarket } from '../../types/entities';
import { SAMPLE_SUPERMARKETS } from '../../constants/supermarkets';

interface SupermarketState {
  supermarkets: Supermarket[];
}

const initialState: SupermarketState = {
  supermarkets: SAMPLE_SUPERMARKETS,
};

const supermarketSlice = createSlice({
  name: 'supermarkets',
  initialState,
  reducers: {
    addSupermarket(state, action: PayloadAction<Supermarket>) {
      const existingIndex = state.supermarkets.findIndex((s) => s.id === action.payload.id);
      if (existingIndex >= 0) {
        state.supermarkets[existingIndex] = action.payload;
      } else {
        state.supermarkets.push(action.payload);
      }
    },
  },
});

export const { addSupermarket } = supermarketSlice.actions;
export default supermarketSlice.reducer;
