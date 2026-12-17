import React, { useCallback, useEffect, useState, useRef } from 'react';
import {
  BookOpen,
  Compass,
  FileText,
  Heart,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Trophy,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import { MobileControls } from './components/MobileControls';
import { HorrorViewport, type SimulationControls } from './horror/HorrorViewport';
import { horrorAudio } from './horror/audio';
import { LORE_NOTES } from './horror/map';
import type {
  CareerStats,
  Difficulty,
  GameState,
  HudState,
  LoreNoteData,
} from './horror/types';

const STATS_KEY = 'blackwood_ward_career_v1';

const INITIAL_HUD: HudState = {
  health: 100,
  maxHealth: 100,
  stamina: 100,
  battery: 100,
  flashlightOn: true,
  isCrouching: false,
  isSprinting: false,
  fusesCollected: 0,
  fusesRequired: 5,
  notesCollected: 0,
  notesTotal: LORE_NOTES.length,
  isHidden: false,
  pointerLocked: false,
  stalkerState: 'PATROL',
  stalkerDistance: 30,
  promptText: null,
  promptKind: null,
  statusBanner: null,
  elapsedSeconds: 0,
  damageFlash: 0,
  pulseCooldown: 0,
  pulse: {
    active: false,
    nearestFuseAngleDeg: null,
    nearestFuseDist: null,
    wardenAngleDeg: 0,
    wardenDist: 30,
  },
};

function loadCareerStats(): CareerStats {
  try {
    const raw = localStorage.getItem(STATS_KEY);
    if (!raw) {
      return {
        escapes: 0,
        bestStandardTime: null,
        bestNightmareTime: null,
        discoveredNotes: [],
      };
    }
    const parsed = JSON.parse(raw) as CareerStats;
    return {
      escapes: parsed.escapes ?? 0,
      bestStandardTime: parsed.bestStandardTime ?? null,
      bestNightmareTime: parsed.bestNightmareTime ?? null,
      discoveredNotes: Array.isArray(parsed.discoveredNotes) ? parsed.discoveredNotes : [],
    };
  } catch {
    return {
      escapes: 0,
      bestStandardTime: null,
      bestNightmareTime: null,
      discoveredNotes: [],
    };
  }
}

function saveCareerStats(stats: CareerStats): void {
  try {
    localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage errors
  }
}

function formatTime(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function bearingArrow(deg: number): string {
  if (deg >= -30 && deg <= 30) return 'Ahead';
  if (deg > 30 && deg < 135) return 'Right';
  if (deg < -30 && deg > -135) return 'Left';
  return 'Behind';
}

function computeGrade(elapsed: number, health: number, difficulty: Difficulty): string {
  if (difficulty === 'nightmare' && health >= 50 && elapsed < 210) return 'S+';
  if (health >= 100 && elapsed < 180) return 'S';
  if (health >= 50 && elapsed < 260) return 'A';
  return 'B';
}

export default function App() {
  const [gameState, setGameState] = useState<GameState>('TITLE_MENU');
  const [difficulty, setDifficulty] = useState<Difficulty>('standard');
  const [hud, setHud] = useState<HudState>(INITIAL_HUD);
  const [muted, setMuted] = useState<boolean>(false);
  const [haptics, setHaptics] = useState<boolean>(true);
  const [sensitivity, setSensitivity] = useState<number>(2.4);
  const [career, setCareer] = useState<CareerStats>(() => loadCareerStats());
  const [activeNote, setActiveNote] = useState<LoreNoteData | null>(null);
  const [showArchive, setShowArchive] = useState<boolean>(false);

  const simControlsRef = useRef<SimulationControls | null>(null);
  const recordedWinRef = useRef<boolean>(false);

  const handleGameStateChange = useCallback(
    (next: GameState) => {
      if (next === 'VICTORY' && !recordedWinRef.current) {
        recordedWinRef.current = true;
        setCareer((prev) => {
          const updated: CareerStats = {
            ...prev,
            escapes: prev.escapes + 1,
            bestStandardTime:
              difficulty === 'standard'
                ? prev.bestStandardTime === null
                  ? hud.elapsedSeconds
                  : Math.min(prev.bestStandardTime, hud.elapsedSeconds)
                : prev.bestStandardTime,
            bestNightmareTime:
              difficulty === 'nightmare'
                ? prev.bestNightmareTime === null
                  ? hud.elapsedSeconds
                  : Math.min(prev.bestNightmareTime, hud.elapsedSeconds)
                : prev.bestNightmareTime,
          };
          saveCareerStats(updated);
          return updated;
        });
      }
      setGameState(next);
    },
    [difficulty, hud.elapsedSeconds]
  );

  useEffect(() => {
    if (gameState === 'PLAYING') {
      recordedWinRef.current = false;
    }
  }, [gameState]);

  const handleStartGame = useCallback(
    (chosenDifficulty?: Difficulty) => {
      const diff = chosenDifficulty ?? difficulty;
      setDifficulty(diff);
      setActiveNote(null);
      setShowArchive(false);
      recordedWinRef.current = false;
      simControlsRef.current?.resetGame(diff);
      setGameState('PLAYING');
      simControlsRef.current?.requestLock();
    },
    [difficulty]
  );

  const handleResume = useCallback(() => {
    setGameState('PLAYING');
    simControlsRef.current?.requestLock();
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      horrorAudio.setMuted(next);
      return next;
    });
  }, []);

  const handleToggleHaptics = useCallback(() => {
    setHaptics((prev) => {
      const next = !prev;
      simControlsRef.current?.setHaptics(next);
      return next;
    });
  }, []);

  const handleSensitivityChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    setSensitivity(val);
    simControlsRef.current?.setSensitivity(val * 0.001);
  }, []);

  const handleNoteDiscovered = useCallback((note: LoreNoteData) => {
    setActiveNote(note);
    setGameState('PAUSED');
    setCareer((prev) => {
      if (prev.discoveredNotes.includes(note.id)) return prev;
      const updated: CareerStats = {
        ...prev,
        discoveredNotes: [...prev.discoveredNotes, note.id],
      };
      saveCareerStats(updated);
      return updated;
    });
  }, []);

  const proximityDanger =
    gameState === 'PLAYING' && hud.stalkerDistance < 14
      ? Math.min(0.68, ((14 - hud.stalkerDistance) / 14) * 0.68)
      : 0;

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#060709] text-[#ece8e1] touch-none">
      {/* Isolated 3D WebGL Viewport */}
      <HorrorViewport
        gameState={gameState}
        onGameStateChange={handleGameStateChange}
        onHudUpdate={setHud}
        onNoteDiscovered={handleNoteDiscovered}
        controlsRef={simControlsRef}
      />

      {/* Bodycam Vignette & Proximity Blood Scrim */}
      <div
        className="pointer-events-none absolute inset-0 z-10"
        style={{
          background:
            'radial-gradient(circle at center, transparent 46%, rgba(3, 4, 6, 0.8) 100%)',
        }}
      />

      {hud.isHidden && gameState === 'PLAYING' && (
        <div
          className="pointer-events-none absolute inset-0 z-10"
          style={{
            background:
              'repeating-linear-gradient(180deg, rgba(4,5,7,0.74) 0px, rgba(4,5,7,0.74) 14px, transparent 14px, transparent 28px)',
          }}
        />
      )}

      {(hud.damageFlash > 0 || proximityDanger > 0.12) && gameState === 'PLAYING' && (
        <div
          className="pointer-events-none absolute inset-0 z-10 transition-opacity duration-150"
          style={{
            opacity: Math.min(0.92, hud.damageFlash * 0.85 + proximityDanger),
            background:
              'radial-gradient(circle at center, transparent 42%, rgba(153, 27, 27, 0.78) 100%)',
          }}
        />
      )}

      {/* Active Gameplay HUD & Multi-Touch Controls */}
      {gameState === 'PLAYING' && (
        <>
          {/* Compact Mobile-Safe Top Bar (< 15% height) */}
          <header className="pointer-events-none absolute top-0 left-0 right-0 z-30 h-14 px-3 sm:px-5 flex items-center justify-between gap-2 bg-[#07090c]/82 border-b border-white/10">
            {/* Left: Health, Stamina & Fuses */}
            <div className="flex items-center gap-3 sm:gap-5 min-w-0">
              <div className="flex items-center gap-2">
                <Heart
                  className={`w-4 h-4 shrink-0 ${
                    hud.health <= 50 ? 'text-red-500' : 'text-emerald-400'
                  }`}
                  aria-hidden="true"
                />
                <div className="w-16 sm:w-24 flex flex-col gap-1">
                  <div className="h-1.5 w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-150 ${
                        hud.health <= 50 ? 'bg-red-500' : 'bg-emerald-500'
                      }`}
                      style={{ width: `${(hud.health / hud.maxHealth) * 100}%` }}
                    />
                  </div>
                  <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full bg-[#e5e0d8]"
                      style={{ width: `${hud.stamina}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold whitespace-nowrap">
                <Zap
                  className={`w-4 h-4 shrink-0 ${
                    hud.fusesCollected >= hud.fusesRequired
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                  }`}
                  aria-hidden="true"
                />
                <span className="font-mono-nums text-[#f7f3eb]">
                  {hud.fusesCollected}/{hud.fusesRequired}
                </span>
                <span className="text-[#9e968b] hidden sm:inline">
                  {hud.fusesCollected >= hud.fusesRequired ? '· Escape South' : '· Fuses'}
                </span>
              </div>

              <span className="font-mono-nums text-xs text-[#9e968b] hidden md:inline">
                {formatTime(hud.elapsedSeconds)}
              </span>
            </div>

            {/* Right: Audio & Pause Touch Targets (>= 44px) */}
            <div className="pointer-events-auto flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-white/12 bg-[#11151b] hover:bg-[#1a2028] text-[#e2dbd0] cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setGameState('PAUSED')}
                aria-label="Pause game"
                className="min-w-[44px] min-h-[44px] px-3 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-[#11151b] hover:bg-[#1a2028] text-xs font-semibold text-[#f7f3eb] whitespace-nowrap cursor-pointer"
              >
                <Pause className="w-4 h-4" aria-hidden="true" />
                <span className="hidden sm:inline">Pause</span>
              </button>
            </div>
          </header>

          {/* Motion Pulse Radar Readout */}
          {hud.pulse.active && (
            <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 flex items-center gap-3 px-4 py-2 rounded-lg bg-[#091118]/92 border border-sky-400/40 text-xs font-mono-nums whitespace-nowrap">
              <Compass className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
              {hud.pulse.nearestFuseDist !== null && hud.pulse.nearestFuseAngleDeg !== null && (
                <span className="text-amber-300">
                  {hud.fusesCollected >= hud.fusesRequired ? 'Exit' : 'Fuse'}:{' '}
                  {bearingArrow(hud.pulse.nearestFuseAngleDeg)} ({Math.round(hud.pulse.nearestFuseDist)}m)
                </span>
              )}
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <span className="text-red-400">
                Warden: {bearingArrow(hud.pulse.wardenAngleDeg)} ({Math.round(hud.pulse.wardenDist)}m)
              </span>
            </div>
          )}

          {/* Narrative / Alert Banner */}
          {hud.statusBanner && !hud.pulse.active && (
            <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-30 max-w-[90vw] sm:max-w-md text-center">
              <div
                className={`px-3.5 py-1.5 rounded-lg border text-xs sm:text-sm font-semibold tracking-wide ${
                  hud.stalkerState === 'CHASE'
                    ? 'bg-[#2a0909]/92 border-red-500/60 text-red-100'
                    : 'bg-[#0b0e13]/90 border-white/15 text-[#f4efe6]'
                }`}
              >
                {hud.statusBanner}
              </div>
            </div>
          )}

          {/* Center Crosshair & Tappable Interaction Prompt */}
          <div className="pointer-events-none absolute inset-0 z-25 flex flex-col items-center justify-center">
            <div
              className={`w-2 h-2 rounded-full transition-transform duration-150 ${
                hud.promptText ? 'bg-amber-400 scale-125' : 'bg-[#ece8e1]/65 scale-100'
              }`}
            />
            {hud.promptText && (
              <button
                type="button"
                onClick={() => simControlsRef.current?.triggerInteract()}
                className="pointer-events-auto mt-3 min-h-[44px] px-4 py-2 rounded-lg bg-[#0b0d12]/90 border border-amber-400/50 text-xs sm:text-sm font-semibold text-amber-200 shadow-lg cursor-pointer active:scale-95"
              >
                {hud.promptText}
              </button>
            )}
          </div>

          {/* Multi-Touch Joystick + Action Buttons */}
          <MobileControls hud={hud} controlsRef={simControlsRef} />
        </>
      )}

      {/* Play Store Title Screen */}
      {gameState === 'TITLE_MENU' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 sm:p-6 bg-[#050608]/82 overflow-y-auto">
          <div className="max-w-lg w-full bg-[#0d1015]/96 border border-white/12 rounded-2xl p-6 sm:p-8 shadow-2xl flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs font-mono-nums text-red-400 tracking-widest">
                <span>SECTOR 09 · SURVIVAL HORROR</span>
                <span className="text-[#9e968b]">
                  Files {career.discoveredNotes.length}/{LORE_NOTES.length}
                </span>
              </div>
              <h1 className="font-display text-3xl sm:text-5xl font-bold tracking-wide text-[#f7f3eb] animate-horror-flicker text-balance">
                BLACKWOOD WARD
              </h1>
              <p className="text-sm text-[#b8afa4] leading-relaxed mt-1">
                Recover 5 High-Voltage Fuse Cells in the dark, hide inside steel lockers when the
                Warden hunts, and power the South Emergency Exit.
              </p>
            </div>

            {/* Difficulty Segmented Selector */}
            <div className="flex flex-col gap-2">
              <span className="text-xs font-medium text-[#9e968b]">Difficulty</span>
              <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-[#080a0d] border border-white/10">
                <button
                  type="button"
                  onClick={() => setDifficulty('standard')}
                  className={`min-h-[44px] rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
                    difficulty === 'standard'
                      ? 'bg-[#1c222b] text-white border border-white/15'
                      : 'text-[#8e867c] hover:text-[#d6cfc5]'
                  }`}
                >
                  Standard
                </button>
                <button
                  type="button"
                  onClick={() => setDifficulty('nightmare')}
                  className={`min-h-[44px] rounded-lg text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    difficulty === 'nightmare'
                      ? 'bg-red-950/90 text-red-200 border border-red-500/40'
                      : 'text-[#8e867c] hover:text-[#d6cfc5]'
                  }`}
                >
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                  Nightmare
                </button>
              </div>
            </div>

            {/* Career Records Strip */}
            <div className="grid grid-cols-3 gap-2 border-y border-white/10 py-3.5 text-center">
              <div>
                <div className="text-[11px] text-[#8e867c]">Escapes</div>
                <div className="font-mono-nums text-base font-bold text-[#f4efe6] mt-0.5">
                  {career.escapes}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8e867c]">Best Standard</div>
                <div className="font-mono-nums text-base font-bold text-amber-300 mt-0.5">
                  {career.bestStandardTime !== null ? formatTime(career.bestStandardTime) : '--:--'}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-[#8e867c]">Best Nightmare</div>
                <div className="font-mono-nums text-base font-bold text-red-400 mt-0.5">
                  {career.bestNightmareTime !== null
                    ? formatTime(career.bestNightmareTime)
                    : '--:--'}
                </div>
              </div>
            </div>

            {/* Primary Touch Actions */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <button
                type="button"
                onClick={() => handleStartGame(difficulty)}
                className="flex-1 min-h-[48px] px-6 rounded-xl bg-red-700 hover:bg-red-600 text-white font-bold text-sm tracking-wide transition-colors cursor-pointer"
              >
                Play
              </button>

              <button
                type="button"
                onClick={() => setShowArchive(true)}
                className="min-h-[48px] px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#14181f] hover:bg-[#1c222b] text-xs font-semibold text-[#e2dbd0] cursor-pointer"
              >
                <BookOpen className="w-4 h-4" aria-hidden="true" />
                Files
              </button>

              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="min-h-[48px] min-w-[48px] inline-flex items-center justify-center rounded-xl border border-white/12 bg-[#14181f] hover:bg-[#1c222b] text-[#e2dbd0] cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Case Files / Lore Archive Modal */}
      {showArchive && (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-[#050608]/88">
          <div className="max-w-md w-full bg-[#0e1116] border border-white/14 rounded-2xl p-6 flex flex-col gap-4 max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-xl font-bold text-[#f7f3eb]">Case Files</h2>
              <button
                type="button"
                onClick={() => setShowArchive(false)}
                aria-label="Close files"
                className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-lg border border-white/12 bg-[#161a21] text-[#d6cfc5] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {LORE_NOTES.map((note) => {
                const found = career.discoveredNotes.includes(note.id);
                return (
                  <div
                    key={note.id}
                    className="p-3.5 rounded-xl border border-white/10 bg-[#12161d]"
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-300">
                      <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{found ? note.title : 'Unrecovered Document'}</span>
                    </div>
                    <p className="text-xs text-[#b5ada2] mt-1.5 leading-relaxed">
                      {found
                        ? note.body
                        : 'Explore the dark corridors of Blackwood Ward to recover this file.'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Found Lore Note Reader Overlay */}
      {activeNote && (
        <div className="absolute inset-0 z-40 flex items-center justify-center p-4 bg-[#050608]/86">
          <div className="max-w-md w-full bg-[#1a1712] border border-amber-500/35 rounded-2xl p-6 flex flex-col gap-4 shadow-2xl">
            <div className="flex items-center gap-2 text-xs font-mono-nums text-amber-400">
              <FileText className="w-4 h-4" aria-hidden="true" />
              <span>RECOVERED DOCUMENT</span>
            </div>
            <h2 className="font-display text-2xl font-bold text-[#f7f0e2]">{activeNote.title}</h2>
            <p className="text-sm text-[#ddd3c2] leading-relaxed">{activeNote.body}</p>
            <button
              type="button"
              onClick={() => {
                setActiveNote(null);
                handleResume();
              }}
              className="min-h-[48px] w-full rounded-xl bg-amber-500 hover:bg-amber-400 text-[#16120b] font-bold text-sm transition-colors cursor-pointer"
            >
              Continue
            </button>
          </div>
        </div>
      )}

      {/* Pause & Mobile Settings Modal */}
      {gameState === 'PAUSED' && !activeNote && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#050608]/84">
          <div className="max-w-sm w-full bg-[#0e1116]/96 border border-white/12 rounded-2xl p-6 flex flex-col gap-5">
            <div>
              <h2 className="font-display text-2xl font-bold text-[#f7f3eb]">Paused</h2>
              <p className="text-xs text-[#9c9488] mt-1 font-mono-nums">
                Fuses {hud.fusesCollected}/{hud.fusesRequired} · {formatTime(hud.elapsedSeconds)}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-xs text-[#c8c0b4]">
                <label htmlFor="sens-slider">Look Sensitivity</label>
                <span className="font-mono-nums">{sensitivity.toFixed(1)}</span>
              </div>
              <input
                id="sens-slider"
                type="range"
                min="0.8"
                max="5.0"
                step="0.2"
                value={sensitivity}
                onChange={handleSensitivityChange}
                className="w-full h-6 accent-red-600 cursor-pointer"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleToggleMute}
                className="min-h-[44px] rounded-xl border border-white/12 bg-[#161a21] text-xs font-semibold text-[#e2dbd0] cursor-pointer"
              >
                {muted ? 'Audio: Off' : 'Audio: On'}
              </button>
              <button
                type="button"
                onClick={handleToggleHaptics}
                className="min-h-[44px] rounded-xl border border-white/12 bg-[#161a21] text-xs font-semibold text-[#e2dbd0] cursor-pointer"
              >
                {haptics ? 'Vibrate: On' : 'Vibrate: Off'}
              </button>
            </div>

            <div className="flex flex-col gap-2.5 pt-1">
              <button
                type="button"
                onClick={handleResume}
                className="min-h-[48px] w-full inline-flex items-center justify-center gap-2 rounded-xl bg-red-700 hover:bg-red-600 text-white font-bold text-sm transition-colors cursor-pointer"
              >
                <Play className="w-4 h-4" aria-hidden="true" />
                Resume
              </button>
              <button
                type="button"
                onClick={() => handleStartGame(difficulty)}
                className="min-h-[44px] w-full inline-flex items-center justify-center gap-2 rounded-xl border border-white/12 bg-[#161a21] hover:bg-[#1e242d] text-[#d6cfc5] font-semibold text-sm transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
                Restart
              </button>
              <button
                type="button"
                onClick={() => setGameState('TITLE_MENU')}
                className="min-h-[44px] w-full rounded-xl text-xs font-semibold text-[#9c9488] hover:text-white cursor-pointer"
              >
                Main Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Game Over Modal */}
      {gameState === 'GAME_OVER' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#1a0505]/88">
          <div className="max-w-md w-full bg-[#0d0a0b]/96 border border-red-900/60 rounded-2xl p-6 sm:p-8 text-center flex flex-col items-center gap-5">
            <h2 className="font-display text-3xl sm:text-4xl font-bold text-red-500 tracking-wide">
              YOU WERE CAUGHT
            </h2>
            <p className="text-sm text-[#c8b8b8] leading-relaxed">
              Cut your flashlight and crouch or hide inside steel lockers when the heartbeat grows
              louder.
            </p>
            <div className="w-full border-y border-white/10 py-3.5 grid grid-cols-2 gap-4 text-xs">
              <div>
                <div className="text-[#968989]">Fuses</div>
                <div className="font-mono-nums text-lg font-bold text-[#f4efe6] mt-0.5">
                  {hud.fusesCollected} / {hud.fusesRequired}
                </div>
              </div>
              <div>
                <div className="text-[#968989]">Survived</div>
                <div className="font-mono-nums text-lg font-bold text-[#f4efe6] mt-0.5">
                  {formatTime(hud.elapsedSeconds)}
                </div>
              </div>
            </div>
            <div className="flex w-full gap-3">
              <button
                type="button"
                onClick={() => handleStartGame(difficulty)}
                className="flex-1 min-h-[48px] rounded-xl bg-red-700 hover:bg-red-600 text-white font-bold text-sm transition-colors cursor-pointer"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={() => setGameState('TITLE_MENU')}
                className="min-h-[48px] px-5 rounded-xl border border-white/12 bg-[#161a21] text-sm font-semibold text-[#d6cfc5] cursor-pointer"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Victory Modal with Survival Grade */}
      {gameState === 'VICTORY' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#050a08]/88">
          <div className="max-w-md w-full bg-[#0b100d]/96 border border-emerald-800/60 rounded-2xl p-6 sm:p-8 text-center flex flex-col items-center gap-5">
            <Trophy className="w-9 h-9 text-amber-400" aria-hidden="true" />
            <div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-emerald-400 tracking-wide">
                ESCAPED
              </h2>
              <p className="text-xs font-mono-nums text-[#9ab0a2] mt-1">
                Survival Rank: {computeGrade(hud.elapsedSeconds, hud.health, difficulty)}
              </p>
            </div>
            <p className="text-sm text-[#b9c8bf] leading-relaxed">
              Sector 09 power surged online and the emergency blast doors unsealed. You escaped
              Blackwood Ward alive.
            </p>
            <div className="w-full border-y border-white/10 py-3.5 grid grid-cols-3 gap-3 text-xs">
              <div>
                <div className="text-[#86998d]">Time</div>
                <div className="font-mono-nums text-base font-bold text-emerald-300 mt-0.5">
                  {formatTime(hud.elapsedSeconds)}
                </div>
              </div>
              <div>
                <div className="text-[#86998d]">Health</div>
                <div className="font-mono-nums text-base font-bold text-[#f4efe6] mt-0.5">
                  {Math.round(hud.health)}%
                </div>
              </div>
              <div>
                <div className="text-[#86998d]">Files</div>
                <div className="font-mono-nums text-base font-bold text-amber-300 mt-0.5">
                  {hud.notesCollected}/{hud.notesTotal}
                </div>
              </div>
            </div>
            <div className="flex w-full gap-3">
              <button
                type="button"
                onClick={() => handleStartGame(difficulty)}
                className="flex-1 min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-sm transition-colors cursor-pointer"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={() => setGameState('TITLE_MENU')}
                className="min-h-[48px] px-5 rounded-xl border border-white/12 bg-[#131a16] text-sm font-semibold text-[#d6cfc5] cursor-pointer"
              >
                Menu
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
