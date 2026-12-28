import type { MatchSlot, SeatSide, TournamentState, TournamentStatus } from '../types.ts';

export type RoundKey = 'R64' | 'R32' | 'R16' | 'QF' | 'SF' | 'FINAL';

export const ROUND_COUNTS: Record<RoundKey, number> = {
  R64: 32,
  R32: 16,
  R16: 8,
  QF: 4,
  SF: 2,
  FINAL: 1,
};

const NEXT_ROUND: Record<RoundKey, RoundKey | null> = {
  R64: 'R32',
  R32: 'R16',
  R16: 'QF',
  QF: 'SF',
  SF: 'FINAL',
  FINAL: null,
};

export const MAX_COMPETITORS = 64;
export const MAX_NAME_LENGTH = 80;

export function makeMatchKey(round: RoundKey, index: number): string {
  return `${round}_${index}`;
}

export function makeSeatDomKey(matchIndex: number, seatSide: SeatSide): string {
  return `R64_${matchIndex}_${seatSide}`;
}

export function parseMatchKey(matchKey: string): { round: RoundKey; index: number } | null {
  const parts = matchKey.split('_');
  if (parts.length !== 2) return null;
  const round = parts[0] as RoundKey;
  const index = Number.parseInt(parts[1], 10);
  if (!(round in ROUND_COUNTS) || Number.isNaN(index) || index < 0 || index >= ROUND_COUNTS[round]) {
    return null;
  }
  return { round, index };
}

export function sanitizeCompetitorName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').slice(0, MAX_NAME_LENGTH);
}

export function sanitizeRoulettePool(labels: string[]): string[] {
  const cleaned: string[] = [];
  for (const label of labels) {
    const clean = sanitizeCompetitorName(label);
    if (clean.length > 0) {
      cleaned.push(clean);
      if (cleaned.length >= MAX_COMPETITORS) break;
    }
  }
  return cleaned;
}

/**
 * Generates the canonical 63-match single-elimination bracket map for 64 competitors.
 */
export function createEmptyMatches(): Record<string, MatchSlot> {
  const matches: Record<string, MatchSlot> = {};
  (Object.keys(ROUND_COUNTS) as RoundKey[]).forEach((round) => {
    const count = ROUND_COUNTS[round];
    for (let i = 0; i < count; i++) {
      matches[makeMatchKey(round, i)] = { slotA: '', slotB: '', winner: '' };
    }
  });
  return matches;
}

export function createEmptyTournamentState(): TournamentState {
  return {
    exists: false,
    status: 'draft',
    pendingMatchIndex: -1,
    matches: createEmptyMatches(),
    champion: '',
    roulettePool: [],
    drawCount: 0,
    ownerUid: '',
  };
}

/**
 * Ensures any Firestore match map has all 63 keys normalized safely.
 */
export function normalizeMatches(raw: unknown): Record<string, MatchSlot> {
  const base = createEmptyMatches();
  if (!raw || typeof raw !== 'object') return base;
  const record = raw as Record<string, Partial<MatchSlot>>;
  for (const key of Object.keys(base)) {
    const incoming = record[key];
    if (incoming && typeof incoming === 'object') {
      base[key] = {
        slotA: typeof incoming.slotA === 'string' ? incoming.slotA.slice(0, MAX_NAME_LENGTH) : '',
        slotB: typeof incoming.slotB === 'string' ? incoming.slotB.slice(0, MAX_NAME_LENGTH) : '',
        winner: incoming.winner === 'A' || incoming.winner === 'B' ? incoming.winner : '',
      };
    }
  }
  return base;
}

export interface DrawTarget {
  matchIndex: number;
  seatSide: SeatSide;
  nextPendingMatchIndex: number;
  opponentName: string;
  groupIndex?: number;
}

function getEffectiveSeededPot(p: { pot?: number; rank?: number }): 1 | 2 | 3 | null {
  const rawPot =
    typeof p.pot === 'number'
      ? p.pot
      : typeof p.rank === 'number' && p.rank >= 1 && p.rank <= 64
        ? Math.floor((p.rank - 1) / 8) + 1
        : null;
  if (rawPot === 1 || rawPot === 2 || rawPot === 3) return rawPot;
  return null;
}

