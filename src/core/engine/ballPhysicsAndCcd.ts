import {
  type AimLinePreview,
  BOARD,
  type BallKind,
  type BoardPropEntity,
  type CombatRunState,
  type MonsterEntity,
  type SimBall,
  type Vec2,
  gridCellCenter,
} from '../contracts';
import { MAGE_HERO_META } from '../mageArsenalCatalog';
import {
  applyFreezeToMonster,
  applyFrostCrownIfFrozen,
  damageMonster,
  emitClockworkOverloadArc,
  recordInfernoBlastAndMaybeFissure,
  resolveMonsterFootprintProps,
  resolvePropCollision,
  shredBossBreakGauge,
  tryRelocateVoidReaver,
  trySpawnChainBloomMiniBall,
} from './damageAndMonsters';
import {
  BALL_SPEED,
  LAUNCH_ORIGIN_OFFSET_Y,
  MAX_ACTIVE_BALLS_CAP,
  MAX_BALL_BOUNCES,
  MAX_CLONE_GATE_TRIGGERS_PER_TURN,
  MAX_HOMING_REDIRECTS,
  MAX_PORTAL_USES_PER_BALL,
  MONSTER_CORNER_RADIUS,
  MONSTER_HITBOX_INSET,
  PASS_THROUGH_PROP_RADIUS,
  RETURN_SLIDE_SPEED,
  type SweptHit,
  WALL_DRIFT_BOUNCES,
  addManaCharge,
  applyShallowBounceGuard,
  applyVerticalColumnGuard,
  canOccupyGrid,
  clampLandingX,
  getCounters,
  getSetCount,
  hasKeystone,
  hasOverlappingSolidProp,
  hasRelicGear,
  hasRunRelic,
  isCellOccupiedByMonster,
  isPassThroughProp,
  isWithinFloatTileDistance,
  isWithinTileRadius,
  nextRandom,
  normalizeAimVector,
  redirectSniperBall,
} from './engineTypesAndState';

export { applyShallowBounceGuard, applyVerticalColumnGuard, redirectSniperBall };

export function rayVsExpandedRoundedRect(
  px: number,
  py: number,
  dx: number,
  dy: number,
  ballRadius: number,
  box: { col: number; row: number; gridW: 1 | 2; gridH: 1 | 2 },
): { t: number; nx: number; ny: number; pushOut: number } | null {
  const cellLeft = BOARD.left + box.col * BOARD.tileSize + MONSTER_HITBOX_INSET;
  const cellRight =
    BOARD.left + (box.col + box.gridW) * BOARD.tileSize - MONSTER_HITBOX_INSET;
  const cellTop = BOARD.top + box.row * BOARD.tileSize + MONSTER_HITBOX_INSET;
  const cellBottom =
    BOARD.top + (box.row + box.gridH) * BOARD.tileSize - MONSTER_HITBOX_INSET;

  const xMin = cellLeft + MONSTER_CORNER_RADIUS;
  const xMax = cellRight - MONSTER_CORNER_RADIUS;
  const yMin = cellTop + MONSTER_CORNER_RADIUS;
  const yMax = cellBottom - MONSTER_CORNER_RADIUS;
  const R = ballRadius + MONSTER_CORNER_RADIUS;

  const qx = Math.max(xMin, Math.min(xMax, px));
  const qy = Math.max(yMin, Math.min(yMax, py));
  const ox = px - qx;
  const oy = py - qy;
  const distSq = ox * ox + oy * oy;

  if (distSq < (R - 1e-4) * (R - 1e-4)) {
    const flushLeft = box.col <= 0;
    const flushRight = box.col + box.gridW >= BOARD.cols;
    const flushTop = box.row <= 0;

    let nx = 0;
    let ny = -1;
    let dist = Math.sqrt(distSq);
    if (dist > 1e-6) {
      nx = ox / dist;
      ny = oy / dist;
      if (flushLeft && nx < 0) {
        nx = 1;
        ny = 0;
      } else if (flushRight && nx > 0) {
        nx = -1;
        ny = 0;
      } else if (flushTop && ny < 0) {
        nx = 0;
        ny = 1;
      }
    } else {
      const dLeft = flushLeft ? Infinity : Math.abs(px - xMin);
      const dRight = flushRight ? Infinity : Math.abs(xMax - px);
      const dTop = flushTop ? Infinity : Math.abs(py - yMin);
      const dBottom = Math.abs(yMax - py);
      const minEdge = Math.min(dLeft, dRight, dTop, dBottom);
      if (minEdge === dBottom) {
        nx = 0;
        ny = 1;
      } else if (minEdge === dTop) {
        nx = 0;
        ny = -1;
      } else if (minEdge === dLeft) {
        nx = -1;
        ny = 0;
      } else {
        nx = 1;
        ny = 0;
      }
      dist = 0;
    }
    if (dx * nx + dy * ny < 0) {
      return { t: 0, nx, ny, pushOut: R - dist + 0.2 };
    }
    return null;
  }

  let bestT = 2;
  let bestNx = 0;
  let bestNy = 0;
  const seamEps = 1e-3;

  if (dx > 1e-9) {
    const t = (xMin - R - px) / dx;
    if (t >= 0 && t <= 1 && t < bestT) {
      const hy = py + t * dy;
      if (hy >= yMin - seamEps && hy <= yMax + seamEps) {
        bestT = t;
        bestNx = -1;
        bestNy = 0;
      }
    }
  } else if (dx < -1e-9) {
    const t = (xMax + R - px) / dx;
    if (t >= 0 && t <= 1 && t < bestT) {
      const hy = py + t * dy;
      if (hy >= yMin - seamEps && hy <= yMax + seamEps) {
        bestT = t;
        bestNx = 1;
        bestNy = 0;
      }
    }
  }

  if (dy > 1e-9) {
    const t = (yMin - R - py) / dy;
    if (t >= 0 && t <= 1 && t < bestT) {
      const hx = px + t * dx;
      if (hx >= xMin - seamEps && hx <= xMax + seamEps) {
        bestT = t;
        bestNx = 0;
        bestNy = -1;
      }
    }
  } else if (dy < -1e-9) {
    const t = (yMax + R - py) / dy;
    if (t >= 0 && t <= 1 && t < bestT) {
      const hx = px + t * dx;
      if (hx >= xMin - seamEps && hx <= xMax + seamEps) {
        bestT = t;
        bestNx = 0;
        bestNy = 1;
      }
    }
  }

  const a = dx * dx + dy * dy;
  if (a > 1e-12) {
    const corners: Array<{ kx: number; ky: number; sx: -1 | 1; sy: -1 | 1 }> = [
      { kx: xMin, ky: yMin, sx: -1, sy: -1 },
      { kx: xMax, ky: yMin, sx: 1, sy: -1 },
      { kx: xMin, ky: yMax, sx: -1, sy: 1 },
      { kx: xMax, ky: yMax, sx: 1, sy: 1 },
    ];

    for (const corner of corners) {
      const rx = px - corner.kx;
      const ry = py - corner.ky;
      const b = 2 * (rx * dx + ry * dy);
      if (b >= 0) continue;
      const c = rx * rx + ry * ry - R * R;
      const disc = b * b - 4 * a * c;
      if (disc < 0) continue;
      const t = (-b - Math.sqrt(disc)) / (2 * a);
      if (t >= 0 && t <= 1 && t < bestT) {
        const hx = px + t * dx;
        const hy = py + t * dy;
        const inQuadX = corner.sx < 0 ? hx <= corner.kx + seamEps : hx >= corner.kx - seamEps;
        const inQuadY = corner.sy < 0 ? hy <= corner.ky + seamEps : hy >= corner.ky - seamEps;
        if (inQuadX && inQuadY) {
          bestT = t;
          const invR = 1 / R;
          bestNx = (hx - corner.kx) * invR;
          bestNy = (hy - corner.ky) * invR;
        }
      }
    }
  }

  if (bestT <= 1) {
    const norm = Math.hypot(bestNx, bestNy) || 1;
    return { t: bestT, nx: bestNx / norm, ny: bestNy / norm, pushOut: 0 };
  }
  return null;
}

export function findEarliestCollision(
  monsters: MonsterEntity[],
  props: BoardPropEntity[],
  px: number,
  py: number,
  dx: number,
  dy: number,
  ballRadius: number,
  piercedIds: Set<string>,
): SweptHit | null {
  let earliest: SweptHit | null = null;

  const consider = (candidate: SweptHit): void => {
    if (!earliest || candidate.t < earliest.t) {
      earliest = candidate;
    }
  };

  if (dx < -1e-9) {
    const minX = BOARD.left + ballRadius;
    const t = Math.max(0, (minX - px) / dx);
    if (px + dx <= minX && t <= 1) {
      consider({ kind: 'wall_left', t, nx: 1, ny: 0 });
    }
  } else if (dx > 1e-9) {
    const maxX = BOARD.right - ballRadius;
    const t = Math.max(0, (maxX - px) / dx);
    if (px + dx >= maxX && t <= 1) {
      consider({ kind: 'wall_right', t, nx: -1, ny: 0 });
    }
  }

  if (dy < -1e-9) {
    const minY = BOARD.top + ballRadius;
    const t = Math.max(0, (minY - py) / dy);
    if (py + dy <= minY && t <= 1) {
      consider({ kind: 'wall_top', t, nx: 0, ny: 1 });
    }
  } else if (dy > 1e-9) {
    const t = Math.max(0, (BOARD.heroY - py) / dy);
    if (py + dy >= BOARD.heroY && t <= 1) {
      consider({ kind: 'floor', t, nx: 0, ny: -1 });
    }
  }

  for (const m of monsters) {
    if (m.hp <= 0 || piercedIds.has(m.id)) continue;
    const mHit = rayVsExpandedRoundedRect(px, py, dx, dy, ballRadius, m);
    if (mHit) {
      consider({
        kind: 'monster',
        t: mHit.t,
        nx: mHit.nx,
        ny: mHit.ny,
        monster: m,
        pushOut: mHit.pushOut,
      });
    }
  }

  for (const prop of props) {
    if (prop.hp <= 0 || isPassThroughProp(prop.kind)) continue;
    if (isCellOccupiedByMonster(monsters, prop.col, prop.row)) continue;
    const pHit = rayVsExpandedRoundedRect(px, py, dx, dy, ballRadius, {
      col: prop.col,
      row: prop.row,
      gridW: 1,
      gridH: 1,
    });
    if (pHit) {
      consider({
        kind: 'prop',
        t: pHit.t,
        nx: pHit.nx,
        ny: pHit.ny,
        prop,
        pushOut: pHit.pushOut,
      });
    }
  }

  return earliest;
}

