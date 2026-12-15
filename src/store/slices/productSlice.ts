import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Product, ProductPriceObservation, ProductPreference } from '../../types/entities';

interface ProductState {
  products: Product[];
  priceObservations: ProductPriceObservation[];
  preferences: Record<string, ProductPreference>;
}

/** Empty by design — every product and price point comes from a scanned receipt. */
const initialState: ProductState = {
  products: [],
  priceObservations: [],
  preferences: {},
};

const productSlice = createSlice({
  name: 'products',
  initialState,
  reducers: {
    addProduct(state, action: PayloadAction<Product>) {
      const existingIndex = state.products.findIndex((p) => p.id === action.payload.id);
      if (existingIndex >= 0) {
        state.products[existingIndex] = action.payload;
      } else {
        state.products.push(action.payload);
      }
    },
    addPriceObservation(state, action: PayloadAction<ProductPriceObservation>) {
      state.priceObservations.push(action.payload);
    },
    setFavorite(state, action: PayloadAction<{ productId: string; isFavorite: boolean }>) {
      const pref = state.preferences[action.payload.productId] ?? {
        productId: action.payload.productId,
        isFavorite: false,
        isMustBuy: false,
      };
      pref.isFavorite = action.payload.isFavorite;
      state.preferences[action.payload.productId] = pref;
    },
    setMustBuy(state, action: PayloadAction<{ productId: string; isMustBuy: boolean }>) {
      const pref = state.preferences[action.payload.productId] ?? {
        productId: action.payload.productId,
        isFavorite: false,
        isMustBuy: false,
      };
      pref.isMustBuy = action.payload.isMustBuy;
      state.preferences[action.payload.productId] = pref;
    },
  },
});

export const { addProduct, addPriceObservation, setFavorite, setMustBuy } = productSlice.actions;
export default productSlice.reducer;
