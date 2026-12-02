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
  Video,
  VideoOff,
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
  Play,
  Lock,
  Crown,
  HeartHandshake,
  Maximize2,
  Send,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  fetchAllProfilesFromSupabase,
  syncProfileToSupabase,
  saveWalletLedgerToSupabase,
  fetchRoomMessagesFromSupabase,
  sendRoomMessageToSupabase,
  subscribeToRoomMessages,
  makeClientUuid,
} from '../lib/supabaseSync';
import { createResilientPeerConnection, IceCandidateQueue } from '../lib/rtcConfig';
import { api, setStoredUser } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { GiftDrawer } from './GiftDrawer';
import { GiftOverlay } from './GiftOverlay';
import { GiftEvent, GiftItem } from '../types';
import { ARCADE_GAMES_CATALOG, ArcadeGameId, RoyalCardsCoverArt } from '../pages/GamesPage';

type SlotMove = 'LEFT' | 'CENTER' | 'RIGHT';
type CardSuit = 'SPADE' | 'HEART' | 'DIAMOND' | 'CLUB';

type DuelPhase =
  | 'IDLE'
  | 'TURN_1'
  | 'ANIM_1'
  | 'DECIDE_1'
  | 'TURN_2'
  | 'ANIM_2'
  | 'DECIDE_2'
  | 'CHOOSING'
  | 'REVEAL'
  | 'REVIVE_OFFER'
  | 'MATCH_END';

interface PlayingCard {
  rank: number;
  label: string;
  suit: CardSuit;
}

interface RoundResolutionPayload {
  round: number;
  p1Move: SlotMove;
  p2Move: SlotMove;
  p1Hearts: number;
  p2Hearts: number;
  winner: 'P1' | 'P2' | 'DRAW';
  damage: number;
  superShot?: boolean;
  p1Dice?: [number, number];
  p2Dice?: [number, number];
  p1Card?: PlayingCard;
  p2Card?: PlayingCard;
}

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
  video?: boolean;
  host: DuelPlayer;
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

interface FlyingProp {
  id: string;
  emoji: string;
  toSide: 'P1' | 'P2';
}

const MAX_HEARTS = 3;
const TURN_SECONDS = 6;
const DECIDE_SECONDS = 4;
const SIMUL_SECONDS = 5;
const GAME_CHAT_ROOM_ID = 'room_madina';

const STAKE_TIERS = [
  { mult: 1 as const, label: 'Oddiy', icon: '🥉' },
  { mult: 2 as const, label: 'Oltin ×2', icon: '🥈' },
  { mult: 5 as const, label: 'VIP ×5', icon: '👑' },
];

const THROWABLE_PROPS = [
  { emoji: '🍅', sfx: 'splat' as const, impact: '💥' },
  { emoji: '🌹', sfx: 'kiss' as const, impact: '✨' },
  { emoji: '💋', sfx: 'kiss' as const, impact: '💖' },
  { emoji: '🔨', sfx: 'splat' as const, impact: '💫' },
];

const QUICK_PHRASES = [
  '🔥 Zo‘r!',
  '⚡ Revansh!',
  '📹 Kamera yoqing!',
  '😂 Omad!',
  '👏 Qoyil!',
];

const CHALLENGERS: DuelPlayer[] = [
  { id: 'bot_mourad', name: 'Mourad', avatar: '/assets/avatar-jasur.jpg', vipLevel: 9, wealthLevel: 12, isBot: true },
  { id: 'bot_zooey', name: 'Zooey', avatar: '/assets/avatar-madina.jpg', vipLevel: 8, wealthLevel: 15, isBot: true },
  { id: 'bot_sardor', name: 'Sardor', avatar: '/assets/avatar-sardor.jpg', vipLevel: 6, wealthLevel: 9, isBot: true },
  { id: 'bot_laylo', name: 'Laylo', avatar: '/assets/avatar-laylo.jpg', vipLevel: 7, wealthLevel: 11, isBot: true },
  { id: 'bot_aziz', name: 'Azizbek', avatar: '/assets/avatar-azizbek.jpg', vipLevel: 5, wealthLevel: 8, isBot: true },
];

const EMOJI_PALETTE = ['😂😂😂😂😂', '🔥⚔️🔥', '😎👑', '👏🎉', '😱💔', '💪🏆'];
const BOT_FUN_REACTIONS = ['😂😂🔥', '😎👑', '👏👏', '⚡🔥', '😱💪'];
const ALL_MOVES: SlotMove[] = ['LEFT', 'CENTER', 'RIGHT'];
const SUITS: CardSuit[] = ['SPADE', 'HEART', 'DIAMOND', 'CLUB'];

const RANKS: Array<{ rank: number; label: string }> = [
  { rank: 7, label: '7' },
  { rank: 8, label: '8' },
  { rank: 9, label: '9' },
  { rank: 10, label: '10' },
  { rank: 11, label: 'J' },
  { rank: 12, label: 'Q' },
  { rank: 13, label: 'K' },
  { rank: 14, label: 'A' },
];

/**
 * Clean Auto-Binding HTML5 Video Stream Element
 */
const StreamVideoBox: React.FC<{
  stream: MediaStream | null;
  muted?: boolean;
  mirrored?: boolean;
  fallbackAvatar: string;
  label: string;
  className?: string;
}> = ({ stream, muted = false, mirrored = false, fallbackAvatar, label, className = '' }) => {
  const vidRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = vidRef.current;
    if (!el || !stream) return;
    if (el.srcObject !== stream) {
      el.srcObject = stream;
    }
    el.play().catch(() => {});
  }, [stream]);

  return (
    <div className={`relative overflow-hidden bg-slate-950 ${className}`}>
      {stream ? (
        <video
          ref={vidRef}
          autoPlay
          playsInline
          muted={muted}
          className={`w-full h-full object-cover ${mirrored ? '-scale-x-100' : ''}`}
        />
      ) : (
        <>
          <img
            src={fallbackAvatar}
            alt={label}
            className="w-full h-full object-cover object-top opacity-90"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-slate-950/20" />
        </>
      )}
      <span className="absolute bottom-1.5 left-2 px-2 py-0.2 rounded-full bg-black/60 backdrop-blur-md text-[9.5px] font-black text-white flex items-center gap-1">
        <span className={`w-1.5 h-1.5 rounded-full ${stream ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
        {label}
      </span>
    </div>
  );
};

function vibrateHaptic(ms = 22) {
  try {
    navigator.vibrate?.(ms);
  } catch {
    // ignore
  }
}

function randomSlotMove(): SlotMove {
  return ALL_MOVES[Math.floor(Math.random() * 3)];
}

function rollSingleDie(): number {
  return Math.floor(Math.random() * 6) + 1;
}

function suitSymbol(suit: CardSuit): { sym: string; color: string } {
  if (suit === 'HEART') return { sym: '♥', color: '#f43f5e' };
  if (suit === 'DIAMOND') return { sym: '♦', color: '#fb7185' };
  if (suit === 'CLUB') return { sym: '♣', color: '#cbd5e1' };
  return { sym: '♠', color: '#e2e8f0' };
}

function cardPower(card: PlayingCard, trump: CardSuit): number {
  return card.rank + (card.suit === trump ? 20 : 0);
}

function compareCardsWithTrump(c1: PlayingCard, c2: PlayingCard, trump: CardSuit): 'P1' | 'P2' | 'DRAW' {
  const p1 = cardPower(c1, trump);
  const p2 = cardPower(c2, trump);
  if (p1 > p2) return 'P1';
  if (p2 > p1) return 'P2';
  return 'DRAW';
}

function drawRandomCard(exclude?: PlayingCard[]): PlayingCard {
  for (let attempt = 0; attempt < 18; attempt++) {
    const r = RANKS[Math.floor(Math.random() * RANKS.length)];
    const s = SUITS[Math.floor(Math.random() * SUITS.length)];
    if (!exclude?.some((c) => c.rank === r.rank && c.suit === s)) {
      return { rank: r.rank, label: r.label, suit: s };
    }
  }
  return { rank: 14, label: 'A', suit: 'SPADE' };
}

function dealThreeCards(trump: CardSuit): [PlayingCard, PlayingCard, PlayingCard] {
  const c1 = drawRandomCard();
  const c2 = drawRandomCard([c1]);
  const c3 = drawRandomCard([c1, c2]);
  return [c1, c2, c3].sort((a, b) => cardPower(a, trump) - cardPower(b, trump)) as [
    PlayingCard,
    PlayingCard,
    PlayingCard,
  ];
}

function pickSmartBotCard(
  botHand: [PlayingCard, PlayingCard, PlayingCard],
  leadCard: PlayingCard | null,
  trump: CardSuit
): { card: PlayingCard; idx: number } {
  if (!leadCard) return { card: botHand[0], idx: 0 };
  const targetPwr = cardPower(leadCard, trump);
  let bestIdx = -1;
  for (let i = 0; i < botHand.length; i++) {
    const p = cardPower(botHand[i], trump);
    if (p > targetPwr) {
      if (bestIdx === -1 || p < cardPower(botHand[bestIdx], trump)) {
        bestIdx = i;
      }
    }
  }
  if (bestIdx !== -1) return { card: botHand[bestIdx], idx: bestIdx };
  return { card: botHand[0], idx: 0 };
}

function judgeRps(m1: SlotMove, m2: SlotMove): 'P1' | 'P2' | 'DRAW' {
  if (m1 === m2) return 'DRAW';
  if (
    (m1 === 'LEFT' && m2 === 'CENTER') ||
    (m1 === 'CENTER' && m2 === 'RIGHT') ||
    (m1 === 'RIGHT' && m2 === 'LEFT')
  ) {
    return 'P1';
  }
  return 'P2';
}

function playArcadeSfx(
  kind:
    | 'tick'
    | 'pick'
    | 'win'
    | 'lose'
    | 'draw'
    | 'chest'
    | 'match'
    | 'vs'
    | 'whistle'
    | 'kick'
    | 'dice_shake'
    | 'dice_land'
    | 'card'
    | 'splat'
    | 'kiss'
    | 'revive',
  enabled: boolean
) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;
    const tone = (
      freq: number,
      start: number,
      dur: number,
      type: OscillatorType = 'triangle',
      vol = 0.08
    ) => {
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

    if (kind === 'tick') tone(640, 0, 0.04, 'sine', 0.03);
    else if (kind === 'pick') {
      tone(560, 0, 0.055, 'triangle', 0.08);
      tone(860, 0.045, 0.08, 'triangle', 0.08);
    } else if (kind === 'whistle') {
      [0, 0.05, 0.1, 0.15].forEach((t, i) => tone(2750 + (i % 2) * 180, t, 0.055, 'sine', 0.065));
    } else if (kind === 'kick') {
      tone(150, 0, 0.12, 'sine', 0.16);
      tone(84, 0.03, 0.15, 'triangle', 0.14);
    } else if (kind === 'dice_shake') {
      [0, 0.07, 0.14, 0.21, 0.28, 0.35].forEach((t, i) =>
        tone(900 + (i % 3) * 240, t, 0.035, 'square', 0.035)
      );
    } else if (kind === 'dice_land') {
      tone(420, 0, 0.05, 'triangle', 0.09);
      tone(580, 0.07, 0.05, 'triangle', 0.07);
      tone(720, 0.13, 0.06, 'triangle', 0.06);
    } else if (kind === 'card') {
      tone(760, 0, 0.045, 'sine', 0.07);
      tone(1140, 0.03, 0.055, 'triangle', 0.06);
    } else if (kind === 'splat') {
      tone(240, 0, 0.09, 'sawtooth', 0.09);
      tone(120, 0.06, 0.16, 'triangle', 0.1);
    } else if (kind === 'kiss') {
      tone(880, 0, 0.07, 'sine', 0.08);
      tone(1320, 0.06, 0.12, 'sine', 0.09);
    } else if (kind === 'revive') {
      [440, 587, 784, 1174].forEach((f, i) => tone(f, i * 0.07, 0.2, 'sine', 0.1));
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
    // ignore
  }
}

// =============================================================================
// 1. RPS: SCULPTED 3D HANDS
// =============================================================================
const Sculpted3DHand: React.FC<{
  move: SlotMove;
  mirrored?: boolean;
  pumping?: boolean;
  isWinner?: boolean;
  isLoser?: boolean;
  readyBadge?: boolean;
  bluffText?: string;
}> = ({
  move,
  mirrored = false,
  pumping = false,
  isWinner = false,
  isLoser = false,
  readyBadge = false,
  bluffText,
}) => {
  const uid = mirrored ? 'rh' : 'lh';
  const bandColor1 = mirrored ? '#2563eb' : '#e11d48';
  const bandColor2 = mirrored ? '#1d4ed8' : '#be123c';
  const bandTrim = mirrored ? '#93c5fd' : '#fde047';

  return (
    <div className="relative flex flex-col items-center select-none">
      {isWinner && (
        <div className="pointer-events-none absolute -inset-3 rounded-full bg-amber-400/45 blur-xl animate-pulse" />
      )}

      {bluffText ? (
        <span className="mb-0.5 px-2.5 py-0.5 rounded-2xl bg-white text-slate-950 text-[10px] font-black shadow-lg animate-bounce">
          {bluffText}
        </span>
      ) : (
        pumping && (
          <span
            className={`mb-0.5 px-2 py-0.2 rounded-full text-[9.5px] font-black border transition ${
              readyBadge
                ? 'bg-emerald-500/30 border-emerald-300 text-emerald-200 shadow-[0_0_10px_rgba(16,185,129,0.5)]'
                : 'bg-black/40 border-white/20 text-white/65'
            }`}
          >
            {readyBadge ? '✓ TAYYOR' : '•••'}
          </span>
        )
      )}

      <div
        className={
          pumping
            ? mirrored
              ? 'animate-arcade-pump-mirror'
              : 'animate-arcade-pump'
            : isWinner
            ? 'animate-arcade-win'
            : isLoser
            ? 'opacity-75 scale-90 transition duration-300'
            : ''
        }
        style={!pumping && mirrored ? { transform: isLoser ? 'scaleX(-0.9) scaleY(0.9)' : 'scaleX(-1)' } : undefined}
      >
        <svg
          viewBox="0 0 180 205"
          className="w-[108px] h-[122px] overflow-visible drop-shadow-[0_12px_16px_rgba(0,0,0,0.6)]"
        >
          <defs>
            <radialGradient id={`skin_${uid}`} cx="36%" cy="28%" r="72%">
              <stop offset="0%" stopColor="#ffe8d4" />
              <stop offset="48%" stopColor="#f8bc8c" />
              <stop offset="85%" stopColor="#df8b53" />
              <stop offset="100%" stopColor="#b55d2c" />
            </radialGradient>
            <linearGradient id={`band_${uid}`} x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={bandColor2} />
              <stop offset="50%" stopColor={bandColor1} />
              <stop offset="100%" stopColor={bandColor2} />
            </linearGradient>
            <radialGradient id={`hole_${uid}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#090418" />
              <stop offset="70%" stopColor="#23124d" />
              <stop offset="100%" stopColor="#8b5cf6" />
            </radialGradient>
          </defs>

          <ellipse cx="90" cy="188" rx="56" ry="14" fill={`url(#hole_${uid})`} stroke="#a78bfa" strokeWidth="2.5" />
          <ellipse cx="90" cy="189" rx="43" ry="8.5" fill="#070312" />

          <path
            d="M 67 136 L 63 189 Q 90 196 117 189 L 113 136 Z"
            fill={`url(#skin_${uid})`}
            stroke="#8c441e"
            strokeWidth="3"
          />

          <rect
            x="58"
            y="144"
            width="64"
            height="24"
            rx="9"
            fill={`url(#band_${uid})`}
            stroke="#3b0d11"
            strokeWidth="2.4"
          />
          <line x1="62" y1="150" x2="118" y2="150" stroke={bandTrim} strokeWidth="2" strokeLinecap="round" />
          <circle cx="90" cy="158" r="4" fill="#fde047" stroke="#78350f" strokeWidth="1.2" />

          {move === 'CENTER' && (
            <g>
              <g transform="rotate(-13 72 88)">
                <rect x="56" y="14" width="28" height="82" rx="14" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
                <ellipse cx="70" cy="25" rx="7" ry="8" fill="#fff5eb" opacity="0.7" />
              </g>
              <g transform="rotate(11 106 88)">
                <rect x="92" y="12" width="28" height="84" rx="14" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
                <ellipse cx="106" cy="23" rx="7" ry="8" fill="#fff5eb" opacity="0.7" />
              </g>
              <rect x="44" y="78" width="92" height="66" rx="31" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="96" y="74" width="24" height="36" rx="12" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="116" y="80" width="22" height="34" rx="11" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <g transform="rotate(26 68 102)">
                <rect x="42" y="84" width="54" height="26" rx="13" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              </g>
            </g>
          )}

          {move === 'LEFT' && (
            <g>
              <rect x="38" y="64" width="104" height="78" rx="35" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="42" y="54" width="26" height="42" rx="13" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="66" y="50" width="26" height="45" rx="13" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="90" y="52" width="26" height="43" rx="13" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <rect x="114" y="58" width="24" height="39" rx="12" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              <g transform="rotate(14 78 100)">
                <rect x="46" y="86" width="64" height="27" rx="13.5" fill={`url(#skin_${uid})`} stroke="#8c441e" strokeWidth="3" />
              </g>
              <ellipse cx="64" cy="64" rx="6" ry="4" fill="#fff5eb" opacity="0.55" />
              <ellipse cx="88" cy="61" rx="6" ry="4" fill="#fff5eb" opacity="0.55" />
            </g>
          )}

          {move === 'RIGHT' && (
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
            </g>
          )}
        </svg>
      </div>
    </div>
  );
};