export function checkPortalsAlongSegment(
  state: CombatRunState,
  ball: SimBall,
  segStartX: number,
  segStartY: number,
  segEndX: number,
  segEndY: number,
  spawnedClones: SimBall[],
): boolean {
  if (
    !ball.active ||
    ball.returning ||
    (ball.portalUses ?? 0) >= MAX_PORTAL_USES_PER_BALL ||
    (ball.portalCooldownMs ?? 0) > 0 ||
    state.props.length === 0
  ) {
    return false;
  }

  const abx = segEndX - segStartX;
  const aby = segEndY - segStartY;
  const abLenSq = abx * abx + aby * aby;

  for (const prop of state.props) {
    if (prop.kind !== 'portal_in' || prop.hp <= 0) continue;

    const inCenter = gridCellCenter(prop.col, prop.row, 1, 1);
    let projT = 0;
    if (abLenSq > 1e-9) {
      projT = Math.max(
        0,
        Math.min(
          1,
          ((inCenter.x - segStartX) * abx + (inCenter.y - segStartY) * aby) / abLenSq,
        ),
      );
    }
    const closestX = segStartX + abx * projT;
    const closestY = segStartY + aby * projT;
    const dist = Math.hypot(inCenter.x - closestX, inCenter.y - closestY);
    const captureRadius = isCellOccupiedByMonster(state.monsters, prop.col, prop.row)
      ? BOARD.tileSize * 0.5 + ball.radius + 4
      : PASS_THROUGH_PROP_RADIUS;

    if (dist <= captureRadius) {
      const outProp =
        (prop.linkedPropId
          ? state.props.find((p) => p.id === prop.linkedPropId && p.hp > 0)
          : null) ?? state.props.find((p) => p.kind === 'portal_out' && p.hp > 0);
      if (!outProp) continue;

      let exitCol = outProp.col;
      let exitRow = outProp.row;
      if (isCellOccupiedByMonster(state.monsters, exitCol, exitRow)) {
        outerExit: for (let r = 0; r <= BOARD.rows - 2; r += 1) {
          for (let off = 0; off < BOARD.cols; off += 1) {
            const candidates =
              off === 0 ? [outProp.col] : [outProp.col - off, outProp.col + off];
            for (const c of candidates) {
              if (c < 0 || c >= BOARD.cols) continue;
              if (!isCellOccupiedByMonster(state.monsters, c, r)) {
                exitCol = c;
                exitRow = r;
                break outerExit;
              }
            }
          }
        }
      }

      const rawOutCenter = gridCellCenter(exitCol, exitRow, 1, 1);
      const outCenter = isCellOccupiedByMonster(state.monsters, exitCol, exitRow)
        ? { x: rawOutCenter.x, y: BOARD.top + ball.radius + 2 }
        : rawOutCenter;
      const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
      const horizSign = exitCol >= 3 ? -1 : 1;

      ball.portalUses = (ball.portalUses ?? 0) + 1;
      ball.bounces += 1;
      const rawFanDeg = 52 + (ball.portalUses - 1) * 11 + ((ball.id % 5) - 2) * 3.5;
      const fanDeg = Math.max(36, Math.min(68, rawFanDeg));
      const diagRad = (fanDeg * Math.PI) / 180;

      ball.x = outCenter.x;
      ball.y = outCenter.y;
      ball.vx = horizSign * Math.cos(diagRad) * speed;
      ball.vy = Math.sin(diagRad) * speed;
      ball.portalCooldownMs = 260;
      ball.piercedIds.clear();

      if (hasRelicGear(state, 'relic_boots_phantom') && !ball.hasPhantomCrit) {
        const initialVolleyDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
        const maxSafeDmg = Math.max(ball.damage, initialVolleyDmg * 12);
        ball.damage = Math.min(maxSafeDmg, Math.max(1, Math.round(ball.damage * 1.22)));
        ball.hasPhantomCrit = true;
      }
      if (hasRunRelic(state, 'relic_prism_core')) {
        ball.hasPropCrit = true;
      }

      state.events.push({
        type: 'prop_triggered',
        propId: prop.id,
        kind: 'portal_in',
        x: inCenter.x,
        y: inCenter.y,
      });
      state.events.push({
        type: 'portal_teleported',
        fromX: inCenter.x,
        fromY: inCenter.y,
        toX: outCenter.x,
        toY: outCenter.y,
      });

      trySpawnChainBloomMiniBall(state, ball, spawnedClones);
      return true;
    }
  }
  return false;
}

export function checkCloneGatesAlongSegment(
  state: CombatRunState,
  ball: SimBall,
  segStartX: number,
  segStartY: number,
  segEndX: number,
  segEndY: number,
  spawnedClones: SimBall[],
): void {
  if (!ball.active || ball.returning || ball.isCloneGateCopy || state.props.length === 0) return;

  const abx = segEndX - segStartX;
  const aby = segEndY - segStartY;
  const abLenSq = abx * abx + aby * aby;

  for (const prop of state.props) {
    if (prop.kind !== 'clone_gate' || prop.hp <= 0) continue;
    if ((prop.triggersThisTurn ?? 0) >= MAX_CLONE_GATE_TRIGGERS_PER_TURN) continue;
    if (ball.clonedGateIds?.includes(prop.id)) continue;

    const gateCenter = gridCellCenter(prop.col, prop.row, 1, 1);
    let projT = 0;
    if (abLenSq > 1e-9) {
      projT = Math.max(
        0,
        Math.min(
          1,
          ((gateCenter.x - segStartX) * abx + (gateCenter.y - segStartY) * aby) / abLenSq,
        ),
      );
    }
    const closestX = segStartX + abx * projT;
    const closestY = segStartY + aby * projT;
    const dist = Math.hypot(gateCenter.x - closestX, gateCenter.y - closestY);

    if (dist <= PASS_THROUGH_PROP_RADIUS) {
      prop.triggersThisTurn = (prop.triggersThisTurn ?? 0) + 1;
      if (!ball.clonedGateIds) {
        ball.clonedGateIds = [];
      }
      ball.clonedGateIds.push(prop.id);

      const initialVolleyDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
      const maxSafeDmg = Math.max(ball.damage, initialVolleyDmg * 12);

      if (hasRelicGear(state, 'relic_boots_phantom') && !ball.hasPhantomCrit) {
        ball.damage = Math.min(maxSafeDmg, Math.max(1, Math.round(ball.damage * 1.22)));
        ball.hasPhantomCrit = true;
      }
      if (hasRunRelic(state, 'relic_prism_core')) {
        ball.hasPropCrit = true;
      }

      state.events.push({
        type: 'prop_triggered',
        propId: prop.id,
        kind: 'clone_gate',
        x: gateCenter.x,
        y: gateCenter.y,
      });

      const activeBallsCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
      const cloneCount = state.activeMageId === 'void_chronomancer' ? 2 : 1;
      const cloneAngles = cloneCount === 2 ? [10, -10] : [10];
      const cloneDmgMult =
        state.activeMageId === 'void_chronomancer' ? (state.mageStars >= 2 ? 2.0 : 1.5) : 1.0;
      const clonedDmg = Math.min(
        maxSafeDmg,
        Math.max(1, Math.round(ball.damage * cloneDmgMult)),
      );
      const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
      const baseAngle = Math.atan2(ball.vy, ball.vx);
      const counters = getCounters(state);

      for (const degOffset of cloneAngles) {
        if (
          activeBallsCount + state.launchQueue.length + spawnedClones.length >=
          MAX_ACTIVE_BALLS_CAP
        ) {
          break;
        }
        const rotatedRad = baseAngle + (degOffset * Math.PI) / 180;
        const cloned: SimBall = {
          id: counters.nextBallId++,
          kind: ball.kind,
          isMiniClone: ball.isMiniClone,
          x: closestX,
          y: closestY,
          vx: Math.cos(rotatedRad) * speed,
          vy: Math.sin(rotatedRad) * speed,
          radius: ball.radius,
          damage: clonedDmg,
          bounces: ball.bounces,
          shallowWallHits: 0,
          specialUsed: false,
          piercedIds: new Set<string>(ball.piercedIds),
          clonedGateIds: [...ball.clonedGateIds],
          isCloneGateCopy: true,
          portalUses: ball.portalUses ?? 0,
          homingRedirects: ball.homingRedirects,
          prismHits: ball.prismHits,
          hasPropCrit: ball.hasPropCrit || undefined,
          hasPhantomCrit: ball.hasPhantomCrit || undefined,
          tempFrostEnchant: ball.tempFrostEnchant || undefined,
          tempFireEnchant: ball.tempFireEnchant || undefined,
          returning: false,
          active: true,
        };
        spawnedClones.push(cloned);
      }

      trySpawnChainBloomMiniBall(state, ball, spawnedClones);
    }
  }
}

