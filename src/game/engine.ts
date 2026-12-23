import { SoundEngine } from './audio';
import type {
  Enemy,
  EnemyKind,
  FloatingText,
  GameState,
  HudSnapshot,
  Particle,
  Pillar,
  Player,
  Projectile,
  SaveData,
  ScorchMark,
  ShockwaveRing,
  SparkOrb,
  UpgradeId,
  WaterPool,
} from './types';
import { applyUpgrade, rollUpgrades } from './upgrades';

const SAVE_KEY = 'svetoch_roguelike_save_v1';
const WORLD_W = 1280;
const WORLD_H = 820;
const WALL_PAD = 42;
const TOTAL_WAVES = 5;
const MAX_PARTICLES = 240;
const MAX_PROJECTILES = 160;

const DASH_DURATION = 0.16;
const DASH_SPEED = 780;
const BASE_DASH_COOLDOWN = 1.05;
const INPUT_BUFFER_TIME = 0.13;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function loadSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (!raw) return { bestScore: 0, bestWave: 1, totalSparks: 0, runsCompleted: 0 };
    const parsed = JSON.parse(raw) as Partial<SaveData>;
    return {
      bestScore: Number.isFinite(parsed.bestScore) ? Number(parsed.bestScore) : 0,
      bestWave: Number.isFinite(parsed.bestWave) ? Number(parsed.bestWave) : 1,
      totalSparks: Number.isFinite(parsed.totalSparks) ? Number(parsed.totalSparks) : 0,
      runsCompleted: Number.isFinite(parsed.runsCompleted) ? Number(parsed.runsCompleted) : 0,
    };
  } catch {
    return { bestScore: 0, bestWave: 1, totalSparks: 0, runsCompleted: 0 };
  }
}

function persistSave(data: SaveData): void {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(data));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

/**
 * Основной 2D-движок игры «СВЕТОЧ» на HTML5 Canvas.
 * Полностью изолирован от React: состояние симуляции обновляется на 60 FPS
 * в requestAnimationFrame, а React получает лёгкий снимок HUD только по необходимости.
 */
