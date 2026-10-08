export function run(): void {
  internalHelper();
  internalArrow();
}
export const options = { enabled: true };
export const params = { count: 1 };

export class SampleClient {
  validateCode(): boolean {
    return true;
  }
}

export const checkSpamLock = (): boolean => true;

function internalHelper(): void {}
const internalArrow = (): void => {};

export { subHelper } from "./subHelper.js";
export * as subModule from "./subHelper.js";
