// tslint:disable
/* eslint-disable */
import {
  Activity,
  Gamepad,
  Home,
  Info,
  Pause,
  Play,
  RotateCw,
  Settings,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  createTouchState,
  HoldButton,
  TapButton,
  useTouchMode,
  useTouchReset,
} from './components/TouchControls';
import {
  ALLOYS,
  BLADE_SHAPES,
  getConfig,
  getOrderForLevel,
  GRIPS,
  GUARDS,
  HEAT_DANGER_MIN,
  HEAT_SWEET_MAX,
  HEAT_SWEET_MIN,
  POMMELS,
  STAGE_LABELS,
  THEME,
  TOTAL_LEVELS,
} from './constants';
import {Game} from './Game';
import {createInitialInputSnapshot, type InputSnapshot} from './input';
import type {
  ForgeCommandRef,
  ForgeTelemetry,
  SwordBuild,
} from './types';
import {formatTime} from './utils';
import BackgroundMusic from './utils/BackgroundMusic';
import {
  gameAudio,
  GameState,
  MenuOverlay,
  useIsMobile,
} from './utils/helper';
import {
  usePlayground,
  usePlaygroundGameLifecycle,
  usePlaygroundResume,
} from './utils/usePlayground';

interface CustomWindow extends Window {
  canHandleBackKey?: boolean;
}

const DEFAULT_BUILD: SwordBuild = {
  alloy: 'iron',
  blade: 'dagger',
  guard: 'straight',
  grip: 'leather',
  pommel: 'orb',
};

function createInitialTelemetry(): ForgeTelemetry {
  return {
    stage: 'SMELT',
    heat: 24,
    integrity: getConfig('maxHealth'),
    anvilDone: 0,
    anvilTotal: 4,
    anvilRingProgress: 0,
    quenchCursor: 0.2,
    quenchSweetMin: 0.36,
    quenchSweetMax: 0.64,
    grindProgress: 0,
    grindPressure: 0,
    qualityScore: 80,
    lastFeedback: 'Elige aleación y bombea el fuelle',
    lastFeedbackTone: 'info',
    feedbackNonce: 0,
    overheating: false,
    launchCountdown: 1.4,
    launchLabel: '¡LISTO!',
    build: {...DEFAULT_BUILD},
  };
}