export function checkFieldPropsAlongSegment(
  state: CombatRunState,
  ball: SimBall,
  segStartX: number,
  segStartY: number,
  segEndX: number,
  segEndY: number,
  spawnedClones: SimBall[],
): boolean {
  if (!ball.active || ball.returning || state.props.length === 0) return false;

  const abx = segEndX - segStartX;
  const aby = segEndY - segStartY;
  const abLenSq = abx * abx + aby * aby;

  for (const prop of state.props) {
    if (prop.hp <= 0) continue;
    if (
      prop.kind !== 'lava_vent' &&
      prop.kind !== 'vine_snare' &&
      prop.kind !== 'sand_vortex' &&
      prop.kind !== 'gravity_well'
    ) {
      continue;
    }

    const pCenter = gridCellCenter(prop.col, prop.row, 1, 1);
    let projT = 0;
    if (abLenSq > 1e-9) {
      projT = Math.max(
        0,
        Math.min(1, ((pCenter.x - segStartX) * abx + (pCenter.y - segStartY) * aby) / abLenSq),
      );
    }
    const closestX = segStartX + abx * projT;
    const closestY = segStartY + aby * projT;
    const dist = Math.hypot(pCenter.x - closestX, pCenter.y - closestY);
    const captureRadius = isCellOccupiedByMonster(state.monsters, prop.col, prop.row)
      ? BOARD.tileSize * 0.5 + ball.radius + 4
      : PASS_THROUGH_PROP_RADIUS;

    if (dist > captureRadius) continue;

    if (prop.kind === 'lava_vent') {
      ball.tempFireEnchant = true;
      if (!ball.clonedGateIds?.includes(prop.id)) {
        if (!ball.clonedGateIds) ball.clonedGateIds = [];
        ball.clonedGateIds.push(prop.id);
        if (hasRunRelic(state, 'relic_prism_core')) {
          ball.hasPropCrit = true;
        }
        state.events.push({
          type: 'prop_triggered',
          propId: prop.id,
          kind: 'lava_vent',
          x: pCenter.x,
          y: pCenter.y,
        });
        trySpawnChainBloomMiniBall(state, ball, spawnedClones);
      }
      continue;
    }

    if (prop.kind === 'vine_snare') {
      if (ball.clonedGateIds?.includes(prop.id) || (prop.triggersThisTurn ?? 0) >= 4) continue;
      prop.triggersThisTurn = (prop.triggersThisTurn ?? 0) + 1;
      if (!ball.clonedGateIds) ball.clonedGateIds = [];
      ball.clonedGateIds.push(prop.id);
      if (hasRunRelic(state, 'relic_prism_core')) {
        ball.hasPropCrit = true;
      }
      state.events.push({
        type: 'prop_triggered',
        propId: prop.id,
        kind: 'vine_snare',
        x: pCenter.x,
        y: pCenter.y,
      });
      const snareBox = { col: prop.col, row: prop.row, gridW: 1 as const, gridH: 1 as const };
      for (const m of state.monsters) {
        if (m.hp > 0 && isWithinTileRadius(snareBox, m, 1)) {
          applyFreezeToMonster(state, m, 1);
        }
      }
      trySpawnChainBloomMiniBall(state, ball, spawnedClones);
      continue;
    }

    if (prop.kind === 'sand_vortex') {
      if (ball.clonedGateIds?.includes(prop.id) || (prop.triggersThisTurn ?? 0) >= 4) continue;
      prop.triggersThisTurn = (prop.triggersThisTurn ?? 0) + 1;
      if (!ball.clonedGateIds) ball.clonedGateIds = [];
      ball.clonedGateIds.push(prop.id);
      if (hasRunRelic(state, 'relic_prism_core')) {
        ball.hasPropCrit = true;
      }
      state.events.push({
        type: 'prop_triggered',
        propId: prop.id,
        kind: 'sand_vortex',
        x: pCenter.x,
        y: pCenter.y,
      });
      const vortexBox = { col: prop.col, row: prop.row, gridW: 1 as const, gridH: 1 as const };
      const pullTargets = state.monsters.filter(
        (m) => m.hp > 0 && !m.isBoss && !m.isMiniBoss && isWithinTileRadius(vortexBox, m, 1),
      );
      for (const m of pullTargets) {
        if (m.hp <= 0 || m.col === prop.col) continue;
        const stepCol = m.col < prop.col ? 1 : -1;
        const nextCol = m.col + stepCol;
        if (
          canOccupyGrid(state.monsters, nextCol, m.row, m.gridW, m.gridH, m.id) &&
          !hasOverlappingSolidProp(state.props, nextCol, m.row, m.gridW, m.gridH, true)
        ) {
          m.prevCol = m.col;
          m.prevRow = m.row;
          m.col = nextCol;
          resolveMonsterFootprintProps(state, m.col, m.row, m.gridW, m.gridH, m);
        }
      }
      trySpawnChainBloomMiniBall(state, ball, spawnedClones);
      continue;
    }

    if (prop.kind === 'gravity_well' && !ball.gravityRedirected) {
      ball.gravityRedirected = true;
      const initialVolleyDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
      const maxSafeDmg = Math.max(ball.damage, initialVolleyDmg * 12);
      ball.damage = Math.min(maxSafeDmg, Math.max(1, Math.round(ball.damage * 1.28)));
      ball.x = closestX;
      ball.y = closestY;
      ball.piercedIds.clear();
      if (hasRunRelic(state, 'relic_prism_core')) {
        ball.hasPropCrit = true;
      }
      state.events.push({
        type: 'prop_triggered',
        propId: prop.id,
        kind: 'gravity_well',
        x: pCenter.x,
        y: pCenter.y,
      });

      let bestTarget: MonsterEntity | null = null;
      let bestScore = Infinity;
      for (const m of state.monsters) {
        if (m.hp <= 0) continue;
        const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        const d = Math.hypot(mc.x - ball.x, mc.y - ball.y);
        let weight = 1.0;
        if (m.isBoss || m.isMiniBoss) {
          weight = 2.0;
        } else if (m.row >= 5 || (m.isRanged && m.actionCd <= 1) || m.isElite) {
          weight = 1.6;
        } else if (m.isHealer) {
          weight = 1.4;
        }
        const score = d / weight;
        if (score < bestScore) {
          bestScore = score;
          bestTarget = m;
        }
      }
      if (bestTarget) {
        const mc = gridCellCenter(
          bestTarget.col,
          bestTarget.row,
          bestTarget.gridW,
          bestTarget.gridH,
        );
        const dx = mc.x - ball.x;
        const dy = mc.y - ball.y;
        const d = Math.hypot(dx, dy);
        if (d > 1e-3) {
          const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
          let nvx = (dx / d) * speed;
          let nvy = (dy / d) * speed;
          const minVy = speed * 0.22;
          if (Math.abs(nvy) < minVy) {
            const signY = nvy >= 0 ? 1 : -1;
            nvy = signY * minVy;
            const horizMag = Math.sqrt(Math.max(0, speed * speed - nvy * nvy));
            nvx = (nvx >= 0 ? 1 : -1) * horizMag;
          }
          if (ball.y <= BOARD.top + ball.radius + 1 && nvy < 0) {
            nvy = Math.abs(nvy);
          }
          if (ball.x <= BOARD.left + ball.radius + 1 && nvx < 0) {
            nvx = Math.abs(nvx);
          } else if (ball.x >= BOARD.right - ball.radius - 1 && nvx > 0) {
            nvx = -Math.abs(nvx);
          }
          const norm = Math.hypot(nvx, nvy) || 1;
          ball.vx = (nvx / norm) * speed;
          ball.vy = (nvy / norm) * speed;
        }
      }

      trySpawnChainBloomMiniBall(state, ball, spawnedClones);
      return true;
    }
  }
  return false;
}

function grantStormWarderLaserShield(state: CombatRunState): void {
  if (state.activeMageId === 'storm_warder' && state.mageStars >= 3 && state.heroHp > 0) {
    const shieldAmt = Math.max(1, Math.round(state.heroMaxHp * 0.015));
    state.heroShield = Math.min(state.heroMaxHp * 2, state.heroShield + shieldAmt);
  }
}

