import { audio } from './audio';
import {
  AttackDef,
  Difficulty,
  FighterAction,
  FighterConfig,
  FighterRuntime,
  FightHudSnapshot,
  FloatingCallout,
  InputState,
  Particle,
  Projectile,
  RoundPhase,
} from './types';

// Virtual arena coordinate space (16:9 arcade viewport)
export const ARENA_WIDTH = 1280;
export const ARENA_HEIGHT = 720;
export const GROUND_Y = 626;
export const STAGE_LEFT = 86;
export const STAGE_RIGHT = ARENA_WIDTH - 86;
const GRAVITY = 2250;
const PUSH_HALF_WIDTH = 44;

const ATTACK_DEFS: Record<string, AttackDef> = {
  lightPunch: {
    action: 'lightPunch',
    startup: 4,
    active: 4,
    recovery: 8,
    damage: 6,
    chipDamage: 0,
    hitstun: 14,
    blockstun: 8,
    knockbackX: 165,
    knockbackY: 0,
    rangeX: 112,
    rangeY: 56,
    offsetY: -138,
    meterGain: 7,
    cancelableToSpecial: true,
    hitstop: 3,
    shake: 4,
    lungeX: 40,
  },
  heavyPunch: {
    action: 'heavyPunch',
    startup: 8,
    active: 5,
    recovery: 14,
    damage: 13,
    chipDamage: 1,
    hitstun: 22,
    blockstun: 13,
    knockbackX: 290,
    knockbackY: 0,
    rangeX: 134,
    rangeY: 64,
    offsetY: -136,
    meterGain: 12,
    cancelableToSpecial: true,
    hitstop: 5,
    shake: 9,
    isHeavy: true,
    lungeX: 110,
  },
  lightKick: {
    action: 'lightKick',
    startup: 6,
    active: 5,
    recovery: 10,
    damage: 8,
    chipDamage: 0,
    hitstun: 16,
    blockstun: 9,
    knockbackX: 195,
    knockbackY: 0,
    rangeX: 124,
    rangeY: 50,
    offsetY: -62,
    isLow: true,
    meterGain: 8,
    cancelableToSpecial: true,
    hitstop: 3,
    shake: 5,
    lungeX: 55,
  },
  heavyKick: {
    action: 'heavyKick',
    startup: 10,
    active: 6,
    recovery: 16,
    damage: 15,
    chipDamage: 2,
    hitstun: 28,
    blockstun: 14,
    knockbackX: 350,
    knockbackY: -360,
    rangeX: 148,
    rangeY: 68,
    offsetY: -112,
    isKnockdown: true,
    meterGain: 14,
    cancelableToSpecial: true,
    hitstop: 6,
    shake: 11,
    isHeavy: true,
    lungeX: 140,
  },
  uppercut: {
    action: 'uppercut',
    startup: 6,
    active: 11,
    recovery: 18,
    damage: 17,
    chipDamage: 3,
    hitstun: 32,
    blockstun: 16,
    knockbackX: 250,
    knockbackY: -540,
    rangeX: 126,
    rangeY: 132,
    offsetY: -145,
    isKnockdown: true,
    meterGain: 16,
    hitstop: 7,
    shake: 13,
    isHeavy: true,
    lungeX: 160,
  },
  special: {
    action: 'special',
    startup: 10,
    active: 4,
    recovery: 18,
    damage: 12,
    chipDamage: 2,
    hitstun: 20,
    blockstun: 12,
    knockbackX: 260,
    knockbackY: 0,
    rangeX: 0,
    rangeY: 0,
    offsetY: -118,
    meterGain: 10,
    hitstop: 4,
    shake: 6,
  },
  super: {
    action: 'super',
    startup: 14,
    active: 20,
    recovery: 20,
    damage: 28,
    chipDamage: 6,
    hitstun: 38,
    blockstun: 20,
    knockbackX: 460,
    knockbackY: -480,
    rangeX: 195,
    rangeY: 130,
    offsetY: -118,
    isKnockdown: true,
    meterGain: 0,
    hitstop: 9,
    shake: 18,
    isHeavy: true,
    lungeX: 380,
  },
};

export interface FightingWorldState {
  fighters: [FighterRuntime, FighterRuntime];
  projectiles: Projectile[];
  particles: Particle[];
  callouts: FloatingCallout[];
  roundNumber: number;
  roundPhase: RoundPhase;
  roundTimer: number;
  phaseTimer: number;
  hitstopFrames: number;
  shakeAmount: number;
  superFlashFrames: number;
  superFlashSlot: 0 | 1 | null;
  slowMoFrames: number;
  bannerText: string;
  bannerSubtext: string;
  score: number;
  matchWinner: 0 | 1 | 'draw' | null;
  lastRoundWinner: 0 | 1 | 'draw' | null;
  bestComboSeen: number;
  timeElapsed: number;
}

export class FightingEngine {
  public state: FightingWorldState;
  private difficulty: Difficulty;
  private p2IsAI: boolean;
  private nextId = 1;
  private onMatchComplete?: (winner: 0 | 1 | 'draw', score: number, bestCombo: number) => void;
  private onHudUpdate?: (snapshot: FightHudSnapshot) => void;
  private lastHudPush = 0;

  constructor(
    p1Config: FighterConfig,
    p2Config: FighterConfig,
    p2IsAI: boolean,
    difficulty: Difficulty,
    onMatchComplete?: (winner: 0 | 1 | 'draw', score: number, bestCombo: number) => void,
    onHudUpdate?: (snapshot: FightHudSnapshot) => void,
  ) {
    this.p2IsAI = p2IsAI;
    this.difficulty = difficulty;
    this.onMatchComplete = onMatchComplete;
    this.onHudUpdate = onHudUpdate;

    this.state = {
      fighters: [
        this.createFighter(0, p1Config, 330, 1, false),
        this.createFighter(1, p2Config, ARENA_WIDTH - 330, -1, p2IsAI),
      ],
      projectiles: [],
      particles: [],
      callouts: [],
      roundNumber: 1,
      roundPhase: 'INTRO',
      roundTimer: 99,
      phaseTimer: 1.5,
      hitstopFrames: 0,
      shakeAmount: 0,
      superFlashFrames: 0,
      superFlashSlot: null,
      slowMoFrames: 0,
      bannerText: '1. RAUNT',
      bannerSubtext: 'HAZIR OL',
      score: 0,
      matchWinner: null,
      lastRoundWinner: null,
      bestComboSeen: 0,
      timeElapsed: 0,
    };
  }

