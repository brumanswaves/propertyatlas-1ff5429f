// Only loaded by the loopback race fixture with its fake auth and intercepted checkout.
export { stage } from "../../src/lib/buyerJourney";
export function useOrdersOpen() {
  return true;
}