export function triggerBallSpecialEffects(
  state: CombatRunState,
  ball: SimBall,
  effectiveBallDmg: number,
  struck: MonsterEntity,
  preVx: number,
  preVy: number,
  spawnedClones: SimBall[],
  overloadedIds: Set<string> = new Set<string>(),
): void {
  const triggerOverloadOnce = (target: MonsterEntity): void => {
    if (target.hp > 0 && target.kind === 'clockwork_automaton' && !overloadedIds.has(target.id)) {
      overloadedIds.add(target.id);
      emitClockworkOverloadArc(state, target);
    }
  };
  const struckCenter = gridCellCenter(struck.col, struck.row, struck.gridW, struck.gridH);
  const coilBonus = hasRunRelic(state, 'relic_storm_coil') ? 2 : 0;
  const pyroRadiusMult = state.activeMageId === 'ember_pyromancer' ? 1.2 : 1.0;
  const pyroBurnMult =
    (state.activeMageId === 'ember_pyromancer' ? 1.25 : 1.0) *
    (getSetCount(state, 'inferno_core') >= 2 ? 1.22 : 1.0);
  const splitAngles = hasRunRelic(state, 'relic_split_prism') ? [-28, 0, 28] : [-26, 26];

  // frost_archmage 200% overcharge imbues non-lightning/blizzard balls with chain lightning
  if (
    state.overchargeTempLightning &&
    ball.kind !== 'lightning' &&
    ball.kind !== 'blizzard'
  ) {
    const ocOthers = state.monsters
      .filter((m) => m.hp > 0 && m.id !== struck.id)
      .map((m) => {
        const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
        return { m, c, dist: Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) };
      })
      .sort((a, b) => a.dist - b.dist)
      .slice(0, 2 + coilBonus);
    if (ocOthers.length > 0) {
      const chain: Vec2[] = [{ x: ball.x, y: ball.y }, struckCenter];
      const arcDmg = Math.max(1, Math.round(effectiveBallDmg * 0.45));
      for (const item of ocOthers) {
        chain.push(item.c);
        let targetArcDmg = arcDmg;
        if (item.m.divineShield) {
          item.m.divineShield = false;
          targetArcDmg = Math.round(targetArcDmg * 1.5);
        }
        shredBossBreakGauge(state, item.m, 3.5, 1);
        damageMonster(state, item.m, applyFrostCrownIfFrozen(state, item.m, targetArcDmg), {
          hitX: item.c.x,
          hitY: item.c.y,
        });
        triggerOverloadOnce(item.m);
      }
      state.events.push({ type: 'vfx_lightning', chain });
    }
  }

  switch (ball.kind) {
    case 'normal':
    case 'drill':
    case 'sniper':
    case 'god_lance':
      break;

    case 'lightning': {
      const maxChain = (state.modifierId === 'storm_magnet' ? 5 : 3) + coilBonus;
      const aliveOthers = state.monsters
        .filter((m) => m.hp > 0 && m.id !== struck.id)
        .map((m) => {
          const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          return { m, c, dist: Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) };
        })
        .sort((a, b) => a.dist - b.dist)
        .slice(0, maxChain);

      const chain: Vec2[] = [{ x: ball.x, y: ball.y }, struckCenter];
      const shockDmg = Math.max(1, Math.round(effectiveBallDmg * 0.5));
      if (aliveOthers.length > 0) {
        for (const item of aliveOthers) {
          chain.push(item.c);
          let targetShock = shockDmg;
          if (item.m.divineShield) {
            item.m.divineShield = false;
            targetShock = Math.round(targetShock * 1.5);
          }
          shredBossBreakGauge(state, item.m, 3.5, 1);
          damageMonster(state, item.m, applyFrostCrownIfFrozen(state, item.m, targetShock), {
            hitX: item.c.x,
            hitY: item.c.y,
          });
          triggerOverloadOnce(item.m);
        }
      } else if (struck.hp > 0) {
        shredBossBreakGauge(state, struck, 3.5, 1);
        damageMonster(state, struck, applyFrostCrownIfFrozen(state, struck, shockDmg), {
          hitX: struckCenter.x,
          hitY: struckCenter.y,
        });
      }
      state.events.push({ type: 'vfx_lightning', chain });
      break;
    }

    case 'blizzard': {
      const firstStrike = !ball.specialUsed;
      ball.specialUsed = true;
      const struckWasFrozen = struck.frozenTurns > 0;
      const maxChain = (state.modifierId === 'storm_magnet' ? 6 : 4) + coilBonus;
      const extraFreeze =
        (state.activePetId === 'ice_dragon' ? 0.12 : 0) +
        (state.freezeChanceBonus ?? 0) +
        (hasRunRelic(state, 'relic_frost_crown') ? 0.15 : 0);
      const freezeChance = Math.min(
        0.92,
        (state.modifierId === 'frost_vein' ? 0.6 : 0.45) + extraFreeze,
      );

      if (struck.hp > 0 && (firstStrike || nextRandom(state) < freezeChance)) {
        if (applyFreezeToMonster(state, struck, 1, false, true)) {
          triggerOverloadOnce(struck);
        }
      }

      const aliveOthers = state.monsters
        .filter((m) => m.hp > 0 && m.id !== struck.id)
        .map((m) => {
          const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          return { m, c, dist: Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) };
        })
        .sort((a, b) => a.dist - b.dist)
        .slice(0, maxChain);

      const chain: Vec2[] = [{ x: ball.x, y: ball.y }, struckCenter];
      const shockDmg = Math.max(1, Math.round(effectiveBallDmg * 0.65));
      if (aliveOthers.length > 0) {
        for (const item of aliveOthers) {
          chain.push(item.c);
          let targetShock = shockDmg;
          if (item.m.divineShield) {
            item.m.divineShield = false;
            targetShock = Math.round(targetShock * 1.5);
          }
          shredBossBreakGauge(state, item.m, 3.5, 1);
          damageMonster(state, item.m, applyFrostCrownIfFrozen(state, item.m, targetShock), {
            hitX: item.c.x,
            hitY: item.c.y,
          });
          if (item.m.hp > 0 && nextRandom(state) < freezeChance) {
            if (applyFreezeToMonster(state, item.m, 1, false, true)) {
              triggerOverloadOnce(item.m);
            }
          }
          triggerOverloadOnce(item.m);
        }
      } else if (struck.hp > 0) {
        shredBossBreakGauge(state, struck, 3.5, 1);
        const struckShock =
          struckWasFrozen && hasRunRelic(state, 'relic_frost_crown')
            ? Math.max(1, Math.round(shockDmg * 1.3))
            : shockDmg;
        damageMonster(state, struck, struckShock, { hitX: struckCenter.x, hitY: struckCenter.y });
      }
      state.events.push({ type: 'vfx_lightning', chain });
      break;
    }

    case 'fire': {
      const firstBlast = !ball.specialUsed;
      ball.specialUsed = true;
      const splashRatio = (firstBlast ? 0.65 : 0.35) * pyroBurnMult;
      const splashDmg = Math.max(1, Math.round(effectiveBallDmg * splashRatio));
      const burnDot = Math.max(1, Math.round(effectiveBallDmg * 0.45 * pyroBurnMult));

      state.events.push({
        type: 'vfx_explosion',
        x: struckCenter.x,
        y: struckCenter.y,
        radius: Math.round((state.modifierId === 'lava_ember' ? 165 : 135) * pyroRadiusMult),
        color: 0xf97316,
      });

      if (struck.hp > 0) {
        struck.burnTurns = Math.max(struck.burnTurns, 2);
        struck.burnTickDmg = Math.max(struck.burnTickDmg, burnDot);
      }

      const areaTargets = state.monsters.filter(
        (m) => m.hp > 0 && m.id !== struck.id && isWithinTileRadius(struck, m, 1),
      );
      for (const target of areaTargets) {
        target.burnTurns = Math.max(target.burnTurns, 2);
        target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
        if (target.frostArmorActive) {
          target.frostArmorActive = false;
        }
        shredBossBreakGauge(state, target, firstBlast ? 4.0 : 2.0, 1, true);
        damageMonster(state, target, applyFrostCrownIfFrozen(state, target, splashDmg), {
          heavyHit: firstBlast,
          isFireDamage: true,
          isAoE: true,
        });
      }
      if (firstBlast) {
        recordInfernoBlastAndMaybeFissure(state);
      }
      break;
    }

    case 'meteor': {
      const firstBlast = !ball.specialUsed;
      ball.specialUsed = true;
      const splashRatio = (firstBlast ? 0.75 : 0.4) * pyroBurnMult;
      const splashDmg = Math.max(1, Math.round(effectiveBallDmg * splashRatio));
      const burnDot = Math.max(1, Math.round(effectiveBallDmg * 0.5 * pyroBurnMult));

      state.events.push({
        type: 'vfx_explosion',
        x: struckCenter.x,
        y: struckCenter.y,
        radius: Math.round((state.modifierId === 'lava_ember' ? 175 : 145) * pyroRadiusMult),
        color: 0xf97316,
      });

      if (struck.hp > 0) {
        struck.burnTurns = Math.max(struck.burnTurns, 2);
        struck.burnTickDmg = Math.max(struck.burnTickDmg, burnDot);
      }

      const areaTargets = state.monsters.filter(
        (m) => m.hp > 0 && m.id !== struck.id && isWithinTileRadius(struck, m, 1),
      );
      for (const target of areaTargets) {
        target.burnTurns = Math.max(target.burnTurns, 2);
        target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
        if (target.frostArmorActive) {
          target.frostArmorActive = false;
        }
        shredBossBreakGauge(state, target, firstBlast ? 4.0 : 2.0, 1, true);
        damageMonster(state, target, applyFrostCrownIfFrozen(state, target, splashDmg), {
          heavyHit: firstBlast,
          isFireDamage: true,
          isAoE: true,
        });
      }

      if (firstBlast) {
        recordInfernoBlastAndMaybeFissure(state);
      }

      if (firstBlast && !ball.isMiniClone) {
        const activeBallsCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
        const counters = getCounters(state);
        const baseAngle = Math.atan2(ball.vy, ball.vx);
        const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
        const cloneDmg = Math.max(1, Math.round(ball.damage * 0.6));

        for (const offsetDeg of splitAngles) {
          if (
            activeBallsCount + state.launchQueue.length + spawnedClones.length >=
            MAX_ACTIVE_BALLS_CAP
          ) {
            break;
          }
          const rad = baseAngle + (offsetDeg * Math.PI) / 180;
          spawnedClones.push({
            id: counters.nextBallId++,
            kind: 'fire',
            isMiniClone: true,
            x: ball.x,
            y: ball.y,
            vx: Math.cos(rad) * speed,
            vy: Math.sin(rad) * speed,
            radius: 9,
            damage: cloneDmg,
            bounces: 0,
            shallowWallHits: 0,
            specialUsed: false,
            piercedIds: new Set<string>(),
            clonedGateIds: [...(ball.clonedGateIds ?? [])],
            isCloneGateCopy: ball.isCloneGateCopy || undefined,
            portalUses: ball.portalUses ?? 0,
            returning: false,
            active: true,
          });
        }
      }
      break;
    }

    case 'ice': {
      const guaranteedFirst = !ball.specialUsed;
      ball.specialUsed = true;
      const extraFreeze =
        (state.activePetId === 'ice_dragon' ? 0.12 : 0) +
        (state.freezeChanceBonus ?? 0) +
        (hasRunRelic(state, 'relic_frost_crown') ? 0.15 : 0);
      const freezeChance = Math.min(
        0.9,
        (state.modifierId === 'frost_vein' ? 0.52 : 0.32) + extraFreeze,
      );
      if (struck.hp > 0 && (guaranteedFirst || nextRandom(state) < freezeChance)) {
        if (applyFreezeToMonster(state, struck, 1, false, true)) {
          triggerOverloadOnce(struck);
        }
      }
      break;
    }

    case 'laser_h': {
      grantStormWarderLaserShield(state);
      state.events.push({
        type: 'vfx_laser',
        x1: BOARD.left,
        y1: struckCenter.y,
        x2: BOARD.right,
        y2: struckCenter.y,
        isHorizontal: true,
      });
      const beamRowTop = struck.row;
      const beamRowBottom = struck.row + struck.gridH - 1;
      const rowTargets = state.monsters.filter(
        (m) =>
          m.hp > 0 &&
          m.id !== struck.id &&
          m.row <= beamRowBottom &&
          m.row + m.gridH - 1 >= beamRowTop,
      );
      const laserDmg = Math.max(1, Math.round(effectiveBallDmg * 0.65));
      for (const target of rowTargets) {
        const sentinelMult = target.kind === 'astral_sentinel' ? 1.6 : 1;
        shredBossBreakGauge(state, target, 2.5, 1, true);
        damageMonster(
          state,
          target,
          applyFrostCrownIfFrozen(state, target, Math.max(1, Math.round(laserDmg * sentinelMult))),
          {
            dirX: preVx >= 0 ? 1 : -1,
            dirY: 0,
          },
        );
      }
      break;
    }

    case 'laser_v': {
      grantStormWarderLaserShield(state);
      state.events.push({
        type: 'vfx_laser',
        x1: struckCenter.x,
        y1: BOARD.top,
        x2: struckCenter.x,
        y2: BOARD.bottom,
        isHorizontal: false,
      });
      const beamColLeft = struck.col;
      const beamColRight = struck.col + struck.gridW - 1;
      const colTargets = state.monsters.filter(
        (m) =>
          m.hp > 0 &&
          m.id !== struck.id &&
          m.col <= beamColRight &&
          m.col + m.gridW - 1 >= beamColLeft,
      );
      const laserDmg = Math.max(1, Math.round(effectiveBallDmg * 0.65));
      for (const target of colTargets) {
        const sentinelMult = target.kind === 'astral_sentinel' ? 1.6 : 1;
        shredBossBreakGauge(state, target, 2.5, 1, true);
        damageMonster(
          state,
          target,
          applyFrostCrownIfFrozen(state, target, Math.max(1, Math.round(laserDmg * sentinelMult))),
          {
            dirX: 0,
            dirY: preVy >= 0 ? 1 : -1,
          },
        );
      }
      break;
    }

    case 'cross_laser': {
      grantStormWarderLaserShield(state);
      state.events.push({
        type: 'vfx_laser',
        x1: BOARD.left,
        y1: struckCenter.y,
        x2: BOARD.right,
        y2: struckCenter.y,
        isHorizontal: true,
      });
      state.events.push({
        type: 'vfx_laser',
        x1: struckCenter.x,
        y1: BOARD.top,
        x2: struckCenter.x,
        y2: BOARD.bottom,
        isHorizontal: false,
      });

      const beamRowTop = struck.row;
      const beamRowBottom = struck.row + struck.gridH - 1;
      const beamColLeft = struck.col;
      const beamColRight = struck.col + struck.gridW - 1;

      const crossTargets = state.monsters.filter((m) => {
        if (m.hp <= 0 || m.id === struck.id) return false;
        const inRow = m.row <= beamRowBottom && m.row + m.gridH - 1 >= beamRowTop;
        const inCol = m.col <= beamColRight && m.col + m.gridW - 1 >= beamColLeft;
        return inRow || inCol;
      });
      const laserDmg = Math.max(1, Math.round(effectiveBallDmg * 0.8));
      for (const target of crossTargets) {
        const sentinelMult = target.kind === 'astral_sentinel' ? 1.6 : 1;
        shredBossBreakGauge(state, target, 3.0, 1, true);
        damageMonster(
          state,
          target,
          applyFrostCrownIfFrozen(state, target, Math.max(1, Math.round(laserDmg * sentinelMult))),
          {
            dirX: preVx >= 0 ? 1 : -1,
            dirY: preVy >= 0 ? 1 : -1,
            heavyHit: true,
          },
        );
      }
      break;
    }

    case 'split': {
      if (!ball.specialUsed && !ball.isMiniClone) {
        ball.specialUsed = true;
        const activeBallsCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
        const counters = getCounters(state);
        const baseAngle = Math.atan2(ball.vy, ball.vx);
        const speed = Math.hypot(ball.vx, ball.vy) || BALL_SPEED;
        const cloneDmg = Math.max(1, Math.round(ball.damage * 0.55));

        for (const offsetDeg of splitAngles) {
          if (
            activeBallsCount + state.launchQueue.length + spawnedClones.length >=
            MAX_ACTIVE_BALLS_CAP
          ) {
            break;
          }
          const rad = baseAngle + (offsetDeg * Math.PI) / 180;
          spawnedClones.push({
            id: counters.nextBallId++,
            kind: 'normal',
            isMiniClone: true,
            x: ball.x,
            y: ball.y,
            vx: Math.cos(rad) * speed,
            vy: Math.sin(rad) * speed,
            radius: 9,
            damage: cloneDmg,
            bounces: 0,
            shallowWallHits: 0,
            specialUsed: true,
            piercedIds: new Set<string>(),
            clonedGateIds: [...(ball.clonedGateIds ?? [])],
            isCloneGateCopy: ball.isCloneGateCopy || undefined,
            portalUses: ball.portalUses ?? 0,
            returning: false,
            active: true,
          });
        }
      }
      break;
    }

    case 'blackhole': {
      if (!ball.specialUsed) {
        ball.specialUsed = true;
        state.events.push({
          type: 'vfx_explosion',
          x: struckCenter.x,
          y: struckCenter.y,
          radius: 195,
          color: 0x9333ea,
        });

        const implosionDmg = Math.max(1, Math.round(effectiveBallDmg * 1.65));
        const vortexTargets = state.monsters.filter((m) => {
          if (m.hp <= 0) return false;
          const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          return Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) <= 200;
        });

        for (const target of vortexTargets) {
          if (!target.isBoss && !target.isMiniBoss && target.col !== struck.col) {
            const stepCol = target.col < struck.col ? 1 : -1;
            const nextCol = target.col + stepCol;
            if (
              canOccupyGrid(
                state.monsters,
                nextCol,
                target.row,
                target.gridW,
                target.gridH,
                target.id,
              ) &&
              !hasOverlappingSolidProp(
                state.props,
                nextCol,
                target.row,
                target.gridW,
                target.gridH,
                true,
              )
            ) {
              target.prevCol = target.col;
              target.prevRow = target.row;
              target.col = nextCol;
              resolveMonsterFootprintProps(
                state,
                target.col,
                target.row,
                target.gridW,
                target.gridH,
                target,
              );
            }
          }
          if (target.hp > 0) {
            const sentinelMult = target.kind === 'astral_sentinel' ? 1.6 : 1;
            shredBossBreakGauge(state, target, 5.0, 1, true);
            damageMonster(
              state,
              target,
              applyFrostCrownIfFrozen(
                state,
                target,
                Math.max(1, Math.round(implosionDmg * sentinelMult)),
              ),
              {
                heavyHit: true,
                isAoE: true,
              },
            );
          }
        }
      }
      break;
    }

    case 'supernova': {
      if (!ball.specialUsed) {
        ball.specialUsed = true;
        state.events.push({
          type: 'vfx_explosion',
          x: struckCenter.x,
          y: struckCenter.y,
          radius: Math.round(185 * pyroRadiusMult),
          color: 0xfbbf24,
        });

        const solarDmg = Math.max(1, Math.round(effectiveBallDmg * 4.2 * pyroBurnMult));
        const burnDot = Math.max(1, Math.round(effectiveBallDmg * 0.65 * pyroBurnMult));
        const vortexTargets = state.monsters.filter((m) => {
          if (m.hp <= 0) return false;
          const c = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          return Math.hypot(c.x - struckCenter.x, c.y - struckCenter.y) <= 210;
        });

        for (const target of vortexTargets) {
          if (!target.isBoss && !target.isMiniBoss && target.col !== struck.col) {
            const stepCol = target.col < struck.col ? 1 : -1;
            const nextCol = target.col + stepCol;
            if (
              canOccupyGrid(
                state.monsters,
                nextCol,
                target.row,
                target.gridW,
                target.gridH,
                target.id,
              ) &&
              !hasOverlappingSolidProp(
                state.props,
                nextCol,
                target.row,
                target.gridW,
                target.gridH,
                true,
              )
            ) {
              target.prevCol = target.col;
              target.prevRow = target.row;
              target.col = nextCol;
              resolveMonsterFootprintProps(
                state,
                target.col,
                target.row,
                target.gridW,
                target.gridH,
                target,
              );
            }
          }
          if (target.hp <= 0) continue;
          target.burnTurns = Math.max(target.burnTurns, 2);
          target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
          if (target.frostArmorActive) {
            target.frostArmorActive = false;
          }
          shredBossBreakGauge(state, target, 7.0, 1, true);
          damageMonster(state, target, applyFrostCrownIfFrozen(state, target, solarDmg), {
            heavyHit: true,
            isFireDamage: true,
            isAoE: true,
          });
        }
        recordInfernoBlastAndMaybeFissure(state);
      } else {
        const splashDmg = Math.max(1, Math.round(effectiveBallDmg * 0.45 * pyroBurnMult));
        const burnDot = Math.max(1, Math.round(effectiveBallDmg * 0.5 * pyroBurnMult));
        if (struck.hp > 0) {
          struck.burnTurns = Math.max(struck.burnTurns, 2);
          struck.burnTickDmg = Math.max(struck.burnTickDmg, burnDot);
        }
        const areaTargets = state.monsters.filter(
          (m) => m.hp > 0 && m.id !== struck.id && isWithinTileRadius(struck, m, 1),
        );
        for (const target of areaTargets) {
          target.burnTurns = Math.max(target.burnTurns, 2);
          target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
          if (target.frostArmorActive) {
            target.frostArmorActive = false;
          }
          shredBossBreakGauge(state, target, 2.5, 1, true);
          damageMonster(state, target, applyFrostCrownIfFrozen(state, target, splashDmg), {
            isFireDamage: true,
            isAoE: true,
          });
        }
      }
      break;
    }
  }

  // tempFrostEnchant from ice_wall adds freeze chance on hit for non-frost balls
  if (ball.tempFrostEnchant && ball.kind !== 'ice' && ball.kind !== 'blizzard') {
    const extraFreeze =
      (state.activePetId === 'ice_dragon' ? 0.12 : 0) +
      (state.freezeChanceBonus ?? 0) +
      (hasRunRelic(state, 'relic_frost_crown') ? 0.15 : 0);
    if (struck.hp > 0 && nextRandom(state) < Math.min(0.85, 0.45 + extraFreeze)) {
      if (applyFreezeToMonster(state, struck, 1, false, true)) {
        triggerOverloadOnce(struck);
      }
    }
  }

  // tempFireEnchant from lava_vent applies burn and 1-tile fire splash for non-fire balls
  if (
    ball.tempFireEnchant &&
    ball.kind !== 'fire' &&
    ball.kind !== 'meteor' &&
    ball.kind !== 'supernova'
  ) {
    const burnDot = Math.max(1, Math.round(effectiveBallDmg * 0.4 * pyroBurnMult));
    const splashDmg = Math.max(1, Math.round(effectiveBallDmg * 0.35 * pyroBurnMult));
    if (struck.hp > 0) {
      struck.burnTurns = Math.max(struck.burnTurns, 2);
      struck.burnTickDmg = Math.max(struck.burnTickDmg, burnDot);
    }
    const areaTargets = state.monsters.filter(
      (m) => m.hp > 0 && m.id !== struck.id && isWithinTileRadius(struck, m, 1),
    );
    for (const target of areaTargets) {
      target.burnTurns = Math.max(target.burnTurns, 2);
      target.burnTickDmg = Math.max(target.burnTickDmg, burnDot);
      if (target.frostArmorActive) {
        target.frostArmorActive = false;
      }
      shredBossBreakGauge(state, target, 2.0, 1, true);
      damageMonster(state, target, applyFrostCrownIfFrozen(state, target, splashDmg), {
        isFireDamage: true,
        isAoE: true,
      });
    }
  }
}

