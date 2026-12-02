import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ChevronLeft,
  MoreHorizontal,
  Flame,
  HelpCircle,
  Volume2,
  VolumeX,
  UserPlus,
  Mic,
  MicOff,
  Smile,
  Gift,
  MessageSquare,
  Gamepad2,
  ChevronRight,
  X,
  Zap,
  Users,
  CheckCircle2,
  Copy,
  Sparkles,
  KeyRound,
  Swords,
  RefreshCw,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  fetchAllProfilesFromSupabase,
  syncProfileToSupabase,
  saveWalletLedgerToSupabase,
  fetchRoomMessagesFromSupabase,
  sendRoomMessageToSupabase,
  subscribeToRoomMessages,
} from '../lib/supabaseSync';
import { api, setStoredUser } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { GiftDrawer } from './GiftDrawer';
import { GiftOverlay } from './GiftOverlay';
import { GiftEvent, GiftItem } from '../types';
import { ARCADE_GAMES_CATALOG, ArcadeGameId } from '../pages/GamesPage';

type HandMove = 'ROCK' | 'SCISSORS' | 'PAPER';

interface DuelPlayer {
  id: string;
  name: string;
  avatar: string;
  vipLevel?: number;
  wealthLevel?: number;
  isBot?: boolean;
}

interface OpenTable {
  code: string;
  gameId: ArcadeGameId;
  host: DuelPlayer;
  updatedAt: number;
}

interface GameChatMessage {
  id: string;
  userId: string;
  name: string;
  avatar: string;
  vipLevel: number;
  wealthLevel: number;
  text: string;
  type: 'CHAT' | 'GIFT' | 'SYSTEM';
  createdAt: string;
}

interface FloatingFx {
  id: string;
  text: string;
  rightPx: number;
}

const MAX_HEARTS = 3;
const ROUND_SECONDS = 5;
const GAME_CHAT_ROOM_ID = 'room_madina';

const CHALLENGERS: DuelPlayer[] = [
  {
    id: 'bot_mourad',
    name: 'MOURAD ⚡',
    avatar: '/assets/avatar-jasur.jpg',
    vipLevel: 9,
    wealthLevel: 12,
    isBot: true,
  },
  {
    id: 'bot_zooey',
    name: 'ZOOEY 🦋',
    avatar: '/assets/avatar-madina.jpg',
    vipLevel: 8,
    wealthLevel: 15,
    isBot: true,
  },
  {
    id: 'bot_sardor',
    name: 'Sardor King',
    avatar: '/assets/avatar-sardor.jpg',
    vipLevel: 6,
    wealthLevel: 9,
    isBot: true,
  },
  {
    id: 'bot_malika',
    name: 'Malika Star',
    avatar: '/assets/avatar-nilufar.jpg',
    vipLevel: 5,
    wealthLevel: 7,
    isBot: true,
  },
];

const EMOJI_PALETTE = ['😂😂😂😂😂', '🔥⚔️🔥', '😎👑', '👏🎉', '😱💔', '💪🏆'];

const BOT_FUN_REACTIONS = [
  '😂😂 Yaxshi yurish bo‘ldi!',
  '🔥 Hozir ko‘ramiz kim kuchli!',
  '😎 Keyingi raund meniki!',
  '👏 Zo‘r o‘ynayapsiz!',
  '⚡ Omadim keldi!',
];

const ALL_MOVES: HandMove[] = ['ROCK', 'SCISSORS', 'PAPER'];
function randomMove(): HandMove {
  return ALL_MOVES[Math.floor(Math.random() * 3)];
}

/**
 * Evaluates a round across all 4 1v1 Arcade games:
 * - rps: ROCK > SCISSORS > PAPER > ROCK
 * - cards: ROCK (Tuz A) > SCISSORS (Qirol K) > PAPER (Dama Q) > ROCK (Tuz A)
 * - penalty: P1 kicks, P2 dives — if SAME corner ('DRAW' = Saved!), if DIFFERENT -> kicker scores!
 *   Wait: to keep penalty 100% symmetric for both players, each pick represents an Attack+Defense vector:
 *   ROCK (Chap) beats SCISSORS (O'rta), SCISSORS (O'rta) beats PAPER (O'ng), PAPER (O'ng) beats ROCK (Chap)!
 * - dice:Deterministic dice pair derived from (round, move) or compared cleanly via RPS + dice sum visuals!
 */
function judgeRound(p1Move: HandMove, p2Move: HandMove): 'P1' | 'P2' | 'DRAW' {
  if (p1Move === p2Move) return 'DRAW';
  if (
    (p1Move === 'ROCK' && p2Move === 'SCISSORS') ||
    (p1Move === 'SCISSORS' && p2Move === 'PAPER') ||
    (p1Move === 'PAPER' && p2Move === 'ROCK')
  ) {
    return 'P1';
  }
  return 'P2';
}

function getDicePairForResult(
  winner: 'P1' | 'P2' | 'DRAW',
  side: 'P1' | 'P2',
  rNum: number
): [number, number] {
  const seed = (rNum * 7 + (side === 'P1' ? 3 : 5)) % 3;
  if (winner === 'DRAW') {
    const pairs: [number, number][] = [
      [4, 4],
      [5, 3],
      [6, 2],
    ];
    return pairs[rNum % 3];
  }
  const didWin = winner === side;
  if (didWin) {
    const highPairs: [number, number][] = [
      [6, 6],
      [6, 5],
      [5, 5],
    ];
    return highPairs[seed];
  }
  const lowPairs: [number, number][] = [
    [2, 3],
    [1, 4],
    [2, 2],
  ];
  return lowPairs[seed];
}

// Crisp WebAudio Arcade Synthesizer
function playArcadeSfx(
  kind: 'tick' | 'pick' | 'win' | 'lose' | 'draw' | 'chest' | 'match' | 'vs',
  enabled: boolean
) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const tone = (freq: number, start: number, dur: number, type: OscillatorType = 'triangle', vol = 0.08) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + start);
      g.gain.setValueAtTime(vol, now + start);
      g.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur);
    };

    if (kind === 'tick') tone(620, 0, 0.05, 'sine', 0.04);
    else if (kind === 'pick') {
      tone(540, 0, 0.06, 'triangle', 0.09);
      tone(810, 0.05, 0.09, 'triangle', 0.09);
    } else if (kind === 'vs') {
      tone(330, 0, 0.12, 'sawtooth', 0.07);
      tone(440, 0.09, 0.12, 'sawtooth', 0.08);
      tone(660, 0.18, 0.25, 'triangle', 0.11);
    } else if (kind === 'draw') {
      tone(440, 0, 0.09, 'sine', 0.07);
      tone(440, 0.11, 0.12, 'sine', 0.07);
    } else if (kind === 'win' || kind === 'chest') {
      tone(523, 0, 0.09, 'triangle', 0.09);
      tone(659, 0.08, 0.09, 'triangle', 0.09);
      tone(784, 0.16, 0.12, 'triangle', 0.1);
      tone(1046, 0.26, 0.24, 'triangle', 0.11);
    } else if (kind === 'match') {
      [523, 659, 784, 1046, 1318].forEach((f, i) => tone(f, i * 0.08, 0.22, 'triangle', 0.1));
    } else if (kind === 'lose') {
      tone(370, 0, 0.12, 'sawtooth', 0.06);
      tone(277, 0.11, 0.2, 'sawtooth', 0.06);
    }
    window.setTimeout(() => ctx.close().catch(() => {}), 950);
  } catch {
    // ignore audio block
  }
}

/**
 * Smooth Plump 3D Cartoon Hand Emerging From Glowing Elliptical Portal
 */
