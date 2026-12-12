import { create } from 'zustand';
import { devtools } from 'zustand/middleware';

import authSlice from './slices/authSlice';
import { themeSlice } from './slices/themeSlice';

const slices = [authSlice, themeSlice];

export const useStore = create(
  devtools(
    (...args) => Object.assign({}, ...slices.map((slice) => slice(...args))),
    { name: 'PishvaStore' },
  ),
);