export function stepSingleBallCCD(
  state: CombatRunState,
  ball: SimBall,
  dtSec: number,
  spawnedClones: SimBall[],
): void {
  if (!ball.active) return;

  if (!(ball.piercedIds instanceof Set)) {
    ball.piercedIds = new Set<string>();
  }

  if (ball.portalCooldownMs && ball.portalCooldownMs > 0) {
    ball.portalCooldownMs = Math.max(0, ball.portalCooldownMs - dtSec * 1000);
  }

  if (ball.returning) {
    const targetX = state.firstLandedBallX ?? state.heroX;
    const targetY = BOARD.heroY;
    const dx = targetX - ball.x;
    const dy = targetY - ball.y;
    const dist = Math.hypot(dx, dy);
    const maxStep = RETURN_SLIDE_SPEED * dtSec;
    if (dist <= maxStep + 1) {
      ball.x = targetX;
      ball.y = targetY;
      ball.active = false;
    } else {
      ball.x += (dx / dist) * maxStep;
      ball.y += (dy / dist) * maxStep;
    }
    return;
  }

  let remainingFraction = 1;
  let safetyBounces = 0;

  while (remainingFraction > 1e-5 && safetyBounces < 6 && ball.active && !ball.returning) {
    safetyBounces += 1;
    const segStartX = ball.x;
    const segStartY = ball.y;
    const stepDx = ball.vx * dtSec * remainingFraction;
    const stepDy = ball.vy * dtSec * remainingFraction;

    const hit = findEarliestCollision(
      state.monsters,
      state.props,
      ball.x,
      ball.y,
      stepDx,
      stepDy,
      ball.radius,
      ball.piercedIds,
    );

    if (!hit) {
      ball.x += stepDx;
      ball.y += stepDy;
      checkCloneGatesAlongSegment(
        state,
        ball,
        segStartX,
        segStartY,
        ball.x,
        ball.y,
        spawnedClones,
      );
      if (
        checkFieldPropsAlongSegment(
          state,
          ball,
          segStartX,
          segStartY,
          ball.x,
          ball.y,
          spawnedClones,
        )
      ) {
        remainingFraction = 0;
        break;
      }
      checkPortalsAlongSegment(
        state,
        ball,
        segStartX,
        segStartY,
        ball.x,
        ball.y,
        spawnedClones,
      );
      remainingFraction = 0;
      break;
    }

    ball.x += stepDx * hit.t;
    ball.y += stepDy * hit.t;
    checkCloneGatesAlongSegment(
      state,
      ball,
      segStartX,
      segStartY,
      ball.x,
      ball.y,
      spawnedClones,
    );
    if (
      checkFieldPropsAlongSegment(
        state,
        ball,
        segStartX,
        segStartY,
        ball.x,
        ball.y,
        spawnedClones,
      )
    ) {
      remainingFraction = 0;
      break;
    }
    if (
      checkPortalsAlongSegment(
        state,
        ball,
        segStartX,
        segStartY,
        ball.x,
        ball.y,
        spawnedClones,
      )
    ) {
      remainingFraction = 0;
      break;
    }
    remainingFraction *= 1 - hit.t;

    if (hit.kind === 'floor') {
      ball.y = BOARD.heroY;
      ball.vx = 0;
      ball.vy = 0;
      ball.returning = true;
      if (state.firstLandedBallX === null) {
        state.firstLandedBallX = clampLandingX(ball.x);
      }
      break;
    }

    if (hit.kind === 'wall_left' || hit.kind === 'wall_right' || hit.kind === 'wall_top') {
      ball.x += hit.nx * 0.15;
      ball.y += hit.ny * 0.15;

      const dot = ball.vx * hit.nx + ball.vy * hit.ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * hit.nx;
        ball.vy -= 2 * dot * hit.ny;
      }

      ball.bounces += 1;
      ball.piercedIds.clear();
      applyShallowBounceGuard(ball);

      // Prime guaranteed backstab crit on downward rebound from top wall (shadow_trickster ★5 or relic_backstab_dagger)
      if (
        hit.kind === 'wall_top' &&
        ((state.activeMageId === 'shadow_trickster' && state.mageStars >= 5) ||
          hasRunRelic(state, 'relic_backstab_dagger'))
      ) {
        ball.topReboundPrimed = true;
      }

      if (state.wallBounceBonus > 0) {
        const initialVolleyDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
        const maxWallScaledDmg = Math.max(ball.damage, Math.round(initialVolleyDmg * 3.2));
        ball.damage = Math.min(
          maxWallScaledDmg,
          Math.max(1, Math.round(ball.damage * (1 + Math.min(0.35, state.wallBounceBonus)))),
        );
      }

      // relic_bracer_thunder fires an 85% ATK lightning arc on a ball's first wall bounce
      if (hasRelicGear(state, 'relic_bracer_thunder') && !ball.thunderBracerUsed) {
        ball.thunderBracerUsed = true;
        let closestMonster: MonsterEntity | null = null;
        let closestDist = Infinity;
        for (const m of state.monsters) {
          if (m.hp <= 0) continue;
          const mc = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
          const d = Math.hypot(mc.x - ball.x, mc.y - ball.y);
          if (d < closestDist) {
            closestDist = d;
            closestMonster = m;
          }
        }
        if (closestMonster) {
          const mc = gridCellCenter(
            closestMonster.col,
            closestMonster.row,
            closestMonster.gridW,
            closestMonster.gridH,
          );
          state.events.push({
            type: 'vfx_lightning',
            chain: [{ x: ball.x, y: ball.y }, mc],
          });
          const bracerDmg = Math.max(
            1,
            Math.round(0.85 * state.baseBallAtk * state.atkMultiplier),
          );
          damageMonster(state, closestMonster, bracerDmg, { hitX: mc.x, hitY: mc.y });
        }
      }

      if (ball.kind === 'sniper' || ball.kind === 'god_lance') {
        if ((ball.homingRedirects ?? 0) < MAX_HOMING_REDIRECTS) {
          ball.homingRedirects = (ball.homingRedirects ?? 0) + 1;
          redirectSniperBall(state, ball, ball.kind === 'god_lance');
          applyShallowBounceGuard(ball);
        }
      }

      if (hit.kind === 'wall_top') {
        applyVerticalColumnGuard(ball);
      }

      state.events.push({
        type: 'wall_bounce',
        x: ball.x,
        y: ball.y,
        nx: hit.nx,
        ny: hit.ny,
        combo: state.combo,
      });

      if (ball.bounces >= MAX_BALL_BOUNCES) {
        ball.vx = 0;
        ball.vy = 0;
        ball.returning = true;
        if (state.firstLandedBallX === null) {
          state.firstLandedBallX = clampLandingX(ball.x);
        }
        break;
      }

      if (ball.bounces >= WALL_DRIFT_BOUNCES) {
        ball.vy += 85;
        const len = Math.hypot(ball.vx, ball.vy) || 1;
        ball.vx = (ball.vx / len) * BALL_SPEED;
        ball.vy = (ball.vy / len) * BALL_SPEED;
      }
      continue;
    }

    if (hit.kind === 'prop' && hit.prop) {
      const push = Math.max(0.2, hit.pushOut ?? 0.2);
      ball.x += hit.nx * push;
      ball.y += hit.ny * push;

      const dot = ball.vx * hit.nx + ball.vy * hit.ny;
      if (dot < 0) {
        ball.vx -= 2 * dot * hit.nx;
        ball.vy -= 2 * dot * hit.ny;
      }
      const speed = Math.hypot(ball.vx, ball.vy) || 1;
      ball.vx = (ball.vx / speed) * BALL_SPEED;
      ball.vy = (ball.vy / speed) * BALL_SPEED;

      ball.bounces += 1;
      ball.piercedIds.clear();
      applyShallowBounceGuard(ball);
      applyVerticalColumnGuard(ball);

      resolvePropCollision(state, ball, hit.prop, spawnedClones, hit.ny);

      if (ball.bounces >= MAX_BALL_BOUNCES) {
        ball.vx = 0;
        ball.vy = 0;
        ball.returning = true;
        if (state.firstLandedBallX === null) {
          state.firstLandedBallX = clampLandingX(ball.x);
        }
        break;
      }
      continue;
    }

    if (hit.kind === 'monster' && hit.monster) {
      const m = hit.monster;
      const preVx = ball.vx;
      const preVy = ball.vy;
      const mCenter = gridCellCenter(m.col, m.row, m.gridW, m.gridH);
      const dyFromCenter = ball.y - mCenter.y;
      const tileHalf = m.gridH * BOARD.tileSize * 0.5;
      const isPiercingBall =
        ball.kind === 'drill' ||
        ball.kind === 'god_lance' ||
        Boolean(state.overchargePierceCrit) ||
        Boolean(ball.topReboundPrimed && preVy > 0);

      // Snapshot pre-hit status ailments before ball effects apply so a single hybrid ball cannot self-trigger reactions
      const wasFrozen = m.frozenTurns > 0;
      const wasBurning = m.burnTurns > 0;
      const wasSuperconduct = (m.superconductTurns ?? 0) > 0;
      const reactionBonus = Math.max(0, state.reactionDamageBonus ?? 0);

      let dynamicBallMult = 1.0;
      if (state.activeMageId === 'storm_warder' && state.heroShield > 0) {
        const isBeamOrLightning =
          ball.kind === 'laser_h' ||
          ball.kind === 'laser_v' ||
          ball.kind === 'cross_laser' ||
          ball.kind === 'lightning' ||
          ball.kind === 'blizzard';
        if (state.mageStars >= 2) {
          dynamicBallMult *= 1.18;
          if (isBeamOrLightning) {
            dynamicBallMult *= 1.12;
          }
        } else if (isBeamOrLightning) {
          dynamicBallMult *= 1.3;
        }
      }
      if (hasKeystone(state, 'keystone_overdrive') && state.flightElapsedMs >= 3200) {
        dynamicBallMult *= 1.35;
      }

      const effectiveBallDmg = Math.max(1, Math.round(ball.damage * dynamicBallMult));
      const prevBurnTick = Math.max(1, m.burnTickDmg || Math.round(effectiveBallDmg * 0.45));
      const isFireBall =
        ball.kind === 'fire' ||
        ball.kind === 'meteor' ||
        ball.kind === 'supernova' ||
        Boolean(ball.tempFireEnchant);
      const isLaserOrVoid =
        ball.kind === 'laser_h' ||
        ball.kind === 'laser_v' ||
        ball.kind === 'cross_laser' ||
        ball.kind === 'blackhole';
      const hadBounceBeforeHit = ball.bounces >= 1;

      const triggersMelt = wasFrozen && isFireBall;
      const triggersSuperconduct =
        wasFrozen && (ball.kind === 'lightning' || ball.kind === 'blizzard');
      const triggersSwirl =
        wasBurning &&
        (ball.kind === 'blackhole' ||
          ball.kind === 'split' ||
          ball.kind === 'laser_h' ||
          ball.kind === 'laser_v' ||
          ball.kind === 'cross_laser');

      if (triggersSuperconduct && m.stoneSkinActive) {
        m.stoneSkinActive = false;
      }

      let dmg = ball.damage * dynamicBallMult;
      let isShieldBlocked = false;
      let isFlankCrit = false;
      const isCh1Prologue = state.mode === 'campaign' && state.chapterId === 1;
      const flankBonus = state.flankDamageBonus ?? 0;

      // Lightning, blizzard, or superconduct strips divineShield first and grants a 1.5x shock bonus
      if (
        m.divineShield &&
        (ball.kind === 'lightning' || ball.kind === 'blizzard' || triggersSuperconduct)
      ) {
        m.divineShield = false;
        dmg *= 1.5;
      }

      // Direct fire ball multipliers (ember_pyromancer / inferno_core 2pc) and relic_frost_crown bonus vs frozen
      if (ball.kind === 'fire' || ball.kind === 'meteor' || ball.kind === 'supernova') {
        if (state.activeMageId === 'ember_pyromancer') {
          dmg *= 1.25;
        }
        if (getSetCount(state, 'inferno_core') >= 2) {
          dmg *= 1.22;
        }
      }
      if (wasFrozen && hasRunRelic(state, 'relic_frost_crown')) {
        dmg *= 1.3;
      }

      if (m.hasFrontShield) {
        if (!isPiercingBall && preVy < 0 && dyFromCenter > tileHalf * 0.6) {
          isShieldBlocked = true;
          dmg *= 0.3;
        } else if (
          preVy > 0 ||
          (!isCh1Prologue &&
            ball.bounces > 0 &&
            Math.abs(hit.nx) > 0.65 &&
            dyFromCenter <= tileHalf * 0.45)
        ) {
          isFlankCrit = true;
          const baseFlankMult =
            state.modifierId === 'shield_fortress'
              ? 1.7
              : isCh1Prologue
                ? 1.3
                : 1.45;
          dmg *= baseFlankMult + flankBonus;
        }
      } else if (preVy > 0 && (flankBonus > 0 || ball.topReboundPrimed)) {
        isFlankCrit = true;
        dmg *= 1 + flankBonus;
      }

      if (isFlankCrit) {
        trySpawnChainBloomMiniBall(state, ball, spawnedClones);
      }

      let isStoneReduced = Boolean(m.stoneSkinActive && !isPiercingBall);
      if (isStoneReduced) {
        dmg *= 0.35;
      }

      // jailer_warden takes 1.8x damage from ricocheted balls (bounces >= 1)
      if (m.kind === 'jailer_warden' && hadBounceBeforeHit) {
        dmg *= 1.8;
      }

      // frost_revenant takes 2.0x fire/melt damage and loses frostArmor; otherwise reduces direct hits by 35%
      if (m.kind === 'frost_revenant') {
        if (isFireBall || triggersMelt) {
          dmg *= 2.0;
          m.frostArmorActive = false;
        } else if (m.frostArmorActive) {
          dmg *= 0.65;
          isStoneReduced = true;
        }
      }

      // astral_sentinel alternates phase parity: odd hits or laser/blackhole deal 1.6x, even hits deal 0.45x
      if (m.kind === 'astral_sentinel') {
        m.phaseParityHits = (m.phaseParityHits ?? 0) + 1;
        if (m.phaseParityHits % 2 === 1 || isLaserOrVoid) {
          dmg *= 1.6;
        } else {
          dmg *= 0.45;
          isStoneReduced = true;
        }
      }

      if (ball.kind === 'drill') {
        dmg *= 1.15;
        ball.piercedIds.add(m.id);
        ball.x += (preVx / (Math.hypot(preVx, preVy) || 1)) * 0.5;
        ball.y += (preVy / (Math.hypot(preVx, preVy) || 1)) * 0.5;
      } else if (ball.kind === 'god_lance') {
        dmg *= m.isBoss || m.isMiniBoss ? 2.2 : 1.25;
        ball.piercedIds.add(m.id);
        ball.x += (preVx / (Math.hypot(preVx, preVy) || 1)) * 0.5;
        ball.y += (preVy / (Math.hypot(preVx, preVy) || 1)) * 0.5;
      } else {
        const push = Math.max(0.2, hit.pushOut ?? 0.2);
        ball.x += hit.nx * push;
        ball.y += hit.ny * push;

        const dot = ball.vx * hit.nx + ball.vy * hit.ny;
        if (dot < 0) {
          ball.vx -= 2 * dot * hit.nx;
          ball.vy -= 2 * dot * hit.ny;
        }
        const speed = Math.hypot(ball.vx, ball.vy) || 1;
        ball.vx = (ball.vx / speed) * BALL_SPEED;
        ball.vy = (ball.vy / speed) * BALL_SPEED;
        applyShallowBounceGuard(ball);
        if (hit.ny < -0.65) {
          applyVerticalColumnGuard(ball);
        }
      }

      ball.bounces += 1;
      if (ball.bounces % 4 === 0) {
        addManaCharge(state, 1);
      }

      const frostMageCritAdd =
        state.activeMageId === 'frost_archmage' && (wasFrozen || wasSuperconduct)
          ? state.mageStars >= 2
            ? 0.2
            : 0.12
          : 0;
      const ocCritAdd = state.overchargePierceCrit ? 0.35 : 0;
      const riposteCritAdd = state.aegisRipostePrimed ? 0.2 : 0;
      const propCritAdd = ball.hasPropCrit ? 0.18 : 0;
      const phantomBootsCritAdd = ball.hasPhantomCrit ? 0.2 : 0;
      const effectiveCritRate = Math.min(
        0.98,
        state.critRate +
          frostMageCritAdd +
          ocCritAdd +
          riposteCritAdd +
          propCritAdd +
          phantomBootsCritAdd,
      );

      const guaranteedTopBackstab = Boolean(ball.topReboundPrimed && preVy > 0);
      if (guaranteedTopBackstab) {
        ball.topReboundPrimed = false;
      }

      const isCrit =
        !isShieldBlocked && (guaranteedTopBackstab || nextRandom(state) < effectiveCritRate);
      if (isCrit) {
        dmg *= 2.0;
      }

      // Shred boss break gauge prior to damageMonster so breaking on this hit immediately applies break vulnerability
      const hasHeavyBreakModifier =
        isFlankCrit ||
        isPiercingBall ||
        ball.kind === 'laser_h' ||
        ball.kind === 'laser_v' ||
        ball.kind === 'cross_laser' ||
        ball.kind === 'fire' ||
        ball.kind === 'meteor' ||
        ball.kind === 'blackhole' ||
        ball.kind === 'supernova' ||
        triggersMelt ||
        triggersSuperconduct ||
        triggersSwirl;
      const dragonBreakMult = ball.isRelicDragonShot ? 2.0 : 1.0;
      shredBossBreakGauge(
        state,
        m,
        2.0,
        (hasHeavyBreakModifier ? 2.2 : 1.0) * dragonBreakMult,
      );

      // Melt reaction: fire hit on frozen target multiplies hit by 1.8 * (1 + reactionBonus) and clears freeze after hit
      if (triggersMelt) {
        const preMelt = dmg;
        dmg *= 1.8 * (1 + reactionBonus);
        state.events.push({
          type: 'elemental_reaction',
          reaction: 'melt',
          x: mCenter.x,
          y: mCenter.y,
          bonusDamage: Math.max(1, Math.round(dmg - preMelt)),
        });
        recordInfernoBlastAndMaybeFissure(state);
      }

      const speedNorm = Math.hypot(preVx, preVy) || 1;
      const isDirectAoEBall =
        ball.kind === 'fire' ||
        ball.kind === 'meteor' ||
        ball.kind === 'blackhole' ||
        ball.kind === 'supernova';
      damageMonster(state, m, dmg, {
        hitX: ball.x,
        hitY: ball.y,
        dirX: preVx / speedNorm,
        dirY: preVy / speedNorm,
        isCrit,
        isShieldBlocked,
        isFlankCrit,
        isStoneReduced,
        isFireDamage: isFireBall,
        isAoE: isDirectAoEBall,
        heavyHit:
          triggersMelt ||
          Boolean(ball.isRelicDragonShot) ||
          ball.kind === 'drill' ||
          ball.kind === 'god_lance' ||
          ball.kind === 'blackhole' ||
          ball.kind === 'supernova',
      });

      if (triggersMelt && m.hp > 0) {
        m.frozenTurns = 0;
      }

      if (m.hp > 0 && m.kind === 'void_reaver' && m.voidEvadeReady) {
        tryRelocateVoidReaver(state, m);
      }

      const overloadedIds = new Set<string>();
      const triggerOverloadOnce = (target: MonsterEntity): void => {
        if (
          target.hp > 0 &&
          target.kind === 'clockwork_automaton' &&
          !overloadedIds.has(target.id)
        ) {
          overloadedIds.add(target.id);
          emitClockworkOverloadArc(state, target);
        }
      };

      if (
        wasFrozen ||
        wasSuperconduct ||
        triggersSuperconduct ||
        (m.superconductTurns ?? 0) > 0 ||
        ball.kind === 'lightning' ||
        ball.kind === 'blizzard' ||
        (m.bossStunnedTurns ?? 0) > 0
      ) {
        triggerOverloadOnce(m);
      }

      // relic_staff_eternal dragon shot deals 50% splash damage and 3.0 break shred to 1-tile neighbors
      if (ball.isRelicDragonShot) {
        state.events.push({
          type: 'vfx_explosion',
          x: mCenter.x,
          y: mCenter.y,
          radius: 105,
          color: 0x38bdf8,
        });
        const dragonSplash = Math.max(1, Math.round(effectiveBallDmg * 0.5));
        const dragonNeighbors = state.monsters.filter(
          (other) => other.hp > 0 && other.id !== m.id && isWithinTileRadius(m, other, 1),
        );
        for (const other of dragonNeighbors) {
          shredBossBreakGauge(state, other, 3.0, 1);
          damageMonster(state, other, applyFrostCrownIfFrozen(state, other, dragonSplash), {
            heavyHit: true,
          });
        }
      }

      // frost_soul 4pc splashes 45% ATK ice shards to adjacent enemies when hitting frozen or superconducted targets
      if (getSetCount(state, 'frost_soul') >= 4 && (wasFrozen || wasSuperconduct)) {
        const shardDmg = Math.max(1, Math.round(0.45 * state.baseBallAtk * state.atkMultiplier));
        state.events.push({
          type: 'vfx_explosion',
          x: mCenter.x,
          y: mCenter.y,
          radius: 95,
          color: 0x7dd3fc,
        });
        const frostSplashTargets = state.monsters.filter(
          (other) => other.hp > 0 && other.id !== m.id && isWithinTileRadius(m, other, 1),
        );
        for (const other of frostSplashTargets) {
          damageMonster(state, other, applyFrostCrownIfFrozen(state, other, shardDmg));
        }
      }

      // Superconduct reaction: strips stoneSkin, deals 35% shock within 1.6 tiles, and applies 2-turn vulnerability
      if (triggersSuperconduct) {
        const scDmg = Math.max(1, Math.round(effectiveBallDmg * 0.35 * (1 + reactionBonus)));
        if (m.hp > 0) {
          m.superconductTurns = Math.max(m.superconductTurns ?? 0, 2);
        }
        state.events.push({
          type: 'elemental_reaction',
          reaction: 'superconduct',
          x: mCenter.x,
          y: mCenter.y,
          bonusDamage: scDmg,
        });

        const scTargets = state.monsters.filter(
          (other) => other.hp > 0 && isWithinFloatTileDistance(m, other, 1.6),
        );
        for (const other of scTargets) {
          if (other.stoneSkinActive) {
            other.stoneSkinActive = false;
          }
          other.superconductTurns = Math.max(other.superconductTurns ?? 0, 2);
          shredBossBreakGauge(state, other, 3.0, 1);
          if (other.id !== m.id) {
            const oc = gridCellCenter(other.col, other.row, other.gridW, other.gridH);
            damageMonster(state, other, applyFrostCrownIfFrozen(state, other, scDmg), {
              hitX: oc.x,
              hitY: oc.y,
              heavyHit: true,
            });
          } else if (other.hp > 0) {
            damageMonster(state, other, applyFrostCrownIfFrozen(state, other, scDmg), {
              hitX: mCenter.x,
              hitY: mCenter.y,
            });
          }
          triggerOverloadOnce(other);
        }
      }

      // Swirl reaction: bursts 1.5x burn tick damage immediately and spreads 2-turn burn within 1.8 tiles
      if (triggersSwirl) {
        const swirlDmg = Math.max(1, Math.round(prevBurnTick * 1.5 * (1 + reactionBonus)));
        state.events.push({
          type: 'elemental_reaction',
          reaction: 'swirl',
          x: mCenter.x,
          y: mCenter.y,
          bonusDamage: swirlDmg,
        });

        if (m.hp > 0) {
          damageMonster(state, m, applyFrostCrownIfFrozen(state, m, swirlDmg), {
            hitX: mCenter.x,
            hitY: mCenter.y,
            heavyHit: true,
          });
        }

        const swirlNeighbors = state.monsters.filter(
          (other) =>
            other.hp > 0 && other.id !== m.id && isWithinFloatTileDistance(m, other, 1.8),
        );
        for (const other of swirlNeighbors) {
          other.burnTurns = Math.max(other.burnTurns, 2);
          other.burnTickDmg = Math.max(other.burnTickDmg, prevBurnTick);
        }
      }

      triggerBallSpecialEffects(
        state,
        ball,
        effectiveBallDmg,
        m,
        preVx,
        preVy,
        spawnedClones,
        overloadedIds,
      );

      if (ball.bounces >= MAX_BALL_BOUNCES) {
        ball.vx = 0;
        ball.vy = 0;
        ball.returning = true;
        if (state.firstLandedBallX === null) {
          state.firstLandedBallX = clampLandingX(ball.x);
        }
        break;
      }
    }
  }

  ball.x = Math.max(BOARD.left + ball.radius, Math.min(BOARD.right - ball.radius, ball.x));
  if (!ball.returning && ball.y < BOARD.top + ball.radius) {
    ball.y = BOARD.top + ball.radius;
    if (ball.vy < 0) ball.vy = -ball.vy;
  }
}