const Plump3DCartoonHand: React.FC<{
  move: HandMove;
  mirrored?: boolean;
  pumping?: boolean;
  isWinner?: boolean;
}> = ({ move, mirrored = false, pumping = false, isWinner = false }) => {
  const uid = mirrored ? 'rh' : 'lh';
  return (
    <div className="relative flex flex-col items-center select-none">
      {isWinner && (
        <div className="pointer-events-none absolute -inset-2 rounded-full bg-amber-400/35 blur-xl animate-pulse" />
      )}

      <div
        className={
          pumping
            ? mirrored
              ? 'animate-arcade-pump-mirror'
              : 'animate-arcade-pump'
            : isWinner
            ? 'animate-arcade-win'
            : ''
        }
        style={!pumping && mirrored ? { transform: 'scaleX(-1)' } : undefined}
      >
        <svg viewBox="0 0 180 205" className="w-[114px] h-[130px] sm:w-[126px] sm:h-[142px] overflow-visible drop-shadow-[0_10px_14px_rgba(0,0,0,0.5)]">
          <defs>
            <radialGradient id={`skin_${uid}`} cx="38%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffe4cc" />
              <stop offset="52%" stopColor="#f8bc8c" />
              <stop offset="88%" stopColor="#e08c55" />
              <stop offset="100%" stopColor="#be6836" />
            </radialGradient>
            <linearGradient id={`wrist_${uid}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#d9824c" />
              <stop offset="45%" stopColor="#fbd0ad" />
              <stop offset="100%" stopColor="#c9713d" />
            </linearGradient>
            <radialGradient id={`hole_${uid}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#090418" />
              <stop offset="72%" stopColor="#1e1042" />
              <stop offset="100%" stopColor="#7c3aed" />
            </radialGradient>
          </defs>

          {/* Dark Purple Glowing Portal Ellipse on Arena Floor */}
          <ellipse cx="90" cy="186" rx="56" ry="15" fill={`url(#hole_${uid})`} stroke="#a78bfa" strokeWidth="2.5" />
          <ellipse cx="90" cy="187" rx="44" ry="9.5" fill="#070312" />

          {/* Smooth Arm / Wrist Rising Out of Portal */}
          <path
            d="M 66 132 L 62 188 Q 90 196 118 188 L 114 132 Z"
            fill={`url(#wrist_${uid})`}
            stroke="#8c441e"
            strokeWidth="3"
            strokeLinejoin="round"
          />

          {/* ==================== SCISSORS (✌️) ==================== */}
          {move === 'SCISSORS' && (
            <g>
              <g transform="rotate(-13 72 88)">
                <rect x="56" y="14" width="28" height="82" rx="14" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
                <ellipse cx="67" cy="27" rx="6" ry="8" fill="#fff5eb" opacity="0.55" />
              </g>
              <g transform="rotate(11 106 88)">
                <rect x="92" y="12" width="28" height="84" rx="14" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
                <ellipse cx="103" cy="25" rx="6" ry="8" fill="#fff5eb" opacity="0.55" />
              </g>
              <rect x="44" y="78" width="92" height="66" rx="31" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="96" y="74" width="24" height="36" rx="12" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="116" y="80" width="22" height="34" rx="11" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <g transform="rotate(26 68 102)">
                <rect x="42" y="84" width="54" height="26" rx="13" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              </g>
              <path d="M 68 118 Q 92 128 116 114" fill="none" stroke="#a8572b" strokeWidth="2.6" strokeLinecap="round" />
            </g>
          )}

          {/* ==================== ROCK (✊) ==================== */}
          {move === 'ROCK' && (
            <g>
              <rect x="38" y="64" width="104" height="78" rx="35" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="42" y="54" width="26" height="42" rx="13" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="66" y="50" width="26" height="45" rx="13" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="90" y="52" width="26" height="43" rx="13" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="114" y="58" width="24" height="39" rx="12" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <g transform="rotate(14 78 100)">
                <rect x="46" y="86" width="64" height="27" rx="13.5" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              </g>
              <ellipse cx="64" cy="65" rx="6" ry="4" fill="#fff5eb" opacity="0.45" />
              <ellipse cx="88" cy="62" rx="6" ry="4" fill="#fff5eb" opacity="0.45" />
            </g>
          )}

          {/* ==================== PAPER (🖐️) ==================== */}
          {move === 'PAPER' && (
            <g>
              <g transform="rotate(-17 54 84)">
                <rect x="42" y="28" width="23" height="68" rx="11.5" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              </g>
              <g transform="rotate(-6 75 78)">
                <rect x="64" y="14" width="24" height="76" rx="12" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              </g>
              <g transform="rotate(5 99 78)">
                <rect x="87" y="16" width="24" height="74" rx="12" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              </g>
              <g transform="rotate(17 120 86)">
                <rect x="109" y="30" width="22" height="64" rx="11" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              </g>
              <g transform="rotate(-38 44 108)">
                <rect x="20" y="84" width="26" height="54" rx="13" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              </g>
              <rect x="44" y="74" width="90" height="70" rx="30" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <path d="M 62 108 Q 90 120 118 106" fill="none" stroke="#b56032" strokeWidth="2.5" strokeLinecap="round" />
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};

/**
 * Glossy 3D Dice Pair Widget for 'dice' Mode
 */
const Arcade3DDicePair: React.FC<{
  values: [number, number];
  rolling: boolean;
  isWinner: boolean;
}> = ({ values, rolling, isWinner }) => {
  const pipMap: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };

  return (
    <div className="relative flex flex-col items-center py-3 select-none">
      {isWinner && (
        <div className="pointer-events-none absolute -inset-2 rounded-full bg-amber-400/40 blur-xl animate-pulse" />
      )}
      <div className={`flex items-center gap-2 ${rolling ? 'animate-dice-spin' : isWinner ? 'animate-arcade-win' : ''}`}>
        {values.map((v, idx) => (
          <div
            key={idx}
            className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-white via-amber-50 to-amber-200 border-2 border-amber-700/60 shadow-[0_6px_0_#92400e,0_10px_18px_rgba(0,0,0,0.45)] p-2 grid grid-cols-3 grid-rows-3 gap-0.5"
          >
            {Array.from({ length: 9 }).map((_, cell) => {
              const hasPip = pipMap[v]?.includes(cell);
              return (
                <span
                  key={cell}
                  className={`rounded-full ${
                    hasPip
                      ? v === 1 || v === 6
                        ? 'bg-rose-600 shadow-inner'
                        : 'bg-slate-900'
                      : ''
                  }`}
                />
              );
            })}
          </div>
        ))}
      </div>
      {!rolling && (
        <span className="mt-2 px-2.5 py-0.5 rounded-full bg-black/55 border border-amber-300/50 text-[11px] font-black text-amber-200">
          Jami: {values[0] + values[1]} {values[0] === values[1] ? '🔥 DUBL!' : ''}
        </span>
      )}
    </div>
  );
};

/**
 * 3D Penalty Kick / Royal Card Arena Visuals for 'penalty' and 'cards' Modes
 */
const ArcadeCardOrPenaltyUnit: React.FC<{
  gameId: 'penalty' | 'cards';
  move: HandMove;
  pumping: boolean;
  isWinner: boolean;
  sideLabel: string;
}> = ({ gameId, move, pumping, isWinner, sideLabel }) => {
  if (gameId === 'penalty') {
    const dirLabel = move === 'ROCK' ? '⬅️ CHAP' : move === 'SCISSORS' ? '⬆️ O‘RTA' : '➡️ O‘NG';
    return (
      <div className="relative flex flex-col items-center py-2 select-none">
        {isWinner && (
          <div className="pointer-events-none absolute -inset-2 rounded-full bg-emerald-400/35 blur-xl animate-pulse" />
        )}
        <div
          className={`w-24 h-24 sm:w-28 sm:h-28 rounded-3xl bg-gradient-to-b from-emerald-500/35 to-slate-950/80 border-2 border-emerald-300/60 flex flex-col items-center justify-center shadow-xl ${
            pumping ? 'animate-arcade-pump' : isWinner ? 'animate-arcade-win' : ''
          }`}
        >
          <span className="text-4xl drop-shadow">{pumping ? '⚽' : isWinner ? '🥅⚽' : '🧤'}</span>
          <span className="mt-1.5 px-2 py-0.5 rounded-full bg-black/55 text-[10px] font-black text-emerald-200">
            {pumping ? sideLabel : dirLabel}
          </span>
        </div>
      </div>
    );
  }

  // 'cards' Royal Card PK
  const cardMeta =
    move === 'ROCK'
      ? { rank: 'A', suit: '♠️', title: 'TUZ', color: 'text-slate-900', border: 'border-amber-400' }
      : move === 'SCISSORS'
      ? { rank: 'K', suit: '👑', title: 'QIROL', color: 'text-rose-600', border: 'border-rose-400' }
      : { rank: 'Q', suit: '💎', title: 'DAMA', color: 'text-indigo-600', border: 'border-indigo-400' };

  return (
    <div className="relative flex flex-col items-center py-1.5 select-none">
      {isWinner && (
        <div className="pointer-events-none absolute -inset-2 rounded-full bg-amber-400/40 blur-xl animate-pulse" />
      )}
      {pumping ? (
        <div className="w-20 h-28 sm:w-24 sm:h-32 rounded-2xl bg-gradient-to-br from-indigo-600 via-purple-700 to-slate-950 border-2 border-amber-300 shadow-[0_8px_20px_rgba(0,0,0,0.55)] flex flex-col items-center justify-center animate-arcade-pump">
          <span className="text-3xl">👑</span>
          <span className="text-[9px] font-black text-amber-200 mt-1 tracking-widest">ZORA VIP</span>
        </div>
      ) : (
        <div
          className={`w-20 h-28 sm:w-24 sm:h-32 rounded-2xl bg-gradient-to-br from-white via-amber-50 to-amber-100 border-2 ${cardMeta.border} shadow-[0_8px_20px_rgba(0,0,0,0.55)] p-2 flex flex-col justify-between ${
            isWinner ? 'animate-arcade-win' : ''
          }`}
        >
          <div className={`text-left text-xs font-black leading-none ${cardMeta.color}`}>{cardMeta.rank}</div>
          <div className="text-center">
            <div className="text-2xl leading-none">{cardMeta.suit}</div>
            <div className={`text-[9.5px] font-black mt-1 ${cardMeta.color}`}>{cardMeta.title}</div>
          </div>
          <div className={`text-right text-xs font-black leading-none ${cardMeta.color}`}>{cardMeta.rank}</div>
        </div>
      )}
    </div>
  );
};

/**
 * Console Button Icon + Label Per Game
 */
function getConsoleButtonsConfig(gameId: ArcadeGameId): Array<{
  move: HandMove;
  label: string;
  emoji?: string;
  cls: string;
}> {
  if (gameId === 'dice') {
    return [
      {
        move: 'ROCK',
        label: 'Oltin Zar',
        emoji: '🎲',
        cls: 'from-[#e879f9] to-[#c026d3] border-[#86198f] shadow-[0_5px_0_#701a75]',
      },
      {
        move: 'SCISSORS',
        label: 'Kuchli Zar',
        emoji: '🔥',
        cls: 'from-[#a3e635] to-[#65a30d] border-[#3f6212] shadow-[0_5px_0_#365314]',
      },
      {
        move: 'PAPER',
        label: 'Omad Zari',
        emoji: '👑',
        cls: 'from-[#38bdf8] to-[#0284c7] border-[#075985] shadow-[0_5px_0_#0c4a6e]',
      },
    ];
  }
  if (gameId === 'penalty') {
    return [
      {
        move: 'ROCK',
        label: 'Chapga',
        emoji: '⬅️⚽',
        cls: 'from-[#e879f9] to-[#c026d3] border-[#86198f] shadow-[0_5px_0_#701a75]',
      },
      {
        move: 'SCISSORS',
        label: 'O‘rtaga',
        emoji: '⬆️⚽',
        cls: 'from-[#a3e635] to-[#65a30d] border-[#3f6212] shadow-[0_5px_0_#365314]',
      },
      {
        move: 'PAPER',
        label: 'O‘ngga',
        emoji: '➡️⚽',
        cls: 'from-[#38bdf8] to-[#0284c7] border-[#075985] shadow-[0_5px_0_#0c4a6e]',
      },
    ];
  }
  if (gameId === 'cards') {
    return [
      {
        move: 'ROCK',
        label: 'Tuz (A)',
        emoji: '♠️',
        cls: 'from-[#e879f9] to-[#c026d3] border-[#86198f] shadow-[0_5px_0_#701a75]',
      },
      {
        move: 'SCISSORS',
        label: 'Qirol (K)',
        emoji: '👑',
        cls: 'from-[#a3e635] to-[#65a30d] border-[#3f6212] shadow-[0_5px_0_#365314]',
      },
      {
        move: 'PAPER',
        label: 'Dama (Q)',
        emoji: '💎',
        cls: 'from-[#38bdf8] to-[#0284c7] border-[#075985] shadow-[0_5px_0_#0c4a6e]',
      },
    ];
  }
  return [
    {
      move: 'ROCK',
      label: 'Tosh',
      cls: 'from-[#e879f9] to-[#c026d3] border-[#86198f] shadow-[0_5px_0_#701a75]',
    },
    {
      move: 'SCISSORS',
      label: 'Qaychi',
      cls: 'from-[#a3e635] to-[#65a30d] border-[#3f6212] shadow-[0_5px_0_#365314]',
    },
    {
      move: 'PAPER',
      label: 'Qog‘oz',
      cls: 'from-[#38bdf8] to-[#0284c7] border-[#075985] shadow-[0_5px_0_#0c4a6e]',
    },
  ];
}

const ConsoleHandGlyph: React.FC<{ kind: HandMove }> = ({ kind }) => (
  <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_2px_2px_rgba(0,0,0,0.35)]">
    {kind === 'ROCK' && (
      <g fill="#ffffff" stroke="#581c87" strokeWidth="2.6" strokeLinejoin="round">
        <rect x="14" y="22" width="36" height="28" rx="12" />
        <rect x="16" y="16" width="9" height="15" rx="4.5" />
        <rect x="25" y="14" width="9" height="16" rx="4.5" />
        <rect x="34" y="15" width="9" height="15" rx="4.5" />
        <rect x="42" y="18" width="8" height="14" rx="4" />
        <rect x="18" y="30" width="22" height="9" rx="4.5" />
      </g>
    )}
    {kind === 'SCISSORS' && (
      <g fill="#ffffff" stroke="#365314" strokeWidth="2.6" strokeLinejoin="round">
        <rect x="20" y="7" width="10" height="28" rx="5" transform="rotate(-11 25 21)" />
        <rect x="33" y="7" width="10" height="28" rx="5" transform="rotate(11 38 21)" />
        <rect x="16" y="28" width="32" height="24" rx="11" />
        <rect x="18" y="33" width="20" height="9" rx="4.5" />
      </g>
    )}
    {kind === 'PAPER' && (
      <g fill="#ffffff" stroke="#075985" strokeWidth="2.5" strokeLinejoin="round">
        <rect x="16" y="13" width="7.5" height="23" rx="3.7" transform="rotate(-13 20 25)" />
        <rect x="24" y="8" width="8" height="26" rx="4" transform="rotate(-4 28 21)" />
        <rect x="33" y="9" width="8" height="25" rx="4" transform="rotate(5 37 21)" />
        <rect x="41" y="14" width="7.5" height="22" rx="3.7" transform="rotate(15 45 25)" />
        <rect x="10" y="29" width="8.5" height="18" rx="4.2" transform="rotate(-36 14 38)" />
        <rect x="17" y="26" width="30" height="25" rx="11" />
      </g>
    )}
  </svg>
);

export const RpsArcadeGame: React.FC = () => {
  const navigate = useNavigate();
  const params = useParams<{ gameId: string }>();
  const [searchParams] = useSearchParams();
  const { user, toast, refreshUser } = useAuth();

  const initialGameId: ArcadeGameId =
    params.gameId === 'dice' || params.gameId === 'penalty' || params.gameId === 'cards'
      ? params.gameId
      : 'rps';

  const [activeGameId, setActiveGameId] = useState<ArcadeGameId>(initialGameId);
  const activeGameMeta =
    ARCADE_GAMES_CATALOG.find((g) => g.id === activeGameId) || ARCADE_GAMES_CATALOG[0];

  // Stage flow:
  // 'LOBBY' (Sherik tanlash / Kirish sahifasi) -> 'VS_INTRO' (1.2s dramatic VS banner) -> 'PLAYING' (3D Arcade Room)
  const [stage, setStage] = useState<'LOBBY' | 'VS_INTRO' | 'PLAYING'>('LOBBY');
  const [radarSearching, setRadarSearching] = useState(false);
  const [radarAvatarIdx, setRadarAvatarIdx] = useState(0);
  const [waitingForFriend, setWaitingForFriend] = useState(false);

  const [soundOn, setSoundOn] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [giftDrawerOpen, setGiftDrawerOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  const [onlineCount, setOnlineCount] = useState<number>(16);
  const [onlineCandidates, setOnlineCandidates] = useState<DuelPlayer[]>([]);
  const [openTables, setOpenTables] = useState<OpenTable[]>([]);
  const [tableCode, setTableCode] = useState<string>(() => String(Math.floor(1000 + Math.random() * 9000)));
  const [joinCodeInput, setJoinCodeInput] = useState('');

  // Players & Duel State
  const [mySide, setMySide] = useState<'P1' | 'P2'>('P1');
  const [p1, setP1] = useState<DuelPlayer | null>(null);
  const [p2, setP2] = useState<DuelPlayer>(CHALLENGERS[0]);

  const [phase, setPhase] = useState<'IDLE' | 'CHOOSING' | 'REVEAL' | 'MATCH_END'>('IDLE');
  const [round, setRound] = useState<number>(1);
  const [timeLeft, setTimeLeft] = useState<number>(ROUND_SECONDS);
  const [p1Hearts, setP1Hearts] = useState<number>(MAX_HEARTS);
  const [p2Hearts, setP2Hearts] = useState<number>(MAX_HEARTS);

  const [myPick, setMyPick] = useState<HandMove | null>(null);
  const [peerPick, setPeerPick] = useState<HandMove | null>(null);
  const [shownP1Move, setShownP1Move] = useState<HandMove>('SCISSORS');
  const [shownP2Move, setShownP2Move] = useState<HandMove>('ROCK');
  const [lastOutcome, setLastOutcome] = useState<'P1' | 'P2' | 'DRAW'>('DRAW');
  const [statusToast, setStatusToast] = useState<string>('');
  const [hitSide, setHitSide] = useState<'P1' | 'P2' | null>(null);

  // Voice Seats, Chest, Floating FX & VIP Chat
  const [micOn, setMicOn] = useState(false);
  const [seat3, setSeat3] = useState<DuelPlayer | null>(null);
  const [seat4, setSeat4] = useState<DuelPlayer | null>(null);
  const [messages, setMessages] = useState<GameChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [activeGiftAnim, setActiveGiftAnim] = useState<GiftEvent | null>(null);
  const [chestCooldown, setChestCooldown] = useState<number>(0);
  const [tasksList, setTasksList] = useState<any[]>([]);
  const [floatingFx, setFloatingFx] = useState<FloatingFx[]>([]);

  const lobbyChRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const duelChRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const bootHandledRef = useRef(false);

  const myPickRef = useRef<HandMove | null>(null);
  const peerPickRef = useRef<HandMove | null>(null);
  const roundRef = useRef<number>(1);
  const p1HeartsRef = useRef<number>(MAX_HEARTS);
  const p2HeartsRef = useRef<number>(MAX_HEARTS);
  const phaseRef = useRef(phase);
  const soundOnRef = useRef(soundOn);

  myPickRef.current = myPick;
  peerPickRef.current = peerPick;
  roundRef.current = round;
  p1HeartsRef.current = p1Hearts;
  p2HeartsRef.current = p2Hearts;
  phaseRef.current = phase;
  soundOnRef.current = soundOn;

  const meAsPlayer: DuelPlayer = {
    id: user?.id || 'guest',
    name: user?.displayName || 'O‘yinchi',
    avatar: user?.avatar || '/assets/avatar-abrorbek.jpg',
    vipLevel: user?.vipLevel || 1,
    wealthLevel: user?.wealthLevel || 3,
    isBot: false,
  };

  useEffect(() => {
    if (params.gameId === 'rps' || params.gameId === 'dice' || params.gameId === 'penalty' || params.gameId === 'cards') {
      setActiveGameId(params.gameId);
    }
  }, [params.gameId]);

  const spawnFloatingFx = (text: string) => {
    const id = `fx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const rightPx = 14 + Math.floor(Math.random() * 44);
    setFloatingFx((prev) => [...prev.slice(-6), { id, text, rightPx }]);
    window.setTimeout(() => {
      setFloatingFx((prev) => prev.filter((item) => item.id !== id));
    }, 2200);
  };

  // Load real profiles from Supabase for Partner Picker
  useEffect(() => {
    if (!user) return;
    setP1((prev) => prev || meAsPlayer);

    let cancelled = false;
    fetchAllProfilesFromSupabase()
      .then((rows) => {
        if (cancelled) return;
        const others: DuelPlayer[] = rows
          .filter((r) => r.id !== user.id)
          .slice(0, 12)
          .map((r) => ({
            id: r.id,
            name: r.displayName || 'O‘yinchi',
            avatar: r.avatar || '/assets/avatar-jasur.jpg',
            vipLevel: r.vipLevel || 1,
            wealthLevel: r.wealthLevel || 3,
            isBot: false,
          }));
        setOnlineCandidates(others.length > 0 ? others : CHALLENGERS);
      })
      .catch(() => {
        setOnlineCandidates(CHALLENGERS);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // Global Arena Presence & Open Tables Channel
  useEffect(() => {
    if (!isSupabaseConfigured || !user) return;

    const ch = supabase
      .channel('zoralive:rps_arena_global', {
        config: { presence: { key: user.id }, broadcast: { self: true } },
      })
      .on('presence', { event: 'sync' }, () => {
        const state = ch.presenceState();
        const cnt = Object.keys(state).length;
        setOnlineCount(Math.max(12, cnt + 12));
      })
      .on('broadcast', { event: 'table:open' }, ({ payload }) => {
        if (!payload?.code) return;
        if (payload.closed) {
          setOpenTables((prev) => prev.filter((t) => t.code !== payload.code));
          return;
        }
        if (payload.host && payload.host.id !== user.id) {
          setOpenTables((prev) => {
            const rest = prev.filter((t) => t.code !== payload.code);
            return [
              {
                code: payload.code,
                gameId: (payload.gameId as ArcadeGameId) || 'rps',
                host: payload.host,
                updatedAt: Date.now(),
              },
              ...rest,
            ].slice(0, 8);
          });
        }
      })
      .on('broadcast', { event: 'room:gift_fx' }, ({ payload }) => {
        if (payload?.gift) {
          setActiveGiftAnim(payload.gift as GiftEvent);
          spawnFloatingFx(payload.gift.giftIcon || '🎁');
          window.setTimeout(() => setActiveGiftAnim(null), 3800);
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await ch.track({ id: user.id, name: user.displayName, avatar: user.avatar });
        }
      });

    lobbyChRef.current = ch;
    return () => {
      supabase.removeChannel(ch);
      lobbyChRef.current = null;
      if (duelChRef.current) {
        supabase.removeChannel(duelChRef.current);
        duelChRef.current = null;
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [user?.id]);

  // Persistent Live Room Chat (1-second sync + Realtime)
  useEffect(() => {
    let active = true;
    const mapRow = (row: any): GameChatMessage => ({
      id: String(row.id),
      userId: row.user_id || 'u',
      name: row.user_name || row.display_name || 'O‘yinchi',
      avatar: row.user_avatar || row.avatar || '/assets/avatar-madina.jpg',
      vipLevel: row.vip_level || 0,
      wealthLevel: row.wealth_level || 3,
      text: row.content || row.text || '',
      type: (row.message_type as GameChatMessage['type']) || 'CHAT',
      createdAt: row.created_at || new Date().toISOString(),
    });

    const loadChat = async () => {
      const rows = await fetchRoomMessagesFromSupabase(GAME_CHAT_ROOM_ID);
      if (!active || !rows.length) return;
      setMessages((prev) => {
        const existing = new Set(prev.map((m) => m.id));
        const incoming = rows.map(mapRow).filter((m) => Boolean(m.text) && !existing.has(m.id));
        if (!incoming.length) return prev;
        return [...prev, ...incoming].slice(-30);
      });
    };

    loadChat();
    const poll = window.setInterval(loadChat, 1000);
    const unsub = subscribeToRoomMessages(GAME_CHAT_ROOM_ID, (row) => {
      const mapped = mapRow(row);
      setMessages((prev) => (prev.some((m) => m.id === mapped.id) ? prev : [...prev, mapped].slice(-30)));
    });

    return () => {
      active = false;
      window.clearInterval(poll);
      unsub();
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  useEffect(() => {
    if (chestCooldown <= 0) return;
    const t = window.setTimeout(() => setChestCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [chestCooldown]);

  const appendLocalChat = (sender: DuelPlayer, text: string, type: GameChatMessage['type'] = 'CHAT') => {
    setMessages((prev) =>
      [
        ...prev,
        {
          id: `loc_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          userId: sender.id,
          name: sender.name,
          avatar: sender.avatar,
          vipLevel: sender.vipLevel || 0,
          wealthLevel: sender.wealthLevel || 3,
          text,
          type,
          createdAt: new Date().toISOString(),
        },
      ].slice(-30)
    );
  };

  // Launch VS Dramatic Banner -> Enter 3D Playing Arena!
  const launchWithVsIntro = (leftPlayer: DuelPlayer, rightPlayer: DuelPlayer, side: 'P1' | 'P2') => {
    setP1(leftPlayer);
    setP2(rightPlayer);
    setMySide(side);
    setPartnerModalOpen(false);
    setWaitingForFriend(false);
    setRadarSearching(false);
    setStage('VS_INTRO');
    playArcadeSfx('vs', soundOnRef.current);

    window.setTimeout(() => {
      setStage('PLAYING');
      resetAndStartMatch(leftPlayer, rightPlayer, side);
    }, 1150);
  };

  const resetAndStartMatch = (leftPlayer: DuelPlayer, rightPlayer: DuelPlayer, side: 'P1' | 'P2') => {
    setP1(leftPlayer);
    setP2(rightPlayer);
    setMySide(side);
    setP1Hearts(MAX_HEARTS);
    setP2Hearts(MAX_HEARTS);
    p1HeartsRef.current = MAX_HEARTS;
    p2HeartsRef.current = MAX_HEARTS;
    setRound(1);
    roundRef.current = 1;
    setMyPick(null);
    setPeerPick(null);
    myPickRef.current = null;
    peerPickRef.current = null;
    setShownP1Move('ROCK');
    setShownP2Move('ROCK');
    setStatusToast('');
    setHitSide(null);
    setTimeLeft(ROUND_SECONDS);
    setPhase('CHOOSING');
  };

  // Handle URL shortcuts (?join=CODE, ?auto=1, ?partner=ID)
  useEffect(() => {
    if (!user || bootHandledRef.current) return;
    const joinParam = searchParams.get('join');
    const autoParam = searchParams.get('auto');
    const partnerParam = searchParams.get('partner');

    if (joinParam) {
      bootHandledRef.current = true;
      connectLiveTable(joinParam, 'P2');
      return;
    }
    if (autoParam === '1') {
      bootHandledRef.current = true;
      startRadarAutoMatch();
      return;
    }
    if (partnerParam) {
      bootHandledRef.current = true;
      const pool = [...onlineCandidates, ...CHALLENGERS];
      const found = pool.find((c) => c.id === partnerParam) || CHALLENGERS[0];
      launchWithVsIntro(meAsPlayer, { ...found, isBot: true }, 'P1');
    }
  }, [user?.id, onlineCandidates.length]);

  // Radar Matchmaking: Scans real open tables first, then pairs with live challenger
  const startRadarAutoMatch = () => {
    if (radarSearching) return;
    setRadarSearching(true);
    setWaitingForFriend(false);

    let ticks = 0;
    const iv = window.setInterval(() => {
      ticks += 1;
      playArcadeSfx('tick', soundOnRef.current);
      setRadarAvatarIdx((i) => i + 1);
      if (ticks >= 5) {
        window.clearInterval(iv);
        const openHuman = openTables.find((t) => t.host.id !== meAsPlayer.id);
        if (openHuman) {
          connectLiveTable(openHuman.code, 'P2');
          return;
        }
        const pool = onlineCandidates.length > 0 ? onlineCandidates : CHALLENGERS;
        const chosen = pool[Math.floor(Math.random() * pool.length)] || CHALLENGERS[0];
        launchWithVsIntro(meAsPlayer, { ...chosen, isBot: true }, 'P1');
      }
    }, 320);
  };

  // Apply Round Resolution
  const applyRoundResult = (
    rNum: number,
    m1: HandMove,
    m2: HandMove,
    nextH1: number,
    nextH2: number
  ) => {
    if (phaseRef.current === 'REVEAL' || phaseRef.current === 'MATCH_END') return;

    setShownP1Move(m1);
    setShownP2Move(m2);
    setP1Hearts(nextH1);
    setP2Hearts(nextH2);
    p1HeartsRef.current = nextH1;
    p2HeartsRef.current = nextH2;
    setPhase('REVEAL');

    const res = judgeRound(m1, m2);
    setLastOutcome(res);

    if (res === 'DRAW') {
      setStatusToast('✨ Durang! Qayta tashlaymiz');
      spawnFloatingFx('✨');
      playArcadeSfx('draw', soundOnRef.current);
    } else {
      const iWon = (res === 'P1' && mySide === 'P1') || (res === 'P2' && mySide === 'P2');
      setHitSide(res === 'P1' ? 'P2' : 'P1');
      window.setTimeout(() => setHitSide(null), 650);
      setStatusToast(iWon ? '💥 Zarba! Raqib -1 ❤️' : '💔 Ehtiyot bo‘ling! -1 ❤️');
      spawnFloatingFx(iWon ? '💥🔥' : '💔');
      playArcadeSfx(iWon ? 'win' : 'lose', soundOnRef.current);

      // Playful live chat reaction from bot partner occasionally
      if (p2.isBot && Math.random() < 0.45) {
        const line = BOT_FUN_REACTIONS[Math.floor(Math.random() * BOT_FUN_REACTIONS.length)];
        window.setTimeout(() => appendLocalChat(p2, line, 'CHAT'), 650);
      }
    }

    window.setTimeout(() => {
      if (nextH1 <= 0 || nextH2 <= 0) {
        setPhase('MATCH_END');
        const p1Won = nextH1 > 0;
        const winner = p1Won ? p1 || meAsPlayer : p2;
        const didIWin = (p1Won && mySide === 'P1') || (!p1Won && mySide === 'P2');
        const winPrize = activeGameMeta.prize;

        playArcadeSfx(didIWin ? 'match' : 'lose', soundOnRef.current);
        setStatusToast(didIWin ? `🏆 G‘ALABA! +${winPrize} 🪙` : `⚔️ ${winner.name} yutdi!`);
        spawnFloatingFx(didIWin ? '🏆🪙' : '⚔️');

        if (user) {
          const prize = didIWin ? winPrize : 25;
          const updatedCoins = (user.coins || 0) + prize;
          setStoredUser({ ...user, coins: updatedCoins });
          syncProfileToSupabase({ id: user.id, coins: updatedCoins })
            .then(() => refreshUser())
            .catch(() => {});
          saveWalletLedgerToSupabase(user.id, {
            id: `arc_${Date.now()}`,
            currency: 'COINS',
            amount: prize,
            description: didIWin
              ? `${activeGameMeta.title} g‘alabasi 🏆`
              : `${activeGameMeta.title} ishtiroki`,
            created_at: new Date().toISOString(),
          }).catch(() => {});
        }

        appendLocalChat(
          winner,
          `🏆 ${activeGameMeta.title} jangida g‘alaba qozondi! ❤️ ${Math.max(nextH1, nextH2)}`,
          'SYSTEM'
        );

        window.setTimeout(() => {
          if (mySide === 'P1' || p2.isBot) {
            if (duelChRef.current && !p2.isBot) {
              duelChRef.current.send({
                type: 'broadcast',
                event: 'duel:start',
                payload: { p1: p1 || meAsPlayer, p2, gameId: activeGameId },
              });
            } else {
              resetAndStartMatch(p1 || meAsPlayer, p2, mySide);
            }
          }
        }, 2600);
      } else if (mySide === 'P1' || p2.isBot) {
        const nextR = rNum + 1;
        if (duelChRef.current && !p2.isBot) {
          duelChRef.current.send({
            type: 'broadcast',
            event: 'duel:next',
            payload: { round: nextR },
          });
        }
        advanceToRound(nextR);
      }
    }, 1900);
  };

  const advanceToRound = (nextR: number) => {
    setRound(nextR);
    roundRef.current = nextR;
    setMyPick(null);
    setPeerPick(null);
    myPickRef.current = null;
    peerPickRef.current = null;
    setShownP1Move('ROCK');
    setShownP2Move('ROCK');
    setStatusToast('');
    setTimeLeft(ROUND_SECONDS);
    setPhase('CHOOSING');
  };

  // Live 2-Player Table Sync over Supabase Broadcast
  const connectLiveTable = (code: string, side: 'P1' | 'P2') => {
    if (duelChRef.current) {
      supabase.removeChannel(duelChRef.current);
      duelChRef.current = null;
    }
    const clean = code.trim().toUpperCase().replace('#', '');
    setTableCode(clean);
    setMySide(side);
    setPartnerModalOpen(false);
    if (side === 'P1') {
      setWaitingForFriend(true);
    }

    if (!isSupabaseConfigured) return;

    const ch = supabase
      .channel(`zoralive:rps_table_${clean}`, {
        config: { broadcast: { self: true } },
      })
      .on('broadcast', { event: 'duel:guest_ready' }, ({ payload }) => {
        if (!payload?.guest || payload.guest.id === meAsPlayer.id) return;
        if (side === 'P1') {
          lobbyChRef.current?.send({
            type: 'broadcast',
            event: 'table:open',
            payload: { code: clean, closed: true },
          });
          ch.send({
            type: 'broadcast',
            event: 'duel:start',
            payload: {
              p1: meAsPlayer,
              p2: { ...payload.guest, isBot: false },
              gameId: activeGameId,
            },
          });
        }
      })
      .on('broadcast', { event: 'duel:start' }, ({ payload }) => {
        if (!payload?.p1 || !payload?.p2) return;
        if (payload.gameId) setActiveGameId(payload.gameId as ArcadeGameId);
        const resolvedSide: 'P1' | 'P2' = payload.p1.id === meAsPlayer.id ? 'P1' : 'P2';
        toast(`⚔️ Jonli bellashuv: ${payload.p1.name} vs ${payload.p2.name}!`, 'success');
        launchWithVsIntro(payload.p1, payload.p2, resolvedSide);
      })
      .on('broadcast', { event: 'duel:pick' }, ({ payload }) => {
        if (!payload || payload.senderId === meAsPlayer.id) return;
        if (payload.round !== roundRef.current) return;
        peerPickRef.current = payload.move;
        setPeerPick(payload.move);
      })
      .on('broadcast', { event: 'duel:resolve' }, ({ payload }) => {
        if (!payload) return;
        applyRoundResult(
          payload.round,
          payload.p1Move,
          payload.p2Move,
          payload.p1Hearts,
          payload.p2Hearts
        );
      })
      .on('broadcast', { event: 'duel:next' }, ({ payload }) => {
        if (!payload?.round || payload.round <= roundRef.current) return;
        advanceToRound(payload.round);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (side === 'P1') {
            lobbyChRef.current?.send({
              type: 'broadcast',
              event: 'table:open',
              payload: { code: clean, gameId: activeGameId, host: meAsPlayer },
            });
            toast(`Stol #${clean} ochildi! Do‘stingiz kodni kiritishi bilan boshlanadi`, 'info');
          } else {
            ch.send({
              type: 'broadcast',
              event: 'duel:guest_ready',
              payload: { guest: meAsPlayer },
            });
          }
        }
      });

    duelChRef.current = ch;
  };

  // Continuous 5-Second Arcade Countdown Engine (runs ONLY when stage === 'PLAYING')
  useEffect(() => {
    if (stage !== 'PLAYING' || phase !== 'CHOOSING') return;

    if (p2.isBot && !peerPickRef.current && timeLeft === 3) {
      const bm = randomMove();
      peerPickRef.current = bm;
      setPeerPick(bm);
    }

    if (myPick && peerPick && (mySide === 'P1' || p2.isBot)) {
      const t = window.setTimeout(() => {
        if (phaseRef.current !== 'CHOOSING') return;
        const m1 = mySide === 'P1' ? myPick : peerPick;
        const m2 = mySide === 'P1' ? peerPick : myPick;
        const r = judgeRound(m1, m2);
        const h1 = r === 'P2' ? Math.max(0, p1HeartsRef.current - 1) : p1HeartsRef.current;
        const h2 = r === 'P1' ? Math.max(0, p2HeartsRef.current - 1) : p2HeartsRef.current;
        if (duelChRef.current && !p2.isBot) {
          duelChRef.current.send({
            type: 'broadcast',
            event: 'duel:resolve',
            payload: { round: roundRef.current, p1Move: m1, p2Move: m2, p1Hearts: h1, p2Hearts: h2 },
          });
        } else {
          applyRoundResult(roundRef.current, m1, m2, h1, h2);
        }
      }, 320);
      return () => window.clearTimeout(t);
    }

    if (timeLeft <= 0) {
      const fm = myPickRef.current || randomMove();
      const fp = peerPickRef.current || randomMove();
      if (!myPickRef.current) setMyPick(fm);

      if (mySide === 'P1' || p2.isBot) {
        const m1 = mySide === 'P1' ? fm : fp;
        const m2 = mySide === 'P1' ? fp : fm;
        const r = judgeRound(m1, m2);
        const h1 = r === 'P2' ? Math.max(0, p1HeartsRef.current - 1) : p1HeartsRef.current;
        const h2 = r === 'P1' ? Math.max(0, p2HeartsRef.current - 1) : p2HeartsRef.current;
        if (duelChRef.current && !p2.isBot) {
          duelChRef.current.send({
            type: 'broadcast',
            event: 'duel:resolve',
            payload: { round: roundRef.current, p1Move: m1, p2Move: m2, p1Hearts: h1, p2Hearts: h2 },
          });
        } else {
          applyRoundResult(roundRef.current, m1, m2, h1, h2);
        }
      }
      return;
    }

    const timer = window.setTimeout(() => {
      playArcadeSfx('tick', soundOnRef.current);
      setTimeLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [stage, phase, timeLeft, myPick, peerPick, mySide, p2.isBot]);

  const handlePressConsoleButton = (move: HandMove) => {
    if (phase !== 'CHOOSING') return;
    setMyPick(move);
    myPickRef.current = move;
    playArcadeSfx('pick', soundOn);
    if (duelChRef.current && !p2.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:pick',
        payload: { round, senderId: meAsPlayer.id, move },
      });
    }
  };

  const swapAutoChallenger = () => {
    const openHuman = openTables.find((t) => t.host.id !== meAsPlayer.id);
    if (openHuman) {
      connectLiveTable(openHuman.code, 'P2');
      return;
    }
    const pool = onlineCandidates.length > 0 ? onlineCandidates : CHALLENGERS;
    const nextOpp = pool.find((c) => c.id !== p2.id) || pool[0];
    toast(`Yangi sherik: ${nextOpp.name} ⚔️`, 'info');
    launchWithVsIntro(meAsPlayer, { ...nextOpp, isBot: true }, 'P1');
  };

  const sendChatMessage = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || !user) return;
    appendLocalChat(meAsPlayer, clean, 'CHAT');
    if (clean.includes('😂')) spawnFloatingFx('😂');
    else if (clean.includes('🔥')) spawnFloatingFx('🔥');
    await sendRoomMessageToSupabase(GAME_CHAT_ROOM_ID, user, clean, 'CHAT').catch(() => {});
  };

  const toggleMicrophone = async () => {
    if (micOn) {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      setMicOn(false);
      toast('Mikrofon o‘chirildi 🔇', 'info');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      setMicOn(true);
      toast('Mikrofon yoqildi 🎙️', 'success');
    } catch {
      toast('Mikrofon ruxsati berilmagan', 'error');
    }
  };

  const handleOpenLuckyChest = () => {
    if (!user) return;
    if (chestCooldown > 0) {
      toast(`Sandiq ${chestCooldown} soniyadan so‘ng ochiladi ⏳`, 'info');
      return;
    }
    const bonus = [100, 150, 250, 500][Math.floor(Math.random() * 4)];
    playArcadeSfx('chest', soundOn);
    spawnFloatingFx(`+${bonus}🪙`);
    setChestCooldown(45);
    const nextCoins = (user.coins || 0) + bonus;
    setStoredUser({ ...user, coins: nextCoins });
    syncProfileToSupabase({ id: user.id, coins: nextCoins })
      .then(() => refreshUser())
      .catch(() => {});
    appendLocalChat(meAsPlayer, `🧰 Omad Sandig‘idan +${bonus} 🪙 yutib oldi!`, 'GIFT');
    toast(`🧰 Sandiq ochildi: +${bonus} 🪙!`, 'success');
  };

  const handleRecruitInvite = async () => {
    if (!user) return;
    const code = String(Math.floor(1000 + Math.random() * 9000));
    connectLiveTable(code, 'P1');
    const inviteMsg = `🎮 ${activeGameMeta.title} xonasiga keling! Stol kodi: #${code}`;
    await sendRoomMessageToSupabase(GAME_CHAT_ROOM_ID, user, inviteMsg, 'SYSTEM').catch(() => {});
    navigator.clipboard?.writeText(`${window.location.origin}/games/play/${activeGameId}?join=${code}`).catch(() => {});
    toast(`Chaqiruv yuborildi va havola nusxalandi! Stol: #${code}`, 'success');
  };

  const openTasksDrawer = async () => {
    setTasksOpen(true);
    try {
      const res = await api<{ tasks: any[] }>('/tasks');
      setTasksList(res.tasks || []);
    } catch {
      // ignore
    }
  };

  const leftP = p1 || meAsPlayer;
  const recipients = [
    { id: p2.id, name: p2.name, avatar: p2.avatar },
    { id: leftP.id, name: leftP.name, avatar: leftP.avatar },
  ];
  const partnerPool = onlineCandidates.length > 0 ? onlineCandidates : CHALLENGERS;
  const radarPreviewPlayer = partnerPool[radarAvatarIdx % partnerPool.length] || CHALLENGERS[0];
  const consoleButtons = getConsoleButtonsConfig(activeGameId);

  // =========================================================================
  // STAGE 1: KIRISH VA SHERIK TANLASH SAHIFASI (PRE-GAME MATCHMAKING LOBBY)
  // =========================================================================
  if (stage === 'LOBBY') {
    return (
      <div className="min-h-screen bg-gradient-to-b from-[#1a1130] via-[#261844] to-[#130d24] text-white flex flex-col justify-between p-4 relative overflow-hidden select-none">
        {/* Decorative Glowing Orbs */}
        <div className="pointer-events-none absolute -top-20 -left-16 w-64 h-64 rounded-full bg-rose-500/25 blur-3xl" />
        <div className="pointer-events-none absolute top-1/3 -right-20 w-64 h-64 rounded-full bg-indigo-500/25 blur-3xl" />

        {/* Top Bar: Back to Game Selection + Quick Game Switcher */}
        <div className="relative z-10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => navigate('/games')}
              className="px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-black flex items-center gap-1 active:scale-95 transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" /> O‘yinlar
            </button>

            <div className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[11px] font-black text-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {onlineCount} onlayn
            </div>
          </div>

          {/* Horizontal Game Selector Strip (Switch game anytime before starting!) */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {ARCADE_GAMES_CATALOG.map((g) => {
              const active = g.id === activeGameId;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setActiveGameId(g.id);
                    navigate(`/games/play/${g.id}`, { replace: true });
                  }}
                  className={`px-3 py-1.5 rounded-full text-[11px] font-black shrink-0 border transition flex items-center gap-1.5 cursor-pointer ${
                    active
                      ? 'bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 border-amber-200 shadow-md'
                      : 'bg-white/8 text-white/80 border-white/15 hover:bg-white/15'
                  }`}
                >
                  <span>{g.emojiCluster[0]}</span>
                  <span>{g.title}</span>
                </button>
              );
            })}
          </div>

          {/* Selected Game Title & VS Matchup Stage */}
          <div className="rounded-[28px] bg-white/8 backdrop-blur-xl border border-white/20 p-4 shadow-2xl space-y-4">
            <div className="text-center space-y-0.5">
              <span className="inline-block px-2.5 py-0.5 rounded-full bg-amber-400/20 border border-amber-300/40 text-[10px] font-black text-amber-200">
                🏆 G‘OLIB MUKOFOTI: +{activeGameMeta.prize} 🪙
              </span>
              <h1 className="text-lg font-black tracking-tight">{activeGameMeta.title}</h1>
              <p className="text-[11px] text-white/70 font-semibold">
                Sherik tanlang, do‘stingizni chaqiring yoki avto-raqib toping
              </p>
            </div>

            {/* YOU vs PARTNER Preview Slots */}
            <div className="flex items-center justify-around py-2">
              {/* Left: YOU */}
              <div className="flex flex-col items-center gap-1.5 w-28">
                <div className="relative">
                  <img
                    src={meAsPlayer.avatar}
                    alt={meAsPlayer.name}
                    className="w-16 h-16 rounded-full object-cover border-[3px] border-rose-400 shadow-[0_0_20px_rgba(244,63,94,0.45)]"
                  />
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.2 rounded-full bg-rose-500 text-[9px] font-black">
                    SIZ
                  </span>
                </div>
                <span className="text-xs font-black truncate max-w-full mt-0.5">{meAsPlayer.name}</span>
              </div>

              {/* Center Animated VS Badge */}
              <div className="flex flex-col items-center">
                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-300 via-orange-500 to-rose-600 text-slate-950 font-black text-sm flex items-center justify-center shadow-lg rotate-6">
                  VS
                </div>
              </div>

              {/* Right: Searching / Waiting / Question Slot */}
              <div className="flex flex-col items-center gap-1.5 w-28">
                {radarSearching ? (
                  <>
                    <div className="relative">
                      <img
                        src={radarPreviewPlayer.avatar}
                        alt=""
                        className="w-16 h-16 rounded-full object-cover border-[3px] border-amber-300 animate-pulse shadow-[0_0_24px_rgba(251,191,36,0.6)]"
                      />
                      <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-2 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[8.5px] font-black">
                        QIDIRUV...
                      </span>
                    </div>
                    <span className="text-xs font-black text-amber-200 truncate max-w-full mt-0.5">
                      {radarPreviewPlayer.name}
                    </span>
                  </>
                ) : waitingForFriend ? (
                  <>
                    <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-dashed border-emerald-300 flex flex-col items-center justify-center animate-pulse">
                      <span className="text-xs font-black text-emerald-200">#{tableCode}</span>
                    </div>
                    <span className="text-[11px] font-bold text-emerald-300 text-center">
                      Do‘st kutilmoqda...
                    </span>
                  </>
                ) : (
                  <>
                    <div className="w-16 h-16 rounded-full bg-white/10 border-2 border-dashed border-sky-300/70 flex items-center justify-center text-2xl font-black text-sky-200">
                      ?
                    </div>
                    <span className="text-xs font-bold text-white/65">Sherik tanlang</span>
                  </>
                )}
              </div>
            </div>

            {/* Big Primary CTA: Radar Auto-Match */}
            {waitingForFriend ? (
              <div className="p-3 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-center space-y-2">
                <div className="text-xs font-black text-emerald-200">
                  Stol ochildi: <span className="text-amber-300 text-sm">#{tableCode}</span>
                </div>
                <p className="text-[10.5px] text-white/75">
                  Do‘stingiz ushbu kodni kiritsa o‘yin avtomatik boshlanadi!
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard
                        ?.writeText(`${window.location.origin}/games/play/${activeGameId}?join=${tableCode}`)
                        .catch(() => {});
                      toast('Taklif havolasi nusxalandi 📋', 'success');
                    }}
                    className="flex-1 py-2 rounded-xl bg-white/15 text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Havolani nusxalash
                  </button>
                  <button
                    type="button"
                    onClick={() => launchWithVsIntro(meAsPlayer, { ...partnerPool[0], isBot: true }, 'P1')}
                    className="flex-1 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-black cursor-pointer"
                  >
                    Avto boshlash ▶
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={radarSearching}
                onClick={startRadarAutoMatch}
                className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#ff3366] via-[#f43f5e] to-[#fb923c] text-white text-sm font-black flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(244,63,94,0.45)] active:scale-[0.98] transition cursor-pointer"
              >
                <Zap className="w-4 h-4 fill-current" />
                <span>{radarSearching ? 'Sherik qidirilmoqda...' : 'Tezkor Sherik Topish (Avto)'}</span>
              </button>
            )}

            {/* Friend Room Code Create / Join */}
            <div className="grid grid-cols-5 gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  const code = String(Math.floor(1000 + Math.random() * 9000));
                  connectLiveTable(code, 'P1');
                }}
                className="col-span-2 py-2.5 px-2 rounded-2xl bg-indigo-500/30 hover:bg-indigo-500/40 border border-indigo-300/40 text-indigo-100 text-[11px] font-black flex items-center justify-center gap-1 active:scale-95 transition cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" /> Stol ochish
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (joinCodeInput.trim().length >= 3) {
                    connectLiveTable(joinCodeInput, 'P2');
                  }
                }}
                className="col-span-3 flex gap-1.5"
              >
                <input
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value)}
                  placeholder="Kod (#4821)"
                  maxLength={8}
                  className="w-full min-w-0 bg-black/35 border border-white/20 rounded-2xl px-3 py-2 text-xs font-bold text-white placeholder:text-white/45 focus:outline-none focus:border-amber-300"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-2xl bg-emerald-500 text-slate-950 text-xs font-black shrink-0 active:scale-95 transition cursor-pointer"
                >
                  Kirish
                </button>
              </form>
            </div>
          </div>

          {/* Open Live Waiting Tables (if any) */}
          {openTables.length > 0 && (
            <div className="rounded-3xl bg-emerald-500/15 border border-emerald-400/35 p-3 space-y-2">
              <div className="text-[11px] font-black text-emerald-300 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping" />
                Hozir ochiq stollar — bir bosishda qo‘shiling:
              </div>
              <div className="space-y-1.5 max-h-28 overflow-y-auto no-scrollbar">
                {openTables.map((t) => (
                  <div key={t.code} className="flex items-center justify-between bg-black/25 rounded-2xl p-2">
                    <div className="flex items-center gap-2">
                      <img src={t.host.avatar} alt="" className="w-8 h-8 rounded-full object-cover" />
                      <div>
                        <div className="text-xs font-black">{t.host.name}</div>
                        <div className="text-[10px] text-emerald-300 font-bold">Stol #{t.code}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => connectLiveTable(t.code, 'P2')}
                      className="px-3 py-1.5 rounded-xl bg-emerald-400 text-slate-950 text-xs font-black cursor-pointer"
                    >
                      O‘ynash ▶
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Direct Online Partner Picker List */}
          <div className="rounded-[26px] bg-white/7 backdrop-blur-md border border-white/15 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-black text-amber-200 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" /> Onlayn sherikni o‘zingiz tanlang:
              </span>
              <span className="text-[10px] font-bold text-white/60">{partnerPool.length} o‘yinchi</span>
            </div>

            <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto no-scrollbar">
              {partnerPool.map((cand) => (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => launchWithVsIntro(meAsPlayer, { ...cand, isBot: true }, 'P1')}
                  className="p-2 rounded-2xl bg-white/8 hover:bg-white/15 border border-white/12 flex items-center gap-2 text-left active:scale-95 transition cursor-pointer"
                >
                  <div className="relative shrink-0">
                    <img
                      src={cand.avatar}
                      alt={cand.name}
                      className="w-10 h-10 rounded-full object-cover border border-white/60"
                    />
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-slate-900" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-black text-white truncate">{cand.name}</div>
                    <div className="text-[9.5px] font-extrabold text-amber-300">
                      Lv{cand.wealthLevel || 5} • Tanlash ⚔️
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="text-center text-[10px] font-semibold text-white/45 pt-2">
          ZoraLive 3D Duel Arena • Jonli ovozli va sovg‘ali o‘yin xonasi
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 2: DRAMATIC "VS" CLASH INTRO FLASH (1.15s)
  // =========================================================================
  if (stage === 'VS_INTRO') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-[#2a091d] via-[#171133] to-[#081b38] text-white flex flex-col items-center justify-center p-6 relative overflow-hidden select-none">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(251,191,36,0.22)_0%,transparent_65%)]" />
        <div className="animate-vs-slam flex flex-col items-center space-y-6 z-10">
          <span className="px-4 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black tracking-wider shadow-lg">
            ⚔️ {activeGameMeta.title.toUpperCase()}
          </span>

          <div className="flex items-center gap-5">
            <div className="flex flex-col items-center gap-2">
              <img
                src={leftP.avatar}
                alt={leftP.name}
                className="w-20 h-20 rounded-full object-cover border-4 border-rose-500 shadow-[0_0_28px_rgba(244,63,94,0.7)]"
              />
              <span className="text-sm font-black">{leftP.name}</span>
            </div>

            <div className="w-14 h-14 rounded-3xl bg-gradient-to-br from-amber-300 via-orange-500 to-rose-600 text-slate-950 text-xl font-black flex items-center justify-center shadow-2xl rotate-12">
              VS
            </div>

            <div className="flex flex-col items-center gap-2">
              <img
                src={p2.avatar}
                alt={p2.name}
                className="w-20 h-20 rounded-full object-cover border-4 border-sky-400 shadow-[0_0_28px_rgba(56,189,248,0.7)]"
              />
              <span className="text-sm font-black">{p2.name}</span>
            </div>
          </div>

          <div className="text-sm font-black text-amber-200 animate-pulse">
            BELLASHUV BOSHLANMOQDA...
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 3: FULL-SCREEN 1:1 IMMERSIVE 3D ARCADE GAME ROOM
  // =========================================================================
  const p1Dice = getDicePairForResult(lastOutcome, 'P1', round);
  const p2Dice = getDicePairForResult(lastOutcome, 'P2', round);

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#1c162e] text-white relative overflow-hidden select-none">
      <GiftOverlay gift={activeGiftAnim} />

      {/* Floating Reactions Stream on Right Edge */}
      <div className="pointer-events-none fixed bottom-24 right-0 z-40 w-28 h-48 overflow-visible">
        {floatingFx.map((fx) => (
          <div
            key={fx.id}
            style={{ right: `${fx.rightPx}px` }}
            className="absolute bottom-0 text-2xl font-black drop-shadow-lg animate-float-reaction"
          >
            {fx.text}
          </div>
        ))}
      </div>

      {/* ===================================================================== */}
      {/* 1. TOP IMMERSIVE GAME-ROOM HEADER (< | Lv | Host | Vazifa | 🔥 | •••) */}
      {/* ===================================================================== */}
      <header className="relative z-30 px-2.5 pt-2.5 pb-1.5 bg-gradient-to-b from-[#3d2c44]/95 to-[#4f344d]/85 backdrop-blur-md flex items-center justify-between gap-2 border-b border-white/10">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/games')}
            className="p-1.5 rounded-full hover:bg-white/10 text-white active:scale-90 transition cursor-pointer"
            title="O‘yinlar markaziga qaytish"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <span className="px-2 py-0.5 rounded-lg bg-black/35 border border-white/15 text-[10px] font-black text-amber-200 shrink-0">
            Lv{user?.wealthLevel || 3}
          </span>

          <div className="min-w-0">
            <div className="text-xs font-black text-white truncate leading-tight">
              {activeGameMeta.title}
            </div>
            <div className="text-[9.5px] font-bold text-white/70 truncate">
              [Ega] {leftP.name} • #{tableCode}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openTasksDrawer}
            className="px-3 py-1 rounded-full bg-gradient-to-b from-[#fde047] to-[#eab308] text-amber-950 text-[11px] font-black shadow-[0_2px_10px_rgba(250,204,21,0.45)] active:scale-95 transition cursor-pointer"
          >
            Vazifa
          </button>

          <div className="flex items-center gap-0.5 text-xs font-black text-white/90">
            <Flame className="w-4 h-4 text-amber-300 fill-amber-300/30" />
            <span>{onlineCount}</span>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="p-1 rounded-full hover:bg-white/10 text-white cursor-pointer"
          >
            <MoreHorizontal className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Top-Right Quick Menu */}
      {menuOpen && (
        <div className="absolute top-12 right-3 z-50 w-48 rounded-2xl bg-slate-900/95 border border-white/20 shadow-2xl p-1.5 space-y-1">
          <button
            onClick={() => {
              setStage('LOBBY');
              setPhase('IDLE');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-emerald-300" /> Sherikni almashtirish
          </button>
          <button
            onClick={() => {
              navigate('/games');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Gamepad2 className="w-3.5 h-3.5 text-rose-300" /> Boshqa o‘yin tanlash
          </button>
          <button
            onClick={() => {
              setHelpOpen(true);
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-amber-300" /> O‘yin qoidalari
          </button>
          <button
            onClick={() => {
              navigator.clipboard?.writeText(`${window.location.origin}/games/play/${activeGameId}?join=${tableCode}`);
              toast('Stol havolasi nusxalandi 📋', 'success');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-sky-300" /> Havolani nusxalash
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. UPPER HALF: FULL-BLEED 3D CORAL-RED ARCADE MACHINE                 */}
      {/* ===================================================================== */}
      <section className="relative z-20 w-full bg-gradient-to-b from-[#d1604a] via-[#b44935] to-[#6e2216] border-b-4 border-[#3a0f08] shadow-[0_14px_32px_rgba(0,0,0,0.65)]">
        <div className="px-2.5 pt-1.5">
          <div className="relative rounded-[18px] overflow-hidden border-x-[6px] border-t-[4px] border-b-[6px] border-[#52180e] bg-[#1e153b] shadow-[inset_0_10px_28px_rgba(0,0,0,0.85)]">
            <img
              src="/assets/balcony-arena.jpg"
              alt=""
              className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-luminosity"
            />
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 0%, rgba(196,181,253,0.42) 0%, rgba(67,44,122,0.55) 52%, rgba(22,12,52,0.92) 100%)',
              }}
            />
            {/* Octagon Cage + Arena Spotlights */}
            <svg
              viewBox="0 0 400 220"
              className="pointer-events-none absolute inset-0 w-full h-full opacity-45"
              preserveAspectRatio="none"
            >
              <polygon points="80,0 155,0 215,180 40,180" fill="rgba(255,255,255,0.1)" />
              <polygon points="320,0 245,0 185,180 360,180" fill="rgba(255,255,255,0.1)" />
              <polygon
                points="125,126 275,126 325,156 275,182 125,182 75,156"
                fill="rgba(30,27,75,0.55)"
                stroke="rgba(165,180,252,0.35)"
                strokeWidth="2"
              />
              <line x1="125" y1="104" x2="125" y2="126" stroke="rgba(165,180,252,0.3)" strokeWidth="2" />
              <line x1="275" y1="104" x2="275" y2="126" stroke="rgba(165,180,252,0.3)" strokeWidth="2" />
              <line x1="75" y1="132" x2="75" y2="156" stroke="rgba(165,180,252,0.3)" strokeWidth="2" />
              <line x1="325" y1="132" x2="325" y2="156" stroke="rgba(165,180,252,0.3)" strokeWidth="2" />
            </svg>

            {/* TOP VS SCOREBOARD RIBBON + ? / 🎵 BUTTONS */}
            <div className="relative z-20 px-2 pt-2 flex items-center gap-1.5">
              <div className="flex-1 relative flex items-center rounded-2xl border-2 border-white/90 overflow-visible shadow-[0_6px_16px_rgba(0,0,0,0.5)]">
                {/* Left Red Side */}
                <div
                  className={`flex-1 flex items-center gap-1.5 pl-1.5 pr-4 py-1 rounded-l-[14px] bg-gradient-to-r from-[#eb4034] to-[#d62c2c] transition ${
                    hitSide === 'P1' ? 'brightness-150 scale-[0.96]' : ''
                  }`}
                >
                  <img
                    src={leftP.avatar || '/assets/avatar-abrorbek.jpg'}
                    alt={leftP.name}
                    className="w-9 h-9 rounded-full object-cover border-2 border-white shadow shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-0.5 text-[11px] leading-none">
                      {[0, 1, 2].map((i) => (
                        <span key={i} className={i < p1Hearts ? 'drop-shadow' : 'opacity-35 grayscale'}>
                          {i < p1Hearts ? '❤️' : '🤍'}
                        </span>
                      ))}
                    </div>
                    <div className="text-[10px] font-black text-white truncate mt-0.5">{leftP.name}</div>
                  </div>
                </div>

                {/* Center Vertical Golden-Hilted Sword Crest */}
                <div className="absolute left-1/2 -translate-x-1/2 -top-2 z-30 pointer-events-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.65)]">
                  <svg viewBox="0 0 36 48" className="w-8 h-10">
                    <polygon points="14,6 22,6 24,30 18,38 12,30" fill="#bae6fd" stroke="#0284c7" strokeWidth="2" />
                    <line x1="18" y1="8" x2="18" y2="33" stroke="#ffffff" strokeWidth="1.8" />
                    <rect x="7" y="28" width="22" height="5" rx="2.5" fill="#fbbf24" stroke="#92400e" strokeWidth="1.6" />
                    <rect x="15" y="33" width="6" height="9" rx="2" fill="#d97706" stroke="#78350f" strokeWidth="1.5" />
                    <circle cx="18" cy="43" r="3.5" fill="#fde047" stroke="#92400e" strokeWidth="1.5" />
                  </svg>
                </div>

                {/* Right Blue Side */}
                <div
                  className={`flex-1 flex items-center justify-end gap-1.5 pr-1.5 pl-4 py-1 rounded-r-[14px] bg-gradient-to-l from-[#3b72e6] to-[#2554c7] text-right transition ${
                    hitSide === 'P2' ? 'brightness-150 scale-[0.96]' : ''
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-end gap-0.5 text-[11px] leading-none">
                      {[0, 1, 2].map((i) => (
                        <span key={i} className={i < p2Hearts ? 'drop-shadow' : 'opacity-35 grayscale'}>
                          {i < p2Hearts ? '❤️' : '🤍'}
                        </span>
                      ))}
                    </div>
                    <div className="text-[10px] font-black text-white truncate mt-0.5">{p2.name}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPartnerModalOpen(true)}
                    className="relative shrink-0 cursor-pointer"
                    title="Sherik almashtirish"
                  >
                    <img
                      src={p2.avatar || '/assets/avatar-jasur.jpg'}
                      alt={p2.name}
                      className="w-9 h-9 rounded-full object-cover border-2 border-white shadow"
                    />
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="w-7 h-7 rounded-full bg-black/45 border border-white/45 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setSoundOn((v) => !v)}
                className="w-7 h-7 rounded-full bg-black/45 border border-white/45 text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-rose-300" />}
              </button>
            </div>

            {/* HANGING BLUE PENNANT COUNTDOWN FLAG + 3D ARENA ACTION */}
            <div className="relative z-10 pt-0.5 pb-2 px-3 flex flex-col items-center">
              <div
                className={`w-12 h-14 border-2 shadow-[0_6px_16px_rgba(29,78,216,0.65)] flex items-center justify-center transition ${
                  phase === 'CHOOSING' && timeLeft <= 2
                    ? 'bg-gradient-to-b from-rose-500 to-red-700 border-amber-200 scale-105'
                    : 'bg-gradient-to-b from-[#4f94f8] to-[#2563eb] border-sky-200/85'
                }`}
                style={{ clipPath: 'polygon(0 0, 100% 0, 100% 76%, 50% 100%, 0 76%)' }}
              >
                <div className="w-8 h-8 -mt-2 rounded-full border border-dashed border-white/80 flex items-center justify-center">
                  <span className="text-lg font-black text-amber-200 drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)]">
                    {phase === 'CHOOSING' ? timeLeft : '⚔️'}
                  </span>
                </div>
              </div>

              {statusToast && (
                <div className="absolute top-14 z-30 px-3 py-0.5 rounded-full bg-slate-950/85 border border-amber-300/70 text-[11px] font-black text-amber-200 shadow-xl animate-vs-slam">
                  {statusToast}
                </div>
              )}

              {/* 4-MODE 3D ARENA STAGE */}
              {activeGameId === 'rps' && (
                <div className="w-full flex items-end justify-around -mt-3">
                  <Plump3DCartoonHand
                    move={
                      phase === 'REVEAL' || phase === 'MATCH_END'
                        ? shownP1Move
                        : mySide === 'P1' && myPick
                        ? myPick
                        : 'ROCK'
                    }
                    pumping={phase === 'CHOOSING'}
                    isWinner={phase === 'REVEAL' && lastOutcome === 'P1'}
                  />
                  <Plump3DCartoonHand
                    move={
                      phase === 'REVEAL' || phase === 'MATCH_END'
                        ? shownP2Move
                        : mySide === 'P2' && myPick
                        ? myPick
                        : 'ROCK'
                    }
                    pumping={phase === 'CHOOSING'}
                    mirrored
                    isWinner={phase === 'REVEAL' && lastOutcome === 'P2'}
                  />
                </div>
              )}

              {activeGameId === 'dice' && (
                <div className="w-full flex items-center justify-around py-2">
                  <Arcade3DDicePair
                    values={p1Dice}
                    rolling={phase === 'CHOOSING'}
                    isWinner={phase === 'REVEAL' && lastOutcome === 'P1'}
                  />
                  <Arcade3DDicePair
                    values={p2Dice}
                    rolling={phase === 'CHOOSING'}
                    isWinner={phase === 'REVEAL' && lastOutcome === 'P2'}
                  />
                </div>
              )}

              {(activeGameId === 'penalty' || activeGameId === 'cards') && (
                <div className="w-full flex items-center justify-around py-1">
                  <ArcadeCardOrPenaltyUnit
                    gameId={activeGameId}
                    move={phase === 'REVEAL' || phase === 'MATCH_END' ? shownP1Move : 'ROCK'}
                    pumping={phase === 'CHOOSING'}
                    isWinner={phase === 'REVEAL' && lastOutcome === 'P1'}
                    sideLabel="SIZ"
                  />
                  <ArcadeCardOrPenaltyUnit
                    gameId={activeGameId}
                    move={phase === 'REVEAL' || phase === 'MATCH_END' ? shownP2Move : 'ROCK'}
                    pumping={phase === 'CHOOSING'}
                    isWinner={phase === 'REVEAL' && lastOutcome === 'P2'}
                    sideLabel="RAQIB"
                  />
                </div>
              )}
            </div>

            <div className="h-2 bg-gradient-to-r from-[#5b21b6] via-[#a855f7] to-[#5b21b6]" />
          </div>
        </div>

        {/* Instruction Strip */}
        <div className="text-center py-1 text-[10.5px] font-bold text-amber-100/95 tracking-tight">
          {myPick && phase === 'CHOOSING'
            ? '✓ Yurish qabul qilindi — raqib javobi kutilmoqda...'
            : `${round}-raund • Tugmani bosib yurish qiling!`}
        </div>

        {/* SLANTED 3D ARCADE CONSOLE DECK + ANIMATED LED EQUALIZERS */}
        <div className="px-2.5 pb-2.5 flex items-center gap-2">
          <div className="flex flex-col gap-[3px] p-1.5 rounded-lg bg-[#2a1714] border border-black/50 shrink-0">
            {['bg-slate-400', 'bg-cyan-300', 'bg-teal-400', 'bg-lime-400', 'bg-amber-300', 'bg-orange-400'].map(
              (c, idx) => (
                <span
                  key={idx}
                  style={{ animationDelay: `${idx * 120}ms` }}
                  className={`w-4 h-1 rounded-2xs ${c} animate-eq-bar`}
                />
              )
            )}
          </div>

          <div
            className="flex-1 grid grid-cols-3 gap-2 p-2 rounded-2xl bg-gradient-to-b from-[#67e8f9] via-[#a7f3d0] to-[#38bdf8] border-2 border-[#47160d] shadow-[inset_0_3px_10px_rgba(0,0,0,0.4)]"
            style={{ transform: 'perspective(560px) rotateX(9deg)' }}
          >
            {consoleButtons.map((b) => {
              const active = myPick === b.move;
              return (
                <button
                  key={b.move}
                  type="button"
                  disabled={phase !== 'CHOOSING'}
                  onClick={() => handlePressConsoleButton(b.move)}
                  className={`relative py-1.5 rounded-xl bg-gradient-to-b border-2 flex flex-col items-center justify-center transition-all cursor-pointer ${
                    b.cls
                  } ${
                    active
                      ? 'translate-y-[4px] shadow-none ring-2 ring-white brightness-110'
                      : 'active:translate-y-[4px] active:shadow-none hover:brightness-105'
                  }`}
                >
                  {activeGameId === 'rps' ? (
                    <ConsoleHandGlyph kind={b.move} />
                  ) : (
                    <span className="text-2xl leading-none py-1 drop-shadow">{b.emoji}</span>
                  )}
                  <span className="text-[9.5px] font-black text-white drop-shadow mt-0.5">{b.label}</span>
                  {active && (
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-white text-slate-950 text-[9px] font-black flex items-center justify-center">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex flex-col gap-[3px] p-1.5 rounded-lg bg-[#2a1714] border border-black/50 shrink-0">
            {['bg-slate-400', 'bg-cyan-300', 'bg-teal-400', 'bg-lime-400', 'bg-amber-300', 'bg-orange-400'].map(
              (c, idx) => (
                <span
                  key={idx}
                  style={{ animationDelay: `${(5 - idx) * 120}ms` }}
                  className={`w-4 h-1 rounded-2xs ${c} animate-eq-bar`}
                />
              )
            )}
          </div>
        </div>

        <div className="h-2 bg-[#4a160e] flex items-center justify-center">
          <div className="w-36 h-1 rounded-full bg-amber-200/35" />
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. LOWER HALF: TWILIGHT VOICE SEATS + CHEST + RECRUIT + VIP CHAT      */}
      {/* ===================================================================== */}
      <section className="relative flex-1 flex flex-col justify-between px-3 pt-2.5 pb-2 overflow-hidden bg-gradient-to-b from-[#352b47] via-[#4a3e5e] to-[#2c253d]">
        <img
          src="/assets/stage-galaxy.jpg"
          alt=""
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-screen"
        />

        {/* 5-SEAT VOICE & QUEUE ROW + TREASURE CHEST */}
        <div className="relative z-10 flex items-start justify-between gap-1.5">
          <div className="flex items-start gap-2.5 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => setPartnerModalOpen(true)}
              className="w-11 h-11 rounded-full bg-gradient-to-br from-[#2dd4bf] to-[#06b6d4] text-white flex items-center justify-center shadow-lg shrink-0 active:scale-95 transition cursor-pointer"
              title="Sherik tanlash"
            >
              <UserPlus className="w-5 h-5" />
            </button>

            {/* Seat 1: Challenger */}
            <div className="flex flex-col items-center w-12 shrink-0">
              <div className="relative">
                <img
                  src={p2.avatar || '/assets/avatar-jasur.jpg'}
                  alt={p2.name}
                  className="w-11 h-11 rounded-full object-cover border-2 border-sky-300 shadow"
                />
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-purple-500 border border-white flex items-center justify-center text-[8px]">
                  🎙️
                </span>
              </div>
              <span className="text-[9.5px] font-black text-white truncate w-full text-center mt-1">{p2.name}</span>
            </div>

            {/* Seat 2: You (Owner) */}
            <div className="flex flex-col items-center w-12 shrink-0">
              <div className="relative">
                <img
                  src={leftP.avatar || '/assets/avatar-abrorbek.jpg'}
                  alt={leftP.name}
                  className={`w-11 h-11 rounded-full object-cover border-2 shadow ${
                    micOn ? 'border-emerald-400 ring-2 ring-emerald-400/50' : 'border-amber-300'
                  }`}
                />
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-purple-500 border border-white flex items-center justify-center text-[8px]">
                  🎙️
                </span>
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1 rounded bg-amber-400 text-slate-950 text-[7.5px] font-black">
                  EGA
                </span>
              </div>
              <span className="text-[9.5px] font-black text-amber-200 truncate w-full text-center mt-1.5">
                {leftP.name}
              </span>
            </div>

            {/* Seat 3 */}
            <button
              type="button"
              onClick={() => {
                if (seat3) setSeat3(null);
                else {
                  const pick = partnerPool[1] || CHALLENGERS[1];
                  setSeat3(pick);
                  toast(`${pick.name} mikrofon o‘rindig‘iga o‘tirdi`, 'info');
                }
              }}
              className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/15 border border-white/20 flex items-center justify-center shrink-0 overflow-hidden cursor-pointer"
            >
              {seat3 ? (
                <img src={seat3.avatar} alt={seat3.name} className="w-full h-full object-cover" />
              ) : (
                <Mic className="w-4 h-4 text-white/45" />
              )}
            </button>

            {/* Seat 4 */}
            <button
              type="button"
              onClick={() => {
                if (seat4) setSeat4(null);
                else {
                  const pick = partnerPool[2] || CHALLENGERS[2];
                  setSeat4(pick);
                  toast(`${pick.name} mikrofon o‘rindig‘iga o‘tirdi`, 'info');
                }
              }}
              className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/15 border border-white/20 flex items-center justify-center shrink-0 overflow-hidden cursor-pointer"
            >
              {seat4 ? (
                <img src={seat4.avatar} alt={seat4.name} className="w-full h-full object-cover" />
              ) : (
                <Mic className="w-4 h-4 text-white/45" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenLuckyChest}
            className="relative w-11 h-11 rounded-2xl bg-gradient-to-b from-sky-400 to-blue-600 border border-sky-200/70 flex flex-col items-center justify-center shadow-lg active:scale-90 transition cursor-pointer shrink-0"
            title="Omad Sandig‘i"
          >
            <span className="text-xl leading-none">🧰</span>
            {chestCooldown > 0 && (
              <span className="absolute -bottom-1 px-1 rounded bg-black/80 text-[8px] font-black text-amber-300">
                {chestCooldown}s
              </span>
            )}
          </button>
        </div>

        {/* MIDDLE CHAT STREAM + RIGHT FLOATING GIFT BOX & "> CHAQIRISH" PILL */}
        <div className="relative z-10 flex-1 flex items-end justify-between gap-2 my-2 min-h-[112px]">
          <div className="flex-1 max-h-36 overflow-y-auto no-scrollbar space-y-2 pr-1">
            {messages.length === 0 ? (
              <div className="flex items-start gap-2">
                <img
                  src={p2.avatar || '/assets/avatar-jasur.jpg'}
                  alt=""
                  className="w-8 h-8 rounded-full object-cover border border-white/40 shrink-0 mt-0.5"
                />
                <div>
                  <div className="flex items-center gap-1 text-[10px] font-black text-white/85">
                    <span className="px-1.5 py-0.2 rounded-full bg-sky-500/35 border border-sky-300/50 text-sky-200 text-[9px]">
                      💎 {p2.wealthLevel || 12}
                    </span>
                    <span className="px-1.5 py-0.2 rounded-full bg-slate-400/30 border border-white/30 text-amber-200 text-[9px]">
                      👑 V0{p2.vipLevel || 9}
                    </span>
                    <span className="truncate max-w-[120px]">{p2.name}</span>
                  </div>
                  <div className="mt-1 inline-block px-3 py-1.5 rounded-2xl bg-white/14 backdrop-blur-md text-xs font-bold">
                    ⚔️ Qani boshladik! Omad!
                  </div>
                </div>
              </div>
            ) : (
              messages.slice(-8).map((m) => (
                <div key={m.id} className="flex items-start gap-2">
                  <img
                    src={m.avatar || '/assets/avatar-madina.jpg'}
                    alt=""
                    className="w-8 h-8 rounded-full object-cover border border-white/40 shrink-0 mt-0.5"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-[10px] font-black text-white/85 flex-wrap">
                      <span className="px-1.5 py-0.2 rounded-full bg-sky-500/35 border border-sky-300/50 text-sky-200 text-[9px]">
                        💎 {m.wealthLevel}
                      </span>
                      {m.vipLevel > 0 && (
                        <span className="px-1.5 py-0.2 rounded-full bg-slate-300/25 border border-white/35 text-amber-200 text-[9px]">
                          👑 V{m.vipLevel < 10 ? `0${m.vipLevel}` : m.vipLevel}
                        </span>
                      )}
                      <span className="truncate max-w-[130px] text-white/80">{m.name}</span>
                    </div>
                    <div
                      className={`mt-1 inline-block px-3 py-1.5 rounded-2xl text-xs font-semibold ${
                        m.type === 'GIFT'
                          ? 'bg-amber-400/25 border border-amber-300/50 text-amber-200'
                          : m.type === 'SYSTEM'
                          ? 'bg-emerald-500/20 border border-emerald-300/40 text-emerald-200'
                          : 'bg-white/14 backdrop-blur-md text-white'
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="flex flex-col items-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setGiftDrawerOpen(true)}
              className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-400 via-purple-500 to-pink-500 border border-white/40 flex flex-col items-center justify-center shadow-lg active:scale-95 transition cursor-pointer animate-soft-float"
              title="Sovg‘a qutisi"
            >
              <span className="text-xl leading-none">💎</span>
              <span className="text-[8px] font-black text-white mt-0.5">Sovg‘a</span>
            </button>

            <button
              type="button"
              onClick={handleRecruitInvite}
              className="-mr-3 pl-2.5 pr-3.5 py-1.5 rounded-l-full bg-gradient-to-r from-[#fb7185] to-[#f43f5e] text-white text-xs font-black flex items-center gap-1 shadow-[0_4px_14px_rgba(244,63,94,0.5)] active:scale-95 transition cursor-pointer"
            >
              <span className="w-4 h-4 rounded-full bg-white/25 flex items-center justify-center">
                <ChevronRight className="w-3 h-3" />
              </span>
              <span>Chaqirish</span>
            </button>
          </div>
        </div>

        {emojiOpen && (
          <div className="relative z-20 mb-2 p-2 rounded-2xl bg-slate-900/90 border border-white/15 flex items-center justify-around">
            {EMOJI_PALETTE.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => {
                  sendChatMessage(em);
                  setEmojiOpen(false);
                }}
                className="px-2 py-1 rounded-xl hover:bg-white/15 text-sm cursor-pointer active:scale-90 transition"
              >
                {em.slice(0, 2)}
              </button>
            ))}
          </div>
        )}

        {/* =================================================================== */}
        {/* 4. BOTTOM 6-CONTROL GAME-ROOM DOCK                                  */}
        {/* =================================================================== */}
        <footer className="relative z-20 pt-1 pb-1 flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleMicrophone}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
              micOn ? 'bg-emerald-500 text-white shadow' : 'bg-black/35 text-white/80 border border-white/15'
            }`}
          >
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendChatMessage(chatInput);
              setChatInput('');
            }}
            className="flex-1 flex items-center gap-1.5 bg-black/35 border border-white/15 rounded-full pl-3.5 pr-2 py-1.5 min-w-0"
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Gaplashing..."
              className="flex-1 bg-transparent text-xs text-white placeholder:text-white/50 focus:outline-none min-w-0"
            />
            <button
              type="button"
              onClick={() => setEmojiOpen((v) => !v)}
              className="text-white/75 hover:text-amber-300 cursor-pointer shrink-0"
            >
              <Smile className="w-4 h-4" />
            </button>
          </form>

          <button
            type="button"
            onClick={() => setGiftDrawerOpen(true)}
            className="w-9 h-9 rounded-full bg-gradient-to-br from-[#fb923c] to-[#f43f5e] text-white flex items-center justify-center shadow-md shrink-0 active:scale-90 transition cursor-pointer"
            title="Sovg‘a yuborish"
          >
            <Gift className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => sendChatMessage('😂😂😂😂😂')}
            className="w-9 h-9 rounded-full bg-black/35 border border-white/15 text-white/85 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
            title="Tezkor kulgi"
          >
            <MessageSquare className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setPartnerModalOpen(true)}
            className="w-9 h-9 rounded-full bg-black/35 border border-white/15 text-white/85 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
            title="Sherik tanlash"
          >
            <UserPlus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={swapAutoChallenger}
            className="w-9 h-9 rounded-full bg-black/35 border border-white/15 text-amber-300 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
            title="Yangi raqib"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </footer>
      </section>

      {/* ===================================================================== */}
      {/* GIFT DRAWER                                                           */}
      {/* ===================================================================== */}
      <GiftDrawer
        open={giftDrawerOpen}
        onClose={() => setGiftDrawerOpen(false)}
        recipients={recipients}
        onOpenTopup={() => navigate('/profile?tab=wallet')}
        onSend={async ({ giftId, quantity, receiverId }) => {
          setGiftDrawerOpen(false);
          if (!user) return;
          const catalogRes = await api<{ gifts: GiftItem[] }>('/store/gifts').catch(() => ({
            gifts: [] as GiftItem[],
          }));
          const foundGift = catalogRes.gifts?.find((g) => g.id === giftId);
          const giftName = foundGift?.name || 'Shohona Sovg‘a';
          const giftIcon = foundGift?.icon || '🎁';
          const totalCost = (foundGift?.price || 0) * quantity;
          const targetRec = recipients.find((r) => r.id === receiverId);
          const receiverName = targetRec?.name || p2.name;

          const giftEv: GiftEvent = {
            id: `gf_${Date.now()}`,
            giftId,
            giftName,
            giftIcon,
            effectType: foundGift?.effect_type || 'fullscreen',
            accentColor: foundGift?.accent_color || '#f59e0b',
            category: foundGift?.category || 'LUXURY',
            quantity,
            totalCost,
            senderId: user.id,
            senderName: user.displayName,
            senderAvatar: user.avatar,
            senderVip: user.vipLevel || 1,
            receiverId,
            receiverName,
            roomTotalGifts: totalCost,
          };
          setActiveGiftAnim(giftEv);
          spawnFloatingFx(giftIcon);
          window.setTimeout(() => setActiveGiftAnim(null), 3800);
          lobbyChRef.current?.send({
            type: 'broadcast',
            event: 'room:gift_fx',
            payload: { gift: giftEv },
          });
          const gText = `${giftIcon} ${receiverName} ga ×${quantity} ${giftName} yubordi!`;
          appendLocalChat(meAsPlayer, gText, 'GIFT');
          await sendRoomMessageToSupabase(GAME_CHAT_ROOM_ID, user, gText, 'GIFT').catch(() => {});
        }}
      />

      {/* ===================================================================== */}
      {/* IN-ROOM PARTNER & GAME SWITCHER MODAL                                 */}
      {/* ===================================================================== */}
      {partnerModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={() => setPartnerModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-slate-900 border border-white/20 rounded-3xl p-4 text-white space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">⚔️ Sherik va O‘yin tanlash</h3>
              <button onClick={() => setPartnerModalOpen(false)} className="p-1 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Switch Game Mode Quickly */}
            <div className="grid grid-cols-4 gap-1.5">
              {ARCADE_GAMES_CATALOG.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setActiveGameId(g.id);
                    navigate(`/games/play/${g.id}`, { replace: true });
                    setPartnerModalOpen(false);
                    resetAndStartMatch(leftP, p2, mySide);
                  }}
                  className={`py-2 px-1 rounded-xl text-[10px] font-black flex flex-col items-center gap-0.5 border cursor-pointer ${
                    activeGameId === g.id
                      ? 'bg-amber-400 text-slate-950 border-amber-200'
                      : 'bg-white/8 text-white/80 border-white/10'
                  }`}
                >
                  <span className="text-base">{g.emojiCluster[0]}</span>
                  <span className="truncate max-w-full">{g.title.split(' ')[0]}</span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPartnerModalOpen(false);
                  swapAutoChallenger();
                }}
                className="py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 fill-current" /> Avto Sherik
              </button>
              <button
                type="button"
                onClick={() => {
                  const code = String(Math.floor(1000 + Math.random() * 9000));
                  connectLiveTable(code, 'P1');
                  setStage('LOBBY');
                }}
                className="py-2.5 rounded-2xl bg-indigo-600 text-white text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" /> Stol ochish
              </button>
            </div>

            <div className="flex gap-2">
              <input
                value={joinCodeInput}
                onChange={(e) => setJoinCodeInput(e.target.value)}
                placeholder="Stol kodi (masalan: 4821)"
                maxLength={8}
                className="flex-1 bg-white/10 border border-white/20 rounded-xl px-3 py-2 text-xs text-white placeholder:text-white/40 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (joinCodeInput.trim().length >= 3) connectLiveTable(joinCodeInput, 'P2');
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black cursor-pointer"
              >
                Kirish
              </button>
            </div>

            <div className="space-y-1.5 max-h-44 overflow-y-auto no-scrollbar">
              {partnerPool.map((cand) => (
                <div key={cand.id} className="flex items-center justify-between p-2 rounded-xl bg-white/5">
                  <div className="flex items-center gap-2">
                    <img src={cand.avatar} alt="" className="w-8 h-8 rounded-full object-cover" />
                    <span className="text-xs font-bold">{cand.name}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => launchWithVsIntro(meAsPlayer, { ...cand, isBot: true }, 'P1')}
                    className="px-3 py-1 rounded-full bg-rose-500 text-white text-[10px] font-black cursor-pointer"
                  >
                    Tanlash
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* VAZIFA (DAILY TASKS) MODAL                                            */}
      {/* ===================================================================== */}
      {tasksOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={() => setTasksOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-slate-900 border border-amber-400/35 rounded-3xl p-4 text-white space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-amber-300" />
                <h3 className="text-sm font-black text-amber-200">Kunlik O‘yin Vazifalari</h3>
              </div>
              <button onClick={() => setTasksOpen(false)} className="p-1 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto no-scrollbar">
              {(tasksList.length > 0
                ? tasksList
                : [
                    { id: 't1', title: 'Arkada xonasida 3 raund o‘ynash', reward: 150, claimed: false },
                    { id: 't2', title: 'Raqibga sovg‘a yoki kulgi yuborish', reward: 200, claimed: false },
                  ]
              ).map((t: any) => (
                <div
                  key={t.id}
                  className="p-2.5 rounded-2xl bg-white/8 border border-white/10 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold truncate">{t.title}</div>
                    <div className="text-[10px] font-black text-amber-300">+{t.reward || 150} 🪙</div>
                  </div>
                  {t.claimed ? (
                    <span className="text-[10px] font-black text-emerald-300 flex items-center gap-1 shrink-0">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Olingan
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await api(`/tasks/${t.id}/claim`, { method: 'POST' }).catch(() => {});
                        await refreshUser();
                        setTasksList((prev) => prev.map((x) => (x.id === t.id ? { ...x, claimed: true } : x)));
                        toast('Mukofot olindi! 🪙', 'success');
                      }}
                      className="px-3 py-1 rounded-full bg-gradient-to-r from-amber-300 to-yellow-500 text-slate-950 text-[10px] font-black shrink-0 cursor-pointer"
                    >
                      Olish
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* RULES MODAL                                                           */}
      {/* ===================================================================== */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-slate-900 border border-white/20 rounded-3xl p-4 text-white space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-amber-300">🎮 {activeGameMeta.title} Qoidalari</h3>
              <button onClick={() => setHelpOpen(false)} className="p-1 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              • Har bir o‘yinchida <b>3 tadan jon (❤️❤️❤️)</b> bo‘ladi.
              <br />• <b>5 soniya</b> ichida pastki konsoldagi 3 ta neon tugmadan birini tanlang.
              <br />• Yutqazgan tomon <b>1 ta ❤️</b> yo‘qotadi, durang bo‘lsa raund qayta o‘ynaladi.
              <br />• 3 ta yurakni yechgan g‘olibga <b>+{activeGameMeta.prize} 🪙</b> mukofot beriladi!
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