/**
 * Smart Group-Separated & Randomly Positioned Bracket Placement for live crystal-bowl draws:
 * - Pot 1 (RANK 1), Pot 2 (RANK 2), Pot 3 (RANK 3):
 *   1. Strictly 1 player per pot per Group (A..H) with wing (#1/#2) & quadrant (#1-#4) separation.
 *   2. Inside their assigned group, placed at a RANDOM match (0..3) and RANDOM side (A/B).
 *   3. NEVER placed in the same Round-1 match as another RANK 1, RANK 2, or RANK 3 player.
 * - Pots 4–8 (Normal) & unranked:
 *   Placed purely randomly across remaining seats while preserving enough open unseeded matches
 *   in every group so all 3 seeded tiers can still claim 3 distinct Round-1 matches in any draw order.
 */
export function pickProtectedDrawTarget(
  matches: Record<string, MatchSlot>,
  pot?: number | null,
  participants: ReadonlyArray<{
    matchIndex: number;
    seatSide: SeatSide;
    pot?: number;
    rank?: number;
  }> = []
): DrawTarget | null {
  const groupSeededPots: Array<Set<1 | 2 | 3>> = Array.from({ length: 8 }, () => new Set());
  const groupSeededOffsets: Array<Set<number>> = Array.from({ length: 8 }, () => new Set());

  for (const p of participants) {
    if (p.matchIndex < 0 || p.matchIndex >= 32) continue;
    const seededPot = getEffectiveSeededPot(p);
    if (!seededPot) continue;
    const g = Math.floor(p.matchIndex / 4);
    const off = p.matchIndex % 4;
    const m = matches[makeMatchKey('R64', p.matchIndex)];
    const occupant = p.seatSide === 'A' ? m?.slotA : m?.slotB;
    if (!occupant) continue;
    groupSeededPots[g].add(seededPot);
    groupSeededOffsets[g].add(off);
  }

  const isSeededRequest = pot === 1 || pot === 2 || pot === 3;

  if (isSeededRequest) {
    const eligibleGroups: number[] = [];
    const wingCounts: [number, number] = [0, 0];
    const quadCounts: [number, number, number, number] = [0, 0, 0, 0];

    for (let g = 0; g < 8; g++) {
      const hasSamePot = groupSeededPots[g].has(pot);
      if (hasSamePot) {
        wingCounts[g < 4 ? 0 : 1]++;
        quadCounts[Math.floor(g / 2)]++;
        continue;
      }
      // Must have at least 1 Round-1 match in this group with NO seeded player and at least 1 empty seat
      let hasFreeUnseededMatch = false;
      for (let off = 0; off < 4; off++) {
        if (groupSeededOffsets[g].has(off)) continue;
        const m = matches[makeMatchKey('R64', g * 4 + off)];
        if (!m?.slotA || !m?.slotB) {
          hasFreeUnseededMatch = true;
          break;
        }
      }
      if (hasFreeUnseededMatch) {
        eligibleGroups.push(g);
      }
    }

    if (eligibleGroups.length > 0) {
      // 1. Prefer least-populated wing (A–D vs E–H) for this pot
      const minWing = Math.min(...eligibleGroups.map((g) => wingCounts[g < 4 ? 0 : 1]));
      const wingFiltered = eligibleGroups.filter((g) => wingCounts[g < 4 ? 0 : 1] === minWing);

      // 2. Among those, prefer least-populated quadrant (Q0..Q3) for this pot
      const minQuad = Math.min(...wingFiltered.map((g) => quadCounts[Math.floor(g / 2)]));
      const quadFiltered = wingFiltered.filter((g) => quadCounts[Math.floor(g / 2)] === minQuad);

      // 3. Pick a random optimal group
      const chosenGroup = quadFiltered[Math.floor(Math.random() * quadFiltered.length)];

      // 4. Inside chosenGroup, pick a RANDOM open seat (any unseeded match 0..3, random side A/B)
      const validSeats: Array<{ matchIndex: number; seatSide: SeatSide; opponentName: string }> =
        [];
      for (let off = 0; off < 4; off++) {
        if (groupSeededOffsets[chosenGroup].has(off)) continue;
        const matchIndex = chosenGroup * 4 + off;
        const m = matches[makeMatchKey('R64', matchIndex)];
        if (!m?.slotA) {
          validSeats.push({ matchIndex, seatSide: 'A', opponentName: m?.slotB ?? '' });
        }
        if (!m?.slotB) {
          validSeats.push({ matchIndex, seatSide: 'B', opponentName: m?.slotA ?? '' });
        }
      }

      const pick = validSeats[Math.floor(Math.random() * validSeats.length)];
      return {
        matchIndex: pick.matchIndex,
        seatSide: pick.seatSide,
        nextPendingMatchIndex: -1,
        opponentName: pick.opponentName,
        groupIndex: chosenGroup,
      };
    }

    // Never violate the strict 1-per-group rule for Pots 1, 2, or 3 by falling through to random placement.
    return null;
  }

  // Pots 4–8 (Normal) & unranked: random across seats while guaranteeing remaining unseeded matches
  // stay available for any not-yet-drawn RANK 1, RANK 2, and RANK 3 slots inside each group.
  const guardedOpenSeats: Array<{ matchIndex: number; seatSide: SeatSide; opponentName: string }> =
    [];
  for (let g = 0; g < 8; g++) {
    const remainingSeededNeeded = 3 - groupSeededPots[g].size;
    for (let off = 0; off < 4; off++) {
      const matchIndex = g * 4 + off;
      const m = matches[makeMatchKey('R64', matchIndex)];
      const sides: SeatSide[] = ['A', 'B'];
      for (const side of sides) {
        const occupied = side === 'A' ? Boolean(m?.slotA) : Boolean(m?.slotB);
        if (occupied) continue;

        let openUnseededMatchesAfter = 0;
        for (let otherOff = 0; otherOff < 4; otherOff++) {
          if (groupSeededOffsets[g].has(otherOff)) continue;
          const om = matches[makeMatchKey('R64', g * 4 + otherOff)];
          const hasA = Boolean(om?.slotA) || (otherOff === off && side === 'A');
          const hasB = Boolean(om?.slotB) || (otherOff === off && side === 'B');
          if (!hasA || !hasB) openUnseededMatchesAfter++;
        }

        if (openUnseededMatchesAfter >= remainingSeededNeeded) {
          guardedOpenSeats.push({
            matchIndex,
            seatSide: side,
            opponentName: side === 'A' ? m?.slotB ?? '' : m?.slotA ?? '',
          });
        }
      }
    }
  }

  if (guardedOpenSeats.length > 0) {
    const pick = guardedOpenSeats[Math.floor(Math.random() * guardedOpenSeats.length)];
    return {
      matchIndex: pick.matchIndex,
      seatSide: pick.seatSide,
      nextPendingMatchIndex: -1,
      opponentName: pick.opponentName,
      groupIndex: Math.floor(pick.matchIndex / 4),
    };
  }

  // Safety fallback if extra unseeded players exceed 40 or legacy data filled reserved slots
  const anyOpenSeats: Array<{ matchIndex: number; seatSide: SeatSide; opponentName: string }> = [];
  for (let i = 0; i < 32; i++) {
    const m = matches[makeMatchKey('R64', i)];
    if (!m?.slotA) {
      anyOpenSeats.push({ matchIndex: i, seatSide: 'A', opponentName: m?.slotB ?? '' });
    }
    if (!m?.slotB) {
      anyOpenSeats.push({ matchIndex: i, seatSide: 'B', opponentName: m?.slotA ?? '' });
    }
  }

  if (anyOpenSeats.length > 0) {
    const pick = anyOpenSeats[Math.floor(Math.random() * anyOpenSeats.length)];
    return {
      matchIndex: pick.matchIndex,
      seatSide: pick.seatSide,
      nextPendingMatchIndex: -1,
      opponentName: pick.opponentName,
      groupIndex: Math.floor(pick.matchIndex / 4),
    };
  }

  return null;
}

