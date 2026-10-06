import { createContext, useContext } from 'react';

/** Whether Tesni the cat is out on the home page's Workshop cards, and the switch. */
export interface Tesni {
  out: boolean;
  toggle: () => void;
}

/** Off, with a switch that does nothing, outside the site's shell (which provides the real one). */
export const TesniContext = createContext<Tesni>({ out: false, toggle: () => {} });

export function useTesni(): Tesni {
  return useContext(TesniContext);
}