export function spawnSingleLaunchBall(state: CombatRunState, kind: BallKind): void {
  const counters = getCounters(state);
  if (
    typeof state.volleyLaunchedCount === 'number' &&
    Number.isFinite(state.volleyLaunchedCount)
  ) {
    counters.launchedInVolley = state.volleyLaunchedCount;
  }
  if (
    typeof state.volleyTotalCount === 'number' &&
    Number.isFinite(state.volleyTotalCount)
  ) {
    counters.totalInVolley = state.volleyTotalCount;
  }
  if (state.volleyHourglassStartIdx !== undefined) {
    counters.hourglassBonusStartIdx =
      typeof state.volleyHourglassStartIdx === 'number' &&
      Number.isFinite(state.volleyHourglassStartIdx)
        ? state.volleyHourglassStartIdx
        : Infinity;
  }

  const launchedIdx = counters.launchedInVolley++;
  state.volleyLaunchedCount = counters.launchedInVolley;
  const isFirstOrLast =
    launchedIdx === 0 || launchedIdx === Math.max(0, counters.totalInVolley - 1);
  const isDragonShot = isFirstOrLast && hasRelicGear(state, 'relic_staff_eternal');

  const originX = Math.max(
    BOARD.left + BOARD.ballRadius + 4,
    Math.min(BOARD.right - BOARD.ballRadius - 4, state.heroX),
  );
  const originY = BOARD.heroY - LAUNCH_ORIGIN_OFFSET_Y;

  const baseDmg = Math.max(1, Math.round(state.baseBallAtk * state.atkMultiplier));
  const hourglassStart = counters.hourglassBonusStartIdx;
  const isHourglassBonusBall =
    launchedIdx >= hourglassStart && launchedIdx < hourglassStart + 3;
  const dmg = Math.max(
    1,
    Math.round(baseDmg * (isHourglassBonusBall ? 1.25 : 1) * (isDragonShot ? 1.35 : 1)),
  );

  state.balls.push({
    id: counters.nextBallId++,
    kind,
    isMiniClone: false,
    x: originX,
    y: originY,
    vx: state.launchAimDir.x * BALL_SPEED,
    vy: state.launchAimDir.y * BALL_SPEED,
    radius: isDragonShot ? 16 : BOARD.ballRadius,
    damage: dmg,
    bounces: 0,
    shallowWallHits: 0,
    specialUsed: false,
    piercedIds: new Set<string>(),
    clonedGateIds: [],
    isRelicDragonShot: isDragonShot || undefined,
    returning: false,
    active: true,
  });

  // arcane_apprentice ★3 spawns a 55% damage mini echo ball on every 5th ball launched in a volley
  if (
    state.activeMageId === 'arcane_apprentice' &&
    state.mageStars >= 3 &&
    (launchedIdx + 1) % 5 === 0
  ) {
    const activeCount = state.balls.reduce((acc, b) => acc + (b.active ? 1 : 0), 0);
    if (activeCount + state.launchQueue.length < MAX_ACTIVE_BALLS_CAP) {
      const echoAngle =
        Math.atan2(state.launchAimDir.y, state.launchAimDir.x) + (11 * Math.PI) / 180;
      state.balls.push({
        id: counters.nextBallId++,
        kind: 'normal',
        isMiniClone: true,
        x: originX,
        y: originY,
        vx: Math.cos(echoAngle) * BALL_SPEED,
        vy: Math.sin(echoAngle) * BALL_SPEED,
        radius: 9,
        damage: Math.max(1, Math.round(baseDmg * 0.55)),
        bounces: 0,
        shallowWallHits: 0,
        specialUsed: true,
        piercedIds: new Set<string>(),
        clonedGateIds: [],
        portalUses: 0,
        returning: false,
        active: true,
      });
    }
  }

  state.events.push({
    type: 'mage_cast_ball',
    x: originX,
    y: originY,
    aimAngle: Math.atan2(state.launchAimDir.y, state.launchAimDir.x),
    kind,
  });
}