/**
 * Smart randomized consecutive-pair placement:
 * - Spin 1 -> random empty R64 match m, Seat A (pendingMatchIndex becomes m)
 * - Spin 2 -> same match m, Seat B (pendingMatchIndex resets to -1)
 * - Spin 3 -> random remaining empty R64 match m2, Seat A, etc.
 * Guarantees 1st vs 2nd, 3rd vs 4th, ..., 63rd vs 64th while distributing
 * every rival pair unpredictably across the 32 Round-of-64 brackets.
 */
export function pickNextDrawTarget(
  matches: Record<string, MatchSlot>,
  pendingMatchIndex: number
): DrawTarget | null {
  // Complete an open pair first
  if (pendingMatchIndex >= 0 && pendingMatchIndex < 32) {
    const pendingKey = makeMatchKey('R64', pendingMatchIndex);
    const pendingMatch = matches[pendingKey];
    if (pendingMatch && pendingMatch.slotA && !pendingMatch.slotB) {
      return {
        matchIndex: pendingMatchIndex,
        seatSide: 'B',
        nextPendingMatchIndex: -1,
        opponentName: pendingMatch.slotA,
        groupIndex: Math.floor(pendingMatchIndex / 4),
      };
    }
  }

  // Otherwise pick a random completely empty R64 matchup (0..31)
  const emptyIndices: number[] = [];
  for (let i = 0; i < 32; i++) {
    const m = matches[makeMatchKey('R64', i)];
    if (!m || (!m.slotA && !m.slotB)) {
      emptyIndices.push(i);
    }
  }

  if (emptyIndices.length > 0) {
    const randomIdx = emptyIndices[Math.floor(Math.random() * emptyIndices.length)];
    return {
      matchIndex: randomIdx,
      seatSide: 'A',
      nextPendingMatchIndex: randomIdx,
      opponentName: '',
      groupIndex: Math.floor(randomIdx / 4),
    };
  }

  // Safety fallback: if any half-filled match exists due to out-of-band edit, complete it
  for (let i = 0; i < 32; i++) {
    const m = matches[makeMatchKey('R64', i)];
    if (m && !m.slotA) {
      return {
        matchIndex: i,
        seatSide: 'A',
        nextPendingMatchIndex: m.slotB ? -1 : i,
        opponentName: m.slotB,
        groupIndex: Math.floor(i / 4),
      };
    }
    if (m && !m.slotB) {
      return {
        matchIndex: i,
        seatSide: 'B',
        nextPendingMatchIndex: -1,
        opponentName: m.slotA,
        groupIndex: Math.floor(i / 4),
      };
    }
  }

  return null;
}