export default function App() {
  // --- PLAYGROUND SDK INTEGRATION ---
  const {sdk, isReady} = usePlayground();
  const exitChat = useCallback(async (_payload: Record<string, unknown>) => {}, []);
  const isMobile = useIsMobile();
  const sharedInputRef = useRef<InputSnapshot>(createInitialInputSnapshot());
  const touchRef = useRef(createTouchState());
  const showTouchControls = useTouchMode(touchRef);

  // Do not remove: Playground save/resume
  const {initialLevel, initialScore, persistenceEnabled, autoStartPending} =
    usePlaygroundResume({
      isReady,
      onAutoStart: () => {
        if (gameStateRef.current.status === 'START') {
          initGame();
        }
      },
    });

  const startLevel = Math.min(initialLevel, TOTAL_LEVELS);
  const startScore = initialScore;

  const levelStartScoreRef = useRef(startScore);
  const prevLevelRef = useRef(startLevel);
  const runWonRef = useRef(false);

  const [gameState, setGameState] = useState<GameState>({
    status: 'START',
    score: startScore,
    level: startLevel,
    timer: getConfig('timeLimit'),
  });

  const gameStateRef = useRef(gameState);
  gameStateRef.current = gameState;

  const [gameKey, setGameKey] = useState(0);

  // Separate overlay states (never alter primary gameState.status when opening menu!)
  const [isGameMenuOpen, setIsGameMenuOpen] = useState(false);
  const [isHowToPlayOpen, setIsHowToPlayOpen] = useState(false);
  const [sfxMuted, setSfxMuted] = useState(false);
  const [isMusicMuted, setIsMusicMuted] = useState(false);
  const [assistOn, setAssistOn] = useState(false);
  const assistOnRef = useRef(assistOn);
  assistOnRef.current = assistOn;

  const [completedSwords, setCompletedSwords] = useState<SwordBuild[]>([]);
  const [telemetry, setTelemetry] = useState<ForgeTelemetry>(
    createInitialTelemetry,
  );
  const [orderSummary, setOrderSummary] = useState<
    ForgeTelemetry['lastOrderSummary'] | null
  >(null);
  const [failReason, setFailReason] = useState<string>('');
  const [assembleTab, setAssembleTab] = useState<
    'blade' | 'guard' | 'grip' | 'pommel'
  >('blade');
  const [buildState, setBuildState] = useState<SwordBuild>({...DEFAULT_BUILD});

  const commandRef = useRef<ForgeCommandRef>({
    pumpHeld: false,
    grindHeld: false,
    strikeNonce: 0,
    quenchNonce: 0,
    advanceNonce: 0,
    deliverNonce: 0,
    build: {...DEFAULT_BUILD},
  });

  // Reset touch latches on game state / pause / visibility changes
  useTouchReset(touchRef, gameState.status, showTouchControls, isGameMenuOpen);

  // Standalone/offline build: use local system font fallbacks only.
  useEffect(() => {
    gameAudio.setVolume(getConfig('defaultSfxVolume'));
  }, []);

  useEffect(() => {
    if (gameState.level !== prevLevelRef.current) {
      prevLevelRef.current = gameState.level;
      levelStartScoreRef.current = gameStateRef.current.score;
    }
  }, [gameState.level]);

  useEffect(() => {
    if (gameState.status === 'VICTORY') {
      runWonRef.current = true;
    }
  }, [gameState.status]);

  // Win / lose stingers tied to game status
  useEffect(() => {
    if (gameState.status === 'GAME_OVER') {
      gameAudio.playDefeatMotif();
    } else if (gameState.status === 'VICTORY') {
      gameAudio.playVictoryFanfare();
    } else if (gameState.status === 'LEVEL_COMPLETE') {
      gameAudio.playLevelUpStinger();
    }
  }, [gameState.status]);

  // Safe Android TV / host back key handshake
  useEffect(() => {
    const canHandleBackKey =
      ['PLAYING', 'PAUSED'].includes(gameState.status) || isGameMenuOpen;
    (window as unknown as Record<string, unknown>).canHandleBackKey =
      canHandleBackKey;
    if (window.parent && window.parent !== window) {
      window.parent.postMessage(
        {
          type: 'PLAYGROUND_CAN_HANDLE_BACK_KEY',
          value: canHandleBackKey,
        },
        '*',
      );
    }
  }, [gameState.status, isGameMenuOpen]);

  // Escape key toggles Game Menu / closes How to Play
  useEffect(() => {
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && e.code !== 'Escape') return;
      if (isHowToPlayOpen) {
        setIsHowToPlayOpen(false);
        return;
      }
      const st = gameStateRef.current.status;
      if (st === 'PLAYING') {
        setIsGameMenuOpen((open) => !open);
      } else if (st === 'START') {
        exitChat({}).catch(() => {});
      }
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [exitChat, isHowToPlayOpen]);

  // --- Game Init / Run Control ---
  const startRun = useCallback(
    (level: number, score: number) => {
      const clampedLevel = Math.max(1, Math.min(TOTAL_LEVELS, level));
      const order = getOrderForLevel(clampedLevel);
      levelStartScoreRef.current = score;
      prevLevelRef.current = clampedLevel;
      runWonRef.current = false;

      // Seed starting sword parts differently from target so player actively crafts!
      const seedBuild: SwordBuild = {
        alloy: order.alloy === 'iron' ? 'iron' : 'iron',
        blade: order.blade === 'longsword' ? 'dagger' : 'longsword',
        guard: order.guard === 'straight' ? 'cross' : 'straight',
        grip: order.grip === 'leather' ? 'oak' : 'leather',
        pommel: order.pommel === 'orb' ? 'crown' : 'orb',
      };
      commandRef.current = {
        pumpHeld: false,
        grindHeld: false,
        strikeNonce: 0,
        quenchNonce: 0,
        advanceNonce: 0,
        deliverNonce: 0,
        build: {...seedBuild},
      };
      setBuildState({...seedBuild});
      setAssembleTab('blade');
      setTelemetry({
        ...createInitialTelemetry(),
        anvilTotal: order.anvilStrikes,
        build: {...seedBuild},
      });
      setOrderSummary(null);
      setFailReason('');
      setIsGameMenuOpen(false);
      setIsHowToPlayOpen(false);
      Object.assign(sharedInputRef.current, createInitialInputSnapshot());

      setGameState((prev) => ({
        ...prev,
        status: 'PLAYING',
        level: clampedLevel,
        score,
        timer: getConfig('timeLimit') + order.timeBonusSec,
      }));
      setGameKey((prev) => prev + 1);

      if (sdk) {
        sdk.startGame();
      }
    },
    [sdk],
  );

  // START and TRY AGAIN: retry current level when persistence is enabled & run wasn't won
  const initGame = useCallback(() => {
    if (persistenceEnabled && !runWonRef.current) {
      startRun(gameStateRef.current.level, levelStartScoreRef.current);
    } else {
      setCompletedSwords([]);
      startRun(1, 0);
    }
  }, [startRun, persistenceEnabled]);

  // PLAY AGAIN after VICTORY: always a fresh run from Level 1
  const resetGame = useCallback(() => {
    setCompletedSwords([]);
    startRun(1, 0);
  }, [startRun]);

  // Next Order after LEVEL_COMPLETE
  const startNextOrder = useCallback(() => {
    const nextLvl = Math.min(TOTAL_LEVELS, gameStateRef.current.level + 1);
    startRun(nextLvl, gameStateRef.current.score);
  }, [startRun]);

  // --- PLAYGROUND SDK SCORE & LIFECYCLE REPORTING ---
  usePlaygroundGameLifecycle(gameState, sdk);

  // Auto-start when ?autoplay is in URL
  const hasAutoplayed = useRef(false);
  useEffect(() => {
    if (
      !hasAutoplayed.current &&
      new URLSearchParams(window.location.search).has('autoplay')
    ) {
      hasAutoplayed.current = true;
      initGame();
    }
  }, [initGame]);

  // Order completion / failure callbacks from Game.tsx
  const handleOrderComplete = useCallback(
    (
      earnedScore: number,
      summary: NonNullable<ForgeTelemetry['lastOrderSummary']>,
      finalBuild: SwordBuild,
    ) => {
      setCompletedSwords((prev) => [...prev, finalBuild]);
      setOrderSummary(summary);
      setGameState((prev) => {
        const newScore = prev.score + earnedScore;
        const isFinalOrder = prev.level >= TOTAL_LEVELS;
        return {
          ...prev,
          score: newScore,
          // Final level goes directly to VICTORY, never LEVEL_COMPLETE first
          status: isFinalOrder ? 'VICTORY' : 'LEVEL_COMPLETE',
        };
      });
    },
    [],
  );

  const handleOrderFailed = useCallback((reason: string) => {
    setFailReason(reason);
    setGameState((prev) => ({
      ...prev,
      status: 'GAME_OVER',
    }));
  }, []);

  const updatePart = useCallback(
    <K extends keyof SwordBuild>(key: K, value: SwordBuild[K]) => {
      gameAudio.playCrispClick();
      commandRef.current.build = {
        ...commandRef.current.build,
        [key]: value,
      };
      setBuildState({...commandRef.current.build});
    },
    [],
  );

  const currentOrder = useMemo(
    () => getOrderForLevel(gameState.level),
    [gameState.level],
  );

  const isPaused = isGameMenuOpen || isHowToPlayOpen;
  const isMusicPlaying =
    ['PLAYING', 'PAUSED', 'LEVEL_COMPLETE'].includes(gameState.status) &&
    !isPaused;

  // Blueprint match status helpers
  const alloyOptTarget = ALLOYS.find((a) => a.id === currentOrder.alloy);
  const bladeOptTarget = BLADE_SHAPES.find((b) => b.id === currentOrder.blade);
  const guardOptTarget = GUARDS.find((g) => g.id === currentOrder.guard);
  const gripOptTarget = GRIPS.find((g) => g.id === currentOrder.grip);
  const pommelOptTarget = POMMELS.find((p) => p.id === currentOrder.pommel);

  const curBuild = telemetry.build;
  const alloyMatched = curBuild.alloy === currentOrder.alloy;
  const bladeMatched = curBuild.blade === currentOrder.blade;
  const guardMatched = curBuild.guard === currentOrder.guard;
  const gripMatched = curBuild.grip === currentOrder.grip;
  const pommelMatched = curBuild.pommel === currentOrder.pommel;

  return (
    <div
      className="fixed inset-0 overflow-hidden touch-none flex flex-col bg-[#1c120d] text-amber-50 select-none"
      style={{fontFamily: THEME.fontBody}}>
      <BackgroundMusic
        url={getConfig('backgroundMusicUrl')}
        isPlaying={isMusicPlaying}
        isMuted={isMusicMuted}
        volume={getConfig('defaultMusicVolume')}
      />

      {/* ================================================================== */}
      {/* SINGLE COMPACT TOP HUD HEADER (360px safe, Menu exclusively right) */}
      {/* ================================================================== */}
      {gameState.status === 'PLAYING' && (
        <header className="w-full max-w-full overflow-x-hidden flex flex-wrap items-center justify-between gap-x-1.5 gap-y-1 px-2 sm:px-3 py-1.5 bg-[#1b110c]/95 border-b border-amber-800/60 z-20 shrink-0">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <span className="px-1.5 py-0.5 rounded bg-amber-900/70 border border-amber-600/60 text-amber-200 font-bold text-[10px] sm:text-xs whitespace-nowrap">
              {gameState.level}/{TOTAL_LEVELS} ·{' '}
              <span className="max-[400px]:hidden">{currentOrder.title}</span>
              <span className="min-[401px]:hidden">
                {STAGE_LABELS[telemetry.stage]}
              </span>
            </span>
            <span className="max-[400px]:hidden px-1.5 py-0.5 rounded bg-orange-950/80 border border-orange-600/50 text-orange-200 font-bold text-[10px] sm:text-xs whitespace-nowrap">
              {STAGE_LABELS[telemetry.stage]}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-zinc-900/90 border border-amber-700/40 text-amber-300 font-bold text-[10px] sm:text-xs whitespace-nowrap">
              Pts {gameState.score}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded border font-bold text-[10px] sm:text-xs whitespace-nowrap ${
                (gameState.timer ?? 99) <= 20
                  ? 'bg-red-950/90 border-red-500 text-red-200'
                  : 'bg-zinc-900/90 border-amber-700/40 text-amber-100'
              }`}>
              {formatTime(gameState.timer ?? 0)}
            </span>
            <span
              className={`px-1.5 py-0.5 rounded border font-bold text-[10px] sm:text-xs whitespace-nowrap ${
                telemetry.integrity <= 35
                  ? 'bg-red-950/90 border-red-500 text-red-200'
                  : 'bg-emerald-950/70 border-emerald-600/50 text-emerald-200'
              }`}>
              <Activity className="inline w-3 h-3 mr-0.5 -mt-0.5" />
              {Math.round(telemetry.integrity)}%
            </span>
          </div>

          {/* Exclusively reserved top-right Menu button */}
          <button
            type="button"
            onClick={() => {
              gameAudio.playCrispClick();
              setIsGameMenuOpen(true);
            }}
            data-testid="menu-button"
            className="shrink-0 min-h-[36px] px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-zinc-950 font-extrabold text-xs flex items-center gap-1 shadow">
            <Pause size={14} />
            Menú
          </button>
        </header>
      )}

      {/* ================================================================== */}
      {/* FULL-BLEED 3D CANVAS + NON-OBSTRUCTIVE FORGE CONTROLS              */}
      {/* ================================================================== */}
      <div className="flex-1 w-full min-h-0 relative bg-[#1c120d] overflow-hidden">
        <Game
          key={gameKey}
          gameState={gameState}
          setGameState={setGameState}
          gameStateRef={gameStateRef}
          externalInputRef={sharedInputRef}
          touchRef={touchRef}
          commandRef={commandRef}
          assistOnRef={assistOnRef}
          isPaused={isPaused}
          completedSwords={completedSwords}
          onTelemetry={setTelemetry}
          onOrderComplete={handleOrderComplete}
          onOrderFailed={handleOrderFailed}
        />

        {/* Standalone Launch Countdown Badge */}
        {gameState.status === 'PLAYING' &&
          !isPaused &&
          telemetry.launchCountdown > 0 && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-20">
              <div
                className="px-6 py-2.5 rounded-2xl bg-[#1a0f0a]/90 border-2 border-amber-400 text-amber-300 font-black text-2xl sm:text-3xl shadow-2xl tracking-wider"
                style={{fontFamily: THEME.fontDisplay}}>
                {telemetry.launchLabel}
              </div>
            </div>
          )}

        {/* Slim Non-Obstructive Blueprint & Live Feedback Strip (Top of Canvas) */}
        {gameState.status === 'PLAYING' && !isPaused && (
          <div className="absolute top-2 inset-x-2 sm:inset-x-4 flex flex-col items-center gap-1 pointer-events-none z-10">
            {/* Compact Royal Blueprint Target Strip */}
            <div className="flex flex-wrap items-center justify-center gap-1 px-2 py-1 rounded-lg bg-[#1a100b]/85 border border-amber-700/50 text-[10px] sm:text-xs backdrop-blur-xs">
              <span className="text-amber-400 font-bold">Plano:</span>
              <span
                className={`px-1 rounded ${
                  alloyMatched
                    ? 'bg-emerald-900/80 text-emerald-200'
                    : 'bg-zinc-800/80 text-amber-100'
                }`}>
                {alloyMatched ? '✓ ' : ''}
                {alloyOptTarget?.name}
              </span>
              <span
                className={`px-1 rounded ${
                  bladeMatched
                    ? 'bg-emerald-900/80 text-emerald-200'
                    : 'bg-zinc-800/80 text-amber-100'
                }`}>
                {bladeMatched ? '✓ ' : ''}
                {bladeOptTarget?.name}
              </span>
              <span
                className={`px-1 rounded ${
                  guardMatched
                    ? 'bg-emerald-900/80 text-emerald-200'
                    : 'bg-zinc-800/80 text-amber-100'
                }`}>
                {guardMatched ? '✓ ' : ''}G.{guardOptTarget?.name}
              </span>
              <span
                className={`px-1 rounded ${
                  gripMatched
                    ? 'bg-emerald-900/80 text-emerald-200'
                    : 'bg-zinc-800/80 text-amber-100'
                }`}>
                {gripMatched ? '✓ ' : ''}E.{gripOptTarget?.name}
              </span>
              <span
                className={`px-1 rounded ${
                  pommelMatched
                    ? 'bg-emerald-900/80 text-emerald-200'
                    : 'bg-zinc-800/80 text-amber-100'
                }`}>
                {pommelMatched ? '✓ ' : ''}P.{pommelOptTarget?.name}
              </span>
            </div>

            {/* Live Stage Feedback Toast */}
            {telemetry.lastFeedback && (
              <div
                className={`px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-bold shadow border ${
                  telemetry.lastFeedbackTone === 'perfect'
                    ? 'bg-emerald-950/90 border-emerald-400 text-emerald-200'
                    : telemetry.lastFeedbackTone === 'bad'
                      ? 'bg-red-950/90 border-red-400 text-red-200'
                      : telemetry.lastFeedbackTone === 'good'
                        ? 'bg-amber-950/90 border-amber-400 text-amber-200'
                        : 'bg-zinc-950/80 border-amber-700/50 text-amber-100'
                }`}>
                {telemetry.lastFeedback}
              </div>
            )}
          </div>
        )}

        {/* ================================================================ */}
        {/* STAGE-SPECIFIC CONTEXTUAL CONTROLS (Safe Areas >=32px, <=3 btns) */}
        {/* ================================================================ */}
        {gameState.status === 'PLAYING' && !isPaused && (
          <div className="absolute inset-0 pointer-events-none z-20">
            {/* STAGE 1: SMELT (Alloy Picker + Heat Bar + Bellows Hold + Advance Tap) */}
            {telemetry.stage === 'SMELT' && (
              <>
                {/* Left Safe-Zone: Compact Alloy Selector & Thermal Gauge */}
                <div
                  className="absolute left-8 flex flex-col gap-1.5 max-w-[calc(54%-36px)] pointer-events-auto"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}>
                  {/* Thermal Bar */}
                  <div className="w-full max-w-[230px] bg-[#1a100b]/90 border border-amber-700/60 rounded-lg p-1.5">
                    <div className="flex justify-between text-[10px] font-bold mb-1">
                      <span className="text-amber-300">Calor del Horno</span>
                      <span
                        className={
                          telemetry.overheating
                            ? 'text-red-400'
                            : telemetry.heat >= HEAT_SWEET_MIN &&
                                telemetry.heat <= HEAT_SWEET_MAX
                              ? 'text-emerald-300'
                              : 'text-amber-100'
                        }>
                        {Math.round(telemetry.heat)}°
                      </span>
                    </div>
                    <div className="relative h-3 w-full rounded-full bg-zinc-900 overflow-hidden border border-amber-900/70">
                      {/* Sweet Zone Highlight */}
                      <div
                        className="absolute top-0 bottom-0 bg-emerald-500/35 border-x border-emerald-300"
                        style={{
                          left: `${HEAT_SWEET_MIN}%`,
                          width: `${HEAT_SWEET_MAX - HEAT_SWEET_MIN}%`,
                        }}
                      />
                      {/* Danger Zone */}
                      <div
                        className="absolute top-0 bottom-0 bg-red-600/40"
                        style={{
                          left: `${HEAT_DANGER_MIN}%`,
                          width: `${100 - HEAT_DANGER_MIN}%`,
                        }}
                      />
                      {/* Fill */}
                      <div
                        className="absolute top-0 bottom-0 left-0 rounded-full transition-[width] duration-75"
                        style={{
                          width: `${Math.min(100, telemetry.heat)}%`,
                          background: telemetry.overheating
                            ? '#ef4444'
                            : 'linear-gradient(90deg, #b45309, #f97316, #fde047)',
                        }}
                      />
                    </div>
                  </div>

                  {/* Alloy Chips */}
                  <div className="flex flex-wrap gap-1">
                    {ALLOYS.map((alloy) => {
                      const active = buildState.alloy === alloy.id;
                      const isTarget = currentOrder.alloy === alloy.id;
                      return (
                        <button
                          key={alloy.id}
                          type="button"
                          onClick={() => updatePart('alloy', alloy.id)}
                          className={`min-h-[34px] px-2 py-1 rounded-lg text-[10px] sm:text-xs font-bold border flex items-center gap-1 transition-colors ${
                            active
                              ? 'bg-amber-500 text-zinc-950 border-amber-200 shadow'
                              : 'bg-[#21140d]/90 text-amber-100 border-amber-800/70 hover:bg-amber-950'
                          }`}>
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-white/60 shrink-0"
                            style={{backgroundColor: alloy.swatch}}
                          />
                          {alloy.name}
                          {isTarget && (
                            <span className="text-[9px] font-black">★</span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Right Safe-Zone: Hold Bellows + Tap Advance (<=2 buttons, <=1 HoldButton) */}
                <div
                  className="absolute right-8 flex flex-wrap justify-end items-end gap-2.5 max-w-[calc(46%-36px)]"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}>
                  <TapButton
                    touch={touchRef}
                    name="advance"
                    onTap={() => {
                      commandRef.current.advanceNonce += 1;
                    }}
                    className={`min-w-[56px] min-h-[56px] px-3 py-2 rounded-2xl border-2 font-extrabold text-xs shadow-lg flex flex-col items-center justify-center ${
                      telemetry.heat >= HEAT_SWEET_MIN &&
                      telemetry.heat <= HEAT_SWEET_MAX
                        ? 'bg-emerald-600/90 border-emerald-200 text-white'
                        : 'bg-amber-700/85 border-amber-300 text-amber-50'
                    }`}>
                    <span>YUNQUE</span>
                    {!showTouchControls && (
                      <span className="text-[9px] opacity-80">Click</span>
                    )}
                  </TapButton>
                  <HoldButton
                    touch={touchRef}
                    name="pump"
                    onPressChange={(pressed) => {
                      commandRef.current.pumpHeld = pressed;
                    }}
                    className="min-w-[68px] min-h-[68px] px-3 py-2 rounded-full border-2 border-orange-200 bg-orange-600/85 text-white font-black text-xs shadow-xl flex flex-col items-center justify-center">
                    <Zap size={16} />
                    <span>FUELLE</span>
                  </HoldButton>
                </div>
              </>
            )}

            {/* STAGE 2: ANVIL (Strike Counter + Single Tap Strike Button) */}
            {telemetry.stage === 'ANVIL' && (
              <>
                <div
                  className="absolute left-8 bg-[#1a100b]/90 border border-amber-700/60 rounded-xl px-3 py-2 max-w-[200px]"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}>
                  <div className="text-[10px] sm:text-xs font-bold text-amber-300">
                    Forjado en Yunque
                  </div>
                  <div className="text-xs sm:text-sm font-black text-amber-50">
                    Golpes: {telemetry.anvilDone} / {telemetry.anvilTotal}
                  </div>
                  <div className="text-[10px] text-emerald-300 font-semibold">
                    Golpea en el anillo verde
                  </div>
                </div>
                <div
                  className="absolute right-8 flex justify-end items-end"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}>
                  <TapButton
                    touch={touchRef}
                    name="strike"
                    onTap={() => {
                      commandRef.current.strikeNonce += 1;
                    }}
                    className="w-20 h-20 rounded-full border-2 border-amber-200 bg-amber-600/90 text-zinc-950 font-black text-xs shadow-xl flex flex-col items-center justify-center">
                    <span>MARTILLAR</span>
                    {!showTouchControls && (
                      <span className="text-[9px] font-bold">Espacio</span>
                    )}
                  </TapButton>
                </div>
              </>
            )}

            {/* STAGE 3: QUENCH (Oscillating Temper Bar + Plunge Tap Button) */}
            {telemetry.stage === 'QUENCH' && (
              <>
                <div
                  className="absolute left-8 w-52 max-w-[calc(55%-36px)] bg-[#1a100b]/90 border border-cyan-600/60 rounded-xl p-2"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}>
                  <div className="text-[10px] sm:text-xs font-bold text-cyan-200 mb-1">
                    Punto de Templado
                  </div>
                  <div className="relative h-4 w-full rounded-full bg-zinc-900 border border-cyan-800 overflow-hidden">
                    <div
                      className="absolute top-0 bottom-0 bg-emerald-500/50 border-x border-emerald-200"
                      style={{
                        left: `${telemetry.quenchSweetMin * 100}%`,
                        width: `${(telemetry.quenchSweetMax - telemetry.quenchSweetMin) * 100}%`,
                      }}
                    />
                    <div
                      className="absolute top-0 bottom-0 w-2 -ml-1 rounded-full bg-white shadow"
                      style={{left: `${telemetry.quenchCursor * 100}%`}}
                    />
                  </div>
                </div>
                <div
                  className="absolute right-8 flex justify-end items-end"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}>
                  <TapButton
                    touch={touchRef}
                    name="quench"
                    onTap={() => {
                      commandRef.current.quenchNonce += 1;
                    }}
                    className="w-20 h-20 rounded-full border-2 border-cyan-200 bg-cyan-600/90 text-white font-black text-xs shadow-xl flex flex-col items-center justify-center">
                    <span>SUMERGIR</span>
                    {!showTouchControls && (
                      <span className="text-[9px] opacity-90">Espacio</span>
                    )}
                  </TapButton>
                </div>
              </>
            )}

            {/* STAGE 4: GRIND (Sharpness + Pressure Gauges + Hold Grind Button) */}
            {telemetry.stage === 'GRIND' && (
              <>
                <div
                  className="absolute left-8 w-52 max-w-[calc(55%-36px)] bg-[#1a100b]/90 border border-amber-700/60 rounded-xl p-2 flex flex-col gap-1.5"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}>
                  <div>
                    <div className="flex justify-between text-[10px] font-bold text-amber-200 mb-0.5">
                      <span>Filo</span>
                      <span>{Math.round(telemetry.grindProgress)}%</span>
                    </div>
                    <div className="h-2.5 w-full rounded-full bg-zinc-900 overflow-hidden">
                      <div
                        className="h-full bg-emerald-400 transition-[width] duration-75"
                        style={{width: `${telemetry.grindProgress}%`}}
                      />
                    </div>
                  </div>
                  <div>
                    <div className="flex justify-between text-[10px] font-bold text-orange-200 mb-0.5">
                      <span>Presión</span>
                      <span>{Math.round(telemetry.grindPressure)}%</span>
                    </div>
                    <div className="h-2 w-full rounded-full bg-zinc-900 overflow-hidden">
                      <div
                        className="h-full transition-[width] duration-75"
                        style={{
                          width: `${telemetry.grindPressure}%`,
                          backgroundColor:
                            telemetry.grindPressure >= 85
                              ? '#ef4444'
                              : '#f59e0b',
                        }}
                      />
                    </div>
                  </div>
                </div>
                <div
                  className="absolute right-8 flex justify-end items-end"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}>
                  <HoldButton
                    touch={touchRef}
                    name="grind"
                    onPressChange={(pressed) => {
                      commandRef.current.grindHeld = pressed;
                    }}
                    className="w-20 h-20 rounded-full border-2 border-amber-200 bg-orange-600/90 text-white font-black text-xs shadow-xl flex flex-col items-center justify-center">
                    <span>AFILAR</span>
                    {!showTouchControls && (
                      <span className="text-[9px] opacity-90">Mantener</span>
                    )}
                  </HoldButton>
                </div>
              </>
            )}

            {/* STAGE 5: ASSEMBLE (Compact Modular Customizer + Deliver Button) */}
            {telemetry.stage === 'ASSEMBLE' && (
              <>
                <div
                  className="absolute left-8 max-w-[calc(68%-36px)] bg-[#1a100b]/92 border border-amber-700/70 rounded-xl p-2 pointer-events-auto flex flex-col gap-1.5"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}>
                  {/* Category Tabs */}
                  <div className="flex gap-1 overflow-x-auto touch-auto whitespace-nowrap">
                    {(
                      [
                        ['blade', 'Hoja', bladeMatched],
                        ['guard', 'Guarda', guardMatched],
                        ['grip', 'Mango', gripMatched],
                        ['pommel', 'Pomo', pommelMatched],
                      ] as const
                    ).map(([tabKey, label, matched]) => (
                      <button
                        key={tabKey}
                        type="button"
                        onClick={() => {
                          gameAudio.playCrispClick();
                          setAssembleTab(tabKey);
                        }}
                        className={`min-h-[30px] px-2 py-0.5 rounded-md text-[10px] sm:text-xs font-bold border shrink-0 ${
                          assembleTab === tabKey
                            ? 'bg-amber-500 text-zinc-950 border-amber-200'
                            : matched
                              ? 'bg-emerald-950/90 text-emerald-200 border-emerald-600/60'
                              : 'bg-zinc-900/90 text-amber-100 border-amber-800/50'
                        }`}>
                        {matched ? '✓ ' : ''}
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Active Category Options */}
                  <div className="flex gap-1 overflow-x-auto touch-auto whitespace-nowrap">
                    {assembleTab === 'blade' &&
                      BLADE_SHAPES.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePart('blade', opt.id)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-bold border shrink-0 ${
                            buildState.blade === opt.id
                              ? 'bg-amber-400 text-zinc-950 border-white'
                              : 'bg-zinc-900 text-amber-100 border-amber-800/60'
                          }`}>
                          {opt.name}
                          {currentOrder.blade === opt.id ? ' ★' : ''}
                        </button>
                      ))}
                    {assembleTab === 'guard' &&
                      GUARDS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePart('guard', opt.id)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-bold border shrink-0 ${
                            buildState.guard === opt.id
                              ? 'bg-amber-400 text-zinc-950 border-white'
                              : 'bg-zinc-900 text-amber-100 border-amber-800/60'
                          }`}>
                          {opt.name}
                          {currentOrder.guard === opt.id ? ' ★' : ''}
                        </button>
                      ))}
                    {assembleTab === 'grip' &&
                      GRIPS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePart('grip', opt.id)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-bold border flex items-center gap-1 shrink-0 ${
                            buildState.grip === opt.id
                              ? 'bg-amber-400 text-zinc-950 border-white'
                              : 'bg-zinc-900 text-amber-100 border-amber-800/60'
                          }`}>
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-white/60"
                            style={{backgroundColor: opt.color}}
                          />
                          {opt.name}
                          {currentOrder.grip === opt.id ? ' ★' : ''}
                        </button>
                      ))}
                    {assembleTab === 'pommel' &&
                      POMMELS.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => updatePart('pommel', opt.id)}
                          className={`min-h-[34px] px-2.5 py-1 rounded-lg text-[10px] sm:text-xs font-bold border shrink-0 ${
                            buildState.pommel === opt.id
                              ? 'bg-amber-400 text-zinc-950 border-white'
                              : 'bg-zinc-900 text-amber-100 border-amber-800/60'
                          }`}>
                          {opt.name}
                          {currentOrder.pommel === opt.id ? ' ★' : ''}
                        </button>
                      ))}
                  </div>
                </div>

                {/* Deliver Finished Sword CTA */}
                <div
                  className="absolute right-8 flex justify-end items-end"
                  style={{
                    bottom: 'calc(28px + env(safe-area-inset-bottom, 0px))',
                  }}>
                  <TapButton
                    touch={touchRef}
                    name="deliver"
                    onTap={() => {
                      commandRef.current.deliverNonce += 1;
                    }}
                    className="min-w-[82px] min-h-[58px] px-3 py-2 rounded-2xl border-2 border-emerald-200 bg-emerald-600/95 text-white font-black text-xs shadow-xl flex flex-col items-center justify-center">
                    <Trophy size={16} />
                    <span>ENTREGAR</span>
                  </TapButton>
                </div>
              </>
            )}
          </div>
        )}
      </div>

      {/* ================================================================== */}
      {/* START OVERLAY (Short-Landscape Safe, Primary CTA Above Info)       */}
      {/* ================================================================== */}
      {gameState.status === 'START' && !autoStartPending && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#23160f] border-2 border-amber-600/80 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <div className="[@media(max-height:450px)]:hidden px-3 py-0.5 rounded-full bg-amber-900/70 border border-amber-500/50 text-amber-300 text-xs font-bold tracking-widest uppercase">
              Herrería Real 3D
            </div>
            <h1
              className="text-3xl sm:text-4xl [@media(max-height:450px)]:text-2xl leading-tight font-black text-amber-400 text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              {getConfig('title')}
            </h1>
            <p className="text-amber-100/90 text-xs sm:text-sm text-center line-clamp-2">
              Funde metales, martilla acero incandescente al ritmo del yunque,
              templa el filo y ensambla 5 espadas reales.
            </p>

            {/* Primary CTA ALWAYS placed above secondary buttons */}
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  gameAudio.playConfirmSelect();
                  initGame();
                }}
                autoFocus
                data-testid="start-button"
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm transition-colors flex items-center justify-center gap-2 shadow-lg">
                <Play size={20} />
                COMENZAR FORJA
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(true);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-950/90 hover:bg-amber-900 border border-amber-600/70 text-amber-100 font-bold text-sm sm:text-base [@media(max-height:450px)]:text-sm transition-colors flex items-center justify-center gap-2">
                <Info size={18} />
                Cómo Jugar
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* ================================================================== */}
      {/* GAME MENU / PAUSE OVERLAY (Only Resume full-width + 2-col grid)    */}
      {/* ================================================================== */}
      {isGameMenuOpen && gameState.status === 'PLAYING' && (
        <MenuOverlay tone="neutral" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#23160f] border-2 border-amber-600/80 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2
              className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl leading-tight font-black text-amber-400 text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              Menú de Herrería
            </h2>

            {/* ONLY Resume is full-width */}
            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playCrispClick();
                setIsGameMenuOpen(false);
              }}
              className="w-full min-h-[48px] px-4 py-2.5 [@media(max-height:450px)]:py-2 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black text-base sm:text-lg [@media(max-height:450px)]:text-sm transition-colors flex items-center justify-center gap-2 shadow">
              <Play size={18} />
              Reanudar
            </button>

            {/* ALL secondary buttons in 2-col grid (<= 4 button rows total) */}
            <div className="w-full grid grid-cols-2 gap-2 [@media(max-height:450px)]:gap-1.5">
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsGameMenuOpen(false);
                  startRun(
                    gameStateRef.current.level,
                    levelStartScoreRef.current,
                  );
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-amber-950/90 hover:bg-amber-900 border border-amber-700/70 text-amber-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <RotateCw size={15} />
                Reintentar Nivel
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsGameMenuOpen(false);
                  setIsHowToPlayOpen(false);
                  setGameState((prev) => ({...prev, status: 'START'}));
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-800/60 text-amber-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <Home size={15} />
                Menú Principal
              </button>

              <button
                type="button"
                onClick={() => {
                  const nextMuted = gameAudio.toggleMute();
                  setSfxMuted(nextMuted);
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-800/60 text-amber-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                {sfxMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                SFX: {sfxMuted ? 'Off' : 'On'}
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsMusicMuted((m) => !m);
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-800/60 text-amber-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                {isMusicMuted ? <VolumeX size={15} /> : <Volume2 size={15} />}
                Música: {isMusicMuted ? 'Off' : 'On'}
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setAssistOn((a) => !a);
                }}
                className={`min-h-[48px] px-3 py-2 rounded-xl border font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5 ${
                  assistOn
                    ? 'bg-emerald-900/90 border-emerald-400 text-emerald-100'
                    : 'bg-zinc-900 hover:bg-zinc-800 border-amber-800/60 text-amber-100'
                }`}>
                <Settings size={15} />
                Assist: {assistOn ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(true);
                }}
                className="min-h-[48px] px-3 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-800/60 text-amber-100 font-bold text-xs sm:text-sm flex items-center justify-center gap-1.5">
                <Info size={15} />
                Cómo Jugar
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* ================================================================== */}
      {/* HOW TO PLAY OVERLAY (Stacks above Game Menu with zIndex 50)        */}
      {/* ================================================================== */}
      {isHowToPlayOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/90 overflow-y-auto touch-auto"
          role="dialog"
          aria-modal="true"
          data-playground-modal="true">
          <div className="min-h-full flex flex-col items-center p-4">
            <div className="m-auto w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#23160f] border-2 border-amber-500 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
              <h2
                className="text-2xl [@media(max-height:450px)]:text-xl font-black text-amber-400 text-center flex items-center gap-2"
                style={{fontFamily: THEME.fontDisplay}}>
                <Gamepad size={22} />
                Manual del Herrero
              </h2>

              <div className="w-full space-y-2 text-xs sm:text-sm text-amber-100/95">
                <div className="p-2.5 rounded-xl bg-[#180f0a] border border-amber-800/60">
                  <strong className="text-amber-300">1. Fundición:</strong>{' '}
                  Selecciona la aleación marcada con ★ en el plano y mantén{' '}
                  <strong>Fuelle</strong> (o Espacio / toca el horno) hasta la
                  zona verde. Luego pulsa <strong>Yunque</strong>.
                </div>
                <div className="p-2.5 rounded-xl bg-[#180f0a] border border-amber-800/60">
                  <strong className="text-amber-300">2. Yunque:</strong> Toca el
                  yunque o pulsa <strong>Martillar / Espacio</strong> cuando el
                  anillo luminoso se vuelva verde esmeralda.
                </div>
                <div className="p-2.5 rounded-xl bg-[#180f0a] border border-amber-800/60">
                  <strong className="text-amber-300">
                    3. Templado y Afilado:
                  </strong>{' '}
                  Sumerge la hoja en el centro del indicador y mantén{' '}
                  <strong>Afilar</strong> sin pasarte de presión hasta 100%.
                </div>
                <div className="p-2.5 rounded-xl bg-[#180f0a] border border-amber-800/60">
                  <strong className="text-amber-300">4. Ensamblaje:</strong>{' '}
                  Elige hoja, guarda, mango y pomo que coincidan con el plano
                  real y pulsa <strong>Entregar</strong>.
                </div>
              </div>

              <button
                type="button"
                autoFocus
                onClick={() => {
                  gameAudio.playCrispClick();
                  setIsHowToPlayOpen(false);
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black text-sm sm:text-base transition-colors">
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* LEVEL COMPLETE OVERLAY (Orders 1 to 4)                             */}
      {/* ================================================================== */}
      {gameState.status === 'LEVEL_COMPLETE' && (
        <MenuOverlay tone="victory" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#1c2218] border-2 border-emerald-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2
              className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl font-black text-emerald-300 text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              ¡Encargo Completado!
            </h2>
            {orderSummary && (
              <div className="w-full rounded-xl bg-black/40 border border-emerald-700/60 p-3 [@media(max-height:450px)]:p-2 text-xs sm:text-sm space-y-1 text-emerald-50">
                <div className="font-bold text-amber-300 text-center">
                  {orderSummary.orderTitle}
                </div>
                <div className="flex justify-between">
                  <span>Calidad de Forja:</span>
                  <strong>{orderSummary.quality}%</strong>
                </div>
                <div className="flex justify-between">
                  <span>Fidelidad al Plano:</span>
                  <strong>{orderSummary.fidelityMatches} / 5</strong>
                </div>
                <div className="flex justify-between text-emerald-300">
                  <span>Puntos Ganados:</span>
                  <strong>+{orderSummary.earnedScore}</strong>
                </div>
              </div>
            )}
            <button
              type="button"
              autoFocus
              onClick={() => {
                gameAudio.playConfirmSelect();
                startNextOrder();
              }}
              className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-zinc-950 font-black text-base sm:text-lg flex items-center justify-center gap-2 shadow">
              <Play size={20} />
              Siguiente Encargo ({gameState.level + 1}/{TOTAL_LEVELS})
            </button>
          </div>
        </MenuOverlay>
      )}

      {/* ================================================================== */}
      {/* GAME OVER OVERLAY                                                  */}
      {/* ================================================================== */}
      {gameState.status === 'GAME_OVER' && (
        <MenuOverlay tone="danger" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#281212] border-2 border-red-500 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <h2
              className="text-3xl [@media(max-height:450px)]:text-2xl font-black text-red-400 text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              Forja Malograda
            </h2>
            <p className="text-red-100 text-xs sm:text-sm text-center">
              {failReason || 'La hoja no resistió la forja.'}
            </p>
            <div className="text-amber-300 font-black text-base sm:text-lg">
              Puntuación Final: {gameState.score}
            </div>
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  gameAudio.playConfirmSelect();
                  initGame();
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black text-base flex items-center justify-center gap-2">
                <RotateCw size={18} />
                Reintentar
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setGameState((prev) => ({...prev, status: 'START'}));
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-red-700/70 text-red-100 font-bold text-sm flex items-center justify-center gap-2">
                <Home size={18} />
                Menú Principal
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}

      {/* ================================================================== */}
      {/* VICTORY OVERLAY (All 5 Royal Orders Completed)                     */}
      {/* ================================================================== */}
      {gameState.status === 'VICTORY' && (
        <MenuOverlay tone="victory" zIndex={40}>
          <div className="w-full max-w-md max-h-[calc(100dvh-16px)] overflow-y-auto flex flex-col items-center bg-[#1e2114] border-2 border-amber-400 rounded-2xl p-5 [@media(max-height:450px)]:p-3 gap-3 [@media(max-height:450px)]:gap-1.5 shadow-2xl">
            <Trophy
              size={36}
              className="text-amber-400 [@media(max-height:450px)]:hidden"
            />
            <h2
              className="text-2xl sm:text-3xl [@media(max-height:450px)]:text-xl font-black text-amber-300 text-center"
              style={{fontFamily: THEME.fontDisplay}}>
              ¡Maestro Herrero Real!
            </h2>
            <p className="text-amber-100 text-xs sm:text-sm text-center">
              Has forjado las 5 espadas legendarias del reino con maestría.
            </p>
            <div className="text-emerald-300 font-black text-lg sm:text-xl">
              Puntuación Total: {gameState.score}
            </div>
            <div className="w-full grid grid-cols-1 [@media(max-height:450px)]:grid-cols-2 gap-2">
              <button
                type="button"
                autoFocus
                onClick={() => {
                  gameAudio.playConfirmSelect();
                  resetGame();
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-zinc-950 font-black text-base flex items-center justify-center gap-2">
                <RotateCw size={18} />
                Jugar de Nuevo
              </button>
              <button
                type="button"
                onClick={() => {
                  gameAudio.playCrispClick();
                  setGameState((prev) => ({...prev, status: 'START'}));
                }}
                className="w-full min-h-[48px] px-4 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-amber-700/70 text-amber-100 font-bold text-sm flex items-center justify-center gap-2">
                <Home size={18} />
                Menú Principal
              </button>
            </div>
          </div>
        </MenuOverlay>
      )}
    </div>
  );
}