export function computeAimPreview(state: CombatRunState, rawAimVec: Vec2): AimLinePreview {
  const origin: Vec2 = {
    x: Math.max(
      BOARD.left + BOARD.ballRadius + 2,
      Math.min(BOARD.right - BOARD.ballRadius - 2, state.heroX),
    ),
    y: BOARD.heroY - LAUNCH_ORIGIN_OFFSET_Y,
  };
  const aimDir = normalizeAimVector(rawAimVec);
  const segments: Vec2[] = [origin];
  const emptyPierced = new Set<string>();
  const props = state.props ?? [];

  const maxPrimaryDist = 1400;
  const hit1 = findEarliestCollision(
    state.monsters,
    props,
    origin.x,
    origin.y,
    aimDir.x * maxPrimaryDist,
    aimDir.y * maxPrimaryDist,
    BOARD.ballRadius,
    emptyPierced,
  );

  if (!hit1) {
    segments.push({
      x: origin.x + aimDir.x * 420,
      y: origin.y + aimDir.y * 420,
    });
    return { origin, aimDir, segments };
  }

  let curPt: Vec2 = {
    x: origin.x + aimDir.x * maxPrimaryDist * hit1.t + hit1.nx * 0.2,
    y: origin.y + aimDir.y * maxPrimaryDist * hit1.t + hit1.ny * 0.2,
  };
  segments.push(curPt);

  const extraBounces = MAGE_HERO_META[state.activeMageId]?.aimExtraBounces ?? 0;
  const totalBounceSegs = 1 + Math.max(0, extraBounces);
  let curDir: Vec2 = { x: aimDir.x, y: aimDir.y };
  let lastHit: SweptHit | null = hit1;

  for (let b = 0; b < totalBounceSegs; b += 1) {
    if (!lastHit || lastHit.kind === 'floor') break;

    const dot = curDir.x * lastHit.nx + curDir.y * lastHit.ny;
    const rx = curDir.x - 2 * dot * lastHit.nx;
    const ry = curDir.y - 2 * dot * lastHit.ny;
    const norm = Math.hypot(rx, ry) || 1;
    curDir = { x: rx / norm, y: ry / norm };

    const isFinalBounceSeg = b === totalBounceSegs - 1;
    const segLen = isFinalBounceSeg ? 240 : 1150;

    const nextHit = findEarliestCollision(
      state.monsters,
      props,
      curPt.x,
      curPt.y,
      curDir.x * segLen,
      curDir.y * segLen,
      BOARD.ballRadius,
      emptyPierced,
    );

    if (nextHit) {
      curPt = {
        x: curPt.x + curDir.x * segLen * nextHit.t + nextHit.nx * 0.2,
        y: curPt.y + curDir.y * segLen * nextHit.t + nextHit.ny * 0.2,
      };
      segments.push(curPt);
      lastHit = nextHit;
    } else {
      segments.push({
        x: curPt.x + curDir.x * segLen,
        y: curPt.y + curDir.y * segLen,
      });
      lastHit = null;
    }
  }

  return { origin, aimDir, segments };
}

