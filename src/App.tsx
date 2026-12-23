/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect, useRef, useState } from 'react';
import { Crosshair, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import titleArtUrl from './assets/images/svetoch_title_courtyard_1798066035965.jpg';
import { DesktopInstallControl, OfflineNotice } from './components/DesktopInstallControl';
import { RelicIcon } from './components/RelicIcon';
import { TitleSvgLockup } from './components/TitleSvgLockup';
import { SvetochEngine } from './game/engine';
import type { HudSnapshot } from './game/types';

const INITIAL_HUD: HudSnapshot = {
  state: 'TITLE_MENU',
  hp: 6,
  maxHp: 6,
  score: 0,
  bestScore: 0,
  bestWave: 1,
  wave: 1,
  totalWaves: 5,
  endless: false,
  enemiesRemaining: 0,
  waveBanner: null,
  level: 1,
  xp: 0,
  xpToNext: 8,
  sparksCollected: 0,
  novaCharge: 100,
  dashReady: true,
  dashCooldownRatio: 1,
  muted: false,
  autoAim: true,
  boss: null,
  levelUpChoices: [],
  acquiredUpgrades: {},
  kills: 0,
  elapsedSeconds: 0,
  damageFlash: 0,
};

const TITLE_ART_URL = titleArtUrl;

const AMBIENT_EMBERS = [
  { left: '62%', bottom: '12%', drift: '28px', dur: '7s', delay: '0s', size: 4 },
  { left: '74%', bottom: '20%', drift: '-18px', dur: '8.5s', delay: '1.2s', size: 3 },
  { left: '54%', bottom: '8%', drift: '35px', dur: '6.8s', delay: '2.4s', size: 3 },
  { left: '84%', bottom: '16%', drift: '-24px', dur: '9s', delay: '0.8s', size: 4 },
  { left: '68%', bottom: '6%', drift: '20px', dur: '7.6s', delay: '3.2s', size: 3 },
  { left: '48%', bottom: '18%', drift: '15px', dur: '8s', delay: '1.9s', size: 2.5 },
  { left: '79%', bottom: '10%', drift: '-14px', dur: '7.2s', delay: '4.1s', size: 3 },
  { left: '58%', bottom: '26%', drift: '24px', dur: '9.4s', delay: '2.9s', size: 2.5 },
];

function formatDuration(totalSeconds: number): string {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SvetochEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [artFailed, setArtFailed] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const engine = new SvetochEngine(canvas, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    engine.start();
    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const relicCount = Object.values(hud.acquiredUpgrades).reduce((acc, v) => acc + (v ?? 0), 0);
  const xpPct = Math.min(100, Math.round((hud.xp / Math.max(1, hud.xpToNext)) * 100));

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#0e191c] text-[#f2e8d5]">
      {/* Изолированный canvas: игровое ядро 60 FPS не зависит от рендеров React */}
      <canvas
        ref={canvasRef}
        className={`block w-full h-full ${hud.state === 'PLAYING' && !hud.autoAim ? 'cursor-none' : 'cursor-default'}`}
      />

      {/* Мягкая виньетка при получении урона */}
      {hud.damageFlash > 0.02 && hud.state === 'PLAYING' && (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background: `radial-gradient(circle, transparent 48%, rgba(212, 62, 46, ${hud.damageFlash * 0.45}) 100%)`,
          }}
        />
      )}

      {/* ===================== ТИТУЛЬНЫЙ ЭКРАН ===================== */}
      {hud.state === 'TITLE_MENU' && (
        <div className="absolute inset-0 z-20 flex items-center overflow-hidden bg-[#0e191c]">
          {/* Арт затонувшей оранжереи */}
          {!artFailed ? (
            <img
              src={TITLE_ART_URL}
              alt="Затонувшая оранжерея с золотыми лампадами в сумерках"
              referrerPolicy="no-referrer"
              onError={() => setArtFailed(true)}
              className="absolute inset-0 w-full h-full object-cover object-right select-none"
            />
          ) : (
            <div
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse at 74% 52%, rgba(224,158,64,0.22), rgba(21,36,39,0.92) 55%, #0e191c 100%)',
              }}
            />
          )}

          {/* Затемняющий градиент слева для спокойного негативного пространства */}
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0d181b]/95 via-[#0d181b]/72 to-[#0d181b]/10" />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d181b]/80 via-transparent to-[#0d181b]/30" />

          {/* Летящие тёплые искры поверх иллюстрации */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
            {AMBIENT_EMBERS.map((e, i) => (
              <span
                key={i}
                className="ember-particle absolute rounded-full bg-[#ffd37a]"
                style={
                  {
                    left: e.left,
                    bottom: e.bottom,
                    width: `${e.size}px`,
                    height: `${e.size}px`,
                    boxShadow: '0 0 8px rgba(255, 198, 92, 0.9)',
                    '--drift-x': e.drift,
                    '--duration': e.dur,
                    '--delay': e.delay,
                  } as React.CSSProperties
                }
              />
            ))}
          </div>

          {/* Основной контент в спокойной левой зоне */}
          <div className="relative z-10 flex flex-col items-start px-8 sm:px-14 lg:px-20 max-w-2xl">
            <TitleSvgLockup />

            <p className="mt-5 text-[15px] sm:text-base leading-relaxed text-[#dfd2ba] max-w-[44ch]">
              Защитите оранжерею от пепельных тварей: бейте светом лампады, уклоняйтесь
              рывком со вспышкой и собирайте реликвии между волнами.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-6">
              <button
                type="button"
                onClick={() => engineRef.current?.startNewRun()}
                className="group inline-flex items-center gap-3 px-8 py-3.5 rounded-md bg-[#e8a841] text-[#141a18] font-semibold text-base tracking-wide whitespace-nowrap shrink-0 transition-transform duration-150 hover:bg-[#f5be5d] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd37a] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0d181b] cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Начать игру
              </button>

              <button
                type="button"
                onClick={() => engineRef.current?.toggleMute()}
                aria-label={hud.muted ? 'Включить звук' : 'Выключить звук'}
                className="inline-flex items-center gap-2 text-sm text-[#cbb999] hover:text-[#fff1c7] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:underline"
              >
                {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                <span>{hud.muted ? 'Звук выкл.' : 'Звук вкл.'}</span>
              </button>

              <DesktopInstallControl />
            </div>

            {/* Спокойная строка рекорда и управления без рамок и капсул */}
            <div className="mt-8 flex flex-col gap-2 text-xs sm:text-[13px] text-[#b4a78f]">
              {hud.bestScore > 0 && (
                <div className="font-mono tabular-nums tracking-wide text-[#e0c48a]">
                  Рекорд: {hud.bestScore.toLocaleString('ru-RU')}
                  <span className="mx-2 text-[#736957]" aria-hidden="true">·</span>
                  Лучшая волна: {hud.bestWave}
                </div>
              )}
              <div className="tracking-wide">
                WASD Движение
                <span className="mx-2 text-[#6e6a5f]" aria-hidden="true">·</span>
                Автоприцел (F)
                <span className="mx-2 text-[#6e6a5f]" aria-hidden="true">·</span>
                Space Рывок
                <span className="mx-2 text-[#6e6a5f]" aria-hidden="true">·</span>
                ПКМ / E Волна
                <span className="mx-2 text-[#6e6a5f]" aria-hidden="true">·</span>
                Esc Пауза
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== ИГРОВОЙ HUD (МИНИМАЛЬНОЕ ПЕРЕКРЫТИЕ) ===================== */}
      {hud.state !== 'TITLE_MENU' && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-4 sm:p-5">
          {/* Верхний периметр */}
          <div className="flex items-start justify-between gap-4">
            {/* Здоровье (фонарики) */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5" aria-label={`Здоровье ${hud.hp} из ${hud.maxHp}`}>
                {Array.from({ length: hud.maxHp }).map((_, i) => {
                  const active = i < hud.hp;
                  return (
                    <svg
                      key={i}
                      width="20"
                      height="24"
                      viewBox="0 0 20 24"
                      fill="none"
                      aria-hidden="true"
                      className="transition-opacity duration-150"
                      style={{ opacity: active ? 1 : 0.28 }}
                    >
                      <path d="M5 6L10 2L15 6H5Z" fill={active ? '#c89140' : '#4a5557'} />
                      <path
                        d="M5 7H15L14 19H6L5 7Z"
                        fill={active ? '#f4b54b' : '#1b2628'}
                        stroke={active ? '#ffe7a8' : '#4a5557'}
                        strokeWidth="1.4"
                      />
                      <path d="M4 19H16V21H4V19Z" fill={active ? '#9f702d' : '#3a4547'} />
                    </svg>
                  );
                })}
                <span className="ml-1.5 font-mono text-xs tabular-nums text-[#dfd2ba]">
                  {hud.hp}/{hud.maxHp}
                </span>
              </div>

              {/* Полоса опыта */}
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] tabular-nums text-[#e8b45c]">
                  Ур. {hud.level}
                </span>
                <div className="w-28 sm:w-36 h-1.5 bg-[#0a1214]/80 overflow-hidden rounded-sm">
                  <div
                    className="h-full bg-[#f0b148] transition-transform duration-150 origin-left"
                    style={{ transform: `scaleX(${xpPct / 100})` }}
                  />
                </div>
              </div>
            </div>

            {/* Центр: Волна и Босс */}
            <div className="flex flex-col items-center gap-1.5">
              <div className="font-mono text-xs sm:text-sm tabular-nums text-[#f2e8d5] tracking-wide">
                Волна {hud.wave}
                {!hud.endless && <span className="text-[#9e947e]">/{hud.totalWaves}</span>}
                <span className="mx-2 text-[#6b685e]" aria-hidden="true">·</span>
                <span className="text-[#cfc2a8]">Врагов: {hud.enemiesRemaining}</span>
              </div>

              {hud.boss && (
                <div className="flex flex-col items-center gap-1 mt-0.5">
                  <span className="font-display text-sm sm:text-base font-semibold tracking-wide text-[#ffd6a5]">
                    {hud.boss.name}
                  </span>
                  <div className="w-56 sm:w-72 h-2.5 bg-[#0b1113]/90 border border-[#c89140]/50 overflow-hidden rounded-sm">
                    <div
                      className="h-full bg-gradient-to-r from-[#df5440] to-[#ff9b42] transition-transform duration-100 origin-left"
                      style={{ transform: `scaleX(${Math.max(0, hud.boss.hp / hud.boss.maxHp)})` }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* Счёт и кнопки управления */}
            <div className="flex items-center gap-4">
              <div className="text-right font-mono tabular-nums">
                <div className="text-sm sm:text-base font-semibold text-[#ffe3a3]">
                  {hud.score.toLocaleString('ru-RU')}
                </div>
                <div className="text-[11px] text-[#9e947e]">
                  Рекорд {hud.bestScore.toLocaleString('ru-RU')}
                </div>
              </div>

              <div className="pointer-events-auto flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleAutoAim()}
                  title="Автоприцел и автоогонь (F)"
                  aria-label={hud.autoAim ? 'Выключить автоприцел' : 'Включить автоприцел'}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-mono whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0b148] ${
                    hud.autoAim
                      ? 'text-[#ffd37a] bg-[#2a3b38]/90 hover:bg-[#334844]'
                      : 'text-[#9e947e] hover:text-[#dfd2ba] hover:bg-[#1a2c30]/80'
                  }`}
                >
                  <Crosshair className="w-3.5 h-3.5" />
                  <span>{hud.autoAim ? 'Авто' : 'Ручн.'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.toggleMute()}
                  aria-label={hud.muted ? 'Включить звук' : 'Выключить звук'}
                  className="p-2 rounded-md text-[#dfd2ba] hover:text-[#ffd37a] hover:bg-[#1a2c30]/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0b148]"
                >
                  {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  type="button"
                  onClick={() => engineRef.current?.togglePause()}
                  aria-label={hud.state === 'PAUSED' ? 'Продолжить' : 'Пауза'}
                  className="p-2 rounded-md text-[#dfd2ba] hover:text-[#ffd37a] hover:bg-[#1a2c30]/80 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f0b148]"
                >
                  {hud.state === 'PAUSED' ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          {/* Всплывающий баннер волны (короткий, не мешает бою) */}
          {hud.waveBanner && hud.state === 'PLAYING' && (
            <div className="self-center -mt-20 font-display text-2xl sm:text-3xl font-bold tracking-wider text-[#ffe29e] drop-shadow-[0_2px_10px_rgba(0,0,0,0.9)]">
              {hud.waveBanner}
            </div>
          )}

          {/* Нижний периметр: Рывок и Сверхновая */}
          <div className="flex items-end justify-between gap-4">
            <div className="flex items-center gap-5">
              {/* Рывок */}
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2 text-[11px] font-mono text-[#cbb999]">
                  <span>Рывок</span>
                  <span className="text-[#8e887a]">Space</span>
                </div>
                <div className="w-24 h-1.5 bg-[#0a1214]/80 overflow-hidden rounded-sm">
                  <div
                    className={`h-full transition-transform duration-75 origin-left ${
                      hud.dashReady ? 'bg-[#ffe29e]' : 'bg-[#9b825e]'
                    }`}
                    style={{ transform: `scaleX(${hud.dashCooldownRatio})` }}
                  />
                </div>
              </div>

              {/* Сверхновая (кликабельная и по клавише E / ПКМ) */}
              <button
                type="button"
                onClick={() => engineRef.current?.triggerNovaFromUI()}
                disabled={hud.novaCharge < 100}
                className={`pointer-events-auto flex flex-col gap-1 text-left transition-opacity ${
                  hud.novaCharge >= 100 ? 'cursor-pointer opacity-100' : 'cursor-default opacity-80'
                }`}
              >
                <div className="flex items-center gap-2 text-[11px] font-mono">
                  <span className={hud.novaCharge >= 100 ? 'text-[#ffd37a] font-semibold' : 'text-[#cbb999]'}>
                    {hud.novaCharge >= 100 ? 'Волна готова' : `Волна ${hud.novaCharge}%`}
                  </span>
                  <span className="text-[#8e887a]">ПКМ / E</span>
                </div>
                <div className="w-32 h-1.5 bg-[#0a1214]/80 overflow-hidden rounded-sm">
                  <div
                    className={`h-full transition-transform duration-100 origin-left ${
                      hud.novaCharge >= 100 ? 'bg-[#ffcf6b]' : 'bg-[#c97e38]'
                    }`}
                    style={{ transform: `scaleX(${hud.novaCharge / 100})` }}
                  />
                </div>
              </button>
            </div>

            {relicCount > 0 && (
              <div className="font-mono text-xs tabular-nums text-[#b8ab92]">
                Реликвий: {relicCount}
                <span className="mx-2 text-[#6b685e]" aria-hidden="true">·</span>
                {formatDuration(hud.elapsedSeconds)}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== ВЫБОР РЕЛИКВИИ (ПОВЫШЕНИЕ УРОВНЯ) ===================== */}
      {hud.state === 'LEVEL_UP' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0a1214]/80 px-4">
          <div className="modal-settle w-full max-w-3xl">
            <div className="text-center mb-6">
              <div className="text-xs font-mono tracking-widest text-[#e8b45c]">
                Уровень {hud.level}
              </div>
              <h2 className="mt-1 font-display text-3xl sm:text-4xl font-bold text-[#fff0ca]">
                Выберите реликвию
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {hud.levelUpChoices.map(({ upgrade, nextRank }, idx) => (
                <button
                  key={upgrade.id}
                  type="button"
                  onClick={() => engineRef.current?.chooseUpgrade(upgrade.id)}
                  className="group flex flex-col items-start text-left p-5 rounded-md bg-[#162427] border border-[#3a4b4c] hover:border-[#e8a841] hover:bg-[#1c2f33] transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ffd37a]"
                >
                  <div className="w-full flex items-center justify-between mb-4">
                    <RelicIcon id={upgrade.id} color={upgrade.accent} />
                    <span className="font-mono text-xs text-[#9c927d] group-hover:text-[#ffd37a]">
                      {idx + 1}
                    </span>
                  </div>
                  <div className="font-display text-xl font-bold text-[#f7ebd2]">
                    {upgrade.name}
                  </div>
                  <p className="mt-1.5 text-sm leading-snug text-[#c6bba5]">
                    {upgrade.description}
                  </p>
                  <div className="mt-4 pt-3 w-full border-t border-[#293a3d] font-mono text-[11px] tabular-nums text-[#9eb0ad]">
                    Ранг {nextRank} из {upgrade.maxRank}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================== ПАУЗА ===================== */}
      {hud.state === 'PAUSED' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0a1214]/78 px-4">
          <div className="modal-settle w-full max-w-sm p-8 rounded-md bg-[#152427] border border-[#344647] text-center">
            <h2 className="font-display text-3xl font-bold text-[#fff0ca]">Пауза</h2>
            <p className="mt-2 font-mono text-xs tabular-nums text-[#b5a890]">
              Волна {hud.wave} · Очки {hud.score.toLocaleString('ru-RU')}
            </p>
            <div className="mt-6 flex flex-col gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-[#e8a841] text-[#141a18] font-semibold hover:bg-[#f5be5d] transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" />
                Продолжить
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startNewRun()}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-md bg-[#203337] text-[#f2e8d5] font-medium hover:bg-[#294045] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Начать заново
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="mt-1 text-sm text-[#a69a83] hover:text-[#f2e8d5] transition-colors cursor-pointer"
              >
                В главное меню
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== ПОБЕДА / ПОРАЖЕНИЕ ===================== */}
      {(hud.state === 'VICTORY' || hud.state === 'GAME_OVER') && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0a1214]/82 px-4">
          <div className="modal-settle w-full max-w-md p-8 rounded-md bg-[#152427] border border-[#344647] text-center">
            <h2
              className={`font-display text-4xl font-bold ${
                hud.state === 'VICTORY' ? 'text-[#ffd87d]' : 'text-[#eb7563]'
              }`}
            >
              {hud.state === 'VICTORY' ? 'Оранжерея спасена' : 'Светоч угас'}
            </h2>
            <p className="mt-2 text-sm text-[#c4b89f]">
              {hud.state === 'VICTORY'
                ? 'Хранитель Пепла повержен, и золотой свет вернулся в каменные арки.'
                : 'Тени сомкнулись, но опыт прошлых волн сохранится в рекорде.'}
            </p>

            <div className="mt-6 grid grid-cols-2 gap-y-4 gap-x-6 py-5 border-y border-[#27383b] font-mono tabular-nums text-sm">
              <div>
                <div className="text-[11px] text-[#8f9c9a]">Счёт</div>
                <div className="mt-0.5 text-lg font-semibold text-[#ffe3a3]">
                  {hud.score.toLocaleString('ru-RU')}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8f9c9a]">Рекорд</div>
                <div className="mt-0.5 text-lg font-semibold text-[#f2e8d5]">
                  {hud.bestScore.toLocaleString('ru-RU')}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8f9c9a]">Волна</div>
                <div className="mt-0.5 text-base font-medium text-[#f2e8d5]">
                  {hud.wave}{!hud.endless ? ` / ${hud.totalWaves}` : ''}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8f9c9a]">Повержено</div>
                <div className="mt-0.5 text-base font-medium text-[#f2e8d5]">
                  {hud.kills}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8f9c9a]">Реликвии</div>
                <div className="mt-0.5 text-base font-medium text-[#f2e8d5]">
                  {relicCount}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8f9c9a]">Время</div>
                <div className="mt-0.5 text-base font-medium text-[#f2e8d5]">
                  {formatDuration(hud.elapsedSeconds)}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-3">
              {hud.state === 'VICTORY' && (
                <button
                  type="button"
                  onClick={() => engineRef.current?.continueEndless()}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-[#e8a841] text-[#141a18] font-semibold hover:bg-[#f5be5d] transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  Бесконечный режим
                </button>
              )}
              <button
                type="button"
                onClick={() => engineRef.current?.startNewRun()}
                className={`w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md font-semibold transition-colors cursor-pointer ${
                  hud.state === 'VICTORY'
                    ? 'bg-[#203337] text-[#f2e8d5] hover:bg-[#294045]'
                    : 'bg-[#e8a841] text-[#141a18] hover:bg-[#f5be5d]'
                }`}
              >
                <RotateCcw className="w-4 h-4" />
                Играть снова
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.returnToTitle()}
                className="mt-1 text-sm text-[#a69a83] hover:text-[#f2e8d5] transition-colors cursor-pointer"
              >
                В главное меню
              </button>
            </div>
          </div>
        </div>
      )}

      <OfflineNotice />
    </div>
  );
}
