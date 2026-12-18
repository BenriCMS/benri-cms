import { createContext } from 'react';

// Shared by nested editing controls without coupling them to account setup.
export const DemoModeContext = createContext(false);
