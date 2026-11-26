import {
  ChevronDown,
  ChevronUp,
  Compass,
  HelpCircle,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sun,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { gameAudio } from '../game3d/audio';
import {
  createGyaan3DEngine,
  type AtmospherePreset,
  type CameraPreset,
  type GameHudSnapshot,
  type Gyaan3DEngineHandle,
} from '../game3d/engine';
import type { Lang } from '../lib/i18n';

interface GyaanQuest3DGameProps {
  lang: Lang;
  studentName: string;
  onExit: () => void;
}

const BEST_SCORE_KEY = 'gq_3d_best_score';

const INITIAL_HUD: GameHudSnapshot = {
  phase: 'title',
  stage: 1,
  totalStages: 5,
  score: 0,
  combo: 0,
  maxCombo: 0,
  shields: 3,
  maxShields: 3,
  correctCount: 0,
  attemptsCount: 0,
  boostReadyPct: 100,
  currentQuest: null,
  feedbackBanner: null,
  cameraPreset: 'chase',
  atmosphere: 'dawn',
  contextLost: false,
};

export const GyaanQuest3DGame: React.FC<GyaanQuest3DGameProps> = ({
  lang,
  studentName,
  onExit,
}) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const engineRef = useRef<Gyaan3DEngineHandle | null>(null);
  const langRef = useRef<Lang>(lang);
  langRef.current = lang;

  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [muted, setMuted] = useState<boolean>(() => gameAudio.isMuted());
  const [dockCollapsed, setDockCollapsed] = useState<boolean>(false);
  const [showHint, setShowHint] = useState<boolean>(false);
  const [initError, setInitError] = useState<string | null>(null);
  const [bestScore, setBestScore] = useState<number>(() => {
    try {
      return Number(localStorage.getItem(BEST_SCORE_KEY) || 0);
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    let engine: Gyaan3DEngineHandle | null = null;
    try {
      engine = createGyaan3DEngine(container, langRef.current, (snapshot) => {
        setHud(snapshot);
      });
      engineRef.current = engine;
    } catch (err) {
      setInitError(err instanceof Error ? err.message : 'WebGL 3D rendering is unavailable in this browser.');
      return;
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'KeyM' && !e.repeat) {
        setMuted(gameAudio.toggleMuted());
      } else if (e.code === 'KeyH' && !e.repeat) {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      engine?.dispose();
      engineRef.current = null;
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setLanguage(lang);
  }, [lang]);

  useEffect(() => {
    setShowHint(false);
  }, [hud.stage, hud.phase]);

  useEffect(() => {
    if ((hud.phase === 'victory' || hud.phase === 'gameover') && hud.score > bestScore) {
      setBestScore(hud.score);
      try {
        localStorage.setItem(BEST_SCORE_KEY, String(hud.score));
      } catch {
        // ignore
      }
    }
  }, [hud.phase, hud.score, bestScore]);

  const isHi = lang === 'hi';
  const accuracy =
    hud.attemptsCount > 0 ? Math.round((hud.correctCount / hud.attemptsCount) * 100) : 100;

  const handleToggleMute = () => {
    setMuted(gameAudio.toggleMuted());
  };

  const handleAtmosphereChange = (preset: AtmospherePreset) => {
    engineRef.current?.setAtmosphere(preset);
    setHud((prev) => ({ ...prev, atmosphere: preset }));
  };

  return (
    <div
      className="fixed inset-0 z-50 w-screen h-screen overflow-hidden select-none bg-[#1B1F38]"
      role="application"
      aria-label="GyaanQuest 3D Knowledge Arena"
    >
      {/* Isolated WebGL Canvas Container */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full" />

      {/* WebGL Context Lost or Initialization Error Safe Recovery Banner */}
      {(hud.contextLost || initError) && (
        <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#181C30]/95 text-white p-6">
          <div className="max-w-md rounded-2xl border border-white/15 bg-[#20243A] p-6 text-center space-y-3">
            <h2 className="text-lg font-bold">
              {initError
                ? isHi
                  ? '3D एरिना लोड नहीं हो सका'
                  : '3D Arena Unavailable'
                : isHi
                  ? '3D ग्राफ़िक्स रीलोड हो रहे हैं...'
                  : 'Restoring 3D Graphics Context...'}
            </h2>
            <p className="text-sm text-white/75">
              {initError
                ? initError
                : isHi
                  ? 'कृपया प्रतीक्षा करें या डैशबोर्ड पर लौटें।'
                  : 'Please wait a moment or return to your learning dashboard.'}
            </p>
            <button
              type="button"
              onClick={onExit}
              className="rounded-xl bg-[#5146E5] px-5 py-2.5 text-sm font-bold text-white"
            >
              {isHi ? 'डैशबोर्ड पर लौटें' : 'Back to Dashboard'}
            </button>
          </div>
        </div>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {hud.phase === 'title' && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-5 sm:p-8">
          {/* Calm Top-Sky Negative Space Lockup */}
          <div className="flex items-start justify-between gap-4">
            <div className="pointer-events-auto max-w-lg rounded-2xl bg-[#181C30]/82 border border-white/15 px-5 py-4 text-white shadow-xl">
              <svg
                viewBox="0 0 320 56"
                className="w-64 sm:w-72 h-auto"
                aria-label="GyaanQuest 3D"
              >
                <defs>
                  <linearGradient id="gqTitleGrad" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#FFC857" />
                    <stop offset="100%" stopColor="#8065F5" />
                  </linearGradient>
                </defs>
                <polygon
                  points="22,6 38,18 32,42 12,42 6,18"
                  fill="url(#gqTitleGrad)"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                />
                <circle cx="22" cy="24" r="5" fill="#181C30" />
                <text
                  x="52"
                  y="30"
                  fill="#FFFFFF"
                  fontFamily="Plus Jakarta Sans, sans-serif"
                  fontWeight="800"
                  fontSize="24"
                  letterSpacing="-0.5"
                >
                  GyaanQuest 3D
                </text>
                <text
                  x="53"
                  y="48"
                  fill="#FFC857"
                  fontFamily="DM Sans, sans-serif"
                  fontWeight="600"
                  fontSize="12"
                >
                  SKY COURTYARD · KNOWLEDGE ROVER
                </text>
              </svg>
              <p className="mt-2 text-xs sm:text-sm text-white/80 leading-relaxed">
                {isHi
                  ? `${studentName}, अपने ज्ञान रोवर को उड़ाएँ, सही उत्तर वाले क्रिस्टल चुनें और ड्रोन से बचें!`
                  : `Pilot your Knowledge Rover, ${studentName}. Capture the right answer crystal and dodge patrol sentinels!`}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => engineRef.current?.startGame()}
                  className="inline-flex items-center gap-2 rounded-xl bg-[#FFC857] px-5 py-2.5 text-sm font-extrabold text-[#20243A] hover:bg-[#ffd57e] transition-transform active:scale-95 min-h-[44px]"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{isHi ? 'खेल शुरू करें' : 'Start Quest'}</span>
                </button>
                {bestScore > 0 && (
                  <span className="text-xs font-mono font-semibold text-white/80 tabular-nums">
                    {isHi ? 'सर्वश्रेष्ठ:' : 'Best:'} {bestScore} pts
                  </span>
                )}
              </div>
            </div>

            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-[#181C30]/85 border border-white/15 text-white hover:bg-[#252B48]"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={onExit}
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#181C30]/85 border border-white/15 px-3.5 h-11 text-xs font-bold text-white hover:bg-[#252B48]"
              >
                <X className="w-4 h-4" />
                <span>{isHi ? 'बाहर निकलें' : 'Exit'}</span>
              </button>
            </div>
          </div>

          {/* Single Flat Control-Hint Line at Bottom */}
          <div className="flex justify-center">
            <div className="rounded-xl bg-[#181C30]/85 border border-white/12 px-4 py-2 text-xs font-medium text-white/85 tracking-wide">
              WASD / Arrows Move · Space Boost · C Camera · M Sound · Esc Pause · Drag to Orbit
            </div>
          </div>
        </div>
      )}

      {/* ACTIVE GAMEPLAY PERIMETER HUD (pointer-events: none wrapper, >=85% unobstructed center) */}
      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-3 sm:p-5">
          {/* Top Perimeter Row */}
          <div className="flex items-start justify-between gap-3">
            {/* Top-Left Telemetry Cluster */}
            <div className="flex flex-wrap items-center gap-2.5 rounded-2xl bg-[#181C30]/88 border border-white/15 px-3.5 py-2.5 text-white">
              <div className="text-xs font-bold tabular-nums">
                <span className="text-white/60">{isHi ? 'चरण' : 'Stage'}</span>{' '}
                <span className="text-[#FFC857]">
                  {hud.stage}/{hud.totalStages}
                </span>
              </div>
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <div className="text-xs font-bold font-mono tabular-nums">
                {hud.score} <span className="text-white/60">pts</span>
              </div>
              {hud.combo > 1 && (
                <>
                  <span className="text-white/25" aria-hidden="true">
                    ·
                  </span>
                  <div className="text-xs font-extrabold text-[#36B879] tabular-nums">
                    {hud.combo}x
                  </div>
                </>
              )}
              <span className="text-white/25" aria-hidden="true">
                ·
              </span>
              <div className="flex items-center gap-1" aria-label={`Shields ${hud.shields}`}>
                {Array.from({ length: hud.maxShields }).map((_, i) => (
                  <Shield
                    key={i}
                    className={`w-4 h-4 ${
                      i < hud.shields ? 'text-[#36B879] fill-[#36B879]/30' : 'text-white/20'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Top-Center Current Educational Prompt */}
            {hud.currentQuest && (
              <div className="pointer-events-auto max-w-xl flex-1 mx-auto rounded-2xl bg-[#181C30]/90 border border-white/15 px-4 py-2.5 text-white text-center shadow-lg">
                <div className="flex items-center justify-center gap-2 text-[11px] font-semibold text-[#FFC857]">
                  <span>
                    {isHi ? hud.currentQuest.subjectHi : hud.currentQuest.subjectEn}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHint((v) => !v)}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-0.5 text-[11px] text-white/90 hover:bg-white/20"
                  >
                    <HelpCircle className="w-3 h-3" />
                    <span>{isHi ? 'हिंट' : 'Hint'}</span>
                  </button>
                </div>
                <p className="text-sm sm:text-base font-bold leading-snug mt-0.5 text-balance">
                  {isHi ? hud.currentQuest.promptHi : hud.currentQuest.promptEn}
                </p>
                {showHint && (
                  <p className="mt-1 text-xs text-[#FFC857]">
                    {isHi ? hud.currentQuest.hintHi : hud.currentQuest.hintEn}
                  </p>
                )}
              </div>
            )}

            {/* Top-Right Quick Actions */}
            <div className="pointer-events-auto flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={handleToggleMute}
                aria-label={muted ? 'Unmute sound' : 'Mute sound'}
                className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#181C30]/88 border border-white/15 text-white hover:bg-[#252B48]"
              >
                {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.togglePause()}
                aria-label="Pause game"
                className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#181C30]/88 border border-white/15 text-white hover:bg-[#252B48]"
              >
                <Pause className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onExit}
                aria-label="Exit 3D Quest"
                className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-[#181C30]/88 border border-white/15 text-white hover:bg-[#252B48]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Transient Feedback Toast (positioned high, never blocking center rover) */}
          {hud.feedbackBanner && (
            <div className="flex justify-center mt-2">
              <div
                className={`rounded-xl px-4 py-1.5 text-xs font-bold border ${
                  hud.feedbackBanner.tone === 'success'
                    ? 'bg-[#18382B]/92 border-[#36B879]/60 text-[#B8F3D3]'
                    : hud.feedbackBanner.tone === 'danger'
                      ? 'bg-[#3B1823]/92 border-[#F43F5E]/60 text-[#FFD0D8]'
                      : 'bg-[#181C30]/90 border-[#FFC857]/40 text-[#FFE8B3]'
                }`}
              >
                {isHi ? hud.feedbackBanner.textHi : hud.feedbackBanner.textEn}
              </div>
            </div>
          )}

          {/* Bottom Collapsible Control Dock + Touch Controls */}
          <div className="mt-auto flex flex-col items-center gap-2">
            {/* Mobile / Touch Directional Pad + Boost */}
            <div className="pointer-events-auto flex sm:hidden w-full items-end justify-between px-1 pb-1">
              <div className="grid grid-cols-3 gap-1 w-32">
                <div />
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.setVirtualMove(0, -1)}
                  onPointerUp={() => engineRef.current?.setVirtualMove(0, 0)}
                  onPointerCancel={() => engineRef.current?.setVirtualMove(0, 0)}
                  onPointerLeave={() => engineRef.current?.setVirtualMove(0, 0)}
                  className="h-10 rounded-xl bg-[#181C30]/85 border border-white/15 text-white font-bold text-sm"
                >
                  ▲
                </button>
                <div />
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.setVirtualMove(-1, 0)}
                  onPointerUp={() => engineRef.current?.setVirtualMove(0, 0)}
                  onPointerCancel={() => engineRef.current?.setVirtualMove(0, 0)}
                  onPointerLeave={() => engineRef.current?.setVirtualMove(0, 0)}
                  className="h-10 rounded-xl bg-[#181C30]/85 border border-white/15 text-white font-bold text-sm"
                >
                  ◀
                </button>
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.setVirtualMove(0, 1)}
                  onPointerUp={() => engineRef.current?.setVirtualMove(0, 0)}
                  onPointerCancel={() => engineRef.current?.setVirtualMove(0, 0)}
                  onPointerLeave={() => engineRef.current?.setVirtualMove(0, 0)}
                  className="h-10 rounded-xl bg-[#181C30]/85 border border-white/15 text-white font-bold text-sm"
                >
                  ▼
                </button>
                <button
                  type="button"
                  onPointerDown={() => engineRef.current?.setVirtualMove(1, 0)}
                  onPointerUp={() => engineRef.current?.setVirtualMove(0, 0)}
                  onPointerCancel={() => engineRef.current?.setVirtualMove(0, 0)}
                  onPointerLeave={() => engineRef.current?.setVirtualMove(0, 0)}
                  className="h-10 rounded-xl bg-[#181C30]/85 border border-white/15 text-white font-bold text-sm"
                >
                  ▶
                </button>
              </div>
              <button
                type="button"
                onClick={() => engineRef.current?.triggerBoost()}
                className="h-12 px-4 rounded-xl bg-[#FFC857] text-[#20243A] font-extrabold text-xs inline-flex items-center gap-1.5"
              >
                <Zap className="w-4 h-4" />
                <span>Boost</span>
              </button>
            </div>

            {/* Collapse / Expand Toggle */}
            <div className="pointer-events-auto flex flex-col items-center">
              <button
                type="button"
                onClick={() => setDockCollapsed((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-t-xl bg-[#181C30]/88 border border-b-0 border-white/15 px-3 py-1 text-[11px] font-semibold text-white/85 hover:text-white"
              >
                {dockCollapsed ? (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>{isHi ? 'कंट्रोल दिखाएँ (H)' : 'Show Controls (H)'}</span>
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>{isHi ? 'कंट्रोल छिपाएँ (H)' : 'Hide Controls (H)'}</span>
                  </>
                )}
              </button>

              {!dockCollapsed && (
                <div className="flex flex-wrap items-center justify-center gap-3 rounded-2xl bg-[#181C30]/90 border border-white/15 px-4 py-2 text-xs text-white shadow-xl">
                  {/* Camera Presets */}
                  <div className="flex items-center gap-1.5">
                    <Compass className="w-3.5 h-3.5 text-[#FFC857]" />
                    {(['chase', 'overhead', 'orbit'] as CameraPreset[]).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => engineRef.current?.setCameraPreset(preset)}
                        className={`px-2.5 py-1 rounded-lg font-semibold capitalize whitespace-nowrap transition-colors ${
                          hud.cameraPreset === preset
                            ? 'bg-[#5146E5] text-white'
                            : 'text-white/70 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <span className="text-white/20" aria-hidden="true">
                    |
                  </span>

                  {/* Atmosphere Lighting Presets */}
                  <div className="flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-[#FFC857]" />
                    {(['dawn', 'twilight', 'courtyard'] as AtmospherePreset[]).map((atm) => (
                      <button
                        key={atm}
                        type="button"
                        onClick={() => handleAtmosphereChange(atm)}
                        className={`px-2.5 py-1 rounded-lg font-semibold capitalize whitespace-nowrap transition-colors ${
                          hud.atmosphere === atm
                            ? 'bg-[#FFC857] text-[#20243A]'
                            : 'text-white/70 hover:text-white hover:bg-white/10'
                        }`}
                      >
                        {atm}
                      </button>
                    ))}
                  </div>

                  <span className="text-white/20 hidden sm:inline" aria-hidden="true">
                    |
                  </span>

                  {/* Boost Gauge & Action */}
                  <button
                    type="button"
                    onClick={() => engineRef.current?.triggerBoost()}
                    className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-white/10 hover:bg-white/20 px-2.5 py-1 font-semibold tabular-nums"
                  >
                    <Zap className="w-3.5 h-3.5 text-[#FFC857]" />
                    <span>Boost {hud.boostReadyPct}%</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {hud.phase === 'paused' && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#121526]/70 p-4">
          <div className="w-full max-w-sm rounded-3xl bg-[#1C2138] border border-white/15 p-6 text-white text-center space-y-5 shadow-2xl">
            <h2 className="text-2xl font-extrabold font-display">
              {isHi ? 'खेल रोका गया' : 'Quest Paused'}
            </h2>
            <p className="text-sm text-white/75 tabular-nums">
              {isHi ? 'स्कोर:' : 'Score:'} {hud.score} · {isHi ? 'चरण' : 'Stage'} {hud.stage}/{hud.totalStages}
            </p>
            <div className="flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => engineRef.current?.resumeGame()}
                className="w-full rounded-xl bg-[#FFC857] py-3 text-sm font-extrabold text-[#20243A] min-h-[44px]"
              >
                {isHi ? 'खेल जारी रखें' : 'Resume Quest'}
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="w-full rounded-xl bg-white/10 py-2.5 text-sm font-bold text-white hover:bg-white/15 min-h-[44px]"
              >
                {isHi ? 'फिर से शुरू करें' : 'Restart Run'}
              </button>
              <button
                type="button"
                onClick={onExit}
                className="w-full rounded-xl border border-white/15 py-2.5 text-sm font-semibold text-white/80 hover:text-white min-h-[44px]"
              >
                {isHi ? 'डैशबोर्ड पर लौटें' : 'Back to Dashboard'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* VICTORY / GAME OVER MODAL */}
      {(hud.phase === 'victory' || hud.phase === 'gameover') && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#121526]/75 p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#1C2138] border border-white/15 p-7 text-white text-center space-y-5 shadow-2xl">
            <div className="space-y-1">
              <div className="text-xs font-bold uppercase tracking-wider text-[#FFC857]">
                {hud.phase === 'victory'
                  ? isHi
                    ? 'मिशन पूरा हुआ'
                    : 'Knowledge Arena Cleared'
                  : isHi
                    ? 'अभियान समाप्त'
                    : 'Run Ended'}
              </div>
              <h2 className="text-2xl sm:text-3xl font-extrabold font-display">
                {hud.phase === 'victory'
                  ? isHi
                    ? 'शानदार उड़ान!'
                    : 'Quest Victory!'
                  : isHi
                    ? 'दोबारा कोशिश करें!'
                    : 'Shields Depleted'}
              </h2>
            </div>

            <div className="grid grid-cols-3 gap-3 rounded-2xl bg-[#131729] border border-white/10 p-4 tabular-nums">
              <div>
                <div className="text-xs text-white/60">{isHi ? 'स्कोर' : 'Score'}</div>
                <div className="text-lg font-extrabold text-[#FFC857]">{hud.score}</div>
              </div>
              <div>
                <div className="text-xs text-white/60">{isHi ? 'सटीकता' : 'Accuracy'}</div>
                <div className="text-lg font-extrabold text-[#36B879]">{accuracy}%</div>
              </div>
              <div>
                <div className="text-xs text-white/60">{isHi ? 'सर्वश्रेष्ठ कॉम्बो' : 'Max Combo'}</div>
                <div className="text-lg font-extrabold text-[#8065F5]">{hud.maxCombo}x</div>
              </div>
            </div>

            <div className="text-xs text-white/70 tabular-nums">
              {isHi ? 'उच्चतम स्कोर:' : 'Personal Best:'} {Math.max(bestScore, hud.score)} pts
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                onClick={() => engineRef.current?.startGame()}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#FFC857] py-3 text-sm font-extrabold text-[#20243A] min-h-[44px]"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isHi ? 'फिर से खेलें' : 'Play Again'}</span>
              </button>
              <button
                type="button"
                onClick={onExit}
                className="flex-1 rounded-xl border border-white/15 bg-white/8 py-3 text-sm font-bold text-white hover:bg-white/15 min-h-[44px]"
              >
                {isHi ? 'डैशबोर्ड पर लौटें' : 'Back to Dashboard'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
