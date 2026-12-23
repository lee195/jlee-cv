export interface CourtCalculation {
  playerCount: number
  baseCourts: number
  leftoverPlayers: number
  canAddExtraCourt: boolean
  extraCourtApplied: boolean
  courtCount: number
}

/**
 * Calculates required courts from attending player count:
 * - 1 court per full group of 4 players
 * - Optional +1 court when leftover players > 1 and < 4 (i.e. 2 or 3)
 */
export function calculateRequiredCourts(
  playerCount: number,
  extraCourtForRemainder: boolean
): CourtCalculation {
  const safePlayers = Number.isFinite(playerCount) && playerCount > 0
    ? Math.floor(playerCount)
    : 0
  const baseCourts = Math.floor(safePlayers / 4)
  const leftoverPlayers = safePlayers % 4
  const canAddExtraCourt = leftoverPlayers > 1 && leftoverPlayers < 4
  const extraCourtApplied = canAddExtraCourt && Boolean(extraCourtForRemainder)

  return {
    playerCount: safePlayers,
    baseCourts,
    leftoverPlayers,
    canAddExtraCourt,
    extraCourtApplied,
    courtCount: baseCourts + (extraCourtApplied ? 1 : 0)
  }
}