  private immortalP1 = false;

  public setImmortalP1(enabled: boolean): void {
    this.immortalP1 = enabled;
    if (enabled) {
      const p1 = this.state.fighters[0];
      p1.hp = p1.config.maxHp;
      p1.displayHp = p1.config.maxHp;
    }
  }

  private createFighter(
    slot: 0 | 1,
    config: FighterConfig,
    x: number,
    facing: 1 | -1,
    isAI: boolean,
  ): FighterRuntime {
    return {
      slot,
      config,
      x,
      y: GROUND_Y,
      vx: 0,
      vy: 0,
      facing,
      hp: config.maxHp,
      displayHp: config.maxHp,
      superMeter: 0,
      action: 'idle',
      actionFrame: 0,
      actionDuration: 0,
      hitApplied: false,
      hitstunFrames: 0,
      blockstunFrames: 0,
      invulnFrames: 0,
      comboCount: 0,
      comboTimer: 0,
      roundsWon: 0,
      flashFrames: 0,
      moveCooldown: 0,
      lastPunchTap: -999,
      lastKickTap: -999,
      lastSpecialTap: -999,
      lastSuperTap: -999,
      lastJumpTap: -999,
      motionBuffer: [],
      isAI,
      aiThinkTimer: 0.25,
      aiIntent: 'approach',
    };
  }

  private resetRound(): void {
    const [p1, p2] = this.state.fighters;
    p1.x = 330;
    p1.y = GROUND_Y;
    p1.vx = 0;
    p1.vy = 0;
    p1.facing = 1;
    p1.hp = p1.config.maxHp;
    p1.displayHp = p1.config.maxHp;
    p1.action = 'idle';
    p1.actionFrame = 0;
    p1.hitstunFrames = 0;
    p1.blockstunFrames = 0;
    p1.invulnFrames = 0;
    p1.comboCount = 0;
    p1.comboTimer = 0;
    p1.hitApplied = false;

    p2.x = ARENA_WIDTH - 330;
    p2.y = GROUND_Y;
    p2.vx = 0;
    p2.vy = 0;
    p2.facing = -1;
    p2.hp = p2.config.maxHp;
    p2.displayHp = p2.config.maxHp;
    p2.action = 'idle';
    p2.actionFrame = 0;
    p2.hitstunFrames = 0;
    p2.blockstunFrames = 0;
    p2.invulnFrames = 0;
    p2.comboCount = 0;
    p2.comboTimer = 0;
    p2.hitApplied = false;

    this.state.projectiles = [];
    this.state.particles = [];
    this.state.callouts = [];
    this.state.roundTimer = 99;
    this.state.roundPhase = 'INTRO';
    this.state.phaseTimer = 1.45;
    this.state.hitstopFrames = 0;
    this.state.slowMoFrames = 0;
    this.state.superFlashFrames = 0;
    this.state.superFlashSlot = null;
    this.state.bannerText = `${this.state.roundNumber}. RAUNT`;
    this.state.bannerSubtext = 'HAZIR OL';
    this.pushHud(true);
  }

  public getSnapshot(): FightHudSnapshot {
    const [p1, p2] = this.state.fighters;
    return {
      p1Hp: Math.max(0, Math.round(p1.hp)),
      p1DisplayHp: Math.max(0, p1.displayHp),
      p1MaxHp: p1.config.maxHp,
      p1Meter: Math.floor(p1.superMeter),
      p1Rounds: p1.roundsWon,
      p1Combo: p1.comboCount,
      p1Action: p1.action,
      p2Hp: Math.max(0, Math.round(p2.hp)),
      p2DisplayHp: Math.max(0, p2.displayHp),
      p2MaxHp: p2.config.maxHp,
      p2Meter: Math.floor(p2.superMeter),
      p2Rounds: p2.roundsWon,
      p2Combo: p2.comboCount,
      p2Action: p2.action,
      timer: Math.max(0, Math.ceil(this.state.roundTimer)),
      roundNumber: this.state.roundNumber,
      roundPhase: this.state.roundPhase,
      bannerText: this.state.bannerText,
      bannerSubtext: this.state.bannerSubtext,
      score: Math.round(this.state.score),
      matchWinner: this.state.matchWinner,
      lastRoundWinner: this.state.lastRoundWinner,
      superFlashSlot: this.state.superFlashFrames > 0 ? this.state.superFlashSlot : null,
    };
  }

  private pushHud(force = false): void {
    if (!this.onHudUpdate) return;
    const now = performance.now();
    if (force || now - this.lastHudPush >= 40) {
      this.lastHudPush = now;
      this.onHudUpdate(this.getSnapshot());
    }
  }

