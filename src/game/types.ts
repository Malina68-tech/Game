export type GameState =
  | 'TITLE_MENU'
  | 'PLAYING'
  | 'LEVEL_UP'
  | 'PAUSED'
  | 'VICTORY'
  | 'GAME_OVER';

export type UpgradeId =
  | 'multishot'
  | 'pierce'
  | 'firerate'
  | 'dash'
  | 'vitality'
  | 'nova'
  | 'magnet'
  | 'ricochet';

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  description: string;
  accent: string;
  maxRank: number;
}

export interface SaveData {
  bestScore: number;
  bestWave: number;
  totalSparks: number;
  runsCompleted: number;
}

export interface HudSnapshot {
  state: GameState;
  hp: number;
  maxHp: number;
  score: number;
  bestScore: number;
  bestWave: number;
  wave: number;
  totalWaves: number;
  endless: boolean;
  enemiesRemaining: number;
  waveBanner: string | null;
  level: number;
  xp: number;
  xpToNext: number;
  sparksCollected: number;
  novaCharge: number; // 0..100
  dashReady: boolean;
  dashCooldownRatio: number; // 0..1
  muted: boolean;
  autoAim: boolean;
  boss: {
    name: string;
    hp: number;
    maxHp: number;
  } | null;
  levelUpChoices: Array<{
    upgrade: UpgradeDefinition;
    nextRank: number;
  }>;
  acquiredUpgrades: Partial<Record<UpgradeId, number>>;
  kills: number;
  elapsedSeconds: number;
  damageFlash: number; // 0..1
}

export interface Vec2 {
  x: number;
  y: number;
}

export interface Pillar {
  x: number;
  y: number;
  w: number;
  h: number;
  hasBrazier: boolean;
  brazierPhase: number;
}

export interface WaterPool {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Player {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  aimAngle: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  hitFlash: number;
  fireCooldown: number;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  dashBufferTimer: number;
  novaBufferTimer: number;
  novaCharge: number;
  squashX: number;
  squashY: number;
  walkPhase: number;
  scorchTick: number;
  afterimages: Array<{ x: number; y: number; alpha: number; angle: number }>;
  // Modifiers driven by roguelike relics
  boltCount: number;
  pierceCount: number;
  ricochetCount: number;
  fireRateMultiplier: number;
  dashCooldownMultiplier: number;
  novaPowerMultiplier: number;
  pickupRadius: number;
  damage: number;
}

export type EnemyKind = 'crawler' | 'brute' | 'moth' | 'boss';

export type EnemyPhase = 'chase' | 'windup' | 'action' | 'stunned';

export interface Enemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  hp: number;
  maxHp: number;
  speed: number;
  hitFlash: number;
  squashX: number;
  squashY: number;
  phase: EnemyPhase;
  phaseTimer: number;
  actionCooldown: number;
  telegraphAngle: number;
  telegraphLength: number;
  patternIndex: number;
  animPhase: number;
  orbitSign: number;
}

export interface Projectile {
  active: boolean;
  fromPlayer: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  life: number;
  pierceLeft: number;
  ricochetLeft: number;
  hitEnemyIds: number[];
  angle: number;
}

export interface SparkOrb {
  x: number;
  y: number;
  vx: number;
  vy: number;
  value: number;
  life: number;
  bobPhase: number;
  isHeal: boolean;
}

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  drag: number;
  glow: boolean;
}

export interface ShockwaveRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export interface ScorchMark {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  kind: 'scorch' | 'ash';
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}