export class SvetochEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private onHudUpdate: (snapshot: HudSnapshot) => void;
  private sound = new SoundEngine(false);

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private hudEmitTimer = 0;
  private globalTime = 0;

  private state: GameState = 'TITLE_MENU';
  private save: SaveData = loadSave();

  private viewW = 1280;
  private viewH = 720;
  private worldScale = 1;
  private worldOffsetX = 0;
  private worldOffsetY = 0;

  private floorCache: HTMLCanvasElement | null = null;

  // Камера и эффекты удара (game feel)
  private shakeIntensity = 0;
  private hitstopTimer = 0;
  private damageFlash = 0;

  // Ввод: разделение зажатых клавиш (held) и одиночных нажатий (justPressed)
  private heldKeys = new Set<string>();
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private mouseWorldX = WORLD_W / 2 + 120;
  private mouseWorldY = WORLD_H / 2;
  private mouseDown = false;
  private usingMouse = false;
  private autoAim = true;
  private lockedTargetId: number | null = null;

  // Архитектура двора (затонувшая оранжерея)
  private pillars: Pillar[] = [];
  private pools: WaterPool[] = [];

  // Игровые сущности
  private player: Player;
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private sparks: SparkOrb[] = [];
  private particles: Particle[] = [];
  private rings: ShockwaveRing[] = [];
  private scorches: ScorchMark[] = [];
  private floatingTexts: FloatingText[] = [];
  private ambientFireflies: Array<{ x: number; y: number; phase: number; speed: number; radius: number }> = [];

  // Прогрессия забега
  private nextEnemyId = 1;
  private score = 0;
  private wave = 1;
  private endless = false;
  private waveSpawnQueue: EnemyKind[] = [];
  private spawnTimer = 0;
  private waveTransitionTimer = 0;
  private waveBanner: string | null = null;
  private waveBannerTimer = 0;
  private level = 1;
  private xp = 0;
  private xpToNext = 8;
  private sparksCollected = 0;
  private kills = 0;
  private elapsedSeconds = 0;
  private acquiredUpgrades: Partial<Record<UpgradeId, number>> = {};
  private levelUpChoices: HudSnapshot['levelUpChoices'] = [];

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('2D Canvas context is not supported');
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;

    // Предварительное выделение пулов (чтобы не дёргать сборщик мусора в бою)
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        size: 3,
        life: 0,
        maxLife: 1,
        color: '#ffd37a',
        drag: 0.94,
        glow: false,
      });
    }
    for (let i = 0; i < MAX_PROJECTILES; i++) {
      this.projectiles.push({
        active: false,
        fromPlayer: true,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        radius: 6,
        damage: 14,
        life: 0,
        pierceLeft: 0,
        ricochetLeft: 0,
        hitEnemyIds: [],
        angle: 0,
      });
    }

    this.initCourtyardLayout();
    this.player = this.createInitialPlayer();
    this.initAmbientFireflies();
    this.buildFloorCache();
    this.resize();
    this.bindEvents();
    this.emitHud(true);
  }

  private initCourtyardLayout(): void {
    this.pools = [
      { x: WALL_PAD + 18, y: WALL_PAD + 18, w: 158, h: 108 },
      { x: WORLD_W - WALL_PAD - 176, y: WORLD_H - WALL_PAD - 126, w: 158, h: 108 },
    ];

    this.pillars = [
      { x: 280, y: 196, w: 66, h: 66, hasBrazier: true, brazierPhase: 0.2 },
      { x: WORLD_W - 346, y: 196, w: 66, h: 66, hasBrazier: true, brazierPhase: 1.7 },
      { x: 280, y: WORLD_H - 262, w: 66, h: 66, hasBrazier: true, brazierPhase: 3.1 },
      { x: WORLD_W - 346, y: WORLD_H - 262, w: 66, h: 66, hasBrazier: true, brazierPhase: 4.5 },
      { x: WORLD_W / 2 - 33, y: 148, w: 66, h: 48, hasBrazier: false, brazierPhase: 0 },
      { x: WORLD_W / 2 - 33, y: WORLD_H - 196, w: 66, h: 48, hasBrazier: false, brazierPhase: 0 },
    ];
  }

  private initAmbientFireflies(): void {
    this.ambientFireflies = [];
    for (let i = 0; i < 28; i++) {
      this.ambientFireflies.push({
        x: WALL_PAD + Math.random() * (WORLD_W - WALL_PAD * 2),
        y: WALL_PAD + Math.random() * (WORLD_H - WALL_PAD * 2),
        phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 0.8,
        radius: 1.5 + Math.random() * 2.2,
      });
    }
  }

  private createInitialPlayer(): Player {
    return {
      x: WORLD_W / 2,
      y: WORLD_H / 2,
      vx: 0,
      vy: 0,
      radius: 18,
      aimAngle: -Math.PI / 4,
      hp: 6,
      maxHp: 6,
      invulnTimer: 0,
      hitFlash: 0,
      fireCooldown: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 1,
      dashDirY: 0,
      dashBufferTimer: 0,
      novaBufferTimer: 0,
      novaCharge: 100, // Стартует полностью заряженной, чтобы игрок мог сразу ощутить мощь сверхновой
      squashX: 1,
      squashY: 1,
      walkPhase: 0,
      scorchTick: 0,
      afterimages: [],
      boltCount: 1,
      pierceCount: 0,
      ricochetCount: 0,
      fireRateMultiplier: 1,
      dashCooldownMultiplier: 1,
      novaPowerMultiplier: 1,
      pickupRadius: 118,
      damage: 18,
    };
  }

  /**
   * Процедурно рисует текстуру древнего мощёного двора на offscreen canvas один раз.
   * Это даёт богатую фактуру песчаника, мха и швов при стабильных 60 FPS.
   */
  private buildFloorCache(): void {
    const off = document.createElement('canvas');
    off.width = WORLD_W;
    off.height = WORLD_H;
    const c = off.getContext('2d');
    if (!c) return;

    // Глубокий сланцевый фон за стенами
    c.fillStyle = '#0e191c';
    c.fillRect(0, 0, WORLD_W, WORLD_H);

    // Внешняя каменная рама двора
    const wallGrad = c.createLinearGradient(0, 0, 0, WORLD_H);
    wallGrad.addColorStop(0, '#2a3734');
    wallGrad.addColorStop(1, '#1b2626');
    c.fillStyle = wallGrad;
    c.fillRect(10, 10, WORLD_W - 20, WORLD_H - 20);

    // Основной пол: замшелый сине-зелёный сланец
    const floorGrad = c.createRadialGradient(
      WORLD_W / 2,
      WORLD_H / 2,
      40,
      WORLD_W / 2,
      WORLD_H / 2,
      WORLD_W * 0.62
    );
    floorGrad.addColorStop(0, '#3a4136');
    floorGrad.addColorStop(0.55, '#253536');
    floorGrad.addColorStop(1, '#19282b');
    c.fillStyle = floorGrad;
    c.fillRect(WALL_PAD, WALL_PAD, WORLD_W - WALL_PAD * 2, WORLD_H - WALL_PAD * 2);

    // Сетка каменных плит со случайным оттенком и трещинами
    const tileSize = 64;
    let seed = 4219;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let ty = WALL_PAD; ty < WORLD_H - WALL_PAD; ty += tileSize) {
      for (let tx = WALL_PAD; tx < WORLD_W - WALL_PAD; tx += tileSize) {
        const w = Math.min(tileSize, WORLD_W - WALL_PAD - tx);
        const h = Math.min(tileSize, WORLD_H - WALL_PAD - ty);
        const distFromCenter = Math.hypot(tx + w / 2 - WORLD_W / 2, ty + h / 2 - WORLD_H / 2);
        const warmBias = Math.max(0, 1 - distFromCenter / 420);

        const shade = rand();
        const r = Math.round(33 + warmBias * 30 + (shade - 0.5) * 14);
        const g = Math.round(49 + warmBias * 22 + (shade - 0.5) * 14);
        const b = Math.round(50 + warmBias * 4 + (shade - 0.5) * 12);

        c.fillStyle = `rgb(${r},${g},${b})`;
        c.fillRect(tx + 2, ty + 2, w - 4, h - 4);

        // Светлая верхняя фаска плиты
        c.fillStyle = `rgba(214, 194, 152, ${0.04 + warmBias * 0.055})`;
        c.fillRect(tx + 2, ty + 2, w - 4, 2);
        c.fillRect(tx + 2, ty + 2, 2, h - 4);

        // Тёмный шов и редкие пятна мха
        c.strokeStyle = 'rgba(10, 18, 20, 0.52)';
        c.lineWidth = 2;
        c.strokeRect(tx + 1, ty + 1, w - 2, h - 2);

        if (rand() < 0.24) {
          c.fillStyle = `rgba(82, 118, 72, ${0.14 + rand() * 0.16})`;
          c.beginPath();
          c.ellipse(tx + 8 + rand() * (w - 16), ty + 8 + rand() * (h - 16), 8 + rand() * 14, 5 + rand() * 9, rand() * Math.PI, 0, Math.PI * 2);
          c.fill();
        }
        if (rand() < 0.18) {
          c.strokeStyle = 'rgba(12, 20, 22, 0.45)';
          c.lineWidth = 1.2;
          c.beginPath();
          const cx = tx + rand() * w;
          const cy = ty + rand() * h;
          c.moveTo(cx, cy);
          c.lineTo(cx + (rand() - 0.5) * 28, cy + (rand() - 0.5) * 24);
          c.stroke();
        }
      }
    }

    // Центральный каменный медальон оранжереи
    const mx = WORLD_W / 2;
    const my = WORLD_H / 2;
    c.save();
    c.translate(mx, my);

    c.strokeStyle = 'rgba(182, 150, 96, 0.28)';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(0, 0, 134, 0, Math.PI * 2);
    c.stroke();

    c.fillStyle = 'rgba(124, 106, 76, 0.16)';
    c.beginPath();
    c.arc(0, 0, 128, 0, Math.PI * 2);
    c.fill();

    c.strokeStyle = 'rgba(218, 178, 104, 0.24)';
    c.lineWidth = 2;
    c.beginPath();
    c.arc(0, 0, 96, 0, Math.PI * 2);
    c.stroke();

    // Восьмиконечный компас-роза на плитах
    for (let i = 0; i < 8; i++) {
      c.save();
      c.rotate((i * Math.PI) / 4);
      c.fillStyle = i % 2 === 0 ? 'rgba(208, 170, 98, 0.16)' : 'rgba(120, 146, 120, 0.12)';
      c.beginPath();
      c.moveTo(0, -118);
      c.lineTo(14, -44);
      c.lineTo(0, -24);
      c.lineTo(-14, -44);
      c.closePath();
      c.fill();
      c.restore();
    }
    c.restore();

    // Бассейны с водой в углах
    for (const pool of this.pools) {
      // Каменный бортик
      c.fillStyle = '#5c5242';
      c.fillRect(pool.x - 8, pool.y - 8, pool.w + 16, pool.h + 16);
      c.strokeStyle = '#141e20';
      c.lineWidth = 3;
      c.strokeRect(pool.x - 8, pool.y - 8, pool.w + 16, pool.h + 16);

      // Глубина воды
      const wg = c.createLinearGradient(pool.x, pool.y, pool.x, pool.y + pool.h);
      wg.addColorStop(0, '#0f2b31');
      wg.addColorStop(1, '#1a4248');
      c.fillStyle = wg;
      c.fillRect(pool.x, pool.y, pool.w, pool.h);

      // Тень бортика внутри воды
      c.fillStyle = 'rgba(0,0,0,0.28)';
      c.fillRect(pool.x, pool.y, pool.w, 10);
      c.fillRect(pool.x, pool.y, 10, pool.h);

      // Небольшие листья кувшинок
      c.fillStyle = '#4c6d4c';
      c.beginPath();
      c.ellipse(pool.x + 42, pool.y + pool.h - 32, 11, 8, 0.3, 0.25, Math.PI * 2 - 0.2);
      c.lineTo(pool.x + 42, pool.y + pool.h - 32);
      c.fill();
      c.beginPath();
      c.ellipse(pool.x + pool.w - 40, pool.y + 38, 9, 7, -0.4, 0.3, Math.PI * 2 - 0.2);
      c.lineTo(pool.x + pool.w - 40, pool.y + 38);
      c.fill();
    }

    // Внутренний парапет и отбрасываемая тень стен
    c.strokeStyle = '#6c5d47';
    c.lineWidth = 8;
    c.strokeRect(WALL_PAD - 4, WALL_PAD - 4, WORLD_W - (WALL_PAD - 4) * 2, WORLD_H - (WALL_PAD - 4) * 2);

    c.strokeStyle = '#121b1d';
    c.lineWidth = 3;
    c.strokeRect(WALL_PAD, WALL_PAD, WORLD_W - WALL_PAD * 2, WORLD_H - WALL_PAD * 2);

    // Декоративный кант из мха по краям двора
    for (let i = 0; i < 42; i++) {
      const side = i % 4;
      let mxp = WALL_PAD;
      let myp = WALL_PAD;
      if (side === 0) {
        mxp = WALL_PAD + rand() * (WORLD_W - WALL_PAD * 2);
        myp = WALL_PAD + 3;
      } else if (side === 1) {
        mxp = WALL_PAD + rand() * (WORLD_W - WALL_PAD * 2);
        myp = WORLD_H - WALL_PAD - 3;
      } else if (side === 2) {
        mxp = WALL_PAD + 3;
        myp = WALL_PAD + rand() * (WORLD_H - WALL_PAD * 2);
      } else {
        mxp = WORLD_W - WALL_PAD - 3;
        myp = WALL_PAD + rand() * (WORLD_H - WALL_PAD * 2);
      }
      c.fillStyle = `rgba(74, 108, 66, ${0.28 + rand() * 0.28})`;
      c.beginPath();
      c.ellipse(mxp, myp, 10 + rand() * 14, 6 + rand() * 8, rand() * Math.PI, 0, Math.PI * 2);
      c.fill();
    }

    this.floorCache = off;
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number) => {
      const rawDt = (now - this.lastTimestamp) / 1000;
      this.lastTimestamp = now;
      const dt = clamp(rawDt, 0, 0.05); // Ограничение dt [0..0.05] против отрицательных скачков и телепортаций

      this.update(dt);
      this.render();

      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.unbindEvents();
  }

  public startNewRun(): void {
    this.sound.unlock();
    this.player = this.createInitialPlayer();
    this.enemies = [];
    this.sparks = [];
    this.rings = [];
    this.scorches = [];
    this.floatingTexts = [];
    for (const p of this.projectiles) p.active = false;
    for (const pt of this.particles) pt.active = false;

    this.score = 0;
    this.wave = 1;
    this.endless = false;
    this.level = 1;
    this.xp = 0;
    this.xpToNext = 8;
    this.sparksCollected = 0;
    this.kills = 0;
    this.elapsedSeconds = 0;
    this.acquiredUpgrades = {};
    this.levelUpChoices = [];
    this.shakeIntensity = 0;
    this.hitstopTimer = 0;
    this.damageFlash = 0;
    this.heldKeys.clear();
    this.mouseDown = false;

    this.state = 'PLAYING';
    this.beginWave(1);
    this.emitHud(true);
  }

  public continueEndless(): void {
    this.sound.unlock();
    this.endless = true;
    this.state = 'PLAYING';
    this.wave += 1;
    this.player.hp = Math.min(this.player.maxHp, this.player.hp + 2);
    this.beginWave(this.wave);
    this.emitHud(true);
  }

  public togglePause(): void {
    if (this.state === 'PLAYING') {
      this.state = 'PAUSED';
      this.heldKeys.clear();
      this.mouseDown = false;
      this.emitHud(true);
    } else if (this.state === 'PAUSED') {
      this.state = 'PLAYING';
      this.emitHud(true);
    }
  }

  public returnToTitle(): void {
    this.state = 'TITLE_MENU';
    this.heldKeys.clear();
    this.mouseDown = false;
    this.emitHud(true);
  }

  public chooseUpgrade(id: UpgradeId): void {
    if (this.state !== 'LEVEL_UP') return;
    this.sound.unlock();
    applyUpgrade(this.player, id);
    this.acquiredUpgrades[id] = (this.acquiredUpgrades[id] ?? 0) + 1;
    this.levelUpChoices = [];
    this.state = 'PLAYING';
    this.spawnRing(this.player.x, this.player.y, 130, '#ffd37a', 4, 0.36);
    this.spawnBurst(this.player.x, this.player.y, 20, '#ffd37a', 210, 0.55, true);
    this.sound.playSpark();
    this.emitHud(true);
  }

  public triggerNovaFromUI(): void {
    if (this.state === 'PLAYING') {
      this.sound.unlock();
      this.player.novaBufferTimer = INPUT_BUFFER_TIME;
    }
  }

  public toggleMute(): boolean {
    const next = this.sound.toggleMute();
    this.emitHud(true);
    return next;
  }

  public toggleAutoAim(): boolean {
    this.autoAim = !this.autoAim;
    if (!this.autoAim) {
      this.lockedTargetId = null;
    }
    this.emitHud(true);
    return this.autoAim;
  }

  private beginWave(waveNum: number): void {
    this.wave = waveNum;
    this.waveSpawnQueue = [];
    this.spawnTimer = 0.45;
    this.waveTransitionTimer = 0;

    if (waveNum === TOTAL_WAVES && !this.endless) {
      this.waveSpawnQueue.push('boss', 'crawler', 'moth', 'crawler');
      this.setWaveBanner('Волна 5 · Хранитель Пепла');
    } else if (waveNum % 5 === 0 && this.endless) {
      this.waveSpawnQueue.push('boss', 'brute', 'moth', 'moth', 'crawler', 'crawler');
      this.setWaveBanner(`Волна ${waveNum} · Древний часовой`);
    } else {
      const crawlerCount = 4 + waveNum * 2;
      const bruteCount = waveNum >= 2 ? Math.min(5, Math.floor(waveNum * 0.85)) : 0;
      const mothCount = waveNum >= 2 ? Math.min(6, Math.floor((waveNum - 1) * 1.15) + 1) : 1;
      for (let i = 0; i < crawlerCount; i++) this.waveSpawnQueue.push('crawler');
      for (let i = 0; i < bruteCount; i++) this.waveSpawnQueue.push('brute');
      for (let i = 0; i < mothCount; i++) this.waveSpawnQueue.push('moth');
      // Перемешивание очереди для живого темпа боя
      for (let i = this.waveSpawnQueue.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [this.waveSpawnQueue[i], this.waveSpawnQueue[j]] = [this.waveSpawnQueue[j], this.waveSpawnQueue[i]];
      }
      this.setWaveBanner(
        waveNum === TOTAL_WAVES ? `Волна ${waveNum}` : `Волна ${waveNum}${this.endless ? ' · Бесконечность' : ` из ${TOTAL_WAVES}`}`
      );
    }
  }

  private setWaveBanner(text: string): void {
    this.waveBanner = text;
    this.waveBannerTimer = 2.1;
  }

  // ===================== ОБРАБОТКА ВВОДА И ОКНА =====================

  private handleResize = () => this.resize();

  private handleKeyDown = (e: KeyboardEvent) => {
    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    if (e.repeat) return;

    if (code === 'Escape' || code === 'KeyP') {
      if (this.state === 'PLAYING' || this.state === 'PAUSED') {
        this.togglePause();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === 'KeyF') {
      this.toggleAutoAim();
      return;
    }

    if (this.state === 'TITLE_MENU' && (code === 'Enter' || code === 'Space')) {
      this.startNewRun();
      return;
    }

    if (this.state === 'LEVEL_UP') {
      if (code === 'Digit1' && this.levelUpChoices[0]) {
        this.chooseUpgrade(this.levelUpChoices[0].upgrade.id);
      } else if (code === 'Digit2' && this.levelUpChoices[1]) {
        this.chooseUpgrade(this.levelUpChoices[1].upgrade.id);
      } else if (code === 'Digit3' && this.levelUpChoices[2]) {
        this.chooseUpgrade(this.levelUpChoices[2].upgrade.id);
      }
      return;
    }

    if (this.state === 'PLAYING') {
      this.sound.unlock();
      if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
        // Буферизация ввода: нажатие чуть раньше конца отката сработает мгновенно
        this.player.dashBufferTimer = INPUT_BUFFER_TIME;
      }
      if (code === 'KeyE' || code === 'KeyQ') {
        this.player.novaBufferTimer = INPUT_BUFFER_TIME;
      }
    }

    this.heldKeys.add(code);
  };

  private handleKeyUp = (e: KeyboardEvent) => {
    this.heldKeys.delete(e.code);
  };

  private handleMouseMove = (e: MouseEvent) => {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
    this.usingMouse = true;
    this.updateMouseWorld();
  };

  private handleMouseDown = (e: MouseEvent) => {
    if (this.state !== 'PLAYING') return;
    this.sound.unlock();
    if (e.button === 0) {
      this.mouseDown = true;
    } else if (e.button === 2) {
      this.player.novaBufferTimer = INPUT_BUFFER_TIME;
    }
  };

  private handleMouseUp = (e: MouseEvent) => {
    if (e.button === 0) {
      this.mouseDown = false;
    }
  };

  private handleContextMenu = (e: MouseEvent) => {
    e.preventDefault();
  };

  private handleBlur = () => {
    this.heldKeys.clear();
    this.mouseDown = false;
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.canvas.addEventListener('contextmenu', this.handleContextMenu);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
  }

  private resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = window.innerWidth;
    this.viewH = window.innerHeight;
    this.canvas.width = Math.max(1, Math.floor(this.viewW * dpr));
    this.canvas.height = Math.max(1, Math.floor(this.viewH * dpr));
    this.canvas.style.width = `${this.viewW}px`;
    this.canvas.style.height = `${this.viewH}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Масштабирование с небольшим запасом по краям для полной читаемости арены
    const scaleX = this.viewW / WORLD_W;
    const scaleY = this.viewH / WORLD_H;
    this.worldScale = Math.min(scaleX, scaleY) * 0.96;
    this.worldOffsetX = (this.viewW - WORLD_W * this.worldScale) / 2;
    this.worldOffsetY = (this.viewH - WORLD_H * this.worldScale) / 2;
    this.updateMouseWorld();
  }

  private updateMouseWorld(): void {
    this.mouseWorldX = (this.mouseScreenX - this.worldOffsetX) / this.worldScale;
    this.mouseWorldY = (this.mouseScreenY - this.worldOffsetY) / this.worldScale;
  }

  // ===================== ОБНОВЛЕНИЕ СИМУЛЯЦИИ =====================

  private update(dt: number): void {
    this.globalTime += dt;

    // Светлячки живут даже на экране титула и паузы для живой атмосферы
    for (const f of this.ambientFireflies) {
      f.phase += dt * f.speed;
      f.x += Math.cos(f.phase * 0.7) * 9 * dt;
      f.y += Math.sin(f.phase) * 7 * dt;
    }

    if (this.state !== 'PLAYING') {
      return;
    }

    // Короткий hitstop при мощных ударах для веса и сочности
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 18);
      return;
    }

    this.elapsedSeconds += dt;
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 36);

    if (this.waveBannerTimer > 0) {
      this.waveBannerTimer -= dt;
      if (this.waveBannerTimer <= 0) {
        this.waveBanner = null;
      }
    }

    this.updatePlayer(dt);
    this.updateSpawner(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateSparks(dt);
    this.updateParticles(dt);
    this.updateEffects(dt);

    // Периодическая синхронизация снимка HUD (не каждый кадр, а ~15 раз/сек для лёгкости React)
    this.hudEmitTimer += dt;
    if (this.hudEmitTimer >= 0.065) {
      this.hudEmitTimer = 0;
      this.emitHud(false);
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 6);
    p.fireCooldown = Math.max(0, p.fireCooldown - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.dashBufferTimer = Math.max(0, p.dashBufferTimer - dt);
    p.novaBufferTimer = Math.max(0, p.novaBufferTimer - dt);

    // Плавный возврат squash-and-stretch к (1, 1)
    p.squashX = lerp(p.squashX, 1, Math.min(1, dt * 14));
    p.squashY = lerp(p.squashY, 1, Math.min(1, dt * 14));

    // Направление движения
    let ix = 0;
    let iy = 0;
    if (this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp')) iy -= 1;
    if (this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown')) iy += 1;
    if (this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft')) ix -= 1;
    if (this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight')) ix += 1;

    const inputLen = Math.hypot(ix, iy);
    if (inputLen > 0) {
      ix /= inputLen;
      iy /= inputLen;
    }

    // Прицеливание: автоприцел по ближайшему врагу (с приоритетом прямой видимости) или вручную мышью
    let autoTarget: Enemy | null = null;
    if (this.autoAim) {
      autoTarget = this.findAutoAimTarget(p.x, p.y);
      this.lockedTargetId = autoTarget ? autoTarget.id : null;
      if (autoTarget) {
        p.aimAngle = Math.atan2(autoTarget.y - p.y, autoTarget.x - p.x);
      } else if (inputLen > 0) {
        p.aimAngle = Math.atan2(iy, ix);
      }
    } else {
      this.lockedTargetId = null;
      if (this.usingMouse) {
        p.aimAngle = Math.atan2(this.mouseWorldY - p.y, this.mouseWorldX - p.x);
      } else {
        autoTarget = this.findAutoAimTarget(p.x, p.y);
        if (autoTarget) {
          p.aimAngle = Math.atan2(autoTarget.y - p.y, autoTarget.x - p.x);
        }
      }
    }

    // 1. Активация Рывка со вспышкой (с поддержкой input buffering)
    if (p.dashBufferTimer > 0 && p.dashCooldown <= 0 && p.dashTimer <= 0) {
      p.dashBufferTimer = 0;
      p.dashTimer = DASH_DURATION;
      p.dashCooldown = BASE_DASH_COOLDOWN * p.dashCooldownMultiplier;
      p.invulnTimer = Math.max(p.invulnTimer, DASH_DURATION + 0.08);
      if (inputLen > 0) {
        p.dashDirX = ix;
        p.dashDirY = iy;
      } else {
        p.dashDirX = Math.cos(p.aimAngle);
        p.dashDirY = Math.sin(p.aimAngle);
      }
      p.squashX = 1.38;
      p.squashY = 0.72;
      this.shakeIntensity = Math.max(this.shakeIntensity, 4.5);
      this.spawnBurst(p.x, p.y, 12, '#ffd37a', 170, 0.32, true);
      this.sound.playDash();
    }

    // 2. Активация Сверхновой (сжигает накопленный заряд, уничтожает вражеские сферы)
    if (p.novaBufferTimer > 0 && p.novaCharge >= 100) {
      p.novaBufferTimer = 0;
      this.triggerNovaPulse();
    }

    // Движение или рывок
    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx = p.dashDirX * DASH_SPEED;
      p.vy = p.dashDirY * DASH_SPEED;
      p.afterimages.push({ x: p.x, y: p.y, alpha: 0.6, angle: p.aimAngle });

      // Огненный след рывка, обжигающий врагов рядом
      p.scorchTick -= dt;
      if (p.scorchTick <= 0) {
        p.scorchTick = 0.04;
        const scorchRadius = 26 + (this.acquiredUpgrades.dash ?? 0) * 10;
        this.scorches.push({ x: p.x, y: p.y, radius: scorchRadius, life: 0.65, maxLife: 0.65, kind: 'scorch' });
        const dashDmg = 10 + (this.acquiredUpgrades.dash ?? 0) * 8;
        for (const e of this.enemies) {
          if (distSq(p.x, p.y, e.x, e.y) <= (scorchRadius + e.radius) ** 2) {
            this.damageEnemy(e, dashDmg, p.dashDirX * 140, p.dashDirY * 140, false);
          }
        }
      }
    } else {
      const moveSpeed = 285;
      p.vx = lerp(p.vx, ix * moveSpeed, Math.min(1, dt * 16));
      p.vy = lerp(p.vy, iy * moveSpeed, Math.min(1, dt * 16));
      if (inputLen > 0) {
        p.walkPhase += dt * 11;
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;
    this.resolveArenaCollision(p);

    // Плавное затухание шлейфов рывка
    for (let i = p.afterimages.length - 1; i >= 0; i--) {
      p.afterimages[i].alpha -= dt * 3.8;
      if (p.afterimages[i].alpha <= 0) {
        p.afterimages.splice(i, 1);
      }
    }

    // 3. Стрельба осколками света (автоогонь при активном автоприцеле или зажатой ЛКМ)
    const shouldFire = this.mouseDown || (this.autoAim && autoTarget !== null);
    if (shouldFire && p.fireCooldown <= 0 && p.dashTimer <= 0) {
      this.firePlayerVolley();
    }
  }

  private findAutoAimTarget(px: number, py: number): Enemy | null {
    if (this.enemies.length === 0) return null;
    let bestVisible: Enemy | null = null;
    let bestVisibleDist = Infinity;
    let bestAny: Enemy | null = null;
    let bestAnyDist = Infinity;

    for (const e of this.enemies) {
      const d = distSq(px, py, e.x, e.y);
      if (d < bestAnyDist) {
        bestAnyDist = d;
        bestAny = e;
      }
      if (d < bestVisibleDist && this.hasLineOfSight(px, py, e.x, e.y)) {
        bestVisibleDist = d;
        bestVisible = e;
      }
    }

    return bestVisible ?? bestAny;
  }

  private hasLineOfSight(ax: number, ay: number, bx: number, by: number): boolean {
    const dx = bx - ax;
    const dy = by - ay;
    for (const pil of this.pillars) {
      let tmin = 0;
      let tmax = 1;
      if (Math.abs(dx) < 1e-6) {
        if (ax < pil.x || ax > pil.x + pil.w) continue;
      } else {
        const tx1 = (pil.x - ax) / dx;
        const tx2 = (pil.x + pil.w - ax) / dx;
        tmin = Math.max(tmin, Math.min(tx1, tx2));
        tmax = Math.min(tmax, Math.max(tx1, tx2));
        if (tmin > tmax) continue;
      }
      if (Math.abs(dy) < 1e-6) {
        if (ay < pil.y || ay > pil.y + pil.h) continue;
      } else {
        const ty1 = (pil.y - ay) / dy;
        const ty2 = (pil.y + pil.h - ay) / dy;
        tmin = Math.max(tmin, Math.min(ty1, ty2));
        tmax = Math.min(tmax, Math.max(ty1, ty2));
        if (tmin > tmax) continue;
      }
      return false;
    }
    return true;
  }

  private firePlayerVolley(): void {
    const p = this.player;
    p.fireCooldown = 0.25 / p.fireRateMultiplier;
    const count = p.boltCount;
    const spreadStep = count > 1 ? 0.14 : 0;
    const startAngle = p.aimAngle - ((count - 1) * spreadStep) / 2;

    const muzzleX = p.x + Math.cos(p.aimAngle) * 24;
    const muzzleY = p.y + Math.sin(p.aimAngle) * 24;

    for (let i = 0; i < count; i++) {
      const angle = startAngle + i * spreadStep;
      this.spawnProjectile({
        fromPlayer: true,
        x: muzzleX,
        y: muzzleY,
        vx: Math.cos(angle) * 690,
        vy: Math.sin(angle) * 690,
        radius: 6.5,
        damage: p.damage,
        life: 1.5,
        pierceLeft: p.pierceCount,
        ricochetLeft: p.ricochetCount,
      });
    }

    p.squashX = 0.9;
    p.squashY = 1.1;
    this.spawnBurst(muzzleX, muzzleY, 4, '#ffd37a', 110, 0.18, true);
    this.sound.playShoot();
  }

  private triggerNovaPulse(): void {
    const p = this.player;
    p.novaCharge = 0;
    const radius = 195 * p.novaPowerMultiplier;
    const damage = 44 * p.novaPowerMultiplier;

    this.hitstopTimer = 0.055;
    this.shakeIntensity = Math.max(this.shakeIntensity, 14);
    p.squashX = 1.25;
    p.squashY = 1.25;
    p.invulnTimer = Math.max(p.invulnTimer, 0.35);

    this.spawnRing(p.x, p.y, radius, '#ffd37a', 7, 0.44);
    this.spawnRing(p.x, p.y, radius * 0.72, '#df7a3e', 3, 0.32);
    this.spawnBurst(p.x, p.y, 28, '#ffd37a', 290, 0.52, true);
    this.sound.playNova();

    // Уничтожение всех вражеских снарядов в радиусе
    for (const proj of this.projectiles) {
      if (proj.active && !proj.fromPlayer) {
        if (distSq(p.x, p.y, proj.x, proj.y) <= (radius + proj.radius) ** 2) {
          proj.active = false;
          this.spawnBurst(proj.x, proj.y, 6, '#ffd37a', 110, 0.25, true);
        }
      }
    }

    // Урон и сильный толчок врагам
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      const dx = e.x - p.x;
      const dy = e.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d <= radius + e.radius) {
        const nx = d > 0.01 ? dx / d : 1;
        const ny = d > 0.01 ? dy / d : 0;
        const push = e.kind === 'boss' ? 180 : 420;
        this.damageEnemy(e, damage, nx * push, ny * push, true);
      }
    }
  }

  private updateSpawner(dt: number): void {
    if (this.waveSpawnQueue.length > 0) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const kind = this.waveSpawnQueue.shift()!;
        this.spawnEnemy(kind);
        this.spawnTimer = kind === 'boss' ? 1.4 : Math.max(0.42, 0.92 - this.wave * 0.07);
      }
      return;
    }

    // Если все враги побеждены — переходим к следующей волне или победе
    if (this.enemies.length === 0) {
      if (this.wave === TOTAL_WAVES && !this.endless) {
        this.finishVictory();
        return;
      }
      this.waveTransitionTimer += dt;
      if (this.waveTransitionTimer >= 1.25) {
        // Небольшое восстановление при зачистке волны
        if (this.player.hp < this.player.maxHp && this.wave % 2 === 0) {
          this.sparks.push({
            x: WORLD_W / 2,
            y: WORLD_H / 2,
            vx: 0,
            vy: -40,
            value: 0,
            life: 14,
            bobPhase: 0,
            isHeal: true,
          });
        }
        this.beginWave(this.wave + 1);
        this.emitHud(true);
      }
    }
  }

  private spawnEnemy(kind: EnemyKind): void {
    // Появление по периметру подальше от игрока
    let x = WALL_PAD + 80;
    let y = WALL_PAD + 80;
    for (let tries = 0; tries < 14; tries++) {
      const side = Math.floor(Math.random() * 4);
      if (side === 0) {
        x = WALL_PAD + 80 + Math.random() * (WORLD_W - WALL_PAD * 2 - 160);
        y = WALL_PAD + 48;
      } else if (side === 1) {
        x = WALL_PAD + 80 + Math.random() * (WORLD_W - WALL_PAD * 2 - 160);
        y = WORLD_H - WALL_PAD - 48;
      } else if (side === 2) {
        x = WALL_PAD + 48;
        y = WALL_PAD + 145 + Math.random() * (WORLD_H - WALL_PAD * 2 - 220);
      } else {
        x = WORLD_W - WALL_PAD - 48;
        y = WALL_PAD + 145 + Math.random() * (WORLD_H - WALL_PAD * 2 - 220);
      }
      if (kind === 'boss') {
        x = WORLD_W / 2;
        y = WALL_PAD + 95;
        break;
      }
      if (distSq(x, y, this.player.x, this.player.y) > 210 * 210) break;
    }

    const waveScale = 1 + (this.wave - 1) * 0.22;
    const base = {
      crawler: { radius: 15, hp: Math.round(32 * waveScale), speed: 142 + Math.min(48, this.wave * 6), cd: 1.6 },
      brute: { radius: 22, hp: Math.round(86 * waveScale), speed: 88 + Math.min(30, this.wave * 4), cd: 2.3 },
      moth: { radius: 17, hp: Math.round(46 * waveScale), speed: 108, cd: 2.0 },
      boss: { radius: 40, hp: Math.round(640 * (this.endless ? waveScale * 0.65 : 1)), speed: 84, cd: 2.1 },
    }[kind];

    const enemy: Enemy = {
      id: this.nextEnemyId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: base.radius,
      hp: base.hp,
      maxHp: base.hp,
      speed: base.speed,
      hitFlash: 0,
      squashX: 1,
      squashY: 1,
      phase: 'chase',
      phaseTimer: 0,
      actionCooldown: base.cd * (0.65 + Math.random() * 0.45),
      telegraphAngle: 0,
      telegraphLength: 210,
      patternIndex: 0,
      animPhase: Math.random() * Math.PI * 2,
      orbitSign: Math.random() < 0.5 ? 1 : -1,
    };

    this.enemies.push(enemy);
    this.spawnRing(x, y, base.radius * 2.1, kind === 'boss' ? '#df5440' : '#b24b6a', 2.5, 0.35);
    this.spawnBurst(x, y, kind === 'boss' ? 24 : 8, '#d9534f', 120, 0.35, true);
  }

  private updateEnemies(dt: number): void {
    const p = this.player;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.animPhase += dt * (e.kind === 'crawler' ? 12 : 6);
      e.hitFlash = Math.max(0, e.hitFlash - dt * 6);
      e.squashX = lerp(e.squashX, 1, Math.min(1, dt * 11));
      e.squashY = lerp(e.squashY, 1, Math.min(1, dt * 11));
      e.actionCooldown -= dt;

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      const dirX = dx / dist;
      const dirY = dy / dist;

      if (e.phase === 'stunned') {
        e.phaseTimer -= dt;
        e.vx *= Math.pow(0.08, dt);
        e.vy *= Math.pow(0.08, dt);
        if (e.phaseTimer <= 0) e.phase = 'chase';
      } else if (e.kind === 'crawler') {
        // Ползун: преследует, при приближении замирает на 0.28с и делает резкий выпад
        if (e.phase === 'chase') {
          e.vx = lerp(e.vx, dirX * e.speed, Math.min(1, dt * 8));
          e.vy = lerp(e.vy, dirY * e.speed, Math.min(1, dt * 8));
          if (dist < 145 && e.actionCooldown <= 0) {
            e.phase = 'windup';
            e.phaseTimer = 0.28;
            e.telegraphAngle = Math.atan2(dy, dx);
            e.squashX = 1.24;
            e.squashY = 0.78;
          }
        } else if (e.phase === 'windup') {
          e.phaseTimer -= dt;
          e.vx *= 0.85;
          e.vy *= 0.85;
          if (e.phaseTimer <= 0) {
            e.phase = 'action';
            e.phaseTimer = 0.22;
            e.vx = Math.cos(e.telegraphAngle) * 390;
            e.vy = Math.sin(e.telegraphAngle) * 390;
            e.squashX = 0.8;
            e.squashY = 1.28;
          }
        } else {
          e.phaseTimer -= dt;
          if (e.phaseTimer <= 0) {
            e.phase = 'chase';
            e.actionCooldown = 1.85;
          }
        }
      } else if (e.kind === 'brute') {
        // Угольный жук: показывает янтарную линию тарана, затем мчится через весь двор
        if (e.phase === 'chase') {
          e.vx = lerp(e.vx, dirX * e.speed, Math.min(1, dt * 6));
          e.vy = lerp(e.vy, dirY * e.speed, Math.min(1, dt * 6));
          if (dist < 360 && e.actionCooldown <= 0) {
            e.phase = 'windup';
            e.phaseTimer = 0.65;
            e.telegraphAngle = Math.atan2(dy, dx);
            e.telegraphLength = 290;
            e.vx = 0;
            e.vy = 0;
            e.squashX = 1.26;
            e.squashY = 0.78;
            this.sound.playTelegraph();
          }
        } else if (e.phase === 'windup') {
          e.phaseTimer -= dt;
          if (e.phaseTimer <= 0) {
            e.phase = 'action';
            e.phaseTimer = 0.56;
            e.vx = Math.cos(e.telegraphAngle) * 510;
            e.vy = Math.sin(e.telegraphAngle) * 510;
            e.squashX = 0.82;
            e.squashY = 1.25;
            this.shakeIntensity = Math.max(this.shakeIntensity, 4);
          }
        } else if (e.phase === 'action') {
          e.phaseTimer -= dt;
          if (e.phaseTimer <= 0) {
            e.phase = 'chase';
            e.actionCooldown = 2.6;
          }
        }
      } else if (e.kind === 'moth') {
        // Ночная моль: держит дистанцию, заряжает глаз и выпускает алую сферу
        if (e.phase === 'chase') {
          const desired = 250;
          const radial = dist > desired + 35 ? 1 : dist < desired - 45 ? -1 : 0;
          const tx = -dirY * e.orbitSign;
          const ty = dirX * e.orbitSign;
          e.vx = lerp(e.vx, (dirX * radial + tx * 0.72) * e.speed, Math.min(1, dt * 5));
          e.vy = lerp(e.vy, (dirY * radial + ty * 0.72) * e.speed, Math.min(1, dt * 5));
          if (e.actionCooldown <= 0) {
            e.phase = 'windup';
            e.phaseTimer = 0.55;
            e.telegraphAngle = Math.atan2(dy, dx);
            this.sound.playTelegraph();
          }
        } else if (e.phase === 'windup') {
          e.phaseTimer -= dt;
          e.vx *= 0.88;
          e.vy *= 0.88;
          e.telegraphAngle = Math.atan2(dy, dx);
          if (e.phaseTimer <= 0) {
            this.spawnProjectile({
              fromPlayer: false,
              x: e.x + Math.cos(e.telegraphAngle) * 18,
              y: e.y + Math.sin(e.telegraphAngle) * 18,
              vx: Math.cos(e.telegraphAngle) * 285,
              vy: Math.sin(e.telegraphAngle) * 285,
              radius: 8,
              damage: 1,
              life: 3.6,
              pierceLeft: 0,
              ricochetLeft: 0,
            });
            e.phase = 'chase';
            e.actionCooldown = 2.4 + Math.random() * 0.5;
            e.squashX = 1.25;
            e.squashY = 0.78;
          }
        }
      } else if (e.kind === 'boss') {
        // Хранитель Пепла: 3 чередующиеся атаки (кольцо сфер, ударная волна, призыв миньонов)
        if (e.phase === 'chase') {
          e.vx = lerp(e.vx, dirX * e.speed, Math.min(1, dt * 4));
          e.vy = lerp(e.vy, dirY * e.speed, Math.min(1, dt * 4));
          if (e.actionCooldown <= 0) {
            e.phase = 'windup';
            e.telegraphAngle = Math.atan2(dy, dx);
            e.phaseTimer = e.patternIndex % 3 === 1 ? 0.85 : 0.65;
            this.sound.playTelegraph();
          }
        } else if (e.phase === 'windup') {
          e.phaseTimer -= dt;
          e.vx *= 0.86;
          e.vy *= 0.86;
          if (e.phaseTimer <= 0) {
            const pattern = e.patternIndex % 3;
            if (pattern === 0) {
              // Веер алых сфер по кругу
              const orbCount = 12;
              for (let k = 0; k < orbCount; k++) {
                const a = e.telegraphAngle + (k * Math.PI * 2) / orbCount;
                this.spawnProjectile({
                  fromPlayer: false,
                  x: e.x + Math.cos(a) * 38,
                  y: e.y + Math.sin(a) * 38,
                  vx: Math.cos(a) * 245,
                  vy: Math.sin(a) * 245,
                  radius: 9,
                  damage: 1,
                  life: 4.5,
                  pierceLeft: 0,
                  ricochetLeft: 0,
                });
              }
              this.shakeIntensity = Math.max(this.shakeIntensity, 7);
              this.spawnRing(e.x, e.y, 120, '#df5440', 4, 0.35);
            } else if (pattern === 1) {
              // Ударная волна вокруг босса
              this.shakeIntensity = Math.max(this.shakeIntensity, 12);
              this.spawnRing(e.x, e.y, 210, '#ff7b29', 6, 0.45);
              this.spawnBurst(e.x, e.y, 22, '#ff7b29', 260, 0.45, true);
              this.sound.playHit(true);
              if (dist < 200 + p.radius) {
                this.hurtPlayer(e.x, e.y);
              }
            } else {
              // Призыв пары ползунов (если врагов не слишком много)
              if (this.enemies.length < 9) {
                this.spawnEnemy('crawler');
                this.spawnEnemy('crawler');
              } else {
                const a = Math.atan2(dy, dx);
                for (let k = -2; k <= 2; k++) {
                  const shotA = a + k * 0.22;
                  this.spawnProjectile({
                    fromPlayer: false,
                    x: e.x,
                    y: e.y,
                    vx: Math.cos(shotA) * 300,
                    vy: Math.sin(shotA) * 300,
                    radius: 8,
                    damage: 1,
                    life: 3.5,
                    pierceLeft: 0,
                    ricochetLeft: 0,
                  });
                }
              }
            }
            e.patternIndex += 1;
            e.phase = 'chase';
            e.actionCooldown = 2.05;
          }
        }
      }

      // Мягкое отталкивание врагов друг от друга, чтобы не слипались в точку
      for (let j = i - 1; j >= 0; j--) {
        const other = this.enemies[j];
        const minD = e.radius + other.radius + 2;
        const sdx = e.x - other.x;
        const sdy = e.y - other.y;
        const d2 = sdx * sdx + sdy * sdy;
        if (d2 > 0.001 && d2 < minD * minD) {
          const d = Math.sqrt(d2);
          const push = ((minD - d) / minD) * 160 * dt;
          const nx = sdx / d;
          const ny = sdy / d;
          if (e.kind !== 'boss') {
            e.x += nx * push;
            e.y += ny * push;
          }
          if (other.kind !== 'boss') {
            other.x -= nx * push;
            other.y -= ny * push;
          }
        }
      }

      e.x += e.vx * dt;
      e.y += e.vy * dt;

      const hitObstacle = this.resolveArenaCollision(e);
      // Если Угольный жук влетел в колонну во время тарана — он оглушается!
      if (hitObstacle && e.kind === 'brute' && e.phase === 'action') {
        e.phase = 'stunned';
        e.phaseTimer = 1.05;
        e.vx = -e.vx * 0.25;
        e.vy = -e.vy * 0.25;
        this.shakeIntensity = Math.max(this.shakeIntensity, 8);
        this.spawnBurst(e.x, e.y, 12, '#f0b148', 160, 0.35, true);
        this.floatingTexts.push({
          x: e.x,
          y: e.y - e.radius - 10,
          vy: -40,
          text: 'Оглушён',
          color: '#ffd37a',
          life: 0.75,
          maxLife: 0.75,
          scale: 0.9,
        });
      }

      // Столкновение с игроком
      if (distSq(e.x, e.y, p.x, p.y) <= (e.radius + p.radius - 3) ** 2) {
        this.hurtPlayer(e.x, e.y);
      }
    }
  }

  private damageEnemy(e: Enemy, amount: number, knockX: number, knockY: number, isHeavy: boolean): void {
    const idx = this.enemies.indexOf(e);
    if (idx === -1) return;

    e.hp -= amount;
    e.hitFlash = 1;
    e.squashX = 1.2;
    e.squashY = 0.84;

    const kbResist = e.kind === 'boss' ? 0.14 : e.kind === 'brute' ? 0.45 : 1;
    e.vx += knockX * kbResist;
    e.vy += knockY * kbResist;

    // Заряд сверхновой растёт от каждого попадания
    this.player.novaCharge = Math.min(100, this.player.novaCharge + (isHeavy ? 8 : 5));

    this.floatingTexts.push({
      x: e.x + (Math.random() - 0.5) * 14,
      y: e.y - e.radius - 4,
      vy: -56,
      text: `${Math.round(amount)}`,
      color: isHeavy ? '#ffd37a' : '#f2e8d5',
      life: 0.52,
      maxLife: 0.52,
      scale: isHeavy ? 1.15 : 0.92,
    });

    this.spawnBurst(e.x, e.y, isHeavy ? 8 : 4, '#ffd37a', 150, 0.25, true);

    if (e.hp <= 0) {
      this.enemies.splice(idx, 1);
      this.kills += 1;
      const scoreReward = e.kind === 'boss' ? 1200 : e.kind === 'brute' ? 140 : e.kind === 'moth' ? 95 : 55;
      this.score += scoreReward;

      this.scorches.push({
        x: e.x,
        y: e.y,
        radius: e.radius * 1.1,
        life: 6,
        maxLife: 6,
        kind: 'ash',
      });

      this.spawnBurst(e.x, e.y, e.kind === 'boss' ? 40 : 16, e.kind === 'moth' ? '#d9466e' : '#ff7b29', e.kind === 'boss' ? 320 : 195, 0.5, true);
      this.spawnRing(e.x, e.y, e.radius * 2.5, '#f0b148', e.kind === 'boss' ? 6 : 2.5, 0.34);

      if (e.kind === 'boss') {
        this.hitstopTimer = 0.08;
        this.shakeIntensity = Math.max(this.shakeIntensity, 18);
      } else if (e.kind === 'brute') {
        this.hitstopTimer = 0.04;
        this.shakeIntensity = Math.max(this.shakeIntensity, 7.5);
      } else {
        this.shakeIntensity = Math.max(this.shakeIntensity, 3.2);
      }

      // Выпадение янтарных Искр опыта
      const orbCount = e.kind === 'boss' ? 14 : e.kind === 'brute' ? 3 : e.kind === 'moth' ? 2 : 1;
      for (let k = 0; k < orbCount; k++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 65 + Math.random() * 110;
        this.sparks.push({
          x: e.x,
          y: e.y,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          value: e.kind === 'boss' ? 3 : 2,
          life: 14,
          bobPhase: Math.random() * Math.PI * 2,
          isHeal: false,
        });
      }
      // Редкий шанс на сферу исцеления с жука
      if (e.kind === 'brute' && this.player.hp < this.player.maxHp && Math.random() < 0.28) {
        this.sparks.push({
          x: e.x,
          y: e.y,
          vx: 0,
          vy: -60,
          value: 0,
          life: 16,
          bobPhase: 0,
          isHeal: true,
        });
      }

      this.sound.playKill();
      this.updateBestRecords();
    } else {
      this.sound.playHit(isHeavy);
    }
  }

  private hurtPlayer(sourceX: number, sourceY: number): void {
    const p = this.player;
    if (p.invulnTimer > 0 || p.dashTimer > 0) return;

    p.hp = Math.max(0, p.hp - 1);
    p.invulnTimer = 0.95;
    p.hitFlash = 1;
    this.damageFlash = 0.85;
    this.hitstopTimer = 0.05;
    this.shakeIntensity = Math.max(this.shakeIntensity, 12);

    const dx = p.x - sourceX;
    const dy = p.y - sourceY;
    const d = Math.hypot(dx, dy) || 1;
    p.vx += (dx / d) * 320;
    p.vy += (dy / d) * 320;

    this.spawnBurst(p.x, p.y, 16, '#df5440', 200, 0.42, true);
    this.sound.playPlayerHurt();
    this.emitHud(true);

    if (p.hp <= 0) {
      this.finishGameOver();
    }
  }

  private spawnProjectile(opts: {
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
  }): void {
    const slot = this.projectiles.find((pr) => !pr.active);
    if (!slot) return;
    slot.active = true;
    slot.fromPlayer = opts.fromPlayer;
    slot.x = opts.x;
    slot.y = opts.y;
    slot.vx = opts.vx;
    slot.vy = opts.vy;
    slot.radius = opts.radius;
    slot.damage = opts.damage;
    slot.life = opts.life;
    slot.pierceLeft = opts.pierceLeft;
    slot.ricochetLeft = opts.ricochetLeft;
    slot.hitEnemyIds = [];
    slot.angle = Math.atan2(opts.vy, opts.vx);
  }

  private updateProjectiles(dt: number): void {
    const p = this.player;

    for (const pr of this.projectiles) {
      if (!pr.active) continue;
      pr.life -= dt;
      if (pr.life <= 0) {
        pr.active = false;
        continue;
      }

      const prevX = pr.x;
      const prevY = pr.y;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      // Проверка столкновения со стенами двора и колоннами
      let bounced = false;
      if (pr.x < WALL_PAD + pr.radius || pr.x > WORLD_W - WALL_PAD - pr.radius) {
        if (pr.ricochetLeft > 0) {
          pr.vx = -pr.vx;
          pr.x = clamp(pr.x, WALL_PAD + pr.radius, WORLD_W - WALL_PAD - pr.radius);
          pr.ricochetLeft -= 1;
          pr.angle = Math.atan2(pr.vy, pr.vx);
          bounced = true;
        } else {
          pr.active = false;
          this.spawnBurst(pr.x, pr.y, 4, pr.fromPlayer ? '#ffd37a' : '#df5440', 95, 0.2, true);
          continue;
        }
      }
      if (pr.y < WALL_PAD + pr.radius || pr.y > WORLD_H - WALL_PAD - pr.radius) {
        if (pr.ricochetLeft > 0) {
          pr.vy = -pr.vy;
          pr.y = clamp(pr.y, WALL_PAD + pr.radius, WORLD_H - WALL_PAD - pr.radius);
          pr.ricochetLeft -= 1;
          pr.angle = Math.atan2(pr.vy, pr.vx);
          bounced = true;
        } else {
          pr.active = false;
          this.spawnBurst(pr.x, pr.y, 4, pr.fromPlayer ? '#ffd37a' : '#df5440', 95, 0.2, true);
          continue;
        }
      }

      if (!bounced) {
        for (const pil of this.pillars) {
          if (
            pr.x + pr.radius > pil.x &&
            pr.x - pr.radius < pil.x + pil.w &&
            pr.y + pr.radius > pil.y &&
            pr.y - pr.radius < pil.y + pil.h
          ) {
            if (pr.ricochetLeft > 0) {
              const hitHorizontal = prevX + pr.radius <= pil.x || prevX - pr.radius >= pil.x + pil.w;
              if (hitHorizontal) pr.vx = -pr.vx;
              else pr.vy = -pr.vy;
              pr.x = prevX;
              pr.y = prevY;
              pr.ricochetLeft -= 1;
              pr.angle = Math.atan2(pr.vy, pr.vx);
              bounced = true;
              break;
            } else {
              pr.active = false;
              this.spawnBurst(pr.x, pr.y, 5, pr.fromPlayer ? '#f0b148' : '#df5440', 90, 0.2, true);
              break;
            }
          }
        }
      }
      if (!pr.active) continue;

      if (pr.fromPlayer) {
        for (let i = this.enemies.length - 1; i >= 0; i--) {
          const e = this.enemies[i];
          if (pr.hitEnemyIds.includes(e.id)) continue;
          if (distSq(pr.x, pr.y, e.x, e.y) <= (pr.radius + e.radius) ** 2) {
            pr.hitEnemyIds.push(e.id);
            const speed = Math.hypot(pr.vx, pr.vy) || 1;
            this.damageEnemy(e, pr.damage, (pr.vx / speed) * 165, (pr.vy / speed) * 165, false);
            if (pr.pierceLeft > 0) {
              pr.pierceLeft -= 1;
            } else {
              pr.active = false;
              break;
            }
          }
        }
      } else {
        if (distSq(pr.x, pr.y, p.x, p.y) <= (pr.radius + p.radius - 4) ** 2) {
          pr.active = false;
          this.hurtPlayer(pr.x, pr.y);
        }
      }
    }
  }

  private updateSparks(dt: number): void {
    const p = this.player;
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      s.bobPhase += dt * 5;
      if (s.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }

      s.vx *= Math.pow(0.06, dt);
      s.vy *= Math.pow(0.06, dt);

      const dx = p.x - s.x;
      const dy = p.y - s.y;
      const d = Math.hypot(dx, dy);

      if (d < p.pickupRadius && d > 0.01) {
        const pull = (1 - d / p.pickupRadius) * 580 + 180;
        s.vx += (dx / d) * pull * dt * 6;
        s.vy += (dy / d) * pull * dt * 6;
      }

      s.x = clamp(s.x + s.vx * dt, WALL_PAD + 14, WORLD_W - WALL_PAD - 14);
      s.y = clamp(s.y + s.vy * dt, WALL_PAD + 14, WORLD_H - WALL_PAD - 14);

      if (d <= p.radius + 14) {
        this.sparks.splice(i, 1);
        if (s.isHeal) {
          p.hp = Math.min(p.maxHp, p.hp + 1);
          this.spawnBurst(p.x, p.y, 12, '#6da672', 140, 0.35, true);
          this.floatingTexts.push({
            x: p.x,
            y: p.y - 26,
            vy: -42,
            text: '+1 здоровье',
            color: '#95d69a',
            life: 0.75,
            maxLife: 0.75,
            scale: 0.95,
          });
          this.sound.playLevelUp();
        } else {
          const bonusMult = 1 + (this.acquiredUpgrades.magnet ?? 0) * 0.2;
          const xpGain = s.value * bonusMult;
          this.xp += xpGain;
          this.sparksCollected += 1;
          this.score += 15;
          p.novaCharge = Math.min(100, p.novaCharge + 3.5);
          this.sound.playSpark();

          if (this.xp >= this.xpToNext) {
            this.xp -= this.xpToNext;
            this.level += 1;
            this.xpToNext = Math.round(this.xpToNext * 1.38 + 4);
            const choices = rollUpgrades(this.acquiredUpgrades, 3);
            if (choices.length > 0) {
              this.levelUpChoices = choices;
              this.state = 'LEVEL_UP';
              this.heldKeys.clear();
              this.mouseDown = false;
              this.sound.playLevelUp();
              this.emitHud(true);
              return;
            }
          }
        }
      }
    }
  }

  private updateParticles(dt: number): void {
    for (const pt of this.particles) {
      if (!pt.active) continue;
      pt.life -= dt;
      if (pt.life <= 0) {
        pt.active = false;
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      const damp = Math.pow(pt.drag, dt * 60);
      pt.vx *= damp;
      pt.vy *= damp;
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      const t = clamp(1 - r.life / r.maxLife, 0, 1);
      r.radius = Math.max(0, r.maxRadius * (1 - Math.pow(1 - t, 3)));
      if (r.life <= 0) this.rings.splice(i, 1);
    }

    for (let i = this.scorches.length - 1; i >= 0; i--) {
      this.scorches[i].life -= dt;
      if (this.scorches[i].life <= 0) this.scorches.splice(i, 1);
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.life -= dt;
      ft.y += ft.vy * dt;
      ft.vy *= Math.pow(0.18, dt);
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }
  }

  private resolveArenaCollision(entity: { x: number; y: number; radius: number }): boolean {
    let hit = false;
    const minX = WALL_PAD + entity.radius;
    const maxX = WORLD_W - WALL_PAD - entity.radius;
    const minY = WALL_PAD + entity.radius;
    const maxY = WORLD_H - WALL_PAD - entity.radius;

    if (entity.x < minX) {
      entity.x = minX;
      hit = true;
    } else if (entity.x > maxX) {
      entity.x = maxX;
      hit = true;
    }
    if (entity.y < minY) {
      entity.y = minY;
      hit = true;
    } else if (entity.y > maxY) {
      entity.y = maxY;
      hit = true;
    }

    for (const pil of this.pillars) {
      const nearestX = clamp(entity.x, pil.x, pil.x + pil.w);
      const nearestY = clamp(entity.y, pil.y, pil.y + pil.h);
      const dx = entity.x - nearestX;
      const dy = entity.y - nearestY;
      const d2 = dx * dx + dy * dy;
      if (d2 < entity.radius * entity.radius) {
        hit = true;
        const d = Math.sqrt(d2);
        if (d > 0.001) {
          const push = entity.radius - d;
          entity.x += (dx / d) * push;
          entity.y += (dy / d) * push;
        } else {
          entity.y = pil.y - entity.radius;
        }
      }
    }

    return hit;
  }

  private spawnBurst(x: number, y: number, count: number, color: string, speed: number, life: number, glow: boolean): void {
    let spawned = 0;
    for (const pt of this.particles) {
      if (pt.active) continue;
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.3 + Math.random() * 0.75);
      pt.active = true;
      pt.x = x;
      pt.y = y;
      pt.vx = Math.cos(a) * spd;
      pt.vy = Math.sin(a) * spd;
      pt.size = 2.5 + Math.random() * 4;
      pt.life = life * (0.65 + Math.random() * 0.5);
      pt.maxLife = pt.life;
      pt.color = color;
      pt.drag = 0.9;
      pt.glow = glow;
      spawned += 1;
      if (spawned >= count) break;
    }
  }

  private spawnRing(x: number, y: number, maxRadius: number, color: string, lineWidth: number, duration: number): void {
    this.rings.push({
      x,
      y,
      radius: 10,
      maxRadius,
      life: duration,
      maxLife: duration,
      color,
      lineWidth,
    });
  }

  private updateBestRecords(): void {
    let changed = false;
    if (this.score > this.save.bestScore) {
      this.save.bestScore = this.score;
      changed = true;
    }
    if (this.wave > this.save.bestWave) {
      this.save.bestWave = this.wave;
      changed = true;
    }
    if (changed) persistSave(this.save);
  }

  private finishVictory(): void {
    this.save.runsCompleted += 1;
    this.save.totalSparks += this.sparksCollected;
    this.updateBestRecords();
    persistSave(this.save);
    this.state = 'VICTORY';
    this.heldKeys.clear();
    this.mouseDown = false;
    this.sound.playVictory();
    this.emitHud(true);
  }

  private finishGameOver(): void {
    this.save.totalSparks += this.sparksCollected;
    this.updateBestRecords();
    persistSave(this.save);
    this.state = 'GAME_OVER';
    this.heldKeys.clear();
    this.mouseDown = false;
    this.emitHud(true);
  }

  // ===================== ОТРИСОВКА КАДРА =====================

  private render(): void {
    const ctx = this.ctx;

    // Фон вокруг двора
    ctx.fillStyle = '#0e191c';
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Сдвиг камеры при тряске
    const shakeX = (Math.random() - 0.5) * this.shakeIntensity * 2;
    const shakeY = (Math.random() - 0.5) * this.shakeIntensity * 2;

    ctx.save();
    ctx.translate(this.worldOffsetX + shakeX, this.worldOffsetY + shakeY);
    ctx.scale(this.worldScale, this.worldScale);

    // 1. Запечённый пол оранжереи
    if (this.floorCache) {
      ctx.drawImage(this.floorCache, 0, 0);
    }

    // 2. Анимированная рябь в бассейнах
    this.renderWaterRipples(ctx);

    // 3. Следы огня и пепла
    this.renderScorches(ctx);

    // 4. Телеграфы атак (под сущностями для идеальной читаемости)
    this.renderTelegraphs(ctx);

    // 5. Ударные кольца
    for (const r of this.rings) {
      const alpha = clamp(r.life / r.maxLife, 0, 1);
      const radius = Math.max(0, r.radius);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.lineWidth * alpha + 1;
      ctx.beginPath();
      ctx.arc(r.x, r.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Искры опыта и сферы здоровья
    this.renderSparks(ctx);

    // 7. Тени и шлейфы рывка игрока
    this.renderPlayerAfterimages(ctx);

    // 8. Враги
    for (const e of this.enemies) {
      this.renderEnemy(ctx, e);
    }

    // 9. Игрок (Хранитель Светоча)
    this.renderPlayer(ctx);

    // 10. Снаряды
    this.renderProjectiles(ctx);

    // 11. Каменные колонны и мерцающие жаровни
    this.renderPillars(ctx);

    // 12. Частицы искр и дыма
    this.renderParticles(ctx);

    // 13. Мягкий свет лампады и жаровен (аддитивное свечение)
    this.renderLighting(ctx);

    // 14. Плавающие числа урона
    this.renderFloatingTexts(ctx);

    // 15. Атмосферные светлячки
    this.renderFireflies(ctx);

    // 16. Прицел (автозахват цели или ручное перекрестие)
    if (this.state === 'PLAYING') {
      if (this.autoAim) {
        this.renderAutoAimLock(ctx);
      } else if (this.usingMouse) {
        this.renderReticle(ctx);
      }
    }

    ctx.restore();
  }

  private renderWaterRipples(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const pool of this.pools) {
      const rx = pool.x + pool.w * 0.52;
      const ry = pool.y + pool.h * 0.48;
      const pulse = (this.globalTime * 0.45) % 1;
      ctx.strokeStyle = `rgba(240, 177, 72, ${(1 - pulse) * 0.22})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(rx, ry, 10 + pulse * 36, 7 + pulse * 22, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Отражение факелов
      const glow = ctx.createRadialGradient(rx, ry, 4, rx, ry, 58);
      glow.addColorStop(0, 'rgba(240, 177, 72, 0.14)');
      glow.addColorStop(1, 'rgba(240, 177, 72, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(pool.x, pool.y, pool.w, pool.h);
    }
    ctx.restore();
  }

  private renderScorches(ctx: CanvasRenderingContext2D): void {
    for (const sc of this.scorches) {
      const alpha = Math.max(0, sc.life / sc.maxLife);
      if (sc.kind === 'scorch') {
        const g = ctx.createRadialGradient(sc.x, sc.y, 2, sc.x, sc.y, sc.radius);
        g.addColorStop(0, `rgba(255, 195, 92, ${alpha * 0.5})`);
        g.addColorStop(0.55, `rgba(223, 84, 64, ${alpha * 0.35})`);
        g.addColorStop(1, 'rgba(223, 84, 64, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(sc.x, sc.y, sc.radius, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(14, 18, 20, ${alpha * 0.36})`;
        ctx.beginPath();
        ctx.ellipse(sc.x, sc.y, sc.radius, sc.radius * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private renderTelegraphs(ctx: CanvasRenderingContext2D): void {
    for (const e of this.enemies) {
      if (e.phase !== 'windup') continue;
      if (e.kind === 'brute') {
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.rotate(e.telegraphAngle);
        const pulse = 1 - Math.max(0, e.phaseTimer / 0.65);
        ctx.fillStyle = `rgba(240, 130, 52, ${0.14 + pulse * 0.22})`;
        ctx.fillRect(0, -e.radius * 0.9, e.telegraphLength, e.radius * 1.8);
        ctx.strokeStyle = `rgba(255, 198, 92, ${0.45 + pulse * 0.45})`;
        ctx.lineWidth = 2;
        ctx.strokeRect(0, -e.radius * 0.9, e.telegraphLength, e.radius * 1.8);
        ctx.restore();
      } else if (e.kind === 'boss' && e.patternIndex % 3 === 1) {
        const pulse = clamp(1 - e.phaseTimer / 0.85, 0, 1);
        ctx.save();
        ctx.strokeStyle = `rgba(255, 123, 41, ${0.45 + pulse * 0.4})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(e.x, e.y, 200, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = `rgba(223, 84, 64, ${0.08 + pulse * 0.14})`;
        ctx.beginPath();
        ctx.arc(e.x, e.y, Math.max(0, 200 * pulse), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  private renderSparks(ctx: CanvasRenderingContext2D): void {
    for (const s of this.sparks) {
      const bob = Math.sin(s.bobPhase) * 3.5;
      const sy = s.y + bob;
      ctx.save();
      if (s.isHeal) {
        ctx.fillStyle = 'rgba(109, 166, 114, 0.3)';
        ctx.beginPath();
        ctx.arc(s.x, sy, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#87d18c';
        ctx.strokeStyle = '#142617';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(s.x, sy, 8.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // Крест здоровья
        ctx.fillStyle = '#f2fbe9';
        ctx.fillRect(s.x - 1.5, sy - 4.5, 3, 9);
        ctx.fillRect(s.x - 4.5, sy - 1.5, 9, 3);
      } else {
        ctx.fillStyle = 'rgba(240, 177, 72, 0.25)';
        ctx.beginPath();
        ctx.arc(s.x, sy, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.translate(s.x, sy);
        ctx.rotate(Math.PI / 4 + Math.sin(s.bobPhase * 0.5) * 0.2);
        ctx.fillStyle = '#ffd37a';
        ctx.strokeStyle = '#3a2610';
        ctx.lineWidth = 1.6;
        ctx.fillRect(-5, -5, 10, 10);
        ctx.strokeRect(-5, -5, 10, 10);
      }
      ctx.restore();
    }
  }

  private renderPlayerAfterimages(ctx: CanvasRenderingContext2D): void {
    for (const img of this.player.afterimages) {
      ctx.save();
      ctx.globalAlpha = img.alpha * 0.45;
      ctx.fillStyle = '#f0b148';
      ctx.beginPath();
      ctx.arc(img.x, img.y, this.player.radius * 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    ctx.save();
    ctx.translate(p.x, p.y);

    // Дуга перезарядки рывка под ногами
    if (p.dashCooldown > 0) {
      const total = BASE_DASH_COOLDOWN * p.dashCooldownMultiplier;
      const ratio = 1 - clamp(p.dashCooldown / total, 0, 1);
      ctx.strokeStyle = 'rgba(240, 177, 72, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 9, -Math.PI / 2, -Math.PI / 2 + ratio * Math.PI * 2);
      ctx.stroke();
    } else if (p.novaCharge >= 100) {
      // Тонкий золотой ободок, когда готова Сверхновая
      const pulse = 0.35 + Math.sin(this.globalTime * 5) * 0.2;
      ctx.strokeStyle = `rgba(255, 211, 122, ${pulse})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius + 10, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Контактная тень
    ctx.fillStyle = 'rgba(8, 14, 16, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, p.radius - 2, p.radius * 0.92, p.radius * 0.48, 0, 0, Math.PI * 2);
    ctx.fill();

    // Мерцание неуязвимости после удара
    if (p.invulnTimer > 0 && p.dashTimer <= 0 && Math.floor(this.globalTime * 18) % 2 === 0) {
      ctx.globalAlpha = 0.5;
    }

    const bob = Math.sin(p.walkPhase) * 1.8;
    ctx.scale(p.squashX, p.squashY);

    // Посох-лампада, направленный к прицелу
    ctx.save();
    ctx.rotate(p.aimAngle);
    ctx.strokeStyle = '#6f4e2b';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(4, 0);
    ctx.lineTo(28, 0);
    ctx.stroke();

    // Фонарь на конце посоха
    ctx.fillStyle = '#e0a444';
    ctx.strokeStyle = '#1b140d';
    ctx.lineWidth = 1.6;
    ctx.fillRect(24, -6, 10, 12);
    ctx.strokeRect(24, -6, 10, 12);
    ctx.fillStyle = '#fff0b8';
    ctx.beginPath();
    ctx.arc(29, 0, 3.8 + Math.sin(this.globalTime * 16) * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Плащ Хранителя (цвет слоновой кости с чёткой тёмной обводкой)
    ctx.fillStyle = p.hitFlash > 0.3 ? '#ffffff' : '#ede0c8';
    ctx.strokeStyle = '#141c1e';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(0, bob, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Капюшон / бронзовое оплечье
    ctx.fillStyle = p.hitFlash > 0.3 ? '#ffffff' : '#355052';
    ctx.beginPath();
    ctx.arc(0, bob - 2, p.radius * 0.66, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Светящиеся янтарные глаза в направлении прицела
    const gx = Math.cos(p.aimAngle) * 5;
    const gy = Math.sin(p.aimAngle) * 5;
    ctx.fillStyle = '#ffd37a';
    ctx.beginPath();
    ctx.arc(gx - 2.5, bob + gy - 1, 2.2, 0, Math.PI * 2);
    ctx.arc(gx + 2.5, bob + gy - 1, 2.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private renderEnemy(ctx: CanvasRenderingContext2D, e: Enemy): void {
    ctx.save();
    ctx.translate(e.x, e.y);

    // Контактная тень
    ctx.fillStyle = 'rgba(8, 12, 14, 0.45)';
    ctx.beginPath();
    ctx.ellipse(0, e.radius * 0.78, e.radius * 0.9, e.radius * 0.44, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.scale(e.squashX, e.squashY);

    const flash = e.hitFlash > 0.25;
    ctx.strokeStyle = '#111618';
    ctx.lineWidth = 2.4;

    if (e.kind === 'crawler') {
      const wobble = Math.sin(e.animPhase) * 2;
      ctx.fillStyle = flash ? '#fff6e0' : '#2e2433';
      ctx.beginPath();
      ctx.arc(0, wobble, e.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Алые глаза ползуна
      ctx.fillStyle = e.phase === 'windup' ? '#ffdd75' : '#eb5440';
      ctx.beginPath();
      ctx.arc(-5, wobble - 3, 2.8, 0, Math.PI * 2);
      ctx.arc(5, wobble - 3, 2.8, 0, Math.PI * 2);
      ctx.fill();
    } else if (e.kind === 'brute') {
      // Тяжёлый панцирь Угольного жука
      ctx.fillStyle = flash ? '#fff6e0' : '#2d2825';
      ctx.beginPath();
      ctx.ellipse(0, 0, e.radius * 1.05, e.radius * 0.92, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Раскалённые трещины на спине
      ctx.strokeStyle = e.phase === 'windup' ? '#ffd37a' : e.phase === 'stunned' ? '#7a8a8e' : '#ff7b29';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(-e.radius * 0.55, 0);
      ctx.lineTo(0, -4);
      ctx.lineTo(e.radius * 0.55, 0);
      ctx.moveTo(0, -4);
      ctx.lineTo(0, e.radius * 0.5);
      ctx.stroke();

      // Малая полоса здоровья над жуком
      if (e.hp < e.maxHp) {
        this.renderMiniBar(ctx, 0, -e.radius - 10, 38, e.hp / e.maxHp, '#ff7b29');
      }
    } else if (e.kind === 'moth') {
      const flap = Math.sin(e.animPhase * 1.7) * 5;
      // Крылья
      ctx.fillStyle = flash ? '#fff6e0' : '#3a2c44';
      ctx.beginPath();
      ctx.ellipse(-14, flap * 0.4, 14, 9, -0.35, 0, Math.PI * 2);
      ctx.ellipse(14, flap * 0.4, 14, 9, 0.35, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Тело моли
      ctx.fillStyle = flash ? '#fff6e0' : '#241b2c';
      ctx.beginPath();
      ctx.ellipse(0, 0, 9, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Светящаяся печать перед выстрелом
      const eyeR = e.phase === 'windup' ? 5.5 + Math.sin(this.globalTime * 28) * 1.4 : 3.4;
      ctx.fillStyle = '#e04f7a';
      ctx.beginPath();
      ctx.arc(0, -2, eyeR, 0, Math.PI * 2);
      ctx.fill();

      if (e.hp < e.maxHp) {
        this.renderMiniBar(ctx, 0, -e.radius - 10, 30, e.hp / e.maxHp, '#e04f7a');
      }
    } else if (e.kind === 'boss') {
      // Хранитель Пепла: массивный базальтово-бронзовый страж
      ctx.fillStyle = flash ? '#fff6e0' : '#272323';
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = (k * Math.PI) / 4 + this.globalTime * 0.12;
        const r = e.radius + (k % 2 === 0 ? 4 : -2);
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Бронзовая оправа и ядро
      ctx.strokeStyle = '#c89140';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, e.radius * 0.65, 0, Math.PI * 2);
      ctx.stroke();

      const coreGlow = e.phase === 'windup' ? '#ffd37a' : '#df5440';
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 14 + Math.sin(this.globalTime * 8) * 2, 0, Math.PI * 2);
      ctx.fill();

      // Три вращающихся огонька стража
      for (let k = 0; k < 3; k++) {
        const a = this.globalTime * 1.9 + (k * Math.PI * 2) / 3;
        ctx.fillStyle = '#ff9940';
        ctx.beginPath();
        ctx.arc(Math.cos(a) * (e.radius + 14), Math.sin(a) * (e.radius + 14), 5.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private renderMiniBar(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    width: number,
    ratio: number,
    color: string
  ): void {
    ctx.fillStyle = 'rgba(10, 16, 18, 0.78)';
    ctx.fillRect(cx - width / 2, cy, width, 4.5);
    ctx.fillStyle = color;
    ctx.fillRect(cx - width / 2 + 1, cy + 1, Math.max(0, (width - 2) * ratio), 2.5);
  }

  private renderProjectiles(ctx: CanvasRenderingContext2D): void {
    for (const pr of this.projectiles) {
      if (!pr.active) continue;
      ctx.save();
      ctx.translate(pr.x, pr.y);
      if (pr.fromPlayer) {
        ctx.rotate(pr.angle);
        ctx.fillStyle = 'rgba(255, 209, 112, 0.28)';
        ctx.beginPath();
        ctx.ellipse(-4, 0, 15, 7, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe29c';
        ctx.strokeStyle = '#633c10';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(10, 0);
        ctx.lineTo(-6, -4.5);
        ctx.lineTo(-3, 0);
        ctx.lineTo(-6, 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(223, 84, 64, 0.34)';
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius + 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f25c54';
        ctx.strokeStyle = '#2d0c0b';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffd1d1';
        ctx.beginPath();
        ctx.arc(-2, -2, pr.radius * 0.34, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private renderPillars(ctx: CanvasRenderingContext2D): void {
    for (const pil of this.pillars) {
      // Длинная мягкая тень от колонны
      ctx.fillStyle = 'rgba(8, 14, 16, 0.42)';
      ctx.fillRect(pil.x + 12, pil.y + 14, pil.w, pil.h);

      // Боковая стена (объёмный вид сверху 3/4)
      ctx.fillStyle = '#534535';
      ctx.fillRect(pil.x, pil.y, pil.w, pil.h);

      // Верхняя крышка песчаника
      ctx.fillStyle = '#8b7556';
      ctx.fillRect(pil.x, pil.y, pil.w, pil.h - 14);

      // Рельефная кайма
      ctx.strokeStyle = '#b49c74';
      ctx.lineWidth = 2;
      ctx.strokeRect(pil.x + 5, pil.y + 5, pil.w - 10, pil.h - 24);

      // Контур
      ctx.strokeStyle = '#151c1d';
      ctx.lineWidth = 2.6;
      ctx.strokeRect(pil.x, pil.y, pil.w, pil.h);

      // Жаровня на четырёх главных колоннах
      if (pil.hasBrazier) {
        const bx = pil.x + pil.w / 2;
        const by = pil.y + (pil.h - 14) / 2;
        const flicker = Math.sin(this.globalTime * 11 + pil.brazierPhase) * 2;
        ctx.fillStyle = '#3a2d20';
        ctx.beginPath();
        ctx.arc(bx, by, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#c89140';
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = '#ff9838';
        ctx.beginPath();
        ctx.arc(bx, by - 1, 7.5 + flicker * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffe59c';
        ctx.beginPath();
        ctx.arc(bx, by - 2, 3.8 + flicker * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private renderParticles(ctx: CanvasRenderingContext2D): void {
    for (const pt of this.particles) {
      if (!pt.active) continue;
      const alpha = Math.max(0, pt.life / pt.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (0.4 + alpha * 0.6), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderLighting(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Тёплое пятно от лампады игрока
    const pGlow = ctx.createRadialGradient(this.player.x, this.player.y, 12, this.player.x, this.player.y, 210);
    pGlow.addColorStop(0, 'rgba(245, 186, 84, 0.17)');
    pGlow.addColorStop(0.55, 'rgba(240, 148, 56, 0.05)');
    pGlow.addColorStop(1, 'rgba(240, 148, 56, 0)');
    ctx.fillStyle = pGlow;
    ctx.beginPath();
    ctx.arc(this.player.x, this.player.y, 210, 0, Math.PI * 2);
    ctx.fill();

    // Мерцающий свет четырёх жаровен
    for (const pil of this.pillars) {
      if (!pil.hasBrazier) continue;
      const bx = pil.x + pil.w / 2;
      const by = pil.y + (pil.h - 14) / 2;
      const radius = 148 + Math.sin(this.globalTime * 7 + pil.brazierPhase) * 10;
      const bGlow = ctx.createRadialGradient(bx, by, 8, bx, by, radius);
      bGlow.addColorStop(0, 'rgba(255, 168, 66, 0.16)');
      bGlow.addColorStop(1, 'rgba(255, 140, 48, 0)');
      ctx.fillStyle = bGlow;
      ctx.beginPath();
      ctx.arc(bx, by, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private renderFloatingTexts(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.textAlign = 'center';
    for (const ft of this.floatingTexts) {
      const alpha = Math.max(0, ft.life / ft.maxLife);
      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(14 * ft.scale)}px "JetBrains Mono", monospace`;
      ctx.fillStyle = '#0e1618';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.restore();
  }

  private renderFireflies(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    for (const f of this.ambientFireflies) {
      const a = 0.25 + (Math.sin(f.phase * 1.4) + 1) * 0.28;
      ctx.fillStyle = `rgba(255, 222, 138, ${a})`;
      ctx.beginPath();
      ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderReticle(ctx: CanvasRenderingContext2D): void {
    const mx = this.mouseWorldX;
    const my = this.mouseWorldY;
    ctx.save();
    ctx.translate(mx, my);
    ctx.strokeStyle = 'rgba(255, 225, 152, 0.85)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-15, 0);
    ctx.lineTo(-6, 0);
    ctx.moveTo(6, 0);
    ctx.lineTo(15, 0);
    ctx.moveTo(0, -15);
    ctx.lineTo(0, -6);
    ctx.moveTo(0, 6);
    ctx.lineTo(0, 15);
    ctx.stroke();
    ctx.restore();
  }

  private renderAutoAimLock(ctx: CanvasRenderingContext2D): void {
    if (this.lockedTargetId === null) return;
    const target = this.enemies.find((e) => e.id === this.lockedTargetId);
    if (!target) return;

    const r = Math.max(12, target.radius + 9 + Math.sin(this.globalTime * 10) * 1.8);
    ctx.save();
    ctx.translate(target.x, target.y);
    ctx.strokeStyle = 'rgba(255, 215, 118, 0.85)';
    ctx.lineWidth = 2;

    // Четыре угловые скобки захвата вокруг цели
    for (let i = 0; i < 4; i++) {
      ctx.save();
      ctx.rotate(this.globalTime * 1.2 + (i * Math.PI) / 2);
      ctx.beginPath();
      ctx.arc(0, 0, r, -0.32, 0.32);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  private emitHud(force: boolean): void {
    if (!force && !this.onHudUpdate) return;
    const bossEntity = this.enemies.find((e) => e.kind === 'boss') ?? null;
    const dashTotal = BASE_DASH_COOLDOWN * this.player.dashCooldownMultiplier;
    const dashRatio = 1 - clamp(this.player.dashCooldown / dashTotal, 0, 1);

    this.onHudUpdate({
      state: this.state,
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      score: this.score,
      bestScore: this.save.bestScore,
      bestWave: this.save.bestWave,
      wave: this.wave,
      totalWaves: TOTAL_WAVES,
      endless: this.endless,
      enemiesRemaining: this.enemies.length + this.waveSpawnQueue.length,
      waveBanner: this.waveBanner,
      level: this.level,
      xp: this.xp,
      xpToNext: this.xpToNext,
      sparksCollected: this.sparksCollected,
      novaCharge: Math.round(this.player.novaCharge),
      dashReady: this.player.dashCooldown <= 0,
      dashCooldownRatio: dashRatio,
      muted: this.sound.isMuted(),
      autoAim: this.autoAim,
      boss: bossEntity
        ? {
            name: 'Хранитель Пепла',
            hp: Math.max(0, Math.round(bossEntity.hp)),
            maxHp: bossEntity.maxHp,
          }
        : null,
      levelUpChoices: this.levelUpChoices,
      acquiredUpgrades: { ...this.acquiredUpgrades },
      kills: this.kills,
      elapsedSeconds: Math.floor(this.elapsedSeconds),
      damageFlash: this.damageFlash,
    });
  }
}