  public step(dtRaw: number, p1Input: InputState, p2Input: InputState): void {
    const dt = Math.min(dtRaw, 0.033);
    this.state.timeElapsed += dt;

    // Update screen shake & callouts even during hitstop
    this.state.shakeAmount = Math.max(0, this.state.shakeAmount - dt * 52);

    if (this.state.superFlashFrames > 0) {
      this.state.superFlashFrames--;
      this.updateParticles(dt * 0.35);
      this.pushHud();
      return;
    }

    if (this.state.hitstopFrames > 0) {
      this.state.hitstopFrames--;
      this.updateParticles(dt * 0.25);
      return;
    }

    const timeScale = this.state.slowMoFrames > 0 ? 0.32 : 1;
    if (this.state.slowMoFrames > 0) {
      this.state.slowMoFrames--;
    }
    const scaledDt = dt * timeScale;

    this.updatePhase(dt);

    const [p1, p2] = this.state.fighters;
    const allowInput = this.state.roundPhase === 'FIGHT';

    const effP1Input: InputState = allowInput ? p1Input : EMPTY_INPUT;
    const effP2Input: InputState = allowInput
      ? p2.isAI
        ? this.computeAI(p2, p1, dt)
        : p2Input
      : EMPTY_INPUT;

    this.updateFighter(p1, p2, effP1Input, scaledDt);
    this.updateFighter(p2, p1, effP2Input, scaledDt);

    // Pushbox separation so fighters don't clip through each other
    this.resolvePushbox(p1, p2);

    // Auto-turn toward opponent when idle/walking/crouching
    this.updateFacing(p1, p2);
    this.updateFacing(p2, p1);

    // Melee hit detection
    if (this.state.roundPhase === 'FIGHT') {
      this.checkMeleeHit(p1, p2, effP2Input);
      this.checkMeleeHit(p2, p1, effP1Input);
    }

    // Update projectiles & projectile-vs-fighter / projectile-vs-projectile
    this.updateProjectiles(scaledDt, effP1Input, effP2Input);

    // Update delayed yellow damage bars
    for (const f of this.state.fighters) {
      if (f.displayHp > f.hp) {
        f.displayHp = Math.max(f.hp, f.displayHp - dt * 52);
      } else {
        f.displayHp = f.hp;
      }
      if (f.comboTimer > 0) {
        f.comboTimer -= dt;
        if (f.comboTimer <= 0) {
          f.comboCount = 0;
        }
      }
      if (f.flashFrames > 0) f.flashFrames--;
      if (f.invulnFrames > 0) f.invulnFrames--;
      if (f.moveCooldown > 0) f.moveCooldown--;
    }

    // Update visual effects
    this.updateParticles(scaledDt);
    this.updateCallouts(dt);

    // Check KO condition
    if (this.state.roundPhase === 'FIGHT') {
      this.state.roundTimer -= dt;
      if (p1.hp <= 0 || p2.hp <= 0) {
        this.triggerKO();
      } else if (this.state.roundTimer <= 0) {
        this.triggerTimeOver();
      }
    }

    this.pushHud();
  }

  private updatePhase(dt: number): void {
    const s = this.state;
    if (s.roundPhase === 'INTRO') {
      const prev = s.phaseTimer;
      s.phaseTimer -= dt;
      if (prev > 0.55 && s.phaseTimer <= 0.55) {
        s.bannerText = 'BAŞLA!';
        s.bannerSubtext = '';
        audio.playRoundBell();
      }
      if (s.phaseTimer <= 0) {
        s.roundPhase = 'FIGHT';
        s.bannerText = '';
        s.bannerSubtext = '';
        this.pushHud(true);
      }
    } else if (s.roundPhase === 'KO' || s.roundPhase === 'TIME_OVER') {
      s.phaseTimer -= dt;
      if (s.phaseTimer <= 0) {
        const [p1, p2] = s.fighters;
        if (p1.roundsWon >= 2 || p2.roundsWon >= 2) {
          s.roundPhase = 'ROUND_END';
          s.matchWinner = p1.roundsWon > p2.roundsWon ? 0 : 1;
          s.bannerText = s.matchWinner === 0 ? `${p1.config.name.toUpperCase()} KAZANDI` : `${p2.config.name.toUpperCase()} KAZANDI`;
          s.bannerSubtext = (s.matchWinner === 0 ? p1 : p2).config.victoryQuote;
          audio.playVictoryFanfare();
          this.pushHud(true);
          this.onMatchComplete?.(s.matchWinner, Math.round(s.score), s.bestComboSeen);
        } else {
          s.roundNumber++;
          this.resetRound();
        }
      }
    }
  }

  private triggerKO(): void {
    const s = this.state;
    const [p1, p2] = s.fighters;
    s.roundPhase = 'KO';
    s.phaseTimer = 2.6;
    s.slowMoFrames = 48;
    s.shakeAmount = 20;
    s.bannerText = 'NAKAVT!';
    audio.playKO();

    if (p1.hp <= 0 && p2.hp <= 0) {
      s.lastRoundWinner = 'draw';
      s.bannerSubtext = 'ÇİFTE NAKAVT!';
      p1.action = 'ko';
      p2.action = 'ko';
      p1.actionFrame = 0;
      p2.actionFrame = 0;
    } else if (p2.hp <= 0) {
      s.lastRoundWinner = 0;
      p1.roundsWon++;
      p2.action = 'ko';
      p2.actionFrame = 0;
      p2.vx = -p2.facing * 320;
      p2.vy = -420;
      p1.action = 'victory';
      p1.actionFrame = 0;
      const isPerfect = p1.hp >= p1.config.maxHp * 0.99;
      s.bannerSubtext = isPerfect ? 'MÜKEMMEL ZAFER!' : `${p1.config.name.toUpperCase()}!`;
      s.score += isPerfect ? 2500 : 1200 + Math.round(p1.hp * 15);
    } else {
      s.lastRoundWinner = 1;
      p2.roundsWon++;
      p1.action = 'ko';
      p1.actionFrame = 0;
      p1.vx = -p1.facing * 320;
      p1.vy = -420;
      p2.action = 'victory';
      p2.actionFrame = 0;
      const isPerfect = p2.hp >= p2.config.maxHp * 0.99;
      s.bannerSubtext = isPerfect ? 'MÜKEMMEL ZAFER!' : `${p2.config.name.toUpperCase()}!`;
    }
    this.pushHud(true);
  }

