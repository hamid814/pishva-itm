import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

import authSlice from './slices/authSlice';

const slices = [authSlice];

export const useStore = create(
  devtools(
    (...args) => Object.assign({}, ...slices.map((slice) => slice(...args))),
    { name: 'PishvaStore' },
  ),
);
