/** Up to this amount in DKK, the øre are shown. */
const MAX_DKK_WITH_DECIMALS = 100;

export function dkkDecimals(dkk: number): number {
  return Math.abs(dkk) < MAX_DKK_WITH_DECIMALS ? 2 : 0;
}