/**
 * Counts how many Round-of-64 seats are currently occupied (0..64).
 */
export function countFilledSeats(matches: Record<string, MatchSlot>): number {
  let filled = 0;
  for (let i = 0; i < 32; i++) {
    const m = matches[makeMatchKey('R64', i)];
    if (m?.slotA) filled++;
    if (m?.slotB) filled++;
  }
  return filled;
}

/**
 * Clears any stale downstream round slots and winners when an upstream match result changes.
 */
function clearDownstreamSlot(
  matches: Record<string, MatchSlot>,
  round: RoundKey,
  index: number,
  side: SeatSide
): boolean {
  const key = makeMatchKey(round, index);
  const current = matches[key];
  if (!current) return false;

  const updated: MatchSlot = { ...current };
  if (side === 'A') {
    updated.slotA = '';
  } else {
    updated.slotB = '';
  }

  let clearedChampion = false;
  if (updated.winner === side) {
    updated.winner = '';
    const nextRound = NEXT_ROUND[round];
    if (nextRound) {
      const parentIdx = Math.floor(index / 2);
      const parentSide: SeatSide = index % 2 === 0 ? 'A' : 'B';
      if (clearDownstreamSlot(matches, nextRound, parentIdx, parentSide)) {
        clearedChampion = true;
      }
    } else if (round === 'FINAL') {
      clearedChampion = true;
    }
  }

  matches[key] = updated;
  return clearedChampion;
}

/**
 * Advances a competitor from a match into the next round (or crowns the Tournament Champion).
 * Clicking an already-selected winner toggles the selection off and cleans downstream rounds.
 */