  private triggerTimeOver(): void {
    const s = this.state;
    const [p1, p2] = s.fighters;
    s.roundPhase = 'TIME_OVER';
    s.phaseTimer = 2.4;
    s.bannerText = 'SÜRE DOLDU!';
    audio.playRoundBell();

    if (p1.hp === p2.hp) {
      s.lastRoundWinner = 'draw';
      s.bannerSubtext = 'BERABERE';
    } else if (p1.hp / p1.config.maxHp > p2.hp / p2.config.maxHp) {
      s.lastRoundWinner = 0;
      p1.roundsWon++;
      p1.action = 'victory';
      p1.actionFrame = 0;
      s.bannerSubtext = `${p1.config.name.toUpperCase()} KAZANDI`;
      s.score += 1000;
    } else {
      s.lastRoundWinner = 1;
      p2.roundsWon++;
      p2.action = 'victory';
      p2.actionFrame = 0;
      s.bannerSubtext = `${p2.config.name.toUpperCase()} KAZANDI`;
    }
    this.pushHud(true);
  }

  private isAttackAction(action: FighterAction): boolean {
    return (
      action === 'lightPunch' ||
      action === 'heavyPunch' ||
      action === 'lightKick' ||
      action === 'heavyKick' ||
      action === 'special' ||
      action === 'uppercut' ||
      action === 'super'
    );
  }

