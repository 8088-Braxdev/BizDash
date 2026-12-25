const TOUR_KEY = "bizdash_tour_done_v1";

export function isTourDone() {
  try {
    return localStorage.getItem(TOUR_KEY) === "1";
  } catch (error) {
    console.error(error);
    return true;
  }
}

export function markTourDone() {
  try {
    localStorage.setItem(TOUR_KEY, "1");
  } catch (error) {
    console.error(error);
  }
}

export function resetTour() {
  try {
    localStorage.removeItem(TOUR_KEY);
  } catch (error) {
    console.error(error);
  }
}
