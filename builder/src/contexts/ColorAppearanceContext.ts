import { createContext, useContext } from 'react';

export type ColorAppearanceMode = 'light' | 'dark';
export const ColorAppearanceContext = createContext<{
  enabled: boolean;
  mode: ColorAppearanceMode;
  previewMode?: ColorAppearanceMode;
  setMode: (mode: ColorAppearanceMode) => void;
}>({ enabled: false, mode: 'light', setMode: () => {} });

export const useColorAppearance = () => useContext(ColorAppearanceContext);