export function fireVolley(state: CombatRunState, rawAimVec: Vec2): boolean {
  if (state.phase !== 'aiming' || state.ballDeck.length === 0) {
    return false;
  }

  // Dismiss any unresolved workshop event if a volley is fired directly (e.g. headless bot runs)
  if (state.pendingArcaneEvent) {
    state.pendingArcaneEvent = null;
  }

  const counters = getCounters(state);
  for (const m of state.monsters) {
    m.hitThisTurn = false;
  }
  for (const p of state.props) {
    p.triggersThisTurn = 0;
  }
  counters.launchedInVolley = 0;
  state.volleyLaunchedCount = 0;

  state.isFreeUltVolley = false;
  state.isFreeWaveAdvance = false;
  state.arcaneStormTriggeredThisTurn = false;
  state.chainBloomUsedThisTurn = false;

  const aimDir = normalizeAimVector(rawAimVec);
  state.phase = 'shooting';
  state.phaseElapsedMs = 0;
  state.phaseDurationMs = 0;
  state.flightElapsedMs = 0;
  state.speedScale = state.userSpeedScale ?? 1;
  state.combo = 0;
  state.firstLandedBallX = null;
  state.launchAimDir = aimDir;

  let volleyDeck = [...state.ballDeck];

  if (state.chilledBallPenalty > 0) {
    if (volleyDeck.length > 2) {
      const targetCount = Math.max(2, volleyDeck.length - state.chilledBallPenalty);
      volleyDeck = volleyDeck.slice(0, targetCount);
    }
    state.chilledBallPenalty = 0;
  }

  // Upgrade designated deck slot for ★5 mages
  if (state.mageStars >= 5 && volleyDeck.length > 0) {
    switch (state.activeMageId) {
      case 'arcane_apprentice':
        volleyDeck[volleyDeck.length - 1] = 'god_lance';
        break;
      case 'frost_archmage':
        if (volleyDeck.length >= 6) volleyDeck[5] = 'blizzard';
        break;
      case 'ember_pyromancer':
        if (volleyDeck.length >= 6) volleyDeck[5] = 'meteor';
        break;
      case 'storm_warder':
        if (volleyDeck.length >= 6) volleyDeck[5] = 'cross_laser';
        break;
      case 'void_chronomancer':
        if (volleyDeck.length >= 6) volleyDeck[5] = 'supernova';
        break;
      case 'shadow_trickster':
        break;
    }
  }

  // relic_chrono_hourglass appends +3 normal balls (+25% damage) every 3rd turn after chill reduction
  if (hasRunRelic(state, 'relic_chrono_hourglass') && (state.turnsPlayed + 1) % 3 === 0) {
    counters.hourglassBonusStartIdx = volleyDeck.length;
    state.volleyHourglassStartIdx = volleyDeck.length;
    volleyDeck.push('normal', 'normal', 'normal');
  } else {
    counters.hourglassBonusStartIdx = Infinity;
    state.volleyHourglassStartIdx = null;
  }

  counters.totalInVolley = volleyDeck.length;
  state.volleyTotalCount = volleyDeck.length;
  state.launchQueue = volleyDeck;
  state.launchTimerMs = 0;
  state.balls = [];

  const firstKind = state.launchQueue.shift();
  if (firstKind) {
    spawnSingleLaunchBall(state, firstKind);
  }
  return true;
}

export function recallVolleyEarly(state: CombatRunState): boolean {
  if (state.phase !== 'shooting') return false;

  state.launchQueue = [];
  if (state.firstLandedBallX === null) {
    const refBall = state.balls.find((b) => b.active);
    state.firstLandedBallX = clampLandingX(refBall ? refBall.x : state.heroX);
  }

  for (const ball of state.balls) {
    if (!ball.active) continue;
    ball.vx = 0;
    ball.vy = 0;
    ball.returning = true;
  }
  return true;
}
