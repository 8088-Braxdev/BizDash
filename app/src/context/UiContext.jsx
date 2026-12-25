import { createContext, useContext } from "react";

// Shared UI actions: tab navigation, opening the upgrade panel from anywhere,
// and starting the guided tour again from Settings.
export const UiContext = createContext({
  navigate: () => {},
  openUpgrade: () => {},
  startTour: () => {},
  restartTour: () => {},
});

export function useUi() {
  return useContext(UiContext);
}