export function applyMatchWinner(
  currentMatches: Record<string, MatchSlot>,
  currentChampion: string,
  matchKey: string,
  side: SeatSide
): { matches: Record<string, MatchSlot>; champion: string; status: TournamentStatus } | null {
  const parsed = parseMatchKey(matchKey);
  if (!parsed) return null;

  const target = currentMatches[matchKey];
  if (!target) return null;

  const candidateName = side === 'A' ? target.slotA : target.slotB;
  if (!candidateName) return null;

  // Deep clone matches map for immutable state updates
  const nextMatches: Record<string, MatchSlot> = {};
  for (const k of Object.keys(currentMatches)) {
    nextMatches[k] = { ...currentMatches[k] };
  }

  const isDeselect = target.winner === side;
  let nextChampion = currentChampion;

  nextMatches[matchKey].winner = isDeselect ? '' : side;

  const nextRound = NEXT_ROUND[parsed.round];
  if (nextRound) {
    const parentIdx = Math.floor(parsed.index / 2);
    const parentSide: SeatSide = parsed.index % 2 === 0 ? 'A' : 'B';
    const parentKey = makeMatchKey(nextRound, parentIdx);
    const prevParentSlotName =
      parentSide === 'A' ? nextMatches[parentKey].slotA : nextMatches[parentKey].slotB;

    if (isDeselect) {
      if (clearDownstreamSlot(nextMatches, nextRound, parentIdx, parentSide)) {
        nextChampion = '';
      }
    } else {
      // If a different competitor previously advanced from this match, clear stale downstream tree first
      if (prevParentSlotName && prevParentSlotName !== candidateName) {
        if (clearDownstreamSlot(nextMatches, nextRound, parentIdx, parentSide)) {
          nextChampion = '';
        }
      }
      if (parentSide === 'A') {
        nextMatches[parentKey].slotA = candidateName;
      } else {
        nextMatches[parentKey].slotB = candidateName;
      }
    }
  } else if (parsed.round === 'FINAL') {
    nextChampion = isDeselect ? '' : candidateName;
  }

  const filled = countFilledSeats(nextMatches);
  let status: TournamentStatus = 'draft';
  if (nextChampion) {
    status = 'completed';
  } else if (filled >= 64) {
    status = 'active';
  } else if (filled > 0) {
    status = 'drawing';
  }

  return {
    matches: nextMatches,
    champion: nextChampion,
    status,
  };
}

/**
 * Checks whether a participant name has advanced past Round of 64.
 */
export function hasParticipantAdvanced(
  matches: Record<string, MatchSlot>,
  matchIndex: number,
  seatSide: SeatSide
): boolean {
  const m = matches[makeMatchKey('R64', matchIndex)];
  return Boolean(m && m.winner === seatSide);
}

export interface BracketInvariantReport {
  valid: boolean;
  violations: string[];
}

/**
 * Verifies every bracket invariant across all 8 groups (A..H) and 32 Round-of-64 matches:
 * - No group contains two players from the same seeded pot (Pot 1, Pot 2, or Pot 3)
 * - No Round-1 match pits two seeded players (RANK 1/2/3) against each other
 * - No duplicate normalized names exist across drawn seats
 * - Every participant record matches the exact match slot occupant
 */
export function validateBracketInvariants(
  matches: Record<string, MatchSlot>,
  participants: ReadonlyArray<{
    name: string;
    matchIndex: number;
    seatSide: SeatSide;
    pot?: number;
    rank?: number;
  }>
): BracketInvariantReport {
  const violations: string[] = [];
  const groupPots: Array<Map<1 | 2 | 3, number>> = Array.from({ length: 8 }, () => new Map());
  const matchSeededCount = new Map<number, number>();
  const seenNames = new Map<string, string>();

  for (const p of participants) {
    if (p.matchIndex < 0 || p.matchIndex >= 32) {
      violations.push(`Invalid matchIndex ${p.matchIndex} for ${p.name}`);
      continue;
    }
    const m = matches[makeMatchKey('R64', p.matchIndex)];
    const occupant = p.seatSide === 'A' ? m?.slotA : m?.slotB;
    if (occupant !== p.name) {
      violations.push(
        `Slot mismatch at R64_${p.matchIndex}_${p.seatSide}: participant=${p.name}, slot=${occupant ?? ''}`
      );
    }

    const nameKey = sanitizeCompetitorName(p.name).toLowerCase();
    if (nameKey) {
      const seatId = `R64_${p.matchIndex}_${p.seatSide}`;
      if (seenNames.has(nameKey)) {
        violations.push(`Duplicate name "${p.name}" at ${seenNames.get(nameKey)} and ${seatId}`);
      } else {
        seenNames.set(nameKey, seatId);
      }
    }

    const seededPot = getEffectiveSeededPot(p);
    if (!seededPot) continue;

    const g = Math.floor(p.matchIndex / 4);
    const prevCount = groupPots[g].get(seededPot) ?? 0;
    if (prevCount >= 1) {
      violations.push(
        `Group ${String.fromCharCode(65 + g)} has multiple Pot ${seededPot} players (duplicate at R64_${p.matchIndex}_${p.seatSide})`
      );
    }
    groupPots[g].set(seededPot, prevCount + 1);

    const prevMatchSeeded = matchSeededCount.get(p.matchIndex) ?? 0;
    if (prevMatchSeeded >= 1) {
      violations.push(`Round-1 seeded clash at match R64_${p.matchIndex}`);
    }
    matchSeededCount.set(p.matchIndex, prevMatchSeeded + 1);
  }

  return {
    valid: violations.length === 0,
    violations,
  };
}