// =============================================================================
// 2. PENALTY: STADIUM GOAL + POWER SWEET-SPOT METER
// =============================================================================
const RealisticPenaltyArena: React.FC<{
  phase: DuelPhase;
  shotDir: SlotMove;
  diveDir: SlotMove;
  isGoal: boolean;
  superShot: boolean;
  amIKicker: boolean;
  myPick: SlotMove | null;
  onSelectZone: (slot: SlotMove) => void;
}> = ({ phase, shotDir, diveDir, isGoal, superShot, amIKicker, myPick, onSelectZone }) => {
  const revealed = phase === 'REVEAL' || phase === 'REVIVE_OFFER' || phase === 'MATCH_END';
  const choosing = phase === 'CHOOSING';

  const keeperAnimClass = !revealed
    ? 'animate-soft-float'
    : diveDir === 'LEFT'
    ? 'animate-keeper-left'
    : diveDir === 'RIGHT'
    ? 'animate-keeper-right'
    : 'animate-keeper-center';

  const shotXVar = shotDir === 'LEFT' ? '-68px' : shotDir === 'RIGHT' ? '68px' : '0px';
  const ballAnimClass = !revealed
    ? ''
    : !isGoal
    ? 'animate-ball-saved'
    : shotDir === 'LEFT'
    ? 'animate-ball-left'
    : shotDir === 'RIGHT'
    ? 'animate-ball-right'
    : 'animate-ball-center';

  return (
    <div className="relative w-full h-[154px] flex flex-col items-center justify-end overflow-hidden select-none -mt-1">
      <svg viewBox="0 0 380 175" className="absolute inset-0 w-full h-full" preserveAspectRatio="none">
        <defs>
          <linearGradient id="pitchGrass" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#065f46" />
            <stop offset="45%" stopColor="#059669" />
            <stop offset="100%" stopColor="#047857" />
          </linearGradient>
          <pattern id="goalNetMesh" width="9" height="9" patternUnits="userSpaceOnUse">
            <path d="M 0 4.5 L 4.5 0 L 9 4.5 L 4.5 9 Z" fill="none" stroke="rgba(255,255,255,0.32)" strokeWidth="0.9" />
          </pattern>
        </defs>

        <rect x="0" y="80" width="380" height="10" fill="#0f172a" stroke="#38bdf8" strokeWidth="0.8" />
        <line x1="12" y1="85" x2="88" y2="85" stroke="#f43f5e" strokeWidth="3" strokeDasharray="12 6" />
        <line x1="292" y1="85" x2="368" y2="85" stroke="#fbbf24" strokeWidth="3" strokeDasharray="12 6" />

        <polygon points="0,90 380,90 380,175 0,175" fill="url(#pitchGrass)" />
        <polygon points="35,90 85,90 45,175 -20,175" fill="rgba(16,185,129,0.18)" />
        <polygon points="145,90 235,90 255,175 125,175" fill="rgba(16,185,129,0.18)" />
        <polygon points="295,90 345,90 400,175 335,175" fill="rgba(16,185,129,0.18)" />

        <polyline points="54,90 18,168 362,168 326,90" fill="none" stroke="rgba(255,255,255,0.6)" strokeWidth="2" />
        <line x1="0" y1="90" x2="380" y2="90" stroke="rgba(255,255,255,0.75)" strokeWidth="2" />

        <polygon
          points="90,18 290,18 280,90 100,90"
          fill="url(#goalNetMesh)"
          stroke="rgba(255,255,255,0.4)"
          strokeWidth="1.5"
        />
        <line x1="78" y1="10" x2="90" y2="18" stroke="rgba(255,255,255,0.65)" strokeWidth="2" />
        <line x1="302" y1="10" x2="290" y2="18" stroke="rgba(255,255,255,0.65)" strokeWidth="2" />

        {revealed && isGoal && (
          <rect x="80" y="12" width="220" height="78" fill="rgba(250,204,21,0.32)" />
        )}

        <path
          d="M 78 91 L 78 10 L 302 10 L 302 91"
          fill="none"
          stroke="#ffffff"
          strokeWidth="6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        <ellipse cx="190" cy="148" rx="8" ry="2.8" fill="#ffffff" opacity="0.9" />
      </svg>

      {choosing && (
        <div className="absolute top-[14px] inset-x-[21%] h-[66px] z-30 grid grid-cols-3 gap-1.5 px-1">
          {(['LEFT', 'CENTER', 'RIGHT'] as SlotMove[]).map((slot) => {
            const selected = myPick === slot;
            return (
              <button
                key={slot}
                type="button"
                onClick={() => onSelectZone(slot)}
                className={`rounded-xl border transition flex items-center justify-center cursor-pointer ${
                  selected
                    ? 'bg-amber-400/35 border-amber-300 scale-105 shadow-[0_0_14px_rgba(251,191,36,0.65)]'
                    : 'bg-white/6 hover:bg-white/15 border-dashed border-white/35'
                }`}
              >
                <span className={`text-sm ${selected ? 'scale-125' : 'opacity-75 animate-pulse'}`}>
                  {amIKicker ? '🎯' : '🧤'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className={`relative z-10 mb-[44px] ${keeperAnimClass}`}>
        <svg viewBox="0 0 90 84" className="w-[70px] h-[64px] overflow-visible drop-shadow-[0_6px_8px_rgba(0,0,0,0.6)]">
          <ellipse cx="45" cy="78" rx="20" ry="3.5" fill="rgba(0,0,0,0.4)" />
          <path d="M 37 52 L 31 74" stroke="#0f172a" strokeWidth="6.5" strokeLinecap="round" />
          <path d="M 53 52 L 59 74" stroke="#0f172a" strokeWidth="6.5" strokeLinecap="round" />
          <circle cx="29" cy="76" r="4" fill="#38bdf8" />
          <circle cx="61" cy="76" r="4" fill="#38bdf8" />
          <rect x="30" y="24" width="30" height="29" rx="8" fill="#e11d48" stroke="#ffffff" strokeWidth="1.5" />
          <text x="45" y="43" textAnchor="middle" fill="#ffffff" fontSize="11" fontWeight="900">
            1
          </text>
          <path d="M 32 29 L 10 21" stroke="#e11d48" strokeWidth="6" strokeLinecap="round" />
          <path d="M 58 29 L 80 21" stroke="#e11d48" strokeWidth="6" strokeLinecap="round" />
          <circle cx="8" cy="20" r="6.8" fill="#4ade80" stroke="#064e3b" strokeWidth="1.8" />
          <circle cx="82" cy="20" r="6.8" fill="#4ade80" stroke="#064e3b" strokeWidth="1.8" />
          <circle cx="45" cy="14" r="8.5" fill="#fbd0ad" stroke="#7c2d12" strokeWidth="1.5" />
          <path d="M 37 12 Q 45 3 53 12" fill="#0f172a" />
        </svg>
      </div>

      <div
        style={{ '--shot-x': shotXVar } as React.CSSProperties}
        className={`absolute bottom-3 z-20 ${ballAnimClass}`}
      >
        {revealed && superShot && (
          <div className="pointer-events-none absolute -inset-2 rounded-full bg-gradient-to-r from-amber-400 to-rose-500 blur-md animate-pulse" />
        )}
        <svg viewBox="0 0 48 48" className="relative w-9 h-9 drop-shadow-[0_6px_8px_rgba(0,0,0,0.65)]">
          <defs>
            <radialGradient id="soccerSphere3" cx="35%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="70%" stopColor="#e2e8f0" />
              <stop offset="100%" stopColor="#94a3b8" />
            </radialGradient>
          </defs>
          <circle cx="24" cy="24" r="20" fill="url(#soccerSphere3)" stroke="#0f172a" strokeWidth="2" />
          <polygon points="24,14 31,19 28,28 20,28 17,19" fill="#0f172a" />
          <polygon points="24,4 29,8 24,14 19,8" fill="#0f172a" />
          <polygon points="42,18 40,26 31,19 36,13" fill="#0f172a" />
          <polygon points="6,18 12,13 17,19 8,26" fill="#0f172a" />
          <polygon points="15,39 20,28 28,28 33,39 24,42" fill="#0f172a" opacity="0.85" />
        </svg>
      </div>

      {choosing && amIKicker && !myPick && (
        <div className="absolute bottom-0.5 w-36 h-2 rounded-full bg-black/70 border border-white/30 overflow-hidden z-30">
          <div className="absolute inset-y-0 left-[34%] right-[34%] bg-gradient-to-r from-emerald-400 via-amber-300 to-emerald-400" />
          <span className="absolute top-0 bottom-0 w-2 rounded-full bg-white shadow-[0_0_6px_#fff] animate-power-needle" />
        </div>
      )}
    </div>
  );
};

// =============================================================================
// 3. DICE: TURN-BASED CASINO TABLE WITH CLICK-TO-LOCK ('🔒')
// =============================================================================
const TurnBasedDiceTable: React.FC<{
  phase: DuelPhase;
  firstSide: 'P1' | 'P2';
  mySide: 'P1' | 'P2';
  p1Dice: [number, number] | null;
  p2Dice: [number, number] | null;
  lockedDieIdx: 0 | 1 | null;
  onToggleLockDie: (idx: 0 | 1) => void;
  winner: 'P1' | 'P2' | 'DRAW';
}> = ({
  phase,
  firstSide,
  mySide,
  p1Dice,
  p2Dice,
  lockedDieIdx,
  onToggleLockDie,
  winner,
}) => {
  const secondSide: 'P1' | 'P2' = firstSide === 'P1' ? 'P2' : 'P1';
  const activeSide: 'P1' | 'P2' | null =
    phase === 'TURN_1' || phase === 'ANIM_1' || phase === 'DECIDE_1'
      ? firstSide
      : phase === 'TURN_2' || phase === 'ANIM_2' || phase === 'DECIDE_2'
      ? secondSide
      : null;

  const isDecidingPhase = phase === 'DECIDE_1' || phase === 'DECIDE_2';
  const pipMap: Record<number, number[]> = {
    1: [4],
    2: [0, 8],
    3: [0, 4, 8],
    4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8],
    6: [0, 2, 3, 5, 6, 8],
  };

  const renderHalf = (side: 'P1' | 'P2', dice: [number, number] | null) => {
    const isMyTurnNow = activeSide === side;
    const canLockHere = isDecidingPhase && isMyTurnNow && side === mySide;
    const isShakingNow =
      (phase === 'ANIM_1' && firstSide === side) || (phase === 'ANIM_2' && secondSide === side);
    const won =
      (phase === 'REVEAL' || phase === 'REVIVE_OFFER' || phase === 'MATCH_END') && winner === side;
    const cupTrim = side === 'P1' ? '#ef4444' : '#3b82f6';

    return (
      <div
        className={`relative flex-1 py-2 px-2 rounded-2xl flex flex-col items-center justify-center min-h-[120px] border transition-all duration-300 ${
          isMyTurnNow
            ? 'bg-emerald-800/45 border-amber-300 shadow-[inset_0_0_24px_rgba(251,191,36,0.28)]'
            : won
            ? 'bg-amber-500/20 border-amber-300'
            : 'bg-black/25 border-white/10 opacity-85'
        }`}
      >
        {isMyTurnNow && (
          <span className="absolute -top-2.5 px-2 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[9px] font-black shadow animate-bounce">
            {canLockHere ? '🔒 QULFLANG' : '▼ NAVBAT'}
          </span>
        )}

        {dice && !isShakingNow ? (
          <div className={`flex flex-col items-center gap-1.5 ${won ? 'animate-arcade-win' : ''}`}>
            <div className="flex items-center gap-2.5">
              {dice.map((val, idx) => {
                const isLocked = canLockHere && lockedDieIdx === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!canLockHere}
                    onClick={() => onToggleLockDie(idx as 0 | 1)}
                    style={{ '--die-rot': idx === 0 ? '-6deg' : '8deg' } as React.CSSProperties}
                    className={`relative w-11 h-11 rounded-2xl bg-gradient-to-br from-white via-amber-50 to-amber-200 border-2 shadow-[0_5px_0_#78350f,0_10px_16px_rgba(0,0,0,0.55)] p-1.5 grid grid-cols-3 grid-rows-3 gap-0.5 animate-dice-drop ${
                      isLocked
                        ? 'border-emerald-400 ring-2 ring-emerald-300 scale-105'
                        : 'border-amber-700/70'
                    } ${canLockHere ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    {Array.from({ length: 9 }).map((_, cell) => {
                      const has = pipMap[val]?.includes(cell);
                      return (
                        <span
                          key={cell}
                          className={`rounded-full ${
                            has ? (val === 1 || val === 6 ? 'bg-rose-600' : 'bg-slate-900') : ''
                          }`}
                        />
                      );
                    })}
                    {isLocked && (
                      <span className="absolute -top-2 -right-2 w-4.5 h-4.5 rounded-full bg-emerald-500 text-white flex items-center justify-center shadow">
                        <Lock className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            <div
              className={`px-3 py-0.5 rounded-full border text-xs font-black flex items-center gap-1 shadow ${
                dice[0] === dice[1]
                  ? 'bg-amber-400 text-slate-950 border-white'
                  : 'bg-slate-950/80 text-amber-200 border-amber-400/50'
              }`}
            >
              <span>{dice[0] + dice[1]}</span>
              {dice[0] === dice[1] && <span>⚡2×</span>}
            </div>
          </div>
        ) : (
          <div className={isShakingNow ? 'animate-cup-shake' : isMyTurnNow ? 'animate-soft-float' : 'opacity-65'}>
            <svg viewBox="0 0 88 94" className="w-18 h-20 drop-shadow-[0_10px_14px_rgba(0,0,0,0.65)]">
              <defs>
                <linearGradient id={`luxcup_${side}`} x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#451a03" />
                  <stop offset="50%" stopColor="#b45309" />
                  <stop offset="100%" stopColor="#451a03" />
                </linearGradient>
              </defs>
              <path
                d="M 18 18 L 70 18 L 62 80 Q 44 88 26 80 Z"
                fill={`url(#luxcup_${side})`}
                stroke="#fbbf24"
                strokeWidth="3"
              />
              <rect x="21" y="38" width="46" height="10" rx="4" fill={cupTrim} stroke="#fde047" strokeWidth="1.5" />
              <ellipse cx="44" cy="18" rx="26" ry="7" fill="#1c1917" stroke="#fde047" strokeWidth="2.5" />
            </svg>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-full grid grid-cols-2 gap-2.5 p-2 rounded-2xl bg-gradient-to-b from-[#064e3b] to-[#022c22] border-2 border-amber-500/45 shadow-inner -mt-0.5">
      {renderHalf('P1', p1Dice)}
      {renderHalf('P2', p2Dice)}
    </div>
  );
};

// =============================================================================
// 4. CARDS: ILLUSTRATED PLAYING CARD WITH KOZIR CROWN
// =============================================================================
const IllustratedPlayingCard: React.FC<{
  card?: PlayingCard | null;
  trumpSuit: CardSuit;
  emptySlot?: boolean;
  isActiveTurn?: boolean;
  size?: 'sm' | 'lg';
  isWinner?: boolean;
  canBeatLead?: boolean;
}> = ({
  card,
  trumpSuit,
  emptySlot = false,
  isActiveTurn = false,
  size = 'lg',
  isWinner = false,
  canBeatLead = false,
}) => {
  const dims = size === 'lg' ? 'w-19 h-26 rounded-2xl p-2' : 'w-14 h-18 rounded-xl p-1.5';

  if (emptySlot || !card) {
    return (
      <div
        className={`${dims} rounded-2xl border-2 border-dashed flex flex-col items-center justify-center transition ${
          isActiveTurn
            ? 'bg-amber-400/15 border-amber-300 animate-pulse shadow-[0_0_18px_rgba(251,191,36,0.35)]'
            : 'bg-black/25 border-white/20 opacity-60'
        }`}
      >
        <span className="text-xl">{isActiveTurn ? '🃏' : '⏳'}</span>
        {isActiveTurn && <span className="text-[8.5px] font-black text-amber-200 mt-1">NAVBAT</span>}
      </div>
    );
  }

  const isRed = card.suit === 'HEART' || card.suit === 'DIAMOND';
  const colorHex = isRed ? '#e11d48' : '#0f172a';
  const isTrump = card.suit === trumpSuit;

  const renderSuitSvg = (cls: string) => {
    if (card.suit === 'HEART') {
      return (
        <svg viewBox="0 0 24 24" className={cls}>
          <path
            d="M12 21s-8-5.4-8-11.2C4 6.4 6.8 4 9.8 5.4c1.1.5 2.2 1.8 2.2 1.8s1.1-1.3 2.2-1.8C17.2 4 20 6.4 20 9.8 20 15.6 12 21 12 21z"
            fill={colorHex}
          />
        </svg>
      );
    }
    if (card.suit === 'DIAMOND') {
      return (
        <svg viewBox="0 0 24 24" className={cls}>
          <polygon points="12,3 20,12 12,21 4,12" fill={colorHex} />
        </svg>
      );
    }
    if (card.suit === 'CLUB') {
      return (
        <svg viewBox="0 0 24 24" className={cls}>
          <circle cx="12" cy="7.5" r="4" fill={colorHex} />
          <circle cx="7.5" cy="13" r="4" fill={colorHex} />
          <circle cx="16.5" cy="13" r="4" fill={colorHex} />
          <polygon points="12,13 9.5,20 14.5,20" fill={colorHex} />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 24 24" className={cls}>
        <path
          d="M12 3C12 3 4 10.5 4 15c0 2.8 2.3 4.5 4.8 3.6.9-.3 1.7-1.1 1.7-1.1L9.2 21h5.6l-1.3-3.5s.8.8 1.7 1.1C17.7 19.5 20 17.8 20 15c0-4.5-8-12-8-12z"
          fill={colorHex}
        />
      </svg>
    );
  };

  return (
    <div className="relative">
      {isWinner && (
        <div className="pointer-events-none absolute -inset-2 rounded-2xl bg-amber-400/50 blur-xl animate-pulse" />
      )}
      {isTrump && (
        <span className="absolute -top-1.5 -right-1.5 z-20 px-1 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[8px] font-black shadow">
          👑
        </span>
      )}
      <div
        className={`${dims} bg-gradient-to-br ${
          isTrump ? 'from-amber-50 via-yellow-50 to-amber-100' : 'from-white via-slate-50 to-slate-100'
        } border-2 ${
          canBeatLead
            ? 'border-emerald-400 ring-2 ring-emerald-300/75'
            : isTrump
            ? 'border-amber-400'
            : isWinner
            ? 'border-amber-400'
            : 'border-slate-300'
        } shadow-[0_6px_16px_rgba(0,0,0,0.55)] flex flex-col justify-between select-none ${
          size === 'lg' ? 'animate-card-glide' : ''
        }`}
      >
        <div className="flex items-center gap-0.5 leading-none" style={{ color: colorHex }}>
          <span className={size === 'lg' ? 'text-sm font-black' : 'text-xs font-black'}>
            {card.label}
          </span>
          {renderSuitSvg(size === 'lg' ? 'w-3 h-3' : 'w-2.5 h-2.5')}
        </div>

        <div className="flex flex-col items-center justify-center">
          {renderSuitSvg(size === 'lg' ? 'w-7 h-7' : 'w-5 h-5')}
        </div>

        <div className="flex items-center justify-end gap-0.5 leading-none" style={{ color: colorHex }}>
          <span className={size === 'lg' ? 'text-xs font-black' : 'text-[10px] font-black'}>
            {card.label}
          </span>
        </div>
      </div>
    </div>
  );
};

// =============================================================================
// CONSOLE GRAPHICS FOR PENALTY & RPS
// =============================================================================
const ConsoleActionSvg: React.FC<{
  gameId: 'rps' | 'penalty';
  slot: SlotMove;
  isKicker: boolean;
}> = ({ gameId, slot, isKicker }) => {
  if (gameId === 'penalty') {
    const arrowRotate = slot === 'LEFT' ? -38 : slot === 'RIGHT' ? 38 : 0;
    return (
      <svg viewBox="0 0 60 52" className="w-12 h-9 drop-shadow">
        <g transform={`translate(30 14) rotate(${arrowRotate})`}>
          <path
            d="M 0 -10 L 8 -1 L 3 -1 L 3 7 L -3 7 L -3 -1 L -8 -1 Z"
            fill="#fde047"
            stroke="#78350f"
            strokeWidth="1.5"
          />
        </g>
        {isKicker ? (
          <g transform="translate(30 35)">
            <circle r="11" fill="#ffffff" stroke="#0f172a" strokeWidth="2" />
            <polygon points="0,-5 5,-1 3,5 -3,5 -5,-1" fill="#0f172a" />
          </g>
        ) : (
          <g transform="translate(30 35)">
            <rect x="-9" y="-6" width="18" height="14" rx="5" fill="#4ade80" stroke="#064e3b" strokeWidth="2" />
            <rect x="-11" y="-11" width="4" height="8" rx="2" fill="#4ade80" stroke="#064e3b" strokeWidth="1.5" />
            <rect x="-5" y="-13" width="4" height="9" rx="2" fill="#4ade80" stroke="#064e3b" strokeWidth="1.5" />
            <rect x="1" y="-13" width="4" height="9" rx="2" fill="#4ade80" stroke="#064e3b" strokeWidth="1.5" />
            <rect x="7" y="-11" width="4" height="8" rx="2" fill="#4ade80" stroke="#064e3b" strokeWidth="1.5" />
          </g>
        )}
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 64 60" className="w-11 h-9 drop-shadow-[0_2px_2px_rgba(0,0,0,0.35)]">
      {slot === 'LEFT' && (
        <g fill="#ffffff" stroke="#581c87" strokeWidth="2.6" strokeLinejoin="round">
          <rect x="14" y="20" width="36" height="28" rx="12" />
          <rect x="16" y="14" width="9" height="15" rx="4.5" />
          <rect x="25" y="12" width="9" height="16" rx="4.5" />
          <rect x="34" y="13" width="9" height="15" rx="4.5" />
          <rect x="42" y="16" width="8" height="14" rx="4" />
          <rect x="18" y="28" width="22" height="9" rx="4.5" />
        </g>
      )}
      {slot === 'CENTER' && (
        <g fill="#ffffff" stroke="#365314" strokeWidth="2.6" strokeLinejoin="round">
          <rect x="20" y="6" width="10" height="27" rx="5" transform="rotate(-11 25 20)" />
          <rect x="33" y="6" width="10" height="27" rx="5" transform="rotate(11 38 20)" />
          <rect x="16" y="26" width="32" height="24" rx="11" />
          <rect x="18" y="31" width="20" height="9" rx="4.5" />
        </g>
      )}
      {slot === 'RIGHT' && (
        <g fill="#ffffff" stroke="#075985" strokeWidth="2.5" strokeLinejoin="round">
          <rect x="16" y="11" width="7.5" height="23" rx="3.7" transform="rotate(-13 20 23)" />
          <rect x="24" y="6" width="8" height="26" rx="4" transform="rotate(-4 28 19)" />
          <rect x="33" y="7" width="8" height="25" rx="4" transform="rotate(5 37 19)" />
          <rect x="41" y="12" width="7.5" height="22" rx="3.7" transform="rotate(15 45 23)" />
          <rect x="10" y="27" width="8.5" height="18" rx="4.2" transform="rotate(-36 14 36)" />
          <rect x="17" y="24" width="30" height="25" rx="11" />
        </g>
      )}
    </svg>
  );
};

// =============================================================================
// MAIN COMPONENT
// =============================================================================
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

  const [stakeMult, setStakeMult] = useState<1 | 2 | 5>(1);
  const [winStreak, setWinStreak] = useState<number>(0);
  const [sessionWins, setSessionWins] = useState<{ p1: number; p2: number }>({ p1: 0, p2: 0 });
  const [usedRevive, setUsedRevive] = useState<boolean>(false);

  // Stage includes 'VIDEO_CALL' (1v1 Video Chat Pre-Game / Hangout Room!)
  const [stage, setStage] = useState<'LOBBY' | 'VIDEO_CALL' | 'VS_INTRO' | 'PLAYING'>('LOBBY');
  const [radarSearching, setRadarSearching] = useState(false);
  const [radarAvatarIdx, setRadarAvatarIdx] = useState(0);
  const [waitingForFriend, setWaitingForFriend] = useState(false);

  // Live Video & WebRTC P2P State
  const [camOn, setCamOn] = useState(false);
  const [micOn, setMicOn] = useState(false);
  const [localVideoStream, setLocalVideoStream] = useState<MediaStream | null>(null);
  const [remoteVideoStream, setRemoteVideoStream] = useState<MediaStream | null>(null);

  const [soundOn, setSoundOn] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [giftDrawerOpen, setGiftDrawerOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);

  const [onlineCount, setOnlineCount] = useState<number>(18);
  const [onlineCandidates, setOnlineCandidates] = useState<DuelPlayer[]>([]);
  const [openTables, setOpenTables] = useState<OpenTable[]>([]);
  const [tableCode, setTableCode] = useState<string>(() => String(Math.floor(1000 + Math.random() * 9000)));
  const [joinCodeInput, setJoinCodeInput] = useState('');

  // Match & Players
  const [mySide, setMySide] = useState<'P1' | 'P2'>('P1');
  const [p1, setP1] = useState<DuelPlayer | null>(null);
  const [p2, setP2] = useState<DuelPlayer>(CHALLENGERS[0]);

  const [phase, setPhase] = useState<DuelPhase>('IDLE');
  const [round, setRound] = useState<number>(1);
  const [timeLeft, setTimeLeft] = useState<number>(TURN_SECONDS);
  const [p1Hearts, setP1Hearts] = useState<number>(MAX_HEARTS);
  const [p2Hearts, setP2Hearts] = useState<number>(MAX_HEARTS);

  // Simultaneous picks
  const [myPick, setMyPick] = useState<SlotMove | null>(null);
  const [peerPick, setPeerPick] = useState<SlotMove | null>(null);
  const [mySuperShot, setMySuperShot] = useState(false);
  const [lastSuperShot, setLastSuperShot] = useState(false);
  const [shownP1Move, setShownP1Move] = useState<SlotMove>('CENTER');
  const [shownP2Move, setShownP2Move] = useState<SlotMove>('LEFT');
  const [lastOutcome, setLastOutcome] = useState<'P1' | 'P2' | 'DRAW'>('DRAW');
  const [penaltyHistory, setPenaltyHistory] = useState<Array<{ side: 'P1' | 'P2'; scored: boolean }>>([]);
  const [p1Bluff, setP1Bluff] = useState<string>('');
  const [p2Bluff, setP2Bluff] = useState<string>('');

  // Dice State
  const [p1RolledDice, setP1RolledDice] = useState<[number, number] | null>(null);
  const [p2RolledDice, setP2RolledDice] = useState<[number, number] | null>(null);
  const [lockedDieIdx, setLockedDieIdx] = useState<0 | 1 | null>(0);

  // Cards State
  const [trumpSuit, setTrumpSuit] = useState<CardSuit>('HEART');
  const [myHandCards, setMyHandCards] = useState<[PlayingCard, PlayingCard, PlayingCard]>(() =>
    dealThreeCards('HEART')
  );
  const [botHandCards, setBotHandCards] = useState<[PlayingCard, PlayingCard, PlayingCard]>(() =>
    dealThreeCards('HEART')
  );
  const [p1TableCard, setP1TableCard] = useState<PlayingCard | null>(null);
  const [p2TableCard, setP2TableCard] = useState<PlayingCard | null>(null);
  const [usedCardIdx, setUsedCardIdx] = useState<number | null>(null);

  // Visual Polish & Countdown
  const [cabinetShake, setCabinetShake] = useState(false);
  const [flyingProps, setFlyingProps] = useState<FlyingProp[]>([]);
  const [p1SplatEmoji, setP1SplatEmoji] = useState<string>('');
  const [p2SplatEmoji, setP2SplatEmoji] = useState<string>('');
  const [rematchCountdown, setRematchCountdown] = useState<number>(6);
  const [reviveCountdown, setReviveCountdown] = useState<number>(5);

  const [statusBadge, setStatusBadge] = useState<string>('');
  const [hitSide, setHitSide] = useState<'P1' | 'P2' | null>(null);

  // Lounge & Chat
  const [seat3, setSeat3] = useState<DuelPlayer | null>(CHALLENGERS[2]);
  const [seat4, setSeat4] = useState<DuelPlayer | null>(null);
  const [messages, setMessages] = useState<GameChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [activeGiftAnim, setActiveGiftAnim] = useState<GiftEvent | null>(null);
  const [chestCooldown, setChestCooldown] = useState<number>(0);
  const [tasksList, setTasksList] = useState<any[]>([]);
  const [floatingFx, setFloatingFx] = useState<FloatingFx[]>([]);

  const lobbyChRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const duelChRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const localVideoRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const iceQueueRef = useRef<IceCandidateQueue>(new IceCandidateQueue());
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const bootHandledRef = useRef(false);
  const rematchTimerRef = useRef<number | null>(null);
  const reviveTimerRef = useRef<number | null>(null);
  const roundStartMsRef = useRef<number>(Date.now());
  const pendingResRef = useRef<RoundResolutionPayload | null>(null);

  const myPickRef = useRef<SlotMove | null>(null);
  const peerPickRef = useRef<SlotMove | null>(null);
  const p1DiceRef = useRef<[number, number] | null>(null);
  const p2DiceRef = useRef<[number, number] | null>(null);
  const p1CardRef = useRef<PlayingCard | null>(null);
  const p2CardRef = useRef<PlayingCard | null>(null);
  const usedCardIdxRef = useRef<number | null>(null);
  const trumpSuitRef = useRef<CardSuit>(trumpSuit);
  const usedReviveRef = useRef<boolean>(usedRevive);
  const roundRef = useRef<number>(1);
  const p1HeartsRef = useRef<number>(MAX_HEARTS);
  const p2HeartsRef = useRef<number>(MAX_HEARTS);
  const phaseRef = useRef<DuelPhase>(phase);
  const soundOnRef = useRef(soundOn);
  const activeGameIdRef = useRef(activeGameId);

  myPickRef.current = myPick;
  peerPickRef.current = peerPick;
  p1DiceRef.current = p1RolledDice;
  p2DiceRef.current = p2RolledDice;
  p1CardRef.current = p1TableCard;
  p2CardRef.current = p2TableCard;
  usedCardIdxRef.current = usedCardIdx;
  trumpSuitRef.current = trumpSuit;
  usedReviveRef.current = usedRevive;
  roundRef.current = round;
  p1HeartsRef.current = p1Hearts;
  p2HeartsRef.current = p2Hearts;
  phaseRef.current = phase;
  soundOnRef.current = soundOn;
  activeGameIdRef.current = activeGameId;

  const currentMatchPrize = activeGameMeta.prize * stakeMult;

  const originVoice = searchParams.get('fromVoice');
  const originVideo = searchParams.get('fromVideo');
  const originPeer = searchParams.get('fromPeer');
  const originLabel = originVoice ? 'Ovozli xona' : originVideo ? 'Video efir' : originPeer ? 'Chat' : '';
  const exitToOrigin = () => {
    if (originVoice) navigate(`/voice/${originVoice}`);
    else if (originVideo) navigate(`/video/${originVideo}`);
    else if (originPeer) navigate(`/social?tab=chat&peer=${originPeer}`);
    else navigate('/games');
  };

  const meAsPlayer: DuelPlayer = {
    id: user?.id || 'guest',
    name: user?.displayName || 'O‘yinchi',
    avatar: user?.avatar || '/assets/avatar-abrorbek.jpg',
    vipLevel: user?.vipLevel || 1,
    wealthLevel: user?.wealthLevel || 3,
    isBot: false,
  };

  useEffect(() => {
    if (
      params.gameId === 'rps' ||
      params.gameId === 'dice' ||
      params.gameId === 'penalty' ||
      params.gameId === 'cards'
    ) {
      setActiveGameId(params.gameId);
    }
  }, [params.gameId]);

  // ===========================================================================
  // LIVE CAMERA + WEBRTC P2P VIDEO ENGINE (SEAMLESS VIDEO CHAT <-> GAME)
  // ===========================================================================
  const startLocalCamera = async () => {
    if (localVideoRef.current) {
      setCamOn(true);
      return localVideoRef.current;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 640 } },
          audio: true,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      localVideoRef.current = stream;
      setLocalVideoStream(stream);
      setCamOn(true);
      setMicOn(stream.getAudioTracks().length > 0);

      // If connected to a live P2P table, send WebRTC offer!
      if (duelChRef.current && !p2.isBot) {
        initiateWebRtcOffer(stream);
      }
      return stream;
    } catch {
      toast('Kamera topilmadi — portret rejimida ulandi', 'info');
      setCamOn(true);
      return null;
    }
  };

  const stopLocalCamera = () => {
    if (localVideoRef.current) {
      localVideoRef.current.getTracks().forEach((t) => t.stop());
      localVideoRef.current = null;
    }
    setLocalVideoStream(null);
    setCamOn(false);
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    setRemoteVideoStream(null);
  };

  const toggleCamera = async () => {
    if (camOn) {
      stopLocalCamera();
    } else {
      await startLocalCamera();
    }
  };

  const setupPeerConnection = (stream: MediaStream | null) => {
    if (pcRef.current) {
      pcRef.current.close();
    }
    const pc = createResilientPeerConnection();
    if (stream) {
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    }
    pc.ontrack = (ev) => {
      if (ev.streams && ev.streams[0]) {
        setRemoteVideoStream(ev.streams[0]);
      }
    };
    pc.onicecandidate = (ev) => {
      if (ev.candidate && duelChRef.current) {
        duelChRef.current.send({
          type: 'broadcast',
          event: 'webrtc:ice',
          payload: { senderId: meAsPlayer.id, candidate: ev.candidate.toJSON() },
        });
      }
    };
    pcRef.current = pc;
    return pc;
  };

  const initiateWebRtcOffer = async (stream: MediaStream | null) => {
    try {
      const pc = setupPeerConnection(stream);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      duelChRef.current?.send({
        type: 'broadcast',
        event: 'webrtc:offer',
        payload: { senderId: meAsPlayer.id, sdp: offer },
      });
    } catch {
      // ignore
    }
  };

  const triggerCabinetShake = () => {
    setCabinetShake(true);
    vibrateHaptic(35);
    window.setTimeout(() => setCabinetShake(false), 380);
  };

  const spawnFloatingFx = (text: string) => {
    const id = `fx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const rightPx = 14 + Math.floor(Math.random() * 44);
    setFloatingFx((prev) => [...prev.slice(-6), { id, text, rightPx }]);
    window.setTimeout(() => {
      setFloatingFx((prev) => prev.filter((item) => item.id !== id));
    }, 2200);
  };

  const triggerFlyingProp = (
    emoji: string,
    toSide: 'P1' | 'P2',
    sfxKind: 'splat' | 'kiss',
    impactEmoji: string
  ) => {
    const id = `pr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
    setFlyingProps((prev) => [...prev.slice(-4), { id, emoji, toSide }]);
    vibrateHaptic(18);

    window.setTimeout(() => {
      playArcadeSfx(sfxKind, soundOnRef.current);
      if (sfxKind === 'splat') triggerCabinetShake();
      if (toSide === 'P1') {
        setP1SplatEmoji(`${emoji}${impactEmoji}`);
        window.setTimeout(() => setP1SplatEmoji(''), 1100);
      } else {
        setP2SplatEmoji(`${emoji}${impactEmoji}`);
        window.setTimeout(() => setP2SplatEmoji(''), 1100);
      }
      setFlyingProps((prev) => prev.filter((p) => p.id !== id));
    }, 680);
  };

  const handleSendProp = (prop: (typeof THROWABLE_PROPS)[number]) => {
    const targetSide: 'P1' | 'P2' = mySide === 'P1' ? 'P2' : 'P1';
    triggerFlyingProp(prop.emoji, targetSide, prop.sfx, prop.impact);
    if (duelChRef.current && !p2.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:prop',
        payload: { emoji: prop.emoji, toSide: targetSide, sfx: prop.sfx, impact: prop.impact },
      });
    } else if (p2.isBot && Math.random() < 0.45) {
      const reply = THROWABLE_PROPS[Math.floor(Math.random() * THROWABLE_PROPS.length)];
      window.setTimeout(() => {
        triggerFlyingProp(reply.emoji, mySide, reply.sfx, reply.impact);
      }, 1350);
    }
  };

  const handleSendBluff = (bluffLabel: string) => {
    if (mySide === 'P1') {
      setP1Bluff(bluffLabel);
      window.setTimeout(() => setP1Bluff(''), 1800);
    } else {
      setP2Bluff(bluffLabel);
      window.setTimeout(() => setP2Bluff(''), 1800);
    }
    if (duelChRef.current && !p2.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:bluff',
        payload: { side: mySide, text: bluffLabel },
      });
    }
  };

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
          .map((r, idx) => ({
            id: r.id,
            name: r.displayName || 'O‘yinchi',
            avatar: r.avatar || CHALLENGERS[idx % CHALLENGERS.length].avatar,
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

  // Global Arena Presence & Cleanup
  useEffect(() => {
    if (!isSupabaseConfigured || !user) return;

    const ch = supabase
      .channel('zoralive:rps_arena_global', {
        config: { presence: { key: user.id }, broadcast: { self: true } },
      })
      .on('presence', { event: 'sync' }, () => {
        const cnt = Object.keys(ch.presenceState()).length;
        setOnlineCount(Math.max(14, cnt + 14));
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
                video: Boolean(payload.video),
                host: payload.host,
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
      .on('broadcast', { event: 'arena:chat' }, ({ payload }) => {
        if (!payload?.id || !payload?.sender || !payload?.text) return;
        appendLocalChat(payload.sender as DuelPlayer, String(payload.text), payload.type || 'CHAT', String(payload.id));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await ch.track({ id: user.id, name: user.displayName, avatar: user.avatar });
        }
      });

    lobbyChRef.current = ch;
    return () => {
      if (rematchTimerRef.current) window.clearInterval(rematchTimerRef.current);
      if (reviveTimerRef.current) window.clearInterval(reviveTimerRef.current);
      supabase.removeChannel(ch);
      lobbyChRef.current = null;
      if (duelChRef.current) {
        supabase.removeChannel(duelChRef.current);
        duelChRef.current = null;
      }
      if (localVideoRef.current) {
        localVideoRef.current.getTracks().forEach((t) => t.stop());
      }
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach((t) => t.stop());
      }
      if (pcRef.current) {
        pcRef.current.close();
      }
    };
  }, [user?.id]);

  // Live 1s Room Chat Sync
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
        return [...prev, ...incoming].slice(-50);
      });
    };

    loadChat();
    const poll = window.setInterval(loadChat, 1000);
    const unsub = subscribeToRoomMessages(GAME_CHAT_ROOM_ID, (row) => {
      const mapped = mapRow(row);
      if (!mapped.text) return;
      setMessages((prev) => (prev.some((m) => m.id === mapped.id) ? prev : [...prev, mapped].slice(-50)));
    });

    return () => {
      active = false;
      window.clearInterval(poll);
      unsub();
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, stage]);

  useEffect(() => {
    if (chestCooldown <= 0) return;
    const t = window.setTimeout(() => setChestCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [chestCooldown]);

  const appendLocalChat = (
    sender: DuelPlayer,
    text: string,
    type: GameChatMessage['type'] = 'CHAT',
    customId?: string
  ) => {
    const msgId = customId || makeClientUuid();
    setMessages((prev) => {
      if (prev.some((m) => m.id === msgId)) return prev;
      return [
        ...prev,
        {
          id: msgId,
          userId: sender.id,
          name: sender.name,
          avatar: sender.avatar,
          vipLevel: sender.vipLevel || 0,
          wealthLevel: sender.wealthLevel || 3,
          text,
          type,
          createdAt: new Date().toISOString(),
        },
      ].slice(-50);
    });
  };

  const getInitialPhaseForMode = (mode: ArcadeGameId): DuelPhase =>
    mode === 'dice' || mode === 'cards' ? 'TURN_1' : 'CHOOSING';

  const getTurnSecondsForMode = (mode: ArcadeGameId): number =>
    mode === 'dice' || mode === 'cards' ? TURN_SECONDS : SIMUL_SECONDS;

  // Open 1v1 Video Call Pre-Game Lounge with Chosen Person!
  const openVideoCallWithPartner = async (partner: DuelPlayer) => {
    setP1(meAsPlayer);
    setP2(partner);
    setMySide('P1');
    setPartnerModalOpen(false);
    setStage('VIDEO_CALL');
    await startLocalCamera();
  };

  const launchWithVsIntro = (
    leftPlayer: DuelPlayer,
    rightPlayer: DuelPlayer,
    side: 'P1' | 'P2',
    forcedGameId?: ArcadeGameId,
    forcedTrump?: CardSuit,
    resetSeries = false
  ) => {
    if (rematchTimerRef.current) window.clearInterval(rematchTimerRef.current);
    if (reviveTimerRef.current) window.clearInterval(reviveTimerRef.current);
    if (resetSeries) setSessionWins({ p1: 0, p2: 0 });

    const gId = forcedGameId || activeGameIdRef.current;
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
      resetAndStartMatch(leftPlayer, rightPlayer, side, gId, forcedTrump);
    }, 1000);
  };

  const resetAndStartMatch = (
    leftPlayer: DuelPlayer,
    rightPlayer: DuelPlayer,
    side: 'P1' | 'P2',
    forcedGameId?: ArcadeGameId,
    forcedTrump?: CardSuit
  ) => {
    if (rematchTimerRef.current) window.clearInterval(rematchTimerRef.current);
    if (reviveTimerRef.current) window.clearInterval(reviveTimerRef.current);
    const gId = forcedGameId || activeGameIdRef.current;
    const nextTrump = forcedTrump || SUITS[Math.floor(Math.random() * 4)];
    setTrumpSuit(nextTrump);
    trumpSuitRef.current = nextTrump;
    setUsedRevive(false);
    usedReviveRef.current = false;

    setP1(leftPlayer);
    setP2(rightPlayer);
    setMySide(side);
    setP1Hearts(MAX_HEARTS);
    setP2Hearts(MAX_HEARTS);
    p1HeartsRef.current = MAX_HEARTS;
    p2HeartsRef.current = MAX_HEARTS;
    setPenaltyHistory([]);
    setRound(1);
    roundRef.current = 1;
    roundStartMsRef.current = Date.now();
    setMyPick(null);
    setPeerPick(null);
    setMySuperShot(false);
    setLastSuperShot(false);
    myPickRef.current = null;
    peerPickRef.current = null;
    setP1RolledDice(null);
    setP2RolledDice(null);
    p1DiceRef.current = null;
    p2DiceRef.current = null;
    setLockedDieIdx(0);
    setP1TableCard(null);
    setP2TableCard(null);
    p1CardRef.current = null;
    p2CardRef.current = null;
    setUsedCardIdx(null);
    usedCardIdxRef.current = null;
    setMyHandCards(dealThreeCards(nextTrump));
    setBotHandCards(dealThreeCards(nextTrump));
    setShownP1Move('LEFT');
    setShownP2Move('LEFT');
    setStatusBadge('');
    setHitSide(null);
    setTimeLeft(getTurnSecondsForMode(gId));
    if (gId === 'penalty') playArcadeSfx('whistle', soundOnRef.current);
    setPhase(getInitialPhaseForMode(gId));
  };

  // Boot URL Params (?video=1, ?partner=ID, ?join=CODE, ?auto=1)
  useEffect(() => {
    if (!user || bootHandledRef.current) return;
    const joinParam = searchParams.get('join');
    const hostParam = searchParams.get('host');
    const autoParam = searchParams.get('auto');
    const partnerParam = searchParams.get('partner');
    const videoParam = searchParams.get('video');

    if (hostParam) {
      bootHandledRef.current = true;
      if (videoParam === '1') startLocalCamera();
      connectLiveTable(hostParam, 'P1');
      return;
    }
    if (joinParam) {
      bootHandledRef.current = true;
      if (videoParam === '1') startLocalCamera();
      connectLiveTable(joinParam, 'P2');
      return;
    }
    if (videoParam === '1') {
      bootHandledRef.current = true;
      const pool = [...onlineCandidates, ...CHALLENGERS];
      const found = partnerParam
        ? pool.find((c) => c.id === partnerParam) || CHALLENGERS[0]
        : pool[0] || CHALLENGERS[0];
      openVideoCallWithPartner({ ...found, isBot: true });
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
      launchWithVsIntro(meAsPlayer, { ...found, isBot: true }, 'P1', undefined, undefined, true);
    }
  }, [user?.id, onlineCandidates.length]);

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
        launchWithVsIntro(meAsPlayer, { ...chosen, isBot: true }, 'P1', undefined, undefined, true);
      }
    }, 280);
  };

  // ===========================================================================
  // SEQUENTIAL ENGINE FOR DICE & CARDS
  // ===========================================================================
  const firstTurnSide: 'P1' | 'P2' = round % 2 === 1 ? 'P1' : 'P2';
  const secondTurnSide: 'P1' | 'P2' = firstTurnSide === 'P1' ? 'P2' : 'P1';
  const activeTurnSide: 'P1' | 'P2' | 'BOTH' =
    phase === 'TURN_1' || phase === 'ANIM_1' || phase === 'DECIDE_1'
      ? firstTurnSide
      : phase === 'TURN_2' || phase === 'ANIM_2' || phase === 'DECIDE_2'
      ? secondTurnSide
      : 'BOTH';

  const finalizeDiceTurn = (actorSide: 'P1' | 'P2', finalDice: [number, number], isTurn1: boolean) => {
    if (actorSide === 'P1') {
      setP1RolledDice(finalDice);
      p1DiceRef.current = finalDice;
    } else {
      setP2RolledDice(finalDice);
      p2DiceRef.current = finalDice;
    }

    if (isTurn1) {
      setTimeLeft(TURN_SECONDS);
      setPhase('TURN_2');
    } else {
      const d1 = (actorSide === 'P1' ? finalDice : p1DiceRef.current) || [3, 4];
      const d2 = (actorSide === 'P2' ? finalDice : p2DiceRef.current) || [3, 4];
      const s1 = d1[0] + d1[1];
      const s2 = d2[0] + d2[1];
      let winner: 'P1' | 'P2' | 'DRAW' = 'DRAW';
      let damage = 0;
      if (s1 > s2) {
        winner = 'P1';
        damage = d1[0] === d1[1] ? 2 : 1;
      } else if (s2 > s1) {
        winner = 'P2';
        damage = d2[0] === d2[1] ? 2 : 1;
      }
      const nextH1 = winner === 'P2' ? Math.max(0, p1HeartsRef.current - damage) : p1HeartsRef.current;
      const nextH2 = winner === 'P1' ? Math.max(0, p2HeartsRef.current - damage) : p2HeartsRef.current;

      applyRoundResult({
        round: roundRef.current,
        p1Move: 'LEFT',
        p2Move: 'LEFT',
        p1Hearts: nextH1,
        p2Hearts: nextH2,
        winner,
        damage,
        p1Dice: d1,
        p2Dice: d2,
      });
    }
  };

  const executeInitialDiceRoll = (actorSide: 'P1' | 'P2', rolled: [number, number], isTurn1: boolean) => {
    setPhase(isTurn1 ? 'ANIM_1' : 'ANIM_2');
    playArcadeSfx('dice_shake', soundOnRef.current);
    vibrateHaptic(24);

    window.setTimeout(() => {
      playArcadeSfx('dice_land', soundOnRef.current);
      if (actorSide === 'P1') {
        setP1RolledDice(rolled);
        p1DiceRef.current = rolled;
      } else {
        setP2RolledDice(rolled);
        p2DiceRef.current = rolled;
      }

      setLockedDieIdx(rolled[0] >= rolled[1] ? 0 : 1);
      const sum = rolled[0] + rolled[1];
      const isDouble = rolled[0] === rolled[1];

      if (actorSide === mySide && !isDouble && sum < 11) {
        setTimeLeft(DECIDE_SECONDS);
        setPhase(isTurn1 ? 'DECIDE_1' : 'DECIDE_2');
      } else {
        window.setTimeout(() => finalizeDiceTurn(actorSide, rolled, isTurn1), 650);
      }
    }, 560);
  };

  const handleMyDiceReroll = () => {
    const isT1 = phase === 'DECIDE_1';
    const isT2 = phase === 'DECIDE_2';
    if (!isT1 && !isT2) return;

    const current = (mySide === 'P1' ? p1DiceRef.current : p2DiceRef.current) || [3, 4];
    const nextDice: [number, number] = [
      lockedDieIdx === 0 ? current[0] : rollSingleDie(),
      lockedDieIdx === 1 ? current[1] : rollSingleDie(),
    ];

    setPhase(isT1 ? 'ANIM_1' : 'ANIM_2');
    playArcadeSfx('dice_shake', soundOnRef.current);
    vibrateHaptic(25);

    window.setTimeout(() => {
      playArcadeSfx('dice_land', soundOnRef.current);
      if (duelChRef.current && !p2.isBot) {
        duelChRef.current.send({
          type: 'broadcast',
          event: 'duel:dice_final',
          payload: { round, side: mySide, isTurn1: isT1, dice: nextDice },
        });
      } else {
        finalizeDiceTurn(mySide, nextDice, isT1);
      }
    }, 520);
  };

  const handleConfirmMyDice = () => {
    const isT1 = phase === 'DECIDE_1';
    const isT2 = phase === 'DECIDE_2';
    if (!isT1 && !isT2) return;
    const current = (mySide === 'P1' ? p1DiceRef.current : p2DiceRef.current) || [4, 4];
    if (duelChRef.current && !p2.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:dice_final',
        payload: { round, side: mySide, isTurn1: isT1, dice: current },
      });
    } else {
      finalizeDiceTurn(mySide, current, isT1);
    }
  };

  const executeCardTurnAction = (actorSide: 'P1' | 'P2', card: PlayingCard, isTurn1: boolean) => {
    setPhase(isTurn1 ? 'ANIM_1' : 'ANIM_2');
    playArcadeSfx('card', soundOnRef.current);
    vibrateHaptic(18);

    if (actorSide === 'P1') {
      setP1TableCard(card);
      p1CardRef.current = card;
    } else {
      setP2TableCard(card);
      p2CardRef.current = card;
    }

    if (isTurn1) {
      window.setTimeout(() => {
        setTimeLeft(TURN_SECONDS);
        setPhase('TURN_2');
      }, 520);
    } else {
      window.setTimeout(() => {
        const c1 = (actorSide === 'P1' ? card : p1CardRef.current) || { rank: 10, label: '10', suit: 'SPADE' };
        const c2 = (actorSide === 'P2' ? card : p2CardRef.current) || { rank: 10, label: '10', suit: 'HEART' };
        const winner = compareCardsWithTrump(c1, c2, trumpSuitRef.current);
        const damage = winner === 'DRAW' ? 0 : 1;
        const nextH1 = winner === 'P2' ? Math.max(0, p1HeartsRef.current - damage) : p1HeartsRef.current;
        const nextH2 = winner === 'P1' ? Math.max(0, p2HeartsRef.current - damage) : p2HeartsRef.current;

        applyRoundResult({
          round: roundRef.current,
          p1Move: 'LEFT',
          p2Move: 'LEFT',
          p1Hearts: nextH1,
          p2Hearts: nextH2,
          winner,
          damage,
          p1Card: c1,
          p2Card: c2,
        });
      }, 700);
    }
  };

  const handleMyDiceRoll = () => {
    const isT1 = phase === 'TURN_1';
    const isT2 = phase === 'TURN_2';
    if (!isT1 && !isT2) return;
    if (activeTurnSide !== mySide) return;

    const rolled: [number, number] = [rollSingleDie(), rollSingleDie()];
    if (duelChRef.current && !p2.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:seq_turn',
        payload: { round, side: mySide, isTurn1: isT1, dice: rolled },
      });
    } else {
      executeInitialDiceRoll(mySide, rolled, isT1);
    }
  };

  const handleMyCardPlay = (idx: number) => {
    const isT1 = phase === 'TURN_1';
    const isT2 = phase === 'TURN_2';
    if (!isT1 && !isT2) return;
    if (activeTurnSide !== mySide) return;

    const chosen = myHandCards[idx];
    setUsedCardIdx(idx);
    usedCardIdxRef.current = idx;

    if (duelChRef.current && !p2.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:seq_turn',
        payload: { round, side: mySide, isTurn1: isT1, card: chosen },
      });
    } else {
      executeCardTurnAction(mySide, chosen, isT1);
    }
  };

  useEffect(() => {
    if (stage !== 'PLAYING') return;
    if (phase !== 'TURN_1' && phase !== 'TURN_2' && phase !== 'DECIDE_1' && phase !== 'DECIDE_2') return;

    if (phase === 'DECIDE_1' || phase === 'DECIDE_2') {
      if (timeLeft <= 0) {
        handleConfirmMyDice();
        return;
      }
      const dt = window.setTimeout(() => setTimeLeft((s) => Math.max(0, s - 1)), 1000);
      return () => window.clearTimeout(dt);
    }

    const isT1 = phase === 'TURN_1';
    const currentActor = isT1 ? firstTurnSide : secondTurnSide;
    const isBotTurn = p2.isBot && currentActor !== mySide;

    if (isBotTurn) {
      const botTimer = window.setTimeout(() => {
        if (phaseRef.current !== phase) return;
        if (activeGameIdRef.current === 'dice') {
          executeInitialDiceRoll(currentActor, [rollSingleDie(), rollSingleDie()], isT1);
        } else if (activeGameIdRef.current === 'cards') {
          const leadCard = isT1 ? null : mySide === 'P1' ? p1CardRef.current : p2CardRef.current;
          const { card, idx } = pickSmartBotCard(botHandCards, leadCard, trumpSuitRef.current);
          setBotHandCards((prev) => {
            const copy = [...prev] as [PlayingCard, PlayingCard, PlayingCard];
            copy[idx] = drawRandomCard([...prev, ...myHandCards]);
            return copy.sort((a, b) => cardPower(a, trumpSuitRef.current) - cardPower(b, trumpSuitRef.current)) as [
              PlayingCard,
              PlayingCard,
              PlayingCard,
            ];
          });
          executeCardTurnAction(currentActor, card, isT1);
        }
      }, 950);
      return () => window.clearTimeout(botTimer);
    }

    if (timeLeft <= 0) {
      if (currentActor === mySide) {
        if (activeGameIdRef.current === 'dice') handleMyDiceRoll();
        else if (activeGameIdRef.current === 'cards') handleMyCardPlay(0);
      }
      return;
    }

    const t = window.setTimeout(() => {
      playArcadeSfx('tick', soundOnRef.current);
      setTimeLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(t);
  }, [stage, phase, timeLeft, firstTurnSide, secondTurnSide, mySide, p2.isBot]);

  // ===========================================================================
  // SIMULTANEOUS ENGINE FOR PENALTY & RPS
  // ===========================================================================
  const computeSimulPayload = (
    rNum: number,
    m1: SlotMove,
    m2: SlotMove,
    isSuper = false
  ): RoundResolutionPayload => {
    const mode = activeGameIdRef.current;
    let winner: 'P1' | 'P2' | 'DRAW' = 'DRAW';
    let damage = 1;

    if (mode === 'penalty') {
      const p1Kicks = rNum % 2 === 1;
      const kickDir = p1Kicks ? m1 : m2;
      const diveDir = p1Kicks ? m2 : m1;
      if (kickDir === diveDir) {
        winner = 'DRAW';
        damage = 0;
      } else {
        winner = p1Kicks ? 'P1' : 'P2';
        damage = 1;
      }
    } else {
      winner = judgeRps(m1, m2);
      damage = winner === 'DRAW' ? 0 : 1;
    }

    const nextH1 = winner === 'P2' ? Math.max(0, p1HeartsRef.current - damage) : p1HeartsRef.current;
    const nextH2 = winner === 'P1' ? Math.max(0, p2HeartsRef.current - damage) : p2HeartsRef.current;

    return {
      round: rNum,
      p1Move: m1,
      p2Move: m2,
      p1Hearts: nextH1,
      p2Hearts: nextH2,
      winner,
      damage,
      superShot: isSuper,
    };
  };

  useEffect(() => {
    if (stage !== 'PLAYING' || phase !== 'CHOOSING') return;

    if (p2.isBot && !peerPickRef.current && timeLeft === 3) {
      const bm = randomSlotMove();
      peerPickRef.current = bm;
      setPeerPick(bm);
      if (activeGameIdRef.current === 'rps' && Math.random() < 0.35) {
        const fake = ['✊!', '✌️!', '🖐️!'][Math.floor(Math.random() * 3)];
        setP2Bluff(fake);
        window.setTimeout(() => setP2Bluff(''), 1600);
      }
    }

    if (myPick && peerPick && (mySide === 'P1' || p2.isBot)) {
      const t = window.setTimeout(() => {
        if (phaseRef.current !== 'CHOOSING') return;
        const m1 = mySide === 'P1' ? myPick : peerPick;
        const m2 = mySide === 'P1' ? peerPick : myPick;
        const resPayload = computeSimulPayload(roundRef.current, m1, m2, mySuperShot);
        if (duelChRef.current && !p2.isBot) {
          duelChRef.current.send({
            type: 'broadcast',
            event: 'duel:resolve',
            payload: resPayload,
          });
        } else {
          applyRoundResult(resPayload);
        }
      }, 280);
      return () => window.clearTimeout(t);
    }

    if (timeLeft <= 0) {
      const fm = myPickRef.current || randomSlotMove();
      const fp = peerPickRef.current || randomSlotMove();
      if (!myPickRef.current) setMyPick(fm);

      if (mySide === 'P1' || p2.isBot) {
        const m1 = mySide === 'P1' ? fm : fp;
        const m2 = mySide === 'P1' ? fp : fm;
        const resPayload = computeSimulPayload(roundRef.current, m1, m2, false);
        if (duelChRef.current && !p2.isBot) {
          duelChRef.current.send({
            type: 'broadcast',
            event: 'duel:resolve',
            payload: resPayload,
          });
        } else {
          applyRoundResult(resPayload);
        }
      }
      return;
    }

    const timer = window.setTimeout(() => {
      playArcadeSfx('tick', soundOnRef.current);
      setTimeLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [stage, phase, timeLeft, myPick, peerPick, mySide, p2.isBot, mySuperShot]);

  const handlePressSimulSlot = (slot: SlotMove) => {
    if (phase !== 'CHOOSING') return;
    const elapsed = (Date.now() - roundStartMsRef.current) % 1050;
    const sweet = Math.abs(elapsed - 262) < 120 || Math.abs(elapsed - 787) < 120;

    setMyPick(slot);
    setMySuperShot(sweet);
    myPickRef.current = slot;
    vibrateHaptic(20);
    playArcadeSfx('pick', soundOn);

    if (duelChRef.current && !p2.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:pick',
        payload: { round, senderId: meAsPlayer.id, move: slot },
      });
    }
  };

  // ===========================================================================
  // SECOND-CHANCE REVIVE (+1 ❤️ ON LOSS!) & FINAL MATCH PODIUM
  // ===========================================================================
  const finalizeMatchEnd = (p1Won: boolean) => {
    if (reviveTimerRef.current) window.clearInterval(reviveTimerRef.current);
    setPhase('MATCH_END');

    setSessionWins((prev) => ({
      p1: prev.p1 + (p1Won ? 1 : 0),
      p2: prev.p2 + (p1Won ? 0 : 1),
    }));

    const winnerPlayer = p1Won ? p1 || meAsPlayer : p2;
    const didIWin = (p1Won && mySide === 'P1') || (!p1Won && mySide === 'P2');

    const nextStreak = didIWin ? winStreak + 1 : 0;
    setWinStreak(nextStreak);
    const streakBonus = didIWin && nextStreak >= 2 ? nextStreak * 50 : 0;
    const totalPrize = didIWin ? currentMatchPrize + streakBonus : 35;

    playArcadeSfx(didIWin ? 'match' : 'lose', soundOnRef.current);
    spawnFloatingFx(didIWin ? '🏆🪙' : '💔🔥');

    if (user) {
      const updatedCoins = (user.coins || 0) + totalPrize;
      setStoredUser({ ...user, coins: updatedCoins });
      syncProfileToSupabase({ id: user.id, coins: updatedCoins })
        .then(() => refreshUser())
        .catch(() => {});
      saveWalletLedgerToSupabase(user.id, {
        id: `arc_${Date.now()}`,
        currency: 'COINS',
        amount: totalPrize,
        description: didIWin ? `${activeGameMeta.title} 🏆` : `${activeGameMeta.title} ishtirok`,
        created_at: new Date().toISOString(),
      }).catch(() => {});
    }

    appendLocalChat(winnerPlayer, `🏆 +${totalPrize} 🪙`, 'SYSTEM');

    setRematchCountdown(7);
    if (rematchTimerRef.current) window.clearInterval(rematchTimerRef.current);
    let secs = 7;
    rematchTimerRef.current = window.setInterval(() => {
      secs -= 1;
      setRematchCountdown(Math.max(0, secs));
      if (secs <= 0) {
        if (rematchTimerRef.current) window.clearInterval(rematchTimerRef.current);
        if (mySide === 'P1' || p2.isBot) {
          triggerRematchNow();
        }
      }
    }, 1000);
  };

  // Accept "+1 ❤️ Jon tiklab davom ettirish!" rescue!
  const handleAcceptRevive = () => {
    if (reviveTimerRef.current) window.clearInterval(reviveTimerRef.current);
    setUsedRevive(true);
    usedReviveRef.current = true;
    playArcadeSfx('revive', soundOn);
    spawnFloatingFx('❤️✨');

    if (mySide === 'P1') {
      setP1Hearts(1);
      p1HeartsRef.current = 1;
    } else {
      setP2Hearts(1);
      p2HeartsRef.current = 1;
    }

    const nextR = roundRef.current + 1;
    if (duelChRef.current && !p2.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:revive',
        payload: { side: mySide, nextRound: nextR },
      });
    }
    toast('❤️ +1 Jon tiklandi! O‘yin davom etadi!', 'success');
    advanceToRound(nextR);
  };

  const handleSkipRevive = () => {
    if (reviveTimerRef.current) window.clearInterval(reviveTimerRef.current);
    const p1Won = p1HeartsRef.current > 0;
    finalizeMatchEnd(p1Won);
  };

  const applyRoundResult = (res: RoundResolutionPayload) => {
    if (
      phaseRef.current === 'REVEAL' ||
      phaseRef.current === 'REVIVE_OFFER' ||
      phaseRef.current === 'MATCH_END'
    ) {
      return;
    }

    pendingResRef.current = res;
    setShownP1Move(res.p1Move);
    setShownP2Move(res.p2Move);
    setLastSuperShot(Boolean(res.superShot));
    if (res.p1Dice) setP1RolledDice(res.p1Dice);
    if (res.p2Dice) setP2RolledDice(res.p2Dice);
    if (res.p1Card) setP1TableCard(res.p1Card);
    if (res.p2Card) setP2TableCard(res.p2Card);

    setP1Hearts(res.p1Hearts);
    setP2Hearts(res.p2Hearts);
    p1HeartsRef.current = res.p1Hearts;
    p2HeartsRef.current = res.p2Hearts;
    setLastOutcome(res.winner);
    setPhase('REVEAL');

    const mode = activeGameIdRef.current;
    if (mode === 'penalty') {
      playArcadeSfx('kick', soundOnRef.current);
      const kickerSide: 'P1' | 'P2' = res.round % 2 === 1 ? 'P1' : 'P2';
      setPenaltyHistory((prev) => [...prev.slice(-9), { side: kickerSide, scored: res.winner !== 'DRAW' }]);
    }

    if (res.winner === 'DRAW') {
      setStatusBadge(mode === 'penalty' ? '🧤 SEYV!' : '✨ DURANG');
      spawnFloatingFx(mode === 'penalty' ? '🧤✨' : '✨');
      playArcadeSfx('draw', soundOnRef.current);
    } else {
      const iWon = (res.winner === 'P1' && mySide === 'P1') || (res.winner === 'P2' && mySide === 'P2');
      setHitSide(res.winner === 'P1' ? 'P2' : 'P1');
      triggerCabinetShake();
      window.setTimeout(() => setHitSide(null), 650);

      if (mode === 'penalty') {
        setStatusBadge(res.superShot ? '🔥 90° SUPER GOL!' : '⚽ GOOOL!');
      } else if (res.damage >= 2) {
        setStatusBadge('⚡ DUBL -2 ❤️');
      } else {
        setStatusBadge(iWon ? '💥 ZARBA -1 ❤️' : '💔 -1 ❤️');
      }

      spawnFloatingFx(iWon ? '💥🔥' : '💔');
      playArcadeSfx(iWon ? 'win' : 'lose', soundOnRef.current);

      if (p2.isBot && Math.random() < 0.4) {
        const line = BOT_FUN_REACTIONS[Math.floor(Math.random() * BOT_FUN_REACTIONS.length)];
        window.setTimeout(() => appendLocalChat(p2, line, 'CHAT'), 650);
      }
    }

    window.setTimeout(() => {
      if (res.p1Hearts <= 0 || res.p2Hearts <= 0) {
        const myHeartsNow = mySide === 'P1' ? res.p1Hearts : res.p2Hearts;
        // If I lost all hearts and haven't used my Second-Chance Revive yet -> offer +1 ❤️ Rescue!
        if (myHeartsNow <= 0 && !usedReviveRef.current) {
          setPhase('REVIVE_OFFER');
          setReviveCountdown(5);
          if (reviveTimerRef.current) window.clearInterval(reviveTimerRef.current);
          let rSecs = 5;
          reviveTimerRef.current = window.setInterval(() => {
            rSecs -= 1;
            setReviveCountdown(Math.max(0, rSecs));
            if (rSecs <= 0) {
              if (reviveTimerRef.current) window.clearInterval(reviveTimerRef.current);
              finalizeMatchEnd(res.p1Hearts > 0);
            }
          }, 1000);
          return;
        }
        finalizeMatchEnd(res.p1Hearts > 0);
      } else if (mySide === 'P1' || p2.isBot) {
        const nextR = res.round + 1;
        if (duelChRef.current && !p2.isBot) {
          duelChRef.current.send({
            type: 'broadcast',
            event: 'duel:next',
            payload: { round: nextR },
          });
        }
        advanceToRound(nextR);
      }
    }, 1750);
  };

  const triggerRematchNow = () => {
    if (rematchTimerRef.current) window.clearInterval(rematchTimerRef.current);
    const nextTrump = SUITS[Math.floor(Math.random() * 4)];
    if (duelChRef.current && !p2.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:start',
        payload: {
          p1: p1 || meAsPlayer,
          p2,
          gameId: activeGameIdRef.current,
          trump: nextTrump,
        },
      });
    } else {
      resetAndStartMatch(p1 || meAsPlayer, p2, mySide, activeGameIdRef.current, nextTrump);
    }
  };

  const advanceToRound = (nextR: number) => {
    const mode = activeGameIdRef.current;

    if (mode === 'cards' && usedCardIdxRef.current !== null) {
      const idx = usedCardIdxRef.current;
      setMyHandCards((prev) => {
        const copy = [...prev] as [PlayingCard, PlayingCard, PlayingCard];
        copy[idx] = drawRandomCard(prev);
        return copy.sort((a, b) => cardPower(a, trumpSuitRef.current) - cardPower(b, trumpSuitRef.current)) as [
          PlayingCard,
          PlayingCard,
          PlayingCard,
        ];
      });
    }

    setRound(nextR);
    roundRef.current = nextR;
    roundStartMsRef.current = Date.now();
    setMyPick(null);
    setPeerPick(null);
    setMySuperShot(false);
    setLastSuperShot(false);
    myPickRef.current = null;
    peerPickRef.current = null;
    setP1RolledDice(null);
    setP2RolledDice(null);
    p1DiceRef.current = null;
    p2DiceRef.current = null;
    setLockedDieIdx(0);
    setP1TableCard(null);
    setP2TableCard(null);
    p1CardRef.current = null;
    p2CardRef.current = null;
    setUsedCardIdx(null);
    usedCardIdxRef.current = null;
    setShownP1Move('LEFT');
    setShownP2Move('LEFT');
    setStatusBadge('');
    setTimeLeft(getTurnSecondsForMode(mode));
    if (mode === 'penalty') playArcadeSfx('whistle', soundOnRef.current);
    setPhase(getInitialPhaseForMode(mode));
  };

  // Live 2-Player Table + WebRTC Video Sync
  const connectLiveTable = (code: string, side: 'P1' | 'P2') => {
    if (duelChRef.current) {
      supabase.removeChannel(duelChRef.current);
      duelChRef.current = null;
    }
    const clean = code.trim().toUpperCase().replace('#', '');
    setTableCode(clean);
    setMySide(side);
    setPartnerModalOpen(false);
    if (side === 'P1') setWaitingForFriend(true);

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
              gameId: activeGameIdRef.current,
              trump: SUITS[Math.floor(Math.random() * 4)],
            },
          });
          if (localVideoRef.current) {
            window.setTimeout(() => initiateWebRtcOffer(localVideoRef.current), 600);
          }
        }
      })
      .on('broadcast', { event: 'duel:start' }, ({ payload }) => {
        if (!payload?.p1 || !payload?.p2) return;
        const gId = (payload.gameId as ArcadeGameId) || activeGameIdRef.current;
        setActiveGameId(gId);
        const resolvedSide: 'P1' | 'P2' = payload.p1.id === meAsPlayer.id ? 'P1' : 'P2';
        launchWithVsIntro(payload.p1, payload.p2, resolvedSide, gId, payload.trump);
      })
      .on('broadcast', { event: 'webrtc:offer' }, async ({ payload }) => {
        if (!payload?.sdp || payload.senderId === meAsPlayer.id) return;
        try {
          const pc = setupPeerConnection(localVideoRef.current);
          await pc.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await iceQueueRef.current.flush('peer', pc);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ch.send({
            type: 'broadcast',
            event: 'webrtc:answer',
            payload: { senderId: meAsPlayer.id, sdp: answer },
          });
        } catch {
          // ignore
        }
      })
      .on('broadcast', { event: 'webrtc:answer' }, async ({ payload }) => {
        if (!payload?.sdp || payload.senderId === meAsPlayer.id || !pcRef.current) return;
        try {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(payload.sdp));
          await iceQueueRef.current.flush('peer', pcRef.current);
        } catch {
          // ignore
        }
      })
      .on('broadcast', { event: 'webrtc:ice' }, async ({ payload }) => {
        if (!payload?.candidate || payload.senderId === meAsPlayer.id) return;
        await iceQueueRef.current.addOrQueue('peer', pcRef.current || undefined, payload.candidate);
      })
      .on('broadcast', { event: 'duel:seq_turn' }, ({ payload }) => {
        if (!payload || payload.round !== roundRef.current) return;
        if (payload.dice) {
          executeInitialDiceRoll(payload.side, payload.dice, payload.isTurn1);
        } else if (payload.card) {
          executeCardTurnAction(payload.side, payload.card, payload.isTurn1);
        }
      })
      .on('broadcast', { event: 'duel:dice_final' }, ({ payload }) => {
        if (!payload || payload.round !== roundRef.current) return;
        finalizeDiceTurn(payload.side, payload.dice, payload.isTurn1);
      })
      .on('broadcast', { event: 'duel:revive' }, ({ payload }) => {
        if (!payload || payload.side === mySide) return;
        if (reviveTimerRef.current) window.clearInterval(reviveTimerRef.current);
        if (payload.side === 'P1') {
          setP1Hearts(1);
          p1HeartsRef.current = 1;
        } else {
          setP2Hearts(1);
          p2HeartsRef.current = 1;
        }
        playArcadeSfx('revive', soundOnRef.current);
        advanceToRound(payload.nextRound);
      })
      .on('broadcast', { event: 'duel:prop' }, ({ payload }) => {
        if (!payload) return;
        triggerFlyingProp(payload.emoji, payload.toSide, payload.sfx, payload.impact);
      })
      .on('broadcast', { event: 'duel:bluff' }, ({ payload }) => {
        if (!payload) return;
        if (payload.side === 'P1') {
          setP1Bluff(payload.text);
          window.setTimeout(() => setP1Bluff(''), 1800);
        } else {
          setP2Bluff(payload.text);
          window.setTimeout(() => setP2Bluff(''), 1800);
        }
      })
      .on('broadcast', { event: 'duel:pick' }, ({ payload }) => {
        if (!payload || payload.senderId === meAsPlayer.id) return;
        if (payload.round !== roundRef.current) return;
        peerPickRef.current = payload.move;
        setPeerPick(payload.move);
      })
      .on('broadcast', { event: 'duel:resolve' }, ({ payload }) => {
        if (!payload) return;
        applyRoundResult(payload as RoundResolutionPayload);
      })
      .on('broadcast', { event: 'duel:next' }, ({ payload }) => {
        if (!payload?.round || payload.round <= roundRef.current) return;
        advanceToRound(payload.round);
      })
      .on('broadcast', { event: 'duel:chat' }, ({ payload }) => {
        if (!payload?.id || !payload?.sender || !payload?.text) return;
        appendLocalChat(payload.sender as DuelPlayer, String(payload.text), payload.type || 'CHAT', String(payload.id));
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (side === 'P1') {
            lobbyChRef.current?.send({
              type: 'broadcast',
              event: 'table:open',
              payload: {
                code: clean,
                gameId: activeGameIdRef.current,
                video: camOn,
                host: meAsPlayer,
              },
            });
            toast(`Stol #${clean} ochildi`, 'info');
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

  // Pull Seat 3 Challenger (King of the Hill) or Next Online Partner
  const swapAutoChallenger = () => {
    const openHuman = openTables.find((t) => t.host.id !== meAsPlayer.id);
    if (openHuman) {
      connectLiveTable(openHuman.code, 'P2');
      return;
    }
    if (seat3 && seat3.id !== p2.id) {
      const incoming = seat3;
      const pool = onlineCandidates.length > 0 ? onlineCandidates : CHALLENGERS;
      setSeat3(pool.find((x) => x.id !== incoming.id && x.id !== p2.id) || null);
      launchWithVsIntro(meAsPlayer, { ...incoming, isBot: true }, 'P1', undefined, undefined, true);
      return;
    }
    const pool = onlineCandidates.length > 0 ? onlineCandidates : CHALLENGERS;
    const nextOpp = pool.find((c) => c.id !== p2.id) || pool[0];
    launchWithVsIntro(meAsPlayer, { ...nextOpp, isBot: true }, 'P1', undefined, undefined, true);
  };

  const sendChatMessage = (rawText: string) => {
    const clean = rawText.trim();
    if (!clean) return;
    const msgId = makeClientUuid();
    appendLocalChat(meAsPlayer, clean, 'CHAT', msgId);

    const chatPayload = {
      id: msgId,
      sender: meAsPlayer,
      text: clean,
      type: 'CHAT' as const,
    };
    duelChRef.current?.send({
      type: 'broadcast',
      event: 'duel:chat',
      payload: chatPayload,
    });
    lobbyChRef.current?.send({
      type: 'broadcast',
      event: 'arena:chat',
      payload: chatPayload,
    });

    if (clean.includes('😂')) spawnFloatingFx('😂');
    else if (clean.includes('🔥')) spawnFloatingFx('🔥');
    else if (clean.includes('❤️')) spawnFloatingFx('❤️');
    else if (clean.includes('👏')) spawnFloatingFx('👏');

    if (p2.isBot && Math.random() < 0.55) {
      const botReplies = ['Zo‘r o‘yin! 🔥', 'Keling yana o‘ynaymiz 😄', 'Omad! ⚡', 'Haha kuchli! 😂', 'Tayyorman! ⚔️'];
      const reply = botReplies[Math.floor(Math.random() * botReplies.length)];
      const botPartner = p2;
      window.setTimeout(() => {
        appendLocalChat(botPartner, reply, 'CHAT');
      }, 900);
    }

    if (user) {
      sendRoomMessageToSupabase(GAME_CHAT_ROOM_ID, user, clean, 'CHAT', undefined, 1, msgId).catch(() => {});
    }
  };

  const toggleMicrophone = async () => {
    if (localVideoRef.current && localVideoRef.current.getAudioTracks().length > 0) {
      const nextState = !micOn;
      localVideoRef.current.getAudioTracks().forEach((t) => {
        t.enabled = nextState;
      });
      setMicOn(nextState);
      return;
    }
    if (micOn) {
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
      micStreamRef.current = null;
      setMicOn(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      micStreamRef.current = stream;
      setMicOn(true);
      toast('🎙️ Yoqildi', 'success');
    } catch {
      toast('Mikrofon ruxsati kerak', 'error');
    }
  };

  const handleOpenLuckyChest = () => {
    if (!user || chestCooldown > 0) return;
    const bonus = [100, 150, 250, 500][Math.floor(Math.random() * 4)];
    playArcadeSfx('chest', soundOn);
    spawnFloatingFx(`+${bonus}🪙`);
    setChestCooldown(45);
    const nextCoins = (user.coins || 0) + bonus;
    setStoredUser({ ...user, coins: nextCoins });
    syncProfileToSupabase({ id: user.id, coins: nextCoins })
      .then(() => refreshUser())
      .catch(() => {});
    appendLocalChat(meAsPlayer, `🧰 +${bonus} 🪙`, 'GIFT');
  };

  const handleRecruitInvite = async () => {
    if (!user) return;
    const code = String(Math.floor(1000 + Math.random() * 9000));
    connectLiveTable(code, 'P1');
    const inviteMsg = `🎮 ${activeGameMeta.title}${camOn ? ' (📹 Video)' : ''} • #${code}`;
    await sendRoomMessageToSupabase(GAME_CHAT_ROOM_ID, user, inviteMsg, 'SYSTEM').catch(() => {});
    navigator.clipboard
      ?.writeText(
        `${window.location.origin}/games/play/${activeGameId}?join=${code}${camOn ? '&video=1' : ''}`
      )
      .catch(() => {});
    toast(`#${code} nusxalandi`, 'success');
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

  const p1IsKicker = round % 2 === 1;
  const amIKicker = (mySide === 'P1' && p1IsKicker) || (mySide === 'P2' && !p1IsKicker);
  const penaltyShotDir = p1IsKicker ? shownP1Move : shownP2Move;
  const penaltyDiveDir = p1IsKicker ? shownP2Move : shownP1Move;
  const penaltyIsGoal = lastOutcome !== 'DRAW';

  const isMySequentialTurn =
    (phase === 'TURN_1' || phase === 'TURN_2') && activeTurnSide === mySide;
  const isMyDiceDecide =
    (phase === 'DECIDE_1' || phase === 'DECIDE_2') && activeTurnSide === mySide;
  const opponentFirstName = (mySide === 'P1' ? p2.name : leftP.name).split(' ')[0];

  const getLiveTurnBanner = (): { text: string; tone: 'mine' | 'opp' | 'action' } => {
    if (phase === 'REVEAL' || phase === 'REVIVE_OFFER' || phase === 'MATCH_END') {
      return { text: statusBadge || '⚔️', tone: 'action' };
    }
    if (activeGameId === 'dice') {
      if (isMyDiceDecide) {
        return { text: '🔒 Toshni qulflab qayta tashlang yoki tasdiqlang!', tone: 'mine' };
      }
      if (phase === 'ANIM_1' || phase === 'ANIM_2') {
        return { text: '🎲 Zar aylanmoqda...', tone: 'action' };
      }
      if (isMySequentialTurn) {
        const oppDice = mySide === 'P1' ? p2RolledDice : p1RolledDice;
        const targetStr = oppDice ? ` (${oppDice[0] + oppDice[1]} dan oshiring)` : '';
        return { text: `🎲 SIZNING NAVBATINGIZ${targetStr}`, tone: 'mine' };
      }
      return { text: `⏳ ${opponentFirstName} navbati...`, tone: 'opp' };
    }
    if (activeGameId === 'cards') {
      if (isMySequentialTurn) {
        const oppCard = mySide === 'P1' ? p2TableCard : p1TableCard;
        const targetStr = oppCard ? ` (${oppCard.label} ni uring)` : '';
        return { text: `🃏 SIZNING NAVBATINGIZ${targetStr}`, tone: 'mine' };
      }
      return { text: `⏳ ${opponentFirstName} karta tanlamoqda...`, tone: 'opp' };
    }
    if (activeGameId === 'penalty') {
      if (myPick) return { text: '✓ Tanlandi • Zarba!', tone: 'action' };
      return amIKicker
        ? { text: '⚽ SIZ TEPASIZ • Sariq markazda bosing!', tone: 'mine' }
        : { text: '🧤 SIZ DARVOZABON • Sakrash burchagi!', tone: 'opp' };
    }
    if (myPick) return { text: `✓ Tayyor • ${opponentFirstName} kutilmoqda...`, tone: 'action' };
    return { text: '✊✌️🖐️ Yurish tanlang!', tone: 'mine' };
  };

  const turnBanner = getLiveTurnBanner();
  const trumpMeta = suitSymbol(trumpSuit);

  // =========================================================================
  // STAGE 0: 1v1 LIVE VIDEO CHAT PRE-GAME LOUNGE ('VIDEO_CALL')
  // =========================================================================
  if (stage === 'VIDEO_CALL') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col justify-between p-3.5 relative overflow-hidden select-none">
        {/* Top Bar */}
        <div className="relative z-20 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={exitToOrigin}
            className="w-9 h-9 rounded-full bg-white/12 border border-white/20 flex items-center justify-center cursor-pointer active:scale-90 transition"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-xs font-black text-emerald-300 flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            <span>Video Suhbat • #{tableCode}</span>
          </div>

          <button
            type="button"
            onClick={handleRecruitInvite}
            className="px-3 py-1.5 rounded-full bg-white/12 border border-white/20 text-[11px] font-black flex items-center gap-1 cursor-pointer active:scale-95"
          >
            <Copy className="w-3.5 h-3.5 text-amber-300" /> Ulashish
          </button>
        </div>

        {/* Split Dual HD Video Screens (YOU + PARTNER) */}
        <div className="relative z-10 grid grid-cols-2 gap-2.5 my-2 flex-1 max-h-[38vh]">
          <StreamVideoBox
            stream={localVideoStream}
            muted
            mirrored
            fallbackAvatar={meAsPlayer.avatar}
            label={`Siz (${meAsPlayer.name.split(' ')[0]})`}
            className="rounded-[24px] border-2 border-rose-400/70 shadow-xl h-full min-h-[168px]"
          />

          <div className="relative h-full min-h-[168px]">
            <StreamVideoBox
              stream={remoteVideoStream}
              fallbackAvatar={p2.avatar}
              label={p2.name.split(' ')[0]}
              className="rounded-[24px] border-2 border-sky-400/70 shadow-xl h-full"
            />
            <button
              type="button"
              onClick={() => {
                const nextP = partnerPool.find((x) => x.id !== p2.id) || CHALLENGERS[0];
                setP2({ ...nextP, isBot: true });
              }}
              className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-md border border-white/25 text-[10px] font-black text-white flex items-center gap-1 cursor-pointer active:scale-90"
            >
              <RefreshCw className="w-3 h-3 text-amber-300" /> Boshqa
            </button>
          </div>
        </div>

        {/* LIVE CAMERA CHAT FEED + QUICK PHRASES + NON-STOP INPUT */}
        <div className="relative z-30 mb-2 rounded-[24px] bg-black/45 backdrop-blur-xl border border-white/15 p-2.5 space-y-2">
          <div className="max-h-24 overflow-y-auto no-scrollbar space-y-1.5 pr-1">
            {messages.length === 0 ? (
              <div className="text-[11px] font-bold text-white/60 px-1">
                📹 Kamerada suhbat ochiq — bemalol yozing!
              </div>
            ) : (
              messages.slice(-10).map((m) => (
                <div key={m.id} className="flex items-start gap-2">
                  <img
                    src={m.avatar || '/assets/avatar-madina.jpg'}
                    alt=""
                    className="w-6 h-6 rounded-full object-cover object-top border border-white/35 shrink-0 mt-0.5"
                  />
                  <div className="min-w-0 text-xs leading-snug">
                    <span className="font-black text-amber-300 mr-1.5">{m.name.split(' ')[0]}:</span>
                    <span className="font-semibold text-white break-words">{m.text}</span>
                  </div>
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {QUICK_PHRASES.map((ph) => (
              <button
                key={ph}
                type="button"
                onClick={() => sendChatMessage(ph)}
                className="px-2.5 py-0.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[10px] font-bold text-white/90 shrink-0 active:scale-95 transition cursor-pointer"
              >
                {ph}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatInput.trim()) return;
              sendChatMessage(chatInput);
              setChatInput('');
            }}
            className="flex items-center gap-1.5 bg-white/10 border border-white/20 rounded-full pl-3 pr-1.5 py-1"
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Kamerada xabar yozing..."
              className="flex-1 bg-transparent text-xs text-white placeholder:text-white/50 focus:outline-none min-w-0 select-text"
            />
            <button
              type="submit"
              className="w-7 h-7 rounded-full bg-gradient-to-r from-rose-500 to-amber-500 text-white flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
              aria-label="Yuborish"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>

        {/* Camera / Mic Controls + Quick Partner Strip + Transition to Game! */}
        <div className="relative z-20 rounded-[28px] bg-white/8 backdrop-blur-2xl border border-white/15 p-3.5 space-y-3">
          {/* Online Partner Switcher Strip */}
          <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
            {partnerPool.slice(0, 7).map((cand) => {
              const selected = p2.id === cand.id;
              return (
                <button
                  key={cand.id}
                  type="button"
                  onClick={() => setP2({ ...cand, isBot: true })}
                  className="flex flex-col items-center gap-0.5 shrink-0 cursor-pointer active:scale-90 transition"
                >
                  <img
                    src={cand.avatar}
                    alt={cand.name}
                    className={`w-11 h-11 rounded-full object-cover object-top border-2 ${
                      selected ? 'border-emerald-400 scale-105' : 'border-white/30 opacity-75'
                    }`}
                  />
                  <span className="text-[9.5px] font-bold truncate max-w-[52px]">
                    {cand.name.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* 4 Visual Game Cards to Launch Directly from Video Call! */}
          <div className="grid grid-cols-4 gap-2">
            {ARCADE_GAMES_CATALOG.map((g) => {
              const active = activeGameId === g.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setActiveGameId(g.id);
                    activeGameIdRef.current = g.id;
                  }}
                  className={`relative h-15 rounded-2xl overflow-hidden border-2 transition cursor-pointer ${
                    active ? 'border-amber-300 scale-105 shadow-lg' : 'border-white/15 opacity-70'
                  }`}
                >
                  <img src={g.coverImg} alt={g.title} className="w-full h-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 bg-black/75 text-[9px] font-black py-0.5 truncate px-1">
                    {g.title.split(' ')[0]}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Action Row: Cam, Mic, and START GAME WITH VIDEO! */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleCamera}
              className={`w-11 h-11 rounded-2xl flex items-center justify-center border cursor-pointer transition ${
                camOn
                  ? 'bg-violet-600 border-violet-300 text-white'
                  : 'bg-white/10 border-white/20 text-white/70'
              }`}
            >
              {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={toggleMicrophone}
              className={`w-11 h-11 rounded-2xl flex items-center justify-center border cursor-pointer transition ${
                micOn
                  ? 'bg-emerald-500 border-emerald-300 text-white'
                  : 'bg-white/10 border-white/20 text-white/70'
              }`}
            >
              {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
            </button>

            <button
              type="button"
              onClick={() =>
                launchWithVsIntro(meAsPlayer, p2, mySide, activeGameId, undefined, true)
              }
              className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-amber-300 via-orange-400 to-rose-500 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_8px_24px_rgba(245,158,11,0.45)] active:scale-[0.98] transition cursor-pointer"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>O‘yinga O‘tish ▶</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 1: MATCHMAKING LOBBY (WITH VIDEO CHAT OPTION!)
  // =========================================================================
  if (stage === 'LOBBY') {
    return (
      <div className="min-h-screen bg-[#120d24] text-white flex flex-col justify-between p-4 relative overflow-hidden select-none">
        <img
          src={activeGameMeta.coverImg}
          alt=""
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-28 scale-110 blur-xl"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-[#120d24]/70 via-[#1a1133]/85 to-[#0d091a]" />

        <div className="relative z-10 space-y-3.5">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={exitToOrigin}
              className="w-9 h-9 rounded-full bg-white/12 border border-white/20 flex items-center justify-center active:scale-90 transition cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-1.5 bg-black/40 backdrop-blur-xl p-1 rounded-full border border-white/15">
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
                    className={`relative w-9 h-9 rounded-full overflow-hidden border-2 transition cursor-pointer ${
                      active
                        ? 'border-amber-300 scale-105 shadow-md'
                        : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                    title={g.title}
                  >
                    <img src={g.coverImg} alt={g.title} className="w-full h-full object-cover" />
                  </button>
                );
              })}
            </div>

            <div className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-[11px] font-black text-emerald-300 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              {onlineCount}
            </div>
          </div>

          <div className="relative rounded-[30px] overflow-hidden border border-white/20 bg-white/8 backdrop-blur-2xl shadow-2xl">
            <div className="relative h-26 w-full overflow-hidden">
              <img src={activeGameMeta.coverImg} alt="" className="w-full h-full object-cover" />
              {activeGameId === 'cards' && <RoyalCardsCoverArt />}
              <div className="absolute inset-0 bg-gradient-to-t from-[#191230] via-[#191230]/35 to-transparent" />
              <div className="absolute top-3 right-3 px-2.5 py-0.5 rounded-full bg-black/60 backdrop-blur-md border border-amber-300/50 text-xs font-black text-amber-300">
                🪙 +{currentMatchPrize.toLocaleString()}
              </div>
              <div className="absolute bottom-2 left-4 text-base font-black tracking-tight drop-shadow">
                {activeGameMeta.title}
              </div>
            </div>

            <div className="p-4 space-y-3 bg-[#191230]/90">
              <div className="grid grid-cols-3 gap-1.5">
                {STAKE_TIERS.map((tier) => {
                  const active = stakeMult === tier.mult;
                  return (
                    <button
                      key={tier.mult}
                      type="button"
                      onClick={() => setStakeMult(tier.mult)}
                      className={`py-1.5 px-2 rounded-xl border text-[11px] font-black flex items-center justify-center gap-1 transition cursor-pointer ${
                        active
                          ? 'bg-amber-400/25 border-amber-300 text-amber-200 shadow-xs'
                          : 'bg-white/6 border-white/12 text-white/65 hover:text-white'
                      }`}
                    >
                      <span>{tier.icon}</span>
                      <span>{tier.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-around py-1">
                <div className="flex flex-col items-center gap-1.5 w-24">
                  <div className="relative p-0.5 rounded-full bg-gradient-to-tr from-rose-500 to-amber-400 shadow-[0_0_20px_rgba(244,63,94,0.45)]">
                    <img
                      src={meAsPlayer.avatar}
                      alt=""
                      className="w-15 h-15 rounded-full object-cover object-top border-2 border-[#191230]"
                    />
                  </div>
                  <span className="text-xs font-black truncate max-w-full">
                    {meAsPlayer.name.split(' ')[0]}
                  </span>
                </div>

                <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-300 via-orange-500 to-rose-600 text-slate-950 font-black text-sm flex items-center justify-center shadow-lg rotate-6">
                  VS
                </div>

                <div className="flex flex-col items-center gap-1.5 w-24">
                  {radarSearching ? (
                    <>
                      <img
                        src={radarPreviewPlayer.avatar}
                        alt=""
                        className="w-15 h-15 rounded-full object-cover object-top border-[3px] border-amber-300 animate-pulse shadow-[0_0_24px_rgba(251,191,36,0.65)]"
                      />
                      <span className="text-xs font-black text-amber-300 truncate max-w-full">
                        {radarPreviewPlayer.name.split(' ')[0]}
                      </span>
                    </>
                  ) : waitingForFriend ? (
                    <>
                      <div className="w-15 h-15 rounded-full bg-emerald-500/20 border-2 border-dashed border-emerald-300 flex items-center justify-center animate-pulse">
                        <span className="text-xs font-black text-emerald-200">#{tableCode}</span>
                      </div>
                      <span className="text-[11px] font-bold text-emerald-300">Kutish...</span>
                    </>
                  ) : (
                    <>
                      <div className="w-15 h-15 rounded-full bg-white/8 border-2 border-dashed border-sky-300/60 flex items-center justify-center">
                        <UserPlus className="w-6 h-6 text-sky-300" />
                      </div>
                      <span className="text-xs font-bold text-white/60">Sherik</span>
                    </>
                  )}
                </div>
              </div>

              {/* Dual Primary Buttons: Auto-Duel vs Video Chat + Game */}
              {waitingForFriend ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard
                        ?.writeText(`${window.location.origin}/games/play/${activeGameId}?join=${tableCode}`)
                        .catch(() => {});
                      toast(`#${tableCode} nusxalandi`, 'success');
                    }}
                    className="flex-1 py-3 rounded-2xl bg-white/12 border border-white/20 text-xs font-black flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Copy className="w-4 h-4 text-emerald-300" /> #{tableCode}
                  </button>
                  <button
                    type="button"
                    onClick={() => launchWithVsIntro(meAsPlayer, { ...partnerPool[0], isBot: true }, 'P1')}
                    className="flex-1 py-3 rounded-2xl bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current" /> Boshlash
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={radarSearching}
                    onClick={startRadarAutoMatch}
                    className="py-3 rounded-2xl bg-gradient-to-r from-[#ff3366] via-[#f43f5e] to-[#fb923c] text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_8px_20px_rgba(244,63,94,0.45)] active:scale-[0.98] transition cursor-pointer"
                  >
                    <Zap className="w-4 h-4 fill-current" />
                    <span>{radarSearching ? 'Qidiruv...' : 'Avto Sherik'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openVideoCallWithPartner({ ...partnerPool[0], isBot: true })}
                    className="py-3 rounded-2xl bg-gradient-to-r from-violet-500 to-indigo-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_8px_20px_rgba(124,58,237,0.4)] active:scale-[0.98] transition cursor-pointer"
                  >
                    <Video className="w-4 h-4" />
                    <span>Video + O‘yin</span>
                  </button>
                </div>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => connectLiveTable(String(Math.floor(1000 + Math.random() * 9000)), 'P1')}
                  className="px-3.5 py-2.5 rounded-2xl bg-indigo-500/30 border border-indigo-300/40 text-indigo-100 text-xs font-black flex items-center gap-1.5 shrink-0 active:scale-95 transition cursor-pointer"
                >
                  <Users className="w-4 h-4" /> Stol
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (joinCodeInput.trim().length >= 3) connectLiveTable(joinCodeInput, 'P2');
                  }}
                  className="flex-1 flex items-center gap-1.5"
                >
                  <div className="flex-1 flex items-center gap-1.5 bg-black/35 border border-white/20 rounded-2xl px-3 py-2">
                    <KeyRound className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                    <input
                      value={joinCodeInput}
                      onChange={(e) => setJoinCodeInput(e.target.value)}
                      placeholder="#KOD"
                      maxLength={8}
                      className="w-full bg-transparent text-xs font-black text-white placeholder:text-white/40 focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    className="w-9 h-9 rounded-2xl bg-emerald-500 text-slate-950 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
                  >
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Online People Grid: Tap Left/Center to Play, or Video Badge to Video-Call! */}
          <div className="rounded-[28px] bg-white/7 backdrop-blur-xl border border-white/15 p-3.5">
            <div className="grid grid-cols-4 gap-2.5">
              {partnerPool.slice(0, 8).map((cand) => (
                <div key={cand.id} className="flex flex-col items-center gap-1">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() =>
                        launchWithVsIntro(meAsPlayer, { ...cand, isBot: true }, 'P1', undefined, undefined, true)
                      }
                      className="block active:scale-90 transition cursor-pointer"
                    >
                      <img
                        src={cand.avatar}
                        alt={cand.name}
                        className="w-13 h-13 rounded-full object-cover object-top border-2 border-white/50 shadow"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => openVideoCallWithPartner({ ...cand, isBot: true })}
                      className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-violet-600 border-2 border-[#191230] flex items-center justify-center cursor-pointer active:scale-90"
                      title="Video suhbat bilan boshlash"
                    >
                      <Video className="w-2.5 h-2.5 text-white" />
                    </button>
                  </div>
                  <span className="text-[10.5px] font-bold text-white/90 truncate w-full text-center">
                    {cand.name.split(' ')[0]}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* LIVE LOBBY CHAT BOX */}
          <div className="rounded-[24px] bg-black/40 backdrop-blur-xl border border-white/15 p-3 space-y-2">
            <div className="max-h-20 overflow-y-auto no-scrollbar space-y-1 pr-1">
              {messages.length === 0 ? (
                <div className="text-[11px] font-bold text-white/55">
                  💬 Arena chati — o‘yinchilar bilan yozishing!
                </div>
              ) : (
                messages.slice(-6).map((m) => (
                  <div key={m.id} className="text-xs leading-snug">
                    <span className="font-black text-amber-300 mr-1.5">{m.name.split(' ')[0]}:</span>
                    <span className="font-semibold text-white/95 break-words">{m.text}</span>
                  </div>
                ))
              )}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatInput.trim()) return;
                sendChatMessage(chatInput);
                setChatInput('');
              }}
              className="flex items-center gap-1.5 bg-white/10 border border-white/20 rounded-full pl-3 pr-1.5 py-1"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Arena chatga yozing..."
                className="flex-1 bg-transparent text-xs text-white placeholder:text-white/50 focus:outline-none min-w-0 select-text"
              />
              <button
                type="submit"
                className="w-7 h-7 rounded-full bg-gradient-to-r from-amber-400 to-rose-500 text-slate-950 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
                aria-label="Yuborish"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>

        <div />
      </div>
    );
  }

  // =========================================================================
  // STAGE 2: DRAMATIC "VS" CLASH INTRO
  // =========================================================================
  if (stage === 'VS_INTRO') {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-6 relative overflow-hidden select-none">
        <img
          src={activeGameMeta.coverImg}
          alt=""
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35 blur-md scale-105"
        />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/55 to-slate-950/85" />
        <div className="animate-vs-slam flex flex-col items-center space-y-5 z-10">
          <span className="px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black shadow-lg">
            🪙 +{currentMatchPrize.toLocaleString()}
          </span>
          <div className="flex items-center gap-5">
            <div className="flex flex-col items-center gap-2">
              <img
                src={leftP.avatar}
                alt={leftP.name}
                className="w-22 h-22 rounded-full object-cover object-top border-4 border-rose-500 shadow-[0_0_32px_rgba(244,63,94,0.8)]"
              />
              <span className="text-sm font-black">{leftP.name.split(' ')[0]}</span>
            </div>

            <div className="w-14 h-14 rounded-3xl bg-gradient-to-br from-amber-300 via-orange-500 to-rose-600 text-slate-950 text-xl font-black flex items-center justify-center shadow-2xl rotate-12">
              VS
            </div>

            <div className="flex flex-col items-center gap-2">
              <img
                src={p2.avatar}
                alt={p2.name}
                className="w-22 h-22 rounded-full object-cover object-top border-4 border-sky-400 shadow-[0_0_32px_rgba(56,189,248,0.8)]"
              />
              <span className="text-sm font-black">{p2.name.split(' ')[0]}</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // STAGE 3: FULL-SCREEN 1:1 IMMERSIVE 3D ARCADE GAME ROOM
  // =========================================================================
  const consoleTiles: Array<{ slot: SlotMove; cls: string }> = [
    { slot: 'LEFT', cls: 'from-[#e879f9] to-[#c026d3] border-[#86198f] shadow-[0_5px_0_#701a75]' },
    { slot: 'CENTER', cls: 'from-[#a3e635] to-[#65a30d] border-[#3f6212] shadow-[0_5px_0_#365314]' },
    { slot: 'RIGHT', cls: 'from-[#38bdf8] to-[#0284c7] border-[#075985] shadow-[0_5px_0_#0c4a6e]' },
  ];

  const isP1Highlighted =
    activeTurnSide === 'P1' || (activeGameId === 'penalty' && p1IsKicker && phase === 'CHOOSING');
  const isP2Highlighted =
    activeTurnSide === 'P2' || (activeGameId === 'penalty' && !p1IsKicker && phase === 'CHOOSING');

  const leadTableCardForMe =
    activeGameId === 'cards' && phase === 'TURN_2' && activeTurnSide === mySide
      ? mySide === 'P1'
        ? p2TableCard
        : p1TableCard
      : null;

  const matchWinnerPlayer = p1Hearts > 0 ? leftP : p2;
  const didIWinMatch = (p1Hearts > 0 && mySide === 'P1') || (p2Hearts > 0 && mySide === 'P2');

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#1c162e] text-white relative overflow-hidden select-none">
      <GiftOverlay gift={activeGiftAnim} />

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

      {/* 1. TOP HEADER */}
      <header className="relative z-30 px-2.5 pt-2.5 pb-1.5 bg-gradient-to-b from-[#3d2c44]/95 to-[#4f344d]/85 backdrop-blur-md flex items-center justify-between gap-2 border-b border-white/10">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={exitToOrigin}
            className="p-1.5 rounded-full hover:bg-white/10 text-white active:scale-90 transition cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          {originLabel && (
            <button
              type="button"
              onClick={exitToOrigin}
              className="px-2 py-0.5 rounded-lg bg-emerald-500/25 border border-emerald-300/50 text-[10px] font-black text-emerald-200 shrink-0 cursor-pointer active:scale-95"
              title="Suhbatga qaytish"
            >
              ↩ {originLabel}
            </button>
          )}

          {/* Series Head-to-Head Score Pill (e.g. 🏆 2 : 1) */}
          <span className="px-2 py-0.5 rounded-lg bg-black/45 border border-amber-300/40 text-[10px] font-black text-amber-300 shrink-0">
            🏆 {sessionWins.p1} : {sessionWins.p2}
          </span>

          <div className="min-w-0">
            <div className="text-xs font-black text-white truncate leading-tight flex items-center gap-1.5">
              <span>{activeGameMeta.title}</span>
              {winStreak >= 2 && (
                <span className="px-1.5 py-0.2 rounded-full bg-orange-500 text-[9px] font-black text-white">
                  🔥×{winStreak}
                </span>
              )}
            </div>
            <div className="text-[9.5px] font-bold text-white/70 truncate">
              #{tableCode} • 🪙 +{currentMatchPrize.toLocaleString()}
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

      {menuOpen && (
        <div className="absolute top-12 right-3 z-50 w-48 rounded-2xl bg-slate-900/95 border border-white/20 shadow-2xl p-1.5 space-y-1">
          <button
            onClick={() => {
              openVideoCallWithPartner(p2);
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Video className="w-3.5 h-3.5 text-violet-300" /> Video Suhbatga o‘tish
          </button>
          <button
            onClick={() => {
              setStage('LOBBY');
              setPhase('IDLE');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Users className="w-3.5 h-3.5 text-emerald-300" /> Sherik va Stavka
          </button>
          <button
            onClick={() => {
              navigate('/games');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Gamepad2 className="w-3.5 h-3.5 text-rose-300" /> Boshqa o‘yinlar
          </button>
          <button
            onClick={() => {
              setHelpOpen(true);
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-amber-300" /> Qoidalar
          </button>
        </div>
      )}

      {/* 2. UPPER HALF: 3D CORAL-RED ARCADE CABINET */}
      <section
        className={`relative z-20 w-full bg-gradient-to-b from-[#d1604a] via-[#b44935] to-[#6e2216] border-b-4 border-[#3a0f08] shadow-[0_14px_32px_rgba(0,0,0,0.65)] ${
          cabinetShake ? 'animate-cabinet-shake' : ''
        }`}
      >
        <div className="px-2.5 pt-1.5">
          <div className="relative rounded-[18px] overflow-hidden border-x-[6px] border-t-[4px] border-b-[6px] border-[#52180e] bg-[#1a1336] shadow-[inset_0_10px_28px_rgba(0,0,0,0.85)]">
            <img
              src={activeGameMeta.coverImg}
              alt=""
              className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-24 mix-blend-luminosity"
            />
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  activeGameId === 'penalty'
                    ? 'radial-gradient(ellipse at 50% 0%, rgba(56,189,248,0.28) 0%, rgba(15,23,42,0.75) 60%, rgba(6,78,59,0.92) 100%)'
                    : activeGameId === 'dice'
                    ? 'radial-gradient(ellipse at 50% 0%, rgba(251,191,36,0.22) 0%, rgba(6,78,59,0.72) 55%, rgba(4,47,46,0.95) 100%)'
                    : 'radial-gradient(ellipse at 50% 0%, rgba(196,181,253,0.4) 0%, rgba(67,44,122,0.55) 52%, rgba(22,12,52,0.92) 100%)',
              }}
            />

            {/* TOP VS SCOREBOARD */}
            <div className="relative z-20 px-2 pt-2 flex items-center gap-1.5">
              {flyingProps.map((fp) => (
                <div
                  key={fp.id}
                  className={`pointer-events-none absolute top-3 z-50 text-2xl ${
                    fp.toSide === 'P2' ? 'left-8 animate-prop-to-p2' : 'right-16 animate-prop-to-p1'
                  }`}
                >
                  {fp.emoji}
                </div>
              ))}

              <div className="flex-1 relative flex items-center rounded-2xl border-2 border-white/90 overflow-visible shadow-[0_6px_16px_rgba(0,0,0,0.5)]">
                {/* Left Red Side (P1) */}
                <div
                  className={`flex-1 flex items-center gap-1.5 pl-1.5 pr-4 py-1 rounded-l-[14px] bg-gradient-to-r from-[#eb4034] to-[#d62c2c] transition ${
                    hitSide === 'P1' ? 'brightness-150 scale-[0.96]' : ''
                  }`}
                >
                  <div className="relative shrink-0">
                    <img
                      src={leftP.avatar || '/assets/avatar-abrorbek.jpg'}
                      alt=""
                      className={`w-9 h-9 rounded-full object-cover object-top border-2 border-white shadow ${
                        isP1Highlighted ? 'animate-turn-halo' : ''
                      }`}
                    />
                    {p1SplatEmoji && (
                      <span className="absolute -inset-1 z-30 flex items-center justify-center text-xl animate-bounce">
                        {p1SplatEmoji}
                      </span>
                    )}
                    {activeGameId === 'penalty' && (
                      <span className="absolute -bottom-1 -right-1 w-4.5 h-4.5 rounded-full bg-slate-950 border border-amber-300 flex items-center justify-center text-[9.5px]">
                        {p1IsKicker ? '⚽' : '🧤'}
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-0.5 text-[11px] leading-none">
                      {[0, 1, 2].map((i) => (
                        <span key={i} className={i < p1Hearts ? 'drop-shadow' : 'opacity-35 grayscale'}>
                          {i < p1Hearts ? '❤️' : '🤍'}
                        </span>
                      ))}
                    </div>
                    <div className="text-[10px] font-black text-white truncate mt-0.5">
                      {leftP.name.split(' ')[0]}
                    </div>
                  </div>
                </div>

                {/* Sword Crest */}
                <div className="absolute left-1/2 -translate-x-1/2 -top-2 z-30 pointer-events-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.65)]">
                  <svg viewBox="0 0 36 48" className="w-8 h-10">
                    <polygon points="14,6 22,6 24,30 18,38 12,30" fill="#bae6fd" stroke="#0284c7" strokeWidth="2" />
                    <line x1="18" y1="8" x2="18" y2="33" stroke="#ffffff" strokeWidth="1.8" />
                    <rect x="7" y="28" width="22" height="5" rx="2.5" fill="#fbbf24" stroke="#92400e" strokeWidth="1.6" />
                    <rect x="15" y="33" width="6" height="9" rx="2" fill="#d97706" stroke="#78350f" strokeWidth="1.5" />
                    <circle cx="18" cy="43" r="3.5" fill="#fde047" stroke="#92400e" strokeWidth="1.5" />
                  </svg>
                </div>

                {/* Right Blue Side (P2) */}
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
                    <div className="text-[10px] font-black text-white truncate mt-0.5">
                      {p2.name.split(' ')[0]}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPartnerModalOpen(true)}
                    className="relative shrink-0 cursor-pointer"
                  >
                    <img
                      src={p2.avatar || '/assets/avatar-jasur.jpg'}
                      alt=""
                      className={`w-9 h-9 rounded-full object-cover object-top border-2 border-white shadow ${
                        isP2Highlighted ? 'animate-turn-halo' : ''
                      }`}
                    />
                    {p2SplatEmoji && (
                      <span className="absolute -inset-1 z-30 flex items-center justify-center text-xl animate-bounce">
                        {p2SplatEmoji}
                      </span>
                    )}
                    {activeGameId === 'penalty' && (
                      <span className="absolute -bottom-1 -left-1 w-4.5 h-4.5 rounded-full bg-slate-950 border border-amber-300 flex items-center justify-center text-[9.5px]">
                        {!p1IsKicker ? '⚽' : '🧤'}
                      </span>
                    )}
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

            {/* LIVE TURN BANNER */}
            <div className="relative z-20 px-2.5 pt-1.5 flex items-center justify-between gap-2">
              <div
                className={`flex-1 py-1 px-3 rounded-full border text-[10.5px] font-black flex items-center justify-between shadow-md transition ${
                  turnBanner.tone === 'mine'
                    ? 'bg-gradient-to-r from-emerald-500/35 to-amber-500/35 border-amber-300 text-amber-100'
                    : turnBanner.tone === 'opp'
                    ? 'bg-sky-500/25 border-sky-300/60 text-sky-100'
                    : 'bg-slate-950/75 border-amber-300/70 text-amber-200'
                }`}
              >
                <span className="truncate">{turnBanner.text}</span>
                <span
                  className={`ml-2 px-1.5 py-0.2 rounded-full text-[10px] font-black shrink-0 ${
                    timeLeft <= 2 &&
                    (phase === 'CHOOSING' ||
                      phase === 'TURN_1' ||
                      phase === 'TURN_2' ||
                      phase === 'DECIDE_1' ||
                      phase === 'DECIDE_2')
                      ? 'bg-rose-500 text-white animate-pulse'
                      : 'bg-black/45 text-amber-300'
                  }`}
                >
                  {phase !== 'REVEAL' &&
                  phase !== 'REVIVE_OFFER' &&
                  phase !== 'MATCH_END' &&
                  phase !== 'ANIM_1' &&
                  phase !== 'ANIM_2'
                    ? `${timeLeft}s`
                    : '⚔️'}
                </span>
              </div>

              {activeGameId === 'penalty' && penaltyHistory.length > 0 && (
                <div className="px-2 py-1 rounded-full bg-black/55 border border-white/20 flex items-center gap-1 shrink-0">
                  {penaltyHistory.slice(-5).map((k, idx) => (
                    <span
                      key={idx}
                      className={`w-2.5 h-2.5 rounded-full ${
                        k.scored ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]' : 'bg-rose-500'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>

            {/* 3D ARENA STAGE + SECOND-CHANCE REVIVE + WIN/LOSS PODIUM */}
            <div className="relative z-10 pt-1 pb-1.5 px-2.5 flex flex-col items-center">
              {/* SECOND-CHANCE RESCUE OVERLAY ("Yutqazganda davom ettirish!") */}
              {phase === 'REVIVE_OFFER' && (
                <div className="absolute inset-x-2.5 inset-y-1 z-40 rounded-2xl bg-gradient-to-br from-rose-950/95 via-slate-950/95 to-indigo-950/95 backdrop-blur-md border-2 border-rose-400/80 p-3 flex items-center justify-between gap-2.5 animate-vs-slam shadow-2xl">
                  <div className="space-y-0.5 min-w-0">
                    <div className="text-xs font-black text-rose-300 flex items-center gap-1">
                      <HeartHandshake className="w-4 h-4 text-rose-400" />
                      <span>JON TUGADI! ({reviveCountdown}s)</span>
                    </div>
                    <div className="text-[11px] font-bold text-white/90 leading-snug">
                      +1 ❤️ jon tiklab o‘yinni davom ettirasizmi?
                    </div>
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleAcceptRevive}
                      className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 text-[11px] font-black cursor-pointer active:scale-95 shadow-lg"
                    >
                      ❤️ Davom etish
                    </button>
                    <button
                      type="button"
                      onClick={handleSkipRevive}
                      className="px-3 py-1 rounded-xl bg-white/10 text-white/75 text-[10px] font-bold cursor-pointer"
                    >
                      Yakunlash
                    </button>
                  </div>
                </div>
              )}

              {/* WIN / LOSS PODIUM WITH CONTINUE / SWITCH GAME / VIDEO / NEW PARTNER */}
              {phase === 'MATCH_END' && (
                <div className="absolute inset-x-2.5 inset-y-1 z-40 rounded-2xl bg-slate-950/92 backdrop-blur-md border-2 border-amber-400/75 p-2.5 flex items-center justify-between gap-2 animate-vs-slam shadow-2xl">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative shrink-0">
                      <img
                        src={matchWinnerPlayer.avatar}
                        alt=""
                        className="w-12 h-12 rounded-full object-cover object-top border-2 border-amber-300 shadow-[0_0_18px_rgba(251,191,36,0.7)]"
                      />
                      <span className="absolute -top-2.5 left-1/2 -translate-x-1/2 text-base">
                        {didIWinMatch ? '👑' : '⚔️'}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <div className={`text-xs font-black truncate ${didIWinMatch ? 'text-amber-300' : 'text-rose-300'}`}>
                        {didIWinMatch ? 'SIZ YUTDINGIZ!' : 'YUTQAZDINGIZ — REVANSH!'}
                      </div>
                      <div className="text-xs font-black text-white">
                        Hisob: {sessionWins.p1} : {sessionWins.p2} • 🪙 +
                        {(didIWinMatch ? currentMatchPrize : 35).toLocaleString()}
                      </div>
                      <div className="text-[9.5px] font-bold text-emerald-300">
                        Avto davom etish: {rematchCountdown}s
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={triggerRematchNow}
                      className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 text-[10px] font-black flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                    >
                      <RefreshCw className="w-3 h-3" /> Davom
                    </button>
                    <button
                      type="button"
                      onClick={() => setPartnerModalOpen(true)}
                      className="px-2.5 py-1.5 rounded-xl bg-white/12 border border-white/20 text-white text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                    >
                      <Gamepad2 className="w-3 h-3" /> O‘yin
                    </button>
                    <button
                      type="button"
                      onClick={() => openVideoCallWithPartner(p2)}
                      className="px-2.5 py-1.5 rounded-xl bg-violet-600/80 text-white text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                    >
                      <Video className="w-3 h-3" /> Video
                    </button>
                    <button
                      type="button"
                      onClick={swapAutoChallenger}
                      className="px-2.5 py-1.5 rounded-xl bg-white/12 border border-white/20 text-white text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer active:scale-95"
                    >
                      <Users className="w-3 h-3" /> Sherik
                    </button>
                  </div>
                </div>
              )}

              {/* 1. RPS 3D HANDS */}
              {activeGameId === 'rps' && (
                <div className="relative w-full flex items-end justify-around">
                  {phase === 'REVEAL' && lastOutcome !== 'DRAW' && (
                    <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 rounded-full border-4 border-amber-300 animate-shockwave z-20" />
                  )}
                  <Sculpted3DHand
                    move={
                      phase === 'REVEAL' || phase === 'REVIVE_OFFER' || phase === 'MATCH_END'
                        ? shownP1Move
                        : mySide === 'P1' && myPick
                        ? myPick
                        : 'LEFT'
                    }
                    pumping={phase === 'CHOOSING'}
                    readyBadge={Boolean(mySide === 'P1' ? myPick : peerPick)}
                    bluffText={p1Bluff}
                    isWinner={phase === 'REVEAL' && lastOutcome === 'P1'}
                    isLoser={phase === 'REVEAL' && lastOutcome === 'P2'}
                  />
                  <Sculpted3DHand
                    move={
                      phase === 'REVEAL' || phase === 'REVIVE_OFFER' || phase === 'MATCH_END'
                        ? shownP2Move
                        : mySide === 'P2' && myPick
                        ? myPick
                        : 'LEFT'
                    }
                    pumping={phase === 'CHOOSING'}
                    mirrored
                    readyBadge={Boolean(mySide === 'P2' ? myPick : peerPick)}
                    bluffText={p2Bluff}
                    isWinner={phase === 'REVEAL' && lastOutcome === 'P2'}
                    isLoser={phase === 'REVEAL' && lastOutcome === 'P1'}
                  />
                </div>
              )}

              {/* 2. PENALTY STADIUM */}
              {activeGameId === 'penalty' && (
                <RealisticPenaltyArena
                  phase={phase}
                  shotDir={penaltyShotDir}
                  diveDir={penaltyDiveDir}
                  isGoal={penaltyIsGoal}
                  superShot={lastSuperShot}
                  amIKicker={amIKicker}
                  myPick={myPick}
                  onSelectZone={handlePressSimulSlot}
                />
              )}

              {/* 3. DICE VELVET TABLE */}
              {activeGameId === 'dice' && (
                <TurnBasedDiceTable
                  phase={phase}
                  firstSide={firstTurnSide}
                  mySide={mySide}
                  p1Dice={p1RolledDice}
                  p2Dice={p2RolledDice}
                  lockedDieIdx={lockedDieIdx}
                  onToggleLockDie={(idx) => setLockedDieIdx((prev) => (prev === idx ? null : idx))}
                  winner={lastOutcome}
                />
              )}

              {/* 4. CARDS TABLE WITH KOZIR */}
              {activeGameId === 'cards' && (
                <div className="w-full py-2 px-3 flex items-center justify-around rounded-2xl bg-gradient-to-b from-indigo-950/75 to-slate-950/90 border-2 border-amber-400/40 shadow-inner">
                  <IllustratedPlayingCard
                    card={p1TableCard}
                    trumpSuit={trumpSuit}
                    emptySlot={!p1TableCard}
                    isActiveTurn={(phase === 'TURN_1' || phase === 'TURN_2') && activeTurnSide === 'P1'}
                    size="lg"
                    isWinner={phase === 'REVEAL' && lastOutcome === 'P1'}
                  />

                  <div className="flex flex-col items-center gap-0.5 px-2 py-1 rounded-2xl bg-black/50 border border-amber-300/50 shadow">
                    <Crown className="w-3.5 h-3.5 text-amber-300" />
                    <span className="text-lg leading-none font-black" style={{ color: trumpMeta.color }}>
                      {trumpMeta.sym}
                    </span>
                    <span className="text-[8px] font-black text-amber-200 tracking-wider">KOZIR</span>
                  </div>

                  <IllustratedPlayingCard
                    card={p2TableCard}
                    trumpSuit={trumpSuit}
                    emptySlot={!p2TableCard}
                    isActiveTurn={(phase === 'TURN_1' || phase === 'TURN_2') && activeTurnSide === 'P2'}
                    size="lg"
                    isWinner={phase === 'REVEAL' && lastOutcome === 'P2'}
                  />
                </div>
              )}
            </div>

            <div className="h-1.5 bg-gradient-to-r from-[#5b21b6] via-[#a855f7] to-[#5b21b6]" />
          </div>
        </div>

        {/* PROP TAUNTS + RPS BLUFF PILLS */}
        <div className="px-3 pt-1.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            {THROWABLE_PROPS.map((pr) => (
              <button
                key={pr.emoji}
                type="button"
                onClick={() => handleSendProp(pr)}
                className="w-7 h-7 rounded-full bg-black/35 hover:bg-black/55 border border-white/20 flex items-center justify-center text-sm active:scale-75 transition cursor-pointer shadow-xs"
              >
                {pr.emoji}
              </button>
            ))}
          </div>

          {activeGameId === 'rps' && phase === 'CHOOSING' ? (
            <div className="flex items-center gap-1">
              {['✊!', '✌️!', '🖐️!'].map((bTxt) => (
                <button
                  key={bTxt}
                  type="button"
                  onClick={() => handleSendBluff(bTxt)}
                  className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/25 text-[10px] font-black text-amber-200 active:scale-90 transition cursor-pointer"
                >
                  {bTxt}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              {[1, 2, 3, 4, 5].map((dot) => (
                <span
                  key={dot}
                  className={`w-2 h-2 rounded-full ${
                    dot <= ((round - 1) % 5) + 1
                      ? 'bg-amber-300 shadow-[0_0_6px_#fcd34d]'
                      : 'bg-black/35'
                  }`}
                />
              ))}
            </div>
          )}
        </div>

        {/* 3D SLANTED ARCADE CONSOLE DECK */}
        <div className="px-2.5 pt-1.5 pb-2 flex items-center gap-2">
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

          {activeGameId === 'dice' && (
            <div
              className="flex-1 p-2 rounded-2xl bg-gradient-to-b from-[#34d399] via-[#10b981] to-[#047857] border-2 border-[#47160d] shadow-[inset_0_3px_10px_rgba(0,0,0,0.45)]"
              style={{ transform: 'perspective(560px) rotateX(8deg)' }}
            >
              {isMyDiceDecide ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleMyDiceReroll}
                    className="py-2 px-2 rounded-xl bg-gradient-to-b from-amber-300 to-orange-500 border-2 border-amber-100 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-[0_4px_0_#78350f] active:translate-y-[3px] active:shadow-none cursor-pointer"
                  >
                    <RefreshCw className="w-4 h-4" /> QAYTA (1×)
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmMyDice}
                    className="py-2 px-2 rounded-xl bg-gradient-to-b from-emerald-300 to-emerald-600 border-2 border-emerald-100 text-slate-950 text-xs font-black flex items-center justify-center gap-1 shadow-[0_4px_0_#064e3b] active:translate-y-[3px] active:shadow-none cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" /> TASDIQLASH
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={!isMySequentialTurn}
                  onClick={handleMyDiceRoll}
                  className={`w-full py-2 px-4 rounded-xl border-2 flex items-center justify-center gap-2 font-black text-sm transition-all cursor-pointer ${
                    isMySequentialTurn
                      ? 'bg-gradient-to-b from-[#fde047] via-[#fbbf24] to-[#d97706] border-amber-100 text-slate-950 shadow-[0_5px_0_#78350f,0_0_20px_rgba(251,191,36,0.6)] active:translate-y-[4px] active:shadow-none'
                      : 'bg-slate-900/65 border-white/15 text-white/60 cursor-not-allowed'
                  }`}
                >
                  <span className="text-xl leading-none">{isMySequentialTurn ? '🎲' : '⏳'}</span>
                  <span>
                    {isMySequentialTurn ? 'ZARNI TASHLASH' : `${opponentFirstName} tashlamoqda...`}
                  </span>
                </button>
              )}
            </div>
          )}

          {activeGameId === 'cards' && (
            <div
              className="flex-1 grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-gradient-to-b from-[#818cf8] via-[#6366f1] to-[#312e81] border-2 border-[#47160d] shadow-[inset_0_3px_10px_rgba(0,0,0,0.45)]"
              style={{ transform: 'perspective(560px) rotateX(8deg)' }}
            >
              {myHandCards.map((c, idx) => {
                const isUsed = usedCardIdx === idx;
                const canBeat = Boolean(
                  leadTableCardForMe && compareCardsWithTrump(c, leadTableCardForMe, trumpSuit) === 'P1'
                );
                return (
                  <button
                    key={`${c.label}_${c.suit}_${idx}`}
                    type="button"
                    disabled={!isMySequentialTurn || isUsed}
                    onClick={() => handleMyCardPlay(idx)}
                    className={`relative py-0.5 rounded-xl flex items-center justify-center transition-all cursor-pointer ${
                      isUsed
                        ? 'opacity-30 scale-90'
                        : isMySequentialTurn
                        ? 'hover:-translate-y-1 active:translate-y-1'
                        : 'opacity-55 cursor-not-allowed'
                    }`}
                  >
                    <IllustratedPlayingCard
                      card={c}
                      trumpSuit={trumpSuit}
                      size="sm"
                      canBeatLead={canBeat}
                    />
                  </button>
                );
              })}
            </div>
          )}

          {(activeGameId === 'rps' || activeGameId === 'penalty') && (
            <div
              className="flex-1 grid grid-cols-3 gap-2 p-1.5 rounded-2xl bg-gradient-to-b from-[#67e8f9] via-[#a7f3d0] to-[#38bdf8] border-2 border-[#47160d] shadow-[inset_0_3px_10px_rgba(0,0,0,0.4)]"
              style={{ transform: 'perspective(560px) rotateX(9deg)' }}
            >
              {consoleTiles.map((b) => {
                const active = myPick === b.slot;
                return (
                  <button
                    key={b.slot}
                    type="button"
                    disabled={phase !== 'CHOOSING'}
                    onClick={() => handlePressSimulSlot(b.slot)}
                    className={`relative py-1.5 rounded-xl bg-gradient-to-b border-2 flex items-center justify-center transition-all cursor-pointer ${
                      b.cls
                    } ${
                      active
                        ? 'translate-y-[4px] shadow-none ring-2 ring-white brightness-110'
                        : 'active:translate-y-[4px] active:shadow-none hover:brightness-105'
                    }`}
                  >
                    <ConsoleActionSvg gameId={activeGameId} slot={b.slot} isKicker={amIKicker} />
                    {active && (
                      <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-400 text-slate-950 text-[9px] font-black flex items-center justify-center shadow">
                        ✓
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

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

        <div className="h-1.5 bg-[#4a160e] flex items-center justify-center">
          <div className="w-36 h-1 rounded-full bg-amber-200/35" />
        </div>
      </section>

      {/* 3. LOWER HALF: IN-GAME LIVE VIDEO PIP + VOICE SEATS + QUICK PHRASES + VIP CHAT */}
      <section className="relative flex-1 flex flex-col justify-between px-3 pt-2 pb-2 overflow-hidden bg-gradient-to-b from-[#352b47] via-[#4a3e5e] to-[#2c253d]">
        <img
          src="/assets/stage-galaxy.jpg"
          alt=""
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-screen"
        />

        {/* LIVE IN-GAME DUAL VIDEO CHAT BAR (Shown whenever camOn is active!) */}
        {camOn && (
          <div className="relative z-20 mb-2 grid grid-cols-2 gap-2">
            <StreamVideoBox
              stream={localVideoStream}
              muted
              mirrored
              fallbackAvatar={leftP.avatar}
              label={leftP.name.split(' ')[0]}
              className="h-22 rounded-2xl border border-emerald-400/70 shadow-lg"
            />
            <div className="relative h-22">
              <StreamVideoBox
                stream={remoteVideoStream}
                fallbackAvatar={p2.avatar}
                label={p2.name.split(' ')[0]}
                className="h-22 rounded-2xl border border-sky-400/70 shadow-lg"
              />
              <button
                type="button"
                onClick={() => setStage('VIDEO_CALL')}
                className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
                title="Katta video ekranga o‘tish"
              >
                <Maximize2 className="w-3 h-3" />
              </button>
            </div>
          </div>
        )}

        {/* 5-SEAT VOICE & CHALLENGER QUEUE ROW + CHEST */}
        <div className="relative z-10 flex items-start justify-between gap-1.5">
          <div className="flex items-start gap-2.5 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => setPartnerModalOpen(true)}
              className="w-10 h-10 rounded-full bg-gradient-to-br from-[#2dd4bf] to-[#06b6d4] text-white flex items-center justify-center shadow-lg shrink-0 active:scale-95 transition cursor-pointer"
            >
              <UserPlus className="w-4.5 h-4.5" />
            </button>

            <div className="flex flex-col items-center w-11 shrink-0">
              <div className="relative">
                <img
                  src={p2.avatar || '/assets/avatar-jasur.jpg'}
                  alt=""
                  className="w-10 h-10 rounded-full object-cover object-top border-2 border-sky-300 shadow"
                />
                <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-purple-500 border border-white flex items-center justify-center text-[7px]">
                  🎙️
                </span>
              </div>
              <span className="text-[9px] font-black text-white truncate w-full text-center mt-0.5">
                {p2.name.split(' ')[0]}
              </span>
            </div>

            <div className="flex flex-col items-center w-11 shrink-0">
              <div className="relative">
                <img
                  src={leftP.avatar || '/assets/avatar-abrorbek.jpg'}
                  alt=""
                  className={`w-10 h-10 rounded-full object-cover object-top border-2 shadow ${
                    micOn ? 'border-emerald-400 ring-2 ring-emerald-400/50' : 'border-amber-300'
                  }`}
                />
                <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1 rounded bg-amber-400 text-slate-950 text-[7px] font-black">
                  EGA
                </span>
              </div>
              <span className="text-[9px] font-black text-amber-200 truncate w-full text-center mt-1">
                {leftP.name.split(' ')[0]}
              </span>
            </div>

            {/* Seat 3: King-of-the-Hill Next Challenger Seat (Tap to pull into duel!) */}
            <button
              type="button"
              onClick={() => {
                if (seat3) {
                  launchWithVsIntro(meAsPlayer, { ...seat3, isBot: true }, 'P1', undefined, undefined, true);
                } else {
                  setSeat3(partnerPool[1] || CHALLENGERS[1]);
                }
              }}
              className="relative w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 border border-white/20 flex items-center justify-center shrink-0 overflow-visible cursor-pointer"
              title="Navbatdagi da’vogar — bosib o‘ynang"
            >
              {seat3 ? (
                <>
                  <img src={seat3.avatar} alt="" className="w-full h-full rounded-full object-cover object-top" />
                  <span className="absolute -bottom-1 px-1 rounded bg-rose-500 text-[7px] font-black text-white">
                    ⚔️
                  </span>
                </>
              ) : (
                <Mic className="w-4 h-4 text-white/45" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setSeat4(seat4 ? null : partnerPool[2] || CHALLENGERS[2])}
              className="w-10 h-10 rounded-full bg-white/10 hover:bg-white/15 border border-white/20 flex items-center justify-center shrink-0 overflow-hidden cursor-pointer"
            >
              {seat4 ? (
                <img src={seat4.avatar} alt="" className="w-full h-full object-cover object-top" />
              ) : (
                <Mic className="w-4 h-4 text-white/45" />
              )}
            </button>
          </div>

          <button
            type="button"
            onClick={handleOpenLuckyChest}
            className="relative w-10 h-10 rounded-2xl bg-gradient-to-b from-sky-400 to-blue-600 border border-sky-200/70 flex flex-col items-center justify-center shadow-lg active:scale-90 transition cursor-pointer shrink-0"
          >
            <span className="text-lg leading-none">🧰</span>
            {chestCooldown > 0 && (
              <span className="absolute -bottom-1 px-1 rounded bg-black/80 text-[8px] font-black text-amber-300">
                {chestCooldown}s
              </span>
            )}
          </button>
        </div>

        {/* VIP CHAT + FLOATING GIFT & RECRUIT */}
        <div className="relative z-10 flex-1 flex items-end justify-between gap-2 my-1 min-h-[78px]">
          <div className="flex-1 max-h-24 overflow-y-auto no-scrollbar space-y-1.5 pr-1">
            {messages.length === 0 ? (
              <div className="flex items-start gap-2">
                <img
                  src={p2.avatar || '/assets/avatar-jasur.jpg'}
                  alt=""
                  className="w-7 h-7 rounded-full object-cover object-top border border-white/40 shrink-0 mt-0.5"
                />
                <div className="inline-block px-3 py-1 rounded-2xl bg-white/14 backdrop-blur-md text-xs font-bold">
                  ⚔️🔥
                </div>
              </div>
            ) : (
              messages.slice(-8).map((m) => (
                <div key={m.id} className="flex items-start gap-2">
                  <img
                    src={m.avatar || '/assets/avatar-madina.jpg'}
                    alt=""
                    className="w-7 h-7 rounded-full object-cover object-top border border-white/40 shrink-0 mt-0.5"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-[9.5px] font-black text-white/80">
                      <span className="px-1.5 rounded-full bg-sky-500/35 text-sky-200 text-[8.5px]">
                        💎 {m.wealthLevel}
                      </span>
                      <span className="truncate max-w-[110px]">{m.name}</span>
                    </div>
                    <div
                      className={`mt-0.5 inline-block px-2.5 py-1 rounded-2xl text-xs font-semibold ${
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

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setGiftDrawerOpen(true)}
              className="w-10 h-10 rounded-2xl bg-gradient-to-br from-indigo-400 via-purple-500 to-pink-500 border border-white/40 flex items-center justify-center shadow-lg active:scale-95 transition cursor-pointer animate-soft-float"
            >
              <span className="text-xl leading-none">💎</span>
            </button>

            <button
              type="button"
              onClick={handleRecruitInvite}
              className="-mr-3 pl-2 pr-3 py-1 rounded-l-full bg-gradient-to-r from-[#fb7185] to-[#f43f5e] text-white text-[11px] font-black flex items-center gap-1 shadow-[0_4px_14px_rgba(244,63,94,0.5)] active:scale-95 transition cursor-pointer"
            >
              <ChevronRight className="w-3 h-3" />
              <span>Chaqirish</span>
            </button>
          </div>
        </div>

        {/* 1-TAP QUICK PHRASE CHIPS */}
        <div className="relative z-20 flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {QUICK_PHRASES.map((ph) => (
            <button
              key={ph}
              type="button"
              onClick={() => sendChatMessage(ph)}
              className="px-2.5 py-0.5 rounded-full bg-black/30 hover:bg-black/50 border border-white/15 text-[10px] font-bold text-white/85 shrink-0 active:scale-95 transition cursor-pointer"
            >
              {ph}
            </button>
          ))}
        </div>

        {emojiOpen && (
          <div className="relative z-20 mb-1.5 p-2 rounded-2xl bg-slate-900/90 border border-white/15 flex items-center justify-around">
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

        {/* BOTTOM DOCK WITH MIC + LIVE VIDEO CAM TOGGLE + CHAT + GIFT + PARTNER */}
        <footer className="relative z-30 pt-0.5 pb-1 flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleMicrophone}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
              micOn ? 'bg-emerald-500 text-white shadow' : 'bg-black/35 text-white/80 border border-white/15'
            }`}
          >
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={toggleCamera}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
              camOn
                ? 'bg-violet-600 text-white shadow-[0_0_12px_rgba(124,58,237,0.7)]'
                : 'bg-black/35 text-white/80 border border-white/15'
            }`}
            title="Video suhbatni yoqish/o‘chirish"
          >
            {camOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
          </button>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!chatInput.trim()) return;
              sendChatMessage(chatInput);
              setChatInput('');
            }}
            className="flex-1 flex items-center gap-1.5 bg-black/45 border border-white/20 rounded-full pl-3 pr-1 py-1 min-w-0"
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Gaplashing..."
              className="flex-1 bg-transparent text-xs text-white placeholder:text-white/55 focus:outline-none min-w-0 select-text"
            />
            <button
              type="button"
              onClick={() => setEmojiOpen((v) => !v)}
              className="text-white/75 hover:text-amber-300 cursor-pointer shrink-0 p-0.5"
            >
              <Smile className="w-4 h-4" />
            </button>
            <button
              type="submit"
              className="w-7 h-7 rounded-full bg-gradient-to-r from-rose-500 to-amber-500 text-white flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer shadow"
              aria-label="Yuborish"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>

          <button
            type="button"
            onClick={() => setGiftDrawerOpen(true)}
            className="w-9 h-9 rounded-full bg-gradient-to-br from-[#fb923c] to-[#f43f5e] text-white flex items-center justify-center shadow-md shrink-0 active:scale-90 transition cursor-pointer"
          >
            <Gift className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => setPartnerModalOpen(true)}
            className="w-9 h-9 rounded-full bg-black/35 border border-white/15 text-white/85 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={swapAutoChallenger}
            className="w-9 h-9 rounded-full bg-black/35 border border-white/15 text-amber-300 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </footer>
      </section>

      {/* GIFT DRAWER */}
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
          const giftName = foundGift?.name || 'Sovg‘a';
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
          const gText = `${giftIcon} ×${quantity} ${giftName}`;
          const giftMsgId = makeClientUuid();
          appendLocalChat(meAsPlayer, gText, 'GIFT', giftMsgId);
          duelChRef.current?.send({
            type: 'broadcast',
            event: 'duel:chat',
            payload: { id: giftMsgId, sender: meAsPlayer, text: gText, type: 'GIFT' },
          });
          lobbyChRef.current?.send({
            type: 'broadcast',
            event: 'arena:chat',
            payload: { id: giftMsgId, sender: meAsPlayer, text: gText, type: 'GIFT' },
          });
          sendRoomMessageToSupabase(GAME_CHAT_ROOM_ID, user, gText, 'GIFT', giftName, quantity, giftMsgId).catch(
            () => {}
          );
        }}
      />

      {/* PARTNER, VIDEO CALL & GAME SWITCHER MODAL */}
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
              <h3 className="text-sm font-black">⚔️ O‘yin, Video va Sherik</h3>
              <button onClick={() => setPartnerModalOpen(false)} className="p-1 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2">
              {ARCADE_GAMES_CATALOG.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setActiveGameId(g.id);
                    activeGameIdRef.current = g.id;
                    navigate(`/games/play/${g.id}`, { replace: true });
                    setPartnerModalOpen(false);
                    resetAndStartMatch(leftP, p2, mySide, g.id);
                  }}
                  className={`relative h-14 rounded-2xl overflow-hidden border-2 cursor-pointer transition ${
                    activeGameId === g.id ? 'border-amber-300 scale-105 shadow-md' : 'border-white/15 opacity-70'
                  }`}
                >
                  <img src={g.coverImg} alt={g.title} className="w-full h-full object-cover" />
                  <span className="absolute inset-x-0 bottom-0 bg-black/65 text-[9px] font-black py-0.5 truncate px-1">
                    {g.title.split(' ')[0]}
                  </span>
                </button>
              ))}
            </div>

            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => {
                  setPartnerModalOpen(false);
                  swapAutoChallenger();
                }}
                className="py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 fill-current" /> Avto
              </button>
              <button
                type="button"
                onClick={() => openVideoCallWithPartner(p2)}
                className="py-2.5 rounded-2xl bg-violet-600 text-white text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <Video className="w-3.5 h-3.5" /> Video
              </button>
              <button
                type="button"
                onClick={() => {
                  const code = String(Math.floor(1000 + Math.random() * 9000));
                  connectLiveTable(code, 'P1');
                  setStage('LOBBY');
                }}
                className="py-2.5 rounded-2xl bg-indigo-600 text-white text-[11px] font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" /> Stol
              </button>
            </div>

            <div className="grid grid-cols-4 gap-2.5 pt-1">
              {partnerPool.slice(0, 8).map((cand) => (
                <div key={cand.id} className="flex flex-col items-center gap-1">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() =>
                        launchWithVsIntro(meAsPlayer, { ...cand, isBot: true }, 'P1', undefined, undefined, true)
                      }
                      className="cursor-pointer active:scale-90 transition"
                    >
                      <img
                        src={cand.avatar}
                        alt=""
                        className="w-12 h-12 rounded-full object-cover object-top border-2 border-white/40"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => openVideoCallWithPartner({ ...cand, isBot: true })}
                      className="absolute -bottom-0.5 -right-0.5 w-4.5 h-4.5 rounded-full bg-violet-600 border border-slate-900 flex items-center justify-center cursor-pointer"
                    >
                      <Video className="w-2.5 h-2.5 text-white" />
                    </button>
                  </div>
                  <span className="text-[10px] font-bold truncate w-full text-center">
                    {cand.name.split(' ')[0]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* VAZIFA MODAL */}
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
                <h3 className="text-sm font-black text-amber-200">Vazifalar</h3>
              </div>
              <button onClick={() => setTasksOpen(false)} className="p-1 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto no-scrollbar">
              {(tasksList.length > 0
                ? tasksList
                : [
                    { id: 't1', title: '3 raund duel o‘ynash', reward: 150, claimed: false },
                    { id: 't2', title: 'Video suhbat bilan o‘ynash', reward: 250, claimed: false },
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
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  ) : (
                    <button
                      type="button"
                      onClick={async () => {
                        await api(`/tasks/${t.id}/claim`, { method: 'POST' }).catch(() => {});
                        await refreshUser();
                        setTasksList((prev) => prev.map((x) => (x.id === t.id ? { ...x, claimed: true } : x)));
                        toast('+🪙!', 'success');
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

      {/* VISUAL RULES MODAL */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-slate-900 border border-white/20 rounded-3xl p-4 text-white space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-amber-300">{activeGameMeta.title}</h3>
              <button onClick={() => setHelpOpen(false)} className="p-1 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-2xl bg-white/8">
                <div className="text-lg">❤️+1</div>
                <div className="text-[10px] font-bold text-white/75 mt-1">Qutqarish</div>
              </div>
              <div className="p-2.5 rounded-2xl bg-white/8">
                <div className="text-lg">📹</div>
                <div className="text-[10px] font-bold text-white/75 mt-1">Video Duel</div>
              </div>
              <div className="p-2.5 rounded-2xl bg-white/8">
                <div className="text-lg">🪙 +{currentMatchPrize}</div>
                <div className="text-[10px] font-bold text-white/75 mt-1">Mukofot</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