  private updateFighter(
    f: FighterRuntime,
    opp: FighterRuntime,
    input: InputState,
    dt: number,
  ): void {
    f.actionFrame++;

    // Handle motion buffer for classic QCF (↓ → + Punch)
    const dirTag = input.down
      ? f.facing === 1 && input.right
        ? 'df'
        : f.facing === -1 && input.left
          ? 'df'
          : 'd'
      : (f.facing === 1 && input.right) || (f.facing === -1 && input.left)
        ? 'f'
        : 'n';
    const lastBuf = f.motionBuffer[f.motionBuffer.length - 1];
    if (!lastBuf || lastBuf.dir !== dirTag) {
      f.motionBuffer.push({ dir: dirTag, time: this.state.timeElapsed });
      if (f.motionBuffer.length > 8) f.motionBuffer.shift();
    }

    // Victory / KO / Knockdown states
    if (f.action === 'ko') {
      f.vy += GRAVITY * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.y >= GROUND_Y) {
        if (f.vy > 180) {
          this.spawnDust(f.x, GROUND_Y, 10);
          this.state.shakeAmount = Math.max(this.state.shakeAmount, 7);
          f.vy = -120;
        } else {
          f.y = GROUND_Y;
          f.vy = 0;
        }
        f.vx *= 0.82;
      }
      f.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, f.x));
      return;
    }

    if (f.action === 'victory') {
      f.vx *= 0.8;
      f.vy += GRAVITY * dt;
      f.y = Math.min(GROUND_Y, f.y + f.vy * dt);
      return;
    }

    if (f.action === 'knockdown') {
      f.vy += GRAVITY * dt;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (f.y >= GROUND_Y) {
        if (f.actionFrame < 26 && Math.abs(f.vy) > 220) {
          this.spawnDust(f.x, GROUND_Y, 8);
          this.state.shakeAmount = Math.max(this.state.shakeAmount, 6);
          f.vy = -140;
          f.vx *= 0.55;
        } else {
          f.y = GROUND_Y;
          f.vy = 0;
          f.vx *= 0.72;
        }
      }
      if (f.actionFrame >= 40 && f.y >= GROUND_Y) {
        f.action = 'getUp';
        f.actionFrame = 0;
        f.invulnFrames = 18;
      }
      f.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, f.x));
      return;
    }

    if (f.action === 'getUp') {
      if (f.actionFrame >= 14) {
        f.action = 'idle';
        f.actionFrame = 0;
      }
      return;
    }

    if (f.hitstunFrames > 0) {
      f.hitstunFrames--;
      f.vx *= 0.84;
      if (f.hitstunFrames <= 0) {
        f.action = f.y < GROUND_Y ? 'jump' : 'idle';
        f.actionFrame = 0;
      }
      this.applyPhysics(f, dt);
      return;
    }

    if (f.blockstunFrames > 0) {
      f.blockstunFrames--;
      f.vx *= 0.8;
      if (f.blockstunFrames <= 0) {
        f.action = input.down ? 'crouch' : 'idle';
        f.actionFrame = 0;
      }
      this.applyPhysics(f, dt);
      return;
    }

    const onGround = f.y >= GROUND_Y - 1;
    const isAttacking = this.isAttackAction(f.action);

    // Check fresh button presses (edge-triggered using frame stamp)
    const pressedPunch = input.punch && this.state.timeElapsed - f.lastPunchTap > 0.14;
    const pressedKick = input.kick && this.state.timeElapsed - f.lastKickTap > 0.14;
    const pressedSpecial = input.special && this.state.timeElapsed - f.lastSpecialTap > 0.18;
    const pressedSuper = input.super && this.state.timeElapsed - f.lastSuperTap > 0.25;

    if (input.punch) f.lastPunchTap = this.state.timeElapsed;
    if (input.kick) f.lastKickTap = this.state.timeElapsed;
    if (input.special) f.lastSpecialTap = this.state.timeElapsed;
    if (input.super) f.lastSuperTap = this.state.timeElapsed;

    // Attack state progression + cancel windows
    if (isAttacking) {
      const def = ATTACK_DEFS[f.action];
      // Cancel normal attack into special/super on hit or late startup
      if (def?.cancelableToSpecial && f.hitApplied && f.actionFrame >= def.startup + 2) {
        if (pressedSuper && f.superMeter >= 100) {
          this.startSuper(f);
          return;
        }
        if (pressedSpecial) {
          if (input.down || input.up) {
            this.startAttack(f, 'uppercut');
          } else {
            this.startAttack(f, 'special');
          }
          return;
        }
        if (f.action === 'lightPunch' && pressedPunch) {
          this.startAttack(f, 'heavyPunch');
          return;
        }
        if (f.action === 'lightKick' && pressedKick) {
          this.startAttack(f, 'heavyKick');
          return;
        }
      }

      // Special projectile spawn
      if (f.action === 'special' && f.actionFrame === def.startup && !f.hitApplied) {
        f.hitApplied = true;
        this.spawnProjectile(f, false);
        audio.playSpecial();
        f.superMeter = Math.min(100, f.superMeter + def.meterGain);
      }

      // Uppercut rising hop
      if (f.action === 'uppercut' && f.actionFrame === def.startup) {
        f.vy = -560;
        f.vx = f.facing * 175;
        f.invulnFrames = 8;
        audio.playSpecial();
      }

      // Super rush & projectile burst
      if (f.action === 'super' && f.actionFrame === def.startup) {
        f.vx = f.facing * 420;
        this.spawnProjectile(f, true);
        audio.playSpecial();
      }

      if (f.action === 'super' && f.actionFrame > def.startup && f.actionFrame < def.startup + 12) {
        this.spawnTrailSpark(f);
      }

      // Friction during grounded attacks
      if (onGround && f.action !== 'super') {
        f.vx *= 0.82;
      }

      if (f.actionFrame >= f.actionDuration) {
        f.action = f.y < GROUND_Y - 1 ? 'jump' : input.down ? 'crouch' : 'idle';
        f.actionFrame = 0;
        f.hitApplied = false;
      }

      this.applyPhysics(f, dt);
      return;
    }

    // Trigger new attacks
    if (pressedSuper && f.superMeter >= 100) {
      this.startSuper(f);
      return;
    }

    const qcfDetected = this.detectQCF(f);
    if (pressedSpecial || (qcfDetected && pressedPunch)) {
      if (input.down || input.up) {
        this.startAttack(f, 'uppercut');
      } else {
        this.startAttack(f, 'special');
      }
      return;
    }

    if (pressedPunch) {
      const dist = Math.abs(opp.x - f.x);
      if (input.up && !onGround) {
        this.startAttack(f, 'heavyPunch');
      } else if (dist < 135 && input.right === (f.facing === 1) && f.moveCooldown <= 0) {
        this.startAttack(f, 'heavyPunch');
      } else {
        this.startAttack(f, 'lightPunch');
      }
      return;
    }

    if (pressedKick) {
      const dist = Math.abs(opp.x - f.x);
      if (!onGround || (input.down && onGround)) {
        this.startAttack(f, 'heavyKick');
      } else if (dist < 150 && (input.right === (f.facing === 1) || input.left === (f.facing === -1))) {
        this.startAttack(f, 'heavyKick');
      } else {
        this.startAttack(f, 'lightKick');
      }
      return;
    }

    // Movement & Guard
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (onGround) {
      if (input.up && this.state.timeElapsed - f.lastJumpTap > 0.12) {
        f.lastJumpTap = this.state.timeElapsed;
        f.vy = -f.config.jumpForce;
        f.vx = moveDir * f.config.walkSpeed * 1.1;
        f.action = 'jump';
        f.actionFrame = 0;
        this.spawnDust(f.x, GROUND_Y, 6);
        audio.playWhoosh(false);
      } else if (input.down) {
        f.vx = 0;
        const holdingBack = moveDir === -f.facing;
        f.action = holdingBack && this.isOpponentThreatening(opp, f) ? 'crouchBlock' : 'crouch';
      } else if (moveDir !== 0) {
        const isForward = moveDir === f.facing;
        f.vx = moveDir * f.config.walkSpeed * (isForward ? 1 : 0.8);
        if (!isForward && this.isOpponentThreatening(opp, f)) {
          if (f.action !== 'block') f.actionFrame = 0;
          f.action = 'block';
        } else {
          const nextWalk: FighterAction = isForward ? 'walkForward' : 'walkBack';
          if (f.action !== nextWalk) {
            f.action = nextWalk;
            f.actionFrame = 0;
          }
          // Subtle footstep dust on stride contact frames
          const stepFrames = isForward ? 14 : 16;
          if (f.actionFrame > 0 && f.actionFrame % stepFrames === 0) {
            this.state.particles.push({
              x: f.x - moveDir * 24,
              y: GROUND_Y - 2,
              vx: -moveDir * (45 + Math.random() * 40),
              vy: -18 - Math.random() * 24,
              size: 6 + Math.random() * 5,
              color: 'rgba(228, 206, 174, 0.38)',
              life: 0.24,
              maxLife: 0.24,
              gravity: -14,
              shape: 'steam',
            });
          }
        }
      } else {
        f.vx = 0;
        f.action = 'idle';
      }
    } else {
      f.action = 'jump';
    }

    this.applyPhysics(f, dt);
  }

  private detectQCF(f: FighterRuntime): boolean {
    const recent = f.motionBuffer.filter((m) => this.state.timeElapsed - m.time < 0.34);
    const hasD = recent.some((m) => m.dir === 'd' || m.dir === 'df');
    const last = recent[recent.length - 1];
    return hasD && Boolean(last && (last.dir === 'f' || last.dir === 'df'));
  }

  private startAttack(f: FighterRuntime, action: FighterAction): void {
    const def = ATTACK_DEFS[action];
    if (!def) return;
    f.action = action;
    f.actionFrame = 0;
    f.actionDuration = def.startup + def.active + def.recovery;
    f.hitApplied = false;
    f.moveCooldown = 14;
    if (def.lungeX && f.y >= GROUND_Y - 1) {
      f.vx = f.facing * def.lungeX;
    }
    if (action !== 'special' && action !== 'uppercut' && action !== 'super') {
      audio.playWhoosh(Boolean(def.isHeavy));
    }
  }

  private startSuper(f: FighterRuntime): void {
    f.superMeter = 0;
    f.invulnFrames = 26;
    this.state.superFlashFrames = 20;
    this.state.superFlashSlot = f.slot;
    this.state.shakeAmount = 14;
    audio.playSuperFlash();
    this.spawnCallout(`SÜPER! ${f.config.superName.toUpperCase()}`, f.x, f.y - 210, '#f5a623', 1.25);
    this.startAttack(f, 'super');
    this.pushHud(true);
  }

  private isOpponentThreatening(opp: FighterRuntime, me: FighterRuntime): boolean {
    const dist = Math.abs(opp.x - me.x);
    if (this.isAttackAction(opp.action) && dist < 240) return true;
    return this.state.projectiles.some((p) => p.ownerSlot !== me.slot && Math.abs(p.x - me.x) < 260);
  }

  private applyPhysics(f: FighterRuntime, dt: number): void {
    f.x += f.vx * dt;
    f.vy += GRAVITY * dt;
    f.y += f.vy * dt;

    if (f.y >= GROUND_Y) {
      if (f.vy > 260) {
        this.spawnDust(f.x, GROUND_Y, 5);
      }
      f.y = GROUND_Y;
      f.vy = 0;
    }

    if (f.x < STAGE_LEFT) f.x = STAGE_LEFT;
    if (f.x > STAGE_RIGHT) f.x = STAGE_RIGHT;
  }

  private resolvePushbox(p1: FighterRuntime, p2: FighterRuntime): void {
    if (Math.abs(p1.y - p2.y) > 125) return;
    const dx = p2.x - p1.x;
    const minSep = PUSH_HALF_WIDTH * 2;
    const absDx = Math.abs(dx);
    if (absDx < minSep) {
      const overlap = (minSep - absDx) / 2;
      const dir = dx === 0 ? (p1.slot === 0 ? 1 : -1) : Math.sign(dx);
      p1.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, p1.x - dir * overlap));
      p2.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, p2.x + dir * overlap));
    }
  }

  private updateFacing(f: FighterRuntime, opp: FighterRuntime): void {
    if (
      f.action === 'idle' ||
      f.action === 'walkForward' ||
      f.action === 'walkBack' ||
      f.action === 'crouch' ||
      f.action === 'block' ||
      f.action === 'crouchBlock'
    ) {
      if (Math.abs(opp.x - f.x) > 8) {
        f.facing = opp.x >= f.x ? 1 : -1;
      }
    }
  }

  private checkMeleeHit(atk: FighterRuntime, def: FighterRuntime, defInput: InputState): void {
    if (!this.isAttackAction(atk.action) || atk.action === 'special') return;
    if (atk.hitApplied || def.invulnFrames > 0 || def.action === 'ko' || def.action === 'knockdown') return;

    const move = ATTACK_DEFS[atk.action];
    if (!move) return;
    if (atk.actionFrame < move.startup || atk.actionFrame > move.startup + move.active) return;

    const hitCenterX = atk.x + atk.facing * (move.rangeX * 0.56);
    const hitCenterY = atk.y + move.offsetY;

    const defHalfW = 40;
    const defHeight = def.action === 'crouch' || def.action === 'crouchBlock' ? 112 : 172;
    const defTop = def.y - defHeight;
    const defBottom = def.y;

    const xOverlap = Math.abs(hitCenterX - def.x) <= move.rangeX * 0.52 + defHalfW;
    const yOverlap =
      hitCenterY + move.rangeY * 0.5 >= defTop && hitCenterY - move.rangeY * 0.5 <= defBottom;

    if (!xOverlap || !yOverlap) return;

    atk.hitApplied = true;
    const hitX = (atk.x + def.x) * 0.5 + atk.facing * 18;
    const hitY = Math.max(defTop + 20, Math.min(defBottom - 20, hitCenterY));

    const holdingBack = (def.facing === 1 && defInput.left) || (def.facing === -1 && defInput.right);
    const canBlock =
      holdingBack &&
      def.y >= GROUND_Y - 6 &&
      !this.isAttackAction(def.action) &&
      def.hitstunFrames <= 0 &&
      !(move.isLow && !defInput.down);

    if (canBlock) {
      if (!(this.immortalP1 && def.slot === 0)) {
        def.hp = Math.max(1, def.hp - move.chipDamage);
      }
      def.blockstunFrames = move.blockstun;
      def.action = defInput.down ? 'crouchBlock' : 'block';
      def.actionFrame = 0;
      def.vx = atk.facing * move.knockbackX * 0.65;
      def.superMeter = Math.min(100, def.superMeter + 5);
      atk.superMeter = Math.min(100, atk.superMeter + 4);
      this.state.hitstopFrames = Math.max(2, move.hitstop - 2);
      this.spawnSparks(hitX, hitY, '#60a5fa', 10);
      this.spawnCallout('BLOK', hitX, hitY - 40, '#93c5fd', 0.9);
      audio.playBlock();
      return;
    }

    // Successful hit!
    atk.comboCount++;
    atk.comboTimer = 1.65;
    if (atk.slot === 0 && atk.comboCount > this.state.bestComboSeen) {
      this.state.bestComboSeen = atk.comboCount;
    }

    const comboScale = Math.max(0.55, 1 - (atk.comboCount - 1) * 0.09);
    const isCounter = this.isAttackAction(def.action);
    const dmg = Math.round(move.damage * atk.config.attackScale * comboScale * (isCounter ? 1.2 : 1));
    if (this.immortalP1 && def.slot === 0) {
      def.hp = def.config.maxHp;
      def.displayHp = def.config.maxHp;
    } else {
      def.hp = Math.max(0, def.hp - dmg);
    }
    def.flashFrames = 6;

    atk.superMeter = Math.min(100, atk.superMeter + move.meterGain);
    def.superMeter = Math.min(100, def.superMeter + Math.round(move.meterGain * 0.65));

    if (atk.slot === 0) {
      this.state.score += dmg * 10 * atk.comboCount;
    }

    if (move.isKnockdown || def.hp <= 0) {
      def.action = 'knockdown';
      def.actionFrame = 0;
      def.vx = atk.facing * move.knockbackX;
      def.vy = move.knockbackY || -360;
      def.hitstunFrames = 0;
    } else {
      def.action = 'hit';
      def.actionFrame = 0;
      def.hitstunFrames = move.hitstun;
      def.vx = atk.facing * move.knockbackX;
      if (move.knockbackY < 0) def.vy = move.knockbackY;
    }

    this.state.hitstopFrames = move.hitstop;
    this.state.shakeAmount = Math.max(this.state.shakeAmount, move.shake);
    this.spawnSparks(hitX, hitY, move.isHeavy || atk.action === 'super' ? '#f59e0b' : '#fef08a', move.isHeavy ? 18 : 11);
    audio.playHit(Boolean(move.isHeavy || atk.action === 'super'), atk.comboCount);

    if (isCounter) {
      this.spawnCallout('KARŞI ATAK!', hitX, hitY - 48, '#f97316', 1.0);
    } else if (atk.comboCount >= 2) {
      this.spawnCallout(`${atk.comboCount} VURUŞ!`, hitX, hitY - 52, '#fbbf24', 1.05);
    }
  }

  private spawnProjectile(f: FighterRuntime, isSuper: boolean): void {
    const type = f.config.projectileType;
    const speed = isSuper
      ? 720
      : type === 'plane'
        ? 620
        : type === 'wheel'
          ? 600
          : type === 'beachball'
            ? 560
            : type === 'wave'
              ? 580
              : 510;
    this.state.projectiles.push({
      id: this.nextId++,
      ownerSlot: f.slot,
      type,
      x: f.x + f.facing * (72 * (f.config.renderScale ?? 1)),
      y: f.y - 118 * (f.config.renderScale ? Math.min(1.3, f.config.renderScale) : 1),
      vx: f.facing * speed,
      vy: type === 'tea' && !isSuper ? -75 : 0,
      radius: isSuper ? 34 : 24,
      damage: isSuper ? 18 : 11 * f.config.attackScale,
      chipDamage: isSuper ? 4 : 2,
      life: 2.2,
      isSuper,
      rotation: 0,
      color: f.config.palette.glow,
      accentColor: f.config.palette.accent,
      hitsRemaining: isSuper ? 2 : 1,
    });
    this.spawnSparks(f.x + f.facing * 72, f.y - 118, f.config.palette.glow, isSuper ? 16 : 9);
  }

  private updateProjectiles(dt: number, p1Input: InputState, p2Input: InputState): void {
    const projs = this.state.projectiles;
    for (let i = projs.length - 1; i >= 0; i--) {
      const p = projs[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.type === 'tea' && !p.isSuper) {
        p.vy += 170 * dt;
      }
      p.rotation += dt * (p.vx > 0 ? 13 : -13);
      p.life -= dt;

      if (Math.random() < 0.65) {
        this.state.particles.push({
          x: p.x - Math.sign(p.vx) * 14,
          y: p.y + (Math.random() - 0.5) * 14,
          vx: -p.vx * 0.08,
          vy: -25 - Math.random() * 25,
          size: p.isSuper ? 12 : 7,
          color: p.type === 'tea' ? 'rgba(255,255,255,0.65)' : p.color,
          life: 0.25,
          maxLife: 0.25,
          gravity: -40,
          shape: p.type === 'tea' ? 'steam' : 'circle',
        });
      }

      if (p.life <= 0 || p.x < -80 || p.x > ARENA_WIDTH + 80 || p.y > GROUND_Y + 40) {
        projs.splice(i, 1);
        continue;
      }

      // Check projectile clash
      let destroyed = false;
      for (let j = i - 1; j >= 0; j--) {
        const other = projs[j];
        if (other.ownerSlot === p.ownerSlot) continue;
        if (Math.hypot(p.x - other.x, p.y - other.y) < p.radius + other.radius) {
          this.spawnSparks((p.x + other.x) * 0.5, (p.y + other.y) * 0.5, '#ffffff', 16);
          audio.playBlock();
          if (p.isSuper && !other.isSuper) {
            projs.splice(j, 1);
            i--;
          } else if (other.isSuper && !p.isSuper) {
            destroyed = true;
          } else {
            projs.splice(j, 1);
            i--;
            destroyed = true;
          }
          break;
        }
      }
      if (destroyed) {
        projs.splice(i, 1);
        continue;
      }

      // Check hit against opposing fighter
      const target = this.state.fighters[p.ownerSlot === 0 ? 1 : 0];
      const owner = this.state.fighters[p.ownerSlot];
      const targetInput = target.slot === 0 ? p1Input : p2Input;

      if (target.invulnFrames > 0 || target.action === 'ko' || target.action === 'knockdown') continue;
      const baseH = target.action === 'crouch' || target.action === 'crouchBlock' ? 110 : 170;
      const tHeight = baseH * (target.config.renderScale ?? 1);
      const closestY = Math.max(target.y - tHeight, Math.min(target.y, p.y));
      if (Math.hypot(p.x - target.x, p.y - closestY) < p.radius + 32) {
        const holdingBack =
          (target.facing === 1 && targetInput.left) || (target.facing === -1 && targetInput.right);
        const canBlock = holdingBack && target.y >= GROUND_Y - 6 && !this.isAttackAction(target.action);

        if (canBlock) {
          if (!(this.immortalP1 && target.slot === 0)) {
            target.hp = Math.max(1, target.hp - p.chipDamage);
          }
          target.blockstunFrames = 12;
          target.action = targetInput.down ? 'crouchBlock' : 'block';
          target.actionFrame = 0;
          target.vx = Math.sign(p.vx) * 180;
          this.spawnSparks(p.x, p.y, '#60a5fa', 10);
          this.spawnCallout('BLOK', p.x, p.y - 36, '#93c5fd', 0.9);
          audio.playBlock();
        } else {
          owner.comboCount++;
          owner.comboTimer = 1.6;
          if (this.immortalP1 && target.slot === 0) {
            target.hp = target.config.maxHp;
            target.displayHp = target.config.maxHp;
          } else {
            target.hp = Math.max(0, target.hp - Math.round(p.damage));
          }
          target.flashFrames = 6;
          if (owner.slot === 0) {
            this.state.score += Math.round(p.damage) * 12;
            if (owner.comboCount > this.state.bestComboSeen) {
              this.state.bestComboSeen = owner.comboCount;
            }
          }
          if (p.isSuper || target.hp <= 0) {
            target.action = 'knockdown';
            target.actionFrame = 0;
            target.vx = Math.sign(p.vx) * 320;
            target.vy = -340;
          } else {
            target.action = 'hit';
            target.actionFrame = 0;
            target.hitstunFrames = 19;
            target.vx = Math.sign(p.vx) * 230;
          }
          owner.superMeter = Math.min(100, owner.superMeter + 7);
          this.state.hitstopFrames = 4;
          this.state.shakeAmount = Math.max(this.state.shakeAmount, p.isSuper ? 12 : 7);
          this.spawnSparks(p.x, p.y, p.color, p.isSuper ? 18 : 12);
          audio.playHit(p.isSuper, owner.comboCount);
        }

        p.hitsRemaining--;
        if (p.hitsRemaining <= 0) {
          projs.splice(i, 1);
        }
      }
    }
  }

  private computeAI(ai: FighterRuntime, player: FighterRuntime, dt: number): InputState {
    const out: InputState = { ...EMPTY_INPUT };
    const dist = Math.abs(player.x - ai.x);
    const dirToPlayer = player.x >= ai.x ? 1 : -1;

    const aggr = this.difficulty === 'kolay' ? 0.36 : this.difficulty === 'normal' ? 0.62 : 0.84;
    const blockChance = this.difficulty === 'kolay' ? 0.22 : this.difficulty === 'normal' ? 0.48 : 0.72;

    ai.aiThinkTimer -= dt;
    if (ai.aiThinkTimer <= 0) {
      ai.aiThinkTimer = 0.14 + Math.random() * (this.difficulty === 'usta' ? 0.18 : 0.34);
      const r = Math.random();
      if (this.isOpponentThreatening(player, ai) && r < blockChance) {
        ai.aiIntent = 'block';
      } else if (dist > 290) {
        ai.aiIntent = r < 0.38 ? 'jumpIn' : r < 0.78 ? 'approach' : 'pressure';
      } else if (dist > 135) {
        ai.aiIntent = r < 0.65 ? 'approach' : r < 0.85 ? 'retreat' : 'pressure';
      } else {
        ai.aiIntent = r < aggr ? 'pressure' : r < 0.82 ? 'block' : 'retreat';
      }
    }

    if (ai.aiIntent === 'approach') {
      if (dirToPlayer === 1) out.right = true;
      else out.left = true;
    } else if (ai.aiIntent === 'retreat' || ai.aiIntent === 'block') {
      if (dirToPlayer === 1) out.left = true;
      else out.right = true;
      if (ai.aiIntent === 'block' && Math.random() < 0.35) out.down = true;
    } else if (ai.aiIntent === 'jumpIn') {
      if (dirToPlayer === 1) out.right = true;
      else out.left = true;
      out.up = true;
      if (ai.y < GROUND_Y - 120 && dist < 170) out.kick = true;
    }

    // Attack opportunities
    if (ai.superMeter >= 100 && dist < 240 && Math.random() < aggr * 0.08) {
      out.super = true;
      return out;
    }

    if (dist < 130 && Math.random() < aggr * 0.14) {
      if (Math.random() < 0.55) out.punch = true;
      else out.kick = true;
      if (Math.random() < 0.18 && this.difficulty !== 'kolay') {
        out.down = true;
        out.special = true;
      }
    } else if (dist > 240 && dist < 600 && Math.random() < aggr * 0.045) {
      out.special = true;
    }

    return out;
  }

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    this.state.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: 16,
      color,
      life: 0.18,
      maxLife: 0.18,
      gravity: 0,
      shape: 'ring',
    });
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 160 + Math.random() * 440;
      this.state.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 60,
        size: 3 + Math.random() * 5,
        color: i % 3 === 0 ? '#ffffff' : color,
        life: 0.16 + Math.random() * 0.2,
        maxLife: 0.36,
        gravity: 560,
        shape: 'spark',
      });
    }
  }

  private spawnDust(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      this.state.particles.push({
        x: x + (Math.random() - 0.5) * 44,
        y: y - 4,
        vx: (Math.random() - 0.5) * 160,
        vy: -40 - Math.random() * 90,
        size: 8 + Math.random() * 12,
        color: 'rgba(232, 210, 180, 0.55)',
        life: 0.28 + Math.random() * 0.22,
        maxLife: 0.5,
        gravity: -20,
        shape: 'steam',
      });
    }
  }

  private spawnTrailSpark(f: FighterRuntime): void {
    this.state.particles.push({
      x: f.x - f.facing * 24 + (Math.random() - 0.5) * 20,
      y: f.y - 80 + (Math.random() - 0.5) * 60,
      vx: -f.facing * 140,
      vy: (Math.random() - 0.5) * 80,
      size: 6 + Math.random() * 6,
      color: f.config.palette.glow,
      life: 0.22,
      maxLife: 0.22,
      gravity: 0,
      shape: 'circle',
    });
  }

  private spawnCallout(text: string, x: number, y: number, color: string, scale = 1): void {
    this.state.callouts.push({
      id: this.nextId++,
      text,
      x: Math.max(120, Math.min(ARENA_WIDTH - 120, x)),
      y,
      vy: -55,
      life: 0.85,
      maxLife: 0.85,
      color,
      scale,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.state.particles.length - 1; i >= 0; i--) {
      const pt = this.state.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.gravity * dt;
      pt.life -= dt;
      if (pt.shape === 'ring') {
        pt.size += dt * 320;
      }
      if (pt.life <= 0) {
        this.state.particles.splice(i, 1);
      }
    }
  }

  private updateCallouts(dt: number): void {
    for (let i = this.state.callouts.length - 1; i >= 0; i--) {
      const c = this.state.callouts[i];
      c.y += c.vy * dt;
      c.vy *= 0.92;
      c.life -= dt;
      if (c.life <= 0) {
        this.state.callouts.splice(i, 1);
      }
    }
  }
}

export const EMPTY_INPUT: InputState = {
  left: false,
  right: false,
  up: false,
  down: false,
  punch: false,
  kick: false,
  special: false,
  super: false,
};
