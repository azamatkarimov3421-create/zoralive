import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
import { Avatar } from './Avatar';
import { GiftDrawer } from './GiftDrawer';
import { GiftOverlay } from './GiftOverlay';
import { GiftEvent, GiftItem } from '../types';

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
  type?: 'CHAT' | 'GIFT' | 'SYSTEM';
  createdAt?: string;
}

const GAME_CHAT_ROOM_ID = 'room_madina'; // Existing valid FK room in Supabase for persistent live chat
const ROUND_SECONDS = 5;
const MAX_HEARTS = 3;
const EMOJI_PALETTE = ['😂😂😂😂😂', '🔥🔥🔥', '😎👏', '😱😱😱', '🥳🏆', '🤝❤️', '😭😭', '💪⚡'];

const CHALLENGERS: DuelPlayer[] = [
  { id: 'bot_mourad', name: 'MOURAD', avatar: '/assets/avatar-jasur.jpg', vipLevel: 9, wealthLevel: 14, isBot: true },
  { id: 'bot_madina', name: 'ZOOEYY🦋', avatar: '/assets/avatar-madina.jpg', vipLevel: 10, wealthLevel: 16, isBot: true },
  { id: 'bot_sardor', name: 'SARDOR_UZ', avatar: '/assets/avatar-sardor.jpg', vipLevel: 8, wealthLevel: 11, isBot: true },
  { id: 'bot_laylo', name: 'LAYLO✨', avatar: '/assets/avatar-laylo.jpg', vipLevel: 7, wealthLevel: 9, isBot: true },
];

function randomMove(): HandMove {
  const arr: HandMove[] = ['ROCK', 'SCISSORS', 'PAPER'];
  return arr[Math.floor(Math.random() * arr.length)];
}

function judgeRound(m1: HandMove, m2: HandMove): 'P1' | 'P2' | 'DRAW' {
  if (m1 === m2) return 'DRAW';
  if (
    (m1 === 'ROCK' && m2 === 'SCISSORS') ||
    (m1 === 'SCISSORS' && m2 === 'PAPER') ||
    (m1 === 'PAPER' && m2 === 'ROCK')
  ) {
    return 'P1';
  }
  return 'P2';
}

function playArcadeSfx(
  kind: 'tick' | 'pick' | 'hit' | 'lose' | 'draw' | 'winMatch' | 'chest',
  enabled: boolean
) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || (window as any).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    const now = ctx.currentTime;

    if (kind === 'tick') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(720, now);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      osc.start(now);
      osc.stop(now + 0.06);
    } else if (kind === 'pick') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(540, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.1);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      osc.start(now);
      osc.stop(now + 0.11);
    } else if (kind === 'hit') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(480, now);
      osc.frequency.exponentialRampToValueAtTime(960, now + 0.16);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.start(now);
      osc.stop(now + 0.18);
    } else if (kind === 'lose') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(300, now);
      osc.frequency.exponentialRampToValueAtTime(135, now + 0.22);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
      osc.start(now);
      osc.stop(now + 0.24);
    } else if (kind === 'draw') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(430, now);
      gain.gain.setValueAtTime(0.07, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.start(now);
      osc.stop(now + 0.14);
    } else if (kind === 'winMatch' || kind === 'chest') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523, now);
      osc.frequency.setValueAtTime(659, now + 0.09);
      osc.frequency.setValueAtTime(784, now + 0.18);
      osc.frequency.setValueAtTime(1046, now + 0.27);
      gain.gain.setValueAtTime(0.12, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);
      osc.start(now);
      osc.stop(now + 0.45);
    }
    setTimeout(() => ctx.close().catch(() => {}), 600);
  } catch {
    // ignore
  }
}

/**
 * Smooth, plump 3D-shaded Cartoon Hand rising from dark purple portal hole (1:1 screenshot style)
 */
const Plump3DCartoonHand: React.FC<{
  move: HandMove;
  pumping: boolean;
  mirrored?: boolean;
  isWinner?: boolean;
}> = ({ move, pumping, mirrored = false, isWinner = false }) => {
  const uid = React.useId().replace(/:/g, '');
  const gSkin = `skin3d_${uid}`;
  const gShadow = `shade3d_${uid}`;
  const gHi = `hi3d_${uid}`;

  return (
    <div
      className="relative flex flex-col items-center select-none"
      style={{ transform: mirrored ? 'scaleX(-1)' : undefined }}
    >
      {isWinner && (
        <div className="absolute -top-2 w-24 h-24 rounded-full bg-amber-300/40 blur-xl animate-pulse pointer-events-none" />
      )}

      {/* Animated Hand Wrapper */}
      <div
        className={`relative z-10 transition-transform duration-200 ${
          pumping ? 'animate-[bounce_0.55s_ease-in-out_infinite]' : 'scale-105'
        }`}
      >
        <svg
          viewBox="0 0 140 155"
          className="w-[104px] h-[116px] sm:w-[116px] sm:h-[128px] drop-shadow-[0_10px_14px_rgba(12,6,34,0.7)]"
        >
          <defs>
            <radialGradient id={gSkin} cx="38%" cy="30%" r="70%">
              <stop offset="0%" stopColor="#ffe4c9" />
              <stop offset="48%" stopColor="#f9be91" />
              <stop offset="85%" stopColor="#e59563" />
              <stop offset="100%" stopColor="#c97342" />
            </radialGradient>
            <linearGradient id={gShadow} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#e39666" />
              <stop offset="100%" stopColor="#b86234" />
            </linearGradient>
            <linearGradient id={gHi} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="rgba(255,255,255,0.65)" />
              <stop offset="100%" stopColor="rgba(255,255,255,0)" />
            </linearGradient>
          </defs>

          {/* Plump Forearm / Wrist rising out of hole */}
          <path
            d="M49 98 C47 118, 46 138, 46 150 L94 150 C94 138, 93 118, 91 98 Z"
            fill={`url(#${gSkin})`}
            stroke="#7c3d1c"
            strokeWidth="3.2"
            strokeLinejoin="round"
          />
          {/* Wrist crease shadow */}
          <path
            d="M52 106 Q70 112 88 106"
            fill="none"
            stroke="#b56337"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {move === 'ROCK' && (
            <g>
              {/* Rounded plump fist palm */}
              <path
                d="M30 66 C26 46, 42 36, 70 36 C98 36, 114 48, 110 70 C108 92, 95 104, 70 104 C45 104, 32 90, 30 66 Z"
                fill={`url(#${gSkin})`}
                stroke="#7c3d1c"
                strokeWidth="3.2"
              />
              {/* 4 chubby curled fingers */}
              <rect x="29" y="34" width="21" height="34" rx="10.5" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3" />
              <rect x="49" y="30" width="22" height="37" rx="11" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3" />
              <rect x="70" y="32" width="21" height="35" rx="10.5" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3" />
              <rect x="90" y="38" width="19" height="31" rx="9.5" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3" />
              {/* Glossy knuckle highlights */}
              <ellipse cx="39" cy="42" rx="5" ry="3" fill={`url(#${gHi})`} />
              <ellipse cx="60" cy="38" rx="5.5" ry="3" fill={`url(#${gHi})`} />
              <ellipse cx="80" cy="40" rx="5" ry="3" fill={`url(#${gHi})`} />
              {/* Chubby thumb tucked snug across front */}
              <path
                d="M32 69 C32 57, 56 54, 80 63 C88 66, 88 79, 76 82 C56 86, 33 82, 32 69 Z"
                fill={`url(#${gSkin})`}
                stroke="#7c3d1c"
                strokeWidth="3.2"
              />
            </g>
          )}

          {move === 'SCISSORS' && (
            <g>
              {/* V-Peace / Scissors 2 tall plump fingers */}
              <g transform="rotate(-14 54 68)">
                <rect x="41" y="6" width="24" height="68" rx="12" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3.2" />
                <ellipse cx="53" cy="16" rx="6" ry="4" fill={`url(#${gHi})`} />
              </g>
              <g transform="rotate(13 78 68)">
                <rect x="66" y="7" width="24" height="67" rx="12" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3.2" />
                <ellipse cx="78" cy="17" rx="6" ry="4" fill={`url(#${gHi})`} />
              </g>
              {/* Rounded Palm */}
              <path
                d="M32 68 C32 50, 50 46, 72 46 C96 46, 110 58, 108 76 C106 95, 92 105, 70 105 C46 105, 32 92, 32 68 Z"
                fill={`url(#${gSkin})`}
                stroke="#7c3d1c"
                strokeWidth="3.2"
              />
              {/* Curled ring & pinky fingers */}
              <rect x="74" y="50" width="19" height="30" rx="9.5" fill={`url(#${gShadow})`} stroke="#7c3d1c" strokeWidth="3" />
              <rect x="91" y="56" width="18" height="27" rx="9" fill={`url(#${gShadow})`} stroke="#7c3d1c" strokeWidth="3" />
              {/* Thumb */}
              <path
                d="M33 70 C34 57, 58 55, 77 65 C84 69, 82 81, 70 84 C52 87, 33 82, 33 70 Z"
                fill={`url(#${gSkin})`}
                stroke="#7c3d1c"
                strokeWidth="3.2"
              />
            </g>
          )}

          {move === 'PAPER' && (
            <g>
              {/* 5 spread cartoon fingers */}
              <g transform="rotate(-28 36 78)">
                <rect x="16" y="40" width="20" height="48" rx="10" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3" />
              </g>
              <g transform="rotate(-10 52 64)">
                <rect x="39" y="13" width="20" height="58" rx="10" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3" />
              </g>
              <rect x="60" y="7" width="21" height="63" rx="10.5" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3" />
              <g transform="rotate(10 88 64)">
                <rect x="79" y="13" width="20" height="57" rx="10" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3" />
              </g>
              <g transform="rotate(23 102 74)">
                <rect x="95" y="26" width="18" height="49" rx="9" fill={`url(#${gSkin})`} stroke="#7c3d1c" strokeWidth="3" />
              </g>
              {/* Open plump palm */}
              <path
                d="M34 64 C34 48, 52 44, 72 44 C94 44, 108 54, 106 76 C104 96, 90 105, 70 105 C48 105, 34 92, 34 64 Z"
                fill={`url(#${gSkin})`}
                stroke="#7c3d1c"
                strokeWidth="3.2"
              />
              {/* Soft palm life-line */}
              <path
                d="M48 74 Q68 63 88 76"
                fill="none"
                stroke="#bf6d3f"
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            </g>
          )}
        </svg>
      </div>

      {/* Dark Purple Elliptical Portal Hole on Stage Floor */}
      <div className="-mt-5 w-28 h-7 rounded-[100%] bg-[#14082e] border-2 border-purple-400/45 shadow-[inset_0_5px_12px_rgba(0,0,0,0.98),0_2px_14px_rgba(147,51,234,0.5)]" />
    </div>
  );
};

/**
 * Crisp White Hand Icons on the 3 Slanted Arcade Console Tiles
 */
const ConsoleButtonGlyph: React.FC<{ kind: HandMove }> = ({ kind }) => {
  if (kind === 'ROCK') {
    return (
      <svg viewBox="0 0 64 64" className="w-11 h-11 drop-shadow-[0_3px_4px_rgba(0,0,0,0.25)]">
        <path
          fill="#ffffff"
          d="M17 25a6.5 6.5 0 0 1 11.5-3.5 6.5 6.5 0 0 1 11.5 0A6.5 6.5 0 0 1 51 26v11c0 11.5-8.5 18-19.5 18S12 48.5 12 37v-6a6 6 0 0 1 5-6zm5 12h19a4.2 4.2 0 0 0 0-8.4H22a4.2 4.2 0 0 0 0 8.4z"
        />
      </svg>
    );
  }
  if (kind === 'SCISSORS') {
    return (
      <svg viewBox="0 0 64 64" className="w-11 h-11 drop-shadow-[0_3px_4px_rgba(0,0,0,0.25)]">
        <path
          fill="#ffffff"
          d="M24.5 7a5.5 5.5 0 0 1 5.4 4.2L32.8 24l3.3-12.8a5.5 5.5 0 1 1 10.6 2.7L42.2 31H45a6 6 0 0 1 6 6v5c0 10-8 16-18.5 16S14 52 14 42v-5a6 6 0 0 1 6-6h2.2L19.1 13.9A5.5 5.5 0 0 1 24.5 7z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className="w-11 h-11 drop-shadow-[0_3px_4px_rgba(0,0,0,0.25)]">
      <path
        fill="#ffffff"
        d="M31 6a4.2 4.2 0 0 1 4.2 4.2V25h1.8V11.5a4.2 4.2 0 1 1 8.4 0V26h1.8V16.5a4 4 0 1 1 8 0V38c0 11.5-8.5 19.5-20 19.5-9.8 0-17.2-5.6-20.2-14.5l-3.6-10.4a4.2 4.2 0 0 1 7.8-3L21 35V11.5a4.2 4.2 0 1 1 8.4 0V25h1.6V10.2A4.2 4.2 0 0 1 31 6z"
      />
    </svg>
  );
};

export const RpsArcadeGame: React.FC = () => {
  const navigate = useNavigate();
  const { user, refreshUser, toast } = useAuth();

  // Audio, Mic & Popovers
  const [soundOn, setSoundOn] = useState(true);
  const [micOn, setMicOn] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [giftDrawerOpen, setGiftDrawerOpen] = useState(false);
  const [activeGiftAnim, setActiveGiftAnim] = useState<GiftEvent | null>(null);
  const [tasksList, setTasksList] = useState<any[]>([]);
  const [chestCooldown, setChestCooldown] = useState(0);

  // Matchmaking & Seats
  const [phase, setPhase] = useState<'CHOOSING' | 'REVEAL' | 'MATCH_END'>('CHOOSING');
  const [tableCode, setTableCode] = useState<string>('ARENA');
  const [joinInput, setJoinInput] = useState('');
  const [openTables, setOpenTables] = useState<OpenTable[]>([]);
  const [onlineCandidates, setOnlineCandidates] = useState<DuelPlayer[]>([]);
  const [onlineCount, setOnlineCount] = useState(2);

  // Seat 1 (Left Red), Seat 2 (Right Blue), Queue Seats 3 & 4
  const [p1, setP1] = useState<DuelPlayer | null>(null);
  const [p2, setP2] = useState<DuelPlayer>(CHALLENGERS[0]);
  const [seat3, setSeat3] = useState<DuelPlayer | null>(null);
  const [seat4, setSeat4] = useState<DuelPlayer | null>(null);
  const [mySide, setMySide] = useState<'P1' | 'P2'>('P1');

  // Round & Hearts
  const [round, setRound] = useState(1);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [p1Hearts, setP1Hearts] = useState(MAX_HEARTS);
  const [p2Hearts, setP2Hearts] = useState(MAX_HEARTS);
  const [myPick, setMyPick] = useState<HandMove | null>(null);
  const [peerPick, setPeerPick] = useState<HandMove | null>(null);
  const [shownP1Move, setShownP1Move] = useState<HandMove>('ROCK');
  const [shownP2Move, setShownP2Move] = useState<HandMove>('ROCK');
  const [statusToast, setStatusToast] = useState<string>('');
  const [hitSide, setHitSide] = useState<'P1' | 'P2' | null>(null);

  // Live Room Chat Feed
  const [messages, setMessages] = useState<GameChatMessage[]>([]);
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement>(null);
  const micStreamRef = useRef<MediaStream | null>(null);

  // Realtime channel refs
  const lobbyChRef = useRef<any>(null);
  const duelChRef = useRef<any>(null);
  const myPickRef = useRef<HandMove | null>(null);
  const peerPickRef = useRef<HandMove | null>(null);
  const p1HeartsRef = useRef(MAX_HEARTS);
  const p2HeartsRef = useRef(MAX_HEARTS);
  const roundRef = useRef(1);
  const phaseRef = useRef(phase);
  const resolvedRoundRef = useRef(0);
  const soundOnRef = useRef(soundOn);

  useEffect(() => {
    myPickRef.current = myPick;
  }, [myPick]);
  useEffect(() => {
    peerPickRef.current = peerPick;
  }, [peerPick]);
  useEffect(() => {
    p1HeartsRef.current = p1Hearts;
  }, [p1Hearts]);
  useEffect(() => {
    p2HeartsRef.current = p2Hearts;
  }, [p2Hearts]);
  useEffect(() => {
    roundRef.current = round;
  }, [round]);
  useEffect(() => {
    phaseRef.current = phase;
  }, [phase]);
  useEffect(() => {
    soundOnRef.current = soundOn;
  }, [soundOn]);

  const meAsPlayer: DuelPlayer = {
    id: user?.id || 'guest',
    name: user?.displayName || 'O‘yinchi',
    avatar: user?.avatar || '/assets/avatar-abrorbek.jpg',
    vipLevel: user?.vipLevel || 1,
    wealthLevel: user?.wealthLevel || 3,
  };

  // Boot: Seat player immediately & start action right away (NO ugly blocking modal!)
  useEffect(() => {
    setP1(meAsPlayer);
    fetchAllProfilesFromSupabase()
      .then((list) => {
        const others = list
          .filter((u) => u.id !== user?.id)
          .slice(0, 12)
          .map((u) => ({
            id: u.id,
            name: u.displayName,
            avatar: u.avatar || '/assets/avatar-jasur.jpg',
            vipLevel: u.vipLevel || 1,
            wealthLevel: u.wealthLevel || 3,
            isBot: true,
          }));
        const pool = others.length > 0 ? others : CHALLENGERS;
        setOnlineCandidates(pool);
        setP2((prev) => (prev.isBot ? pool[0] : prev));
      })
      .catch(() => setOnlineCandidates(CHALLENGERS));
  }, [user?.id]);

  // Live Persistent Chat Feed + 1s Sync
  useEffect(() => {
    const mapRow = (r: any): GameChatMessage => ({
      id: String(r.id),
      userId: r.user_id || '',
      name: r.user_name || 'O‘yinchi',
      avatar: r.user_avatar || '/assets/avatar-madina.jpg',
      vipLevel: Number(r.vip_level) || 1,
      wealthLevel: Math.max(1, Number(r.vip_level || 1) + 2),
      text: r.content || '',
      type: r.message_type === 'GIFT' ? 'GIFT' : r.message_type === 'SYSTEM' ? 'SYSTEM' : 'CHAT',
      createdAt: r.created_at,
    });

    const loadChat = () => {
      fetchRoomMessagesFromSupabase(GAME_CHAT_ROOM_ID).then((rows) => {
        if (!rows || rows.length === 0) return;
        const mapped = rows.slice(-25).map(mapRow);
        setMessages((prev) => {
          const ids = new Set(prev.map((x) => x.id));
          const merged = [...prev];
          let changed = false;
          for (const m of mapped) {
            if (!ids.has(m.id)) {
              merged.push(m);
              changed = true;
            }
          }
          return changed ? merged.slice(-30) : prev;
        });
      });
    };

    loadChat();
    const pollId = window.setInterval(loadChat, 1000);
    const unsub = subscribeToRoomMessages(GAME_CHAT_ROOM_ID, (row: any) => {
      const msg = mapRow(row);
      setMessages((prev) => (prev.some((x) => x.id === msg.id) ? prev : [...prev.slice(-29), msg]));
    });

    return () => {
      window.clearInterval(pollId);
      unsub();
      micStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  // Chest Cooldown Timer
  useEffect(() => {
    if (chestCooldown <= 0) return;
    const t = window.setTimeout(() => setChestCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [chestCooldown]);

  // Global Open Tables Lobby + Live Presence Count
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const ch = supabase
      .channel('zoralive:rps_arena_global', {
        config: { broadcast: { self: true }, presence: { key: meAsPlayer.id } },
      })
      .on('presence', { event: 'sync' }, () => {
        const state = ch.presenceState();
        const keys = Object.keys(state);
        setOnlineCount(Math.max(2, keys.length));
      })
      .on('broadcast', { event: 'table:open' }, ({ payload }) => {
        if (!payload?.code) return;
        setOpenTables((prev) => {
          const rest = prev.filter((t) => t.code !== payload.code && Date.now() - t.updatedAt < 45_000);
          if (payload.closed) return rest;
          return [{ code: payload.code, host: payload.host, updatedAt: Date.now() }, ...rest].slice(0, 8);
        });
      })
      .on('broadcast', { event: 'room:gift_fx' }, ({ payload }) => {
        if (payload?.gift) {
          setActiveGiftAnim(payload.gift);
          window.setTimeout(() => setActiveGiftAnim(null), 3800);
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await ch.track({ id: meAsPlayer.id, name: meAsPlayer.name, avatar: meAsPlayer.avatar });
        }
      });

    lobbyChRef.current = ch;
    return () => {
      supabase.removeChannel(ch);
      lobbyChRef.current = null;
    };
  }, [user?.id]);

  const appendLocalChat = (sender: DuelPlayer, text: string, type: 'CHAT' | 'GIFT' | 'SYSTEM' = 'CHAT') => {
    setMessages((prev) => [
      ...prev.slice(-29),
      {
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        userId: sender.id,
        name: sender.name,
        avatar: sender.avatar,
        vipLevel: sender.vipLevel || 1,
        wealthLevel: sender.wealthLevel || 3,
        text,
        type,
      },
    ]);
  };

  const resetAndStartMatch = (left: DuelPlayer, right: DuelPlayer, side: 'P1' | 'P2') => {
    setP1(left);
    setP2(right);
    setMySide(side);
    setP1Hearts(MAX_HEARTS);
    setP2Hearts(MAX_HEARTS);
    p1HeartsRef.current = MAX_HEARTS;
    p2HeartsRef.current = MAX_HEARTS;
    setRound(1);
    roundRef.current = 1;
    resolvedRoundRef.current = 0;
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

  const applyRoundResult = (
    rNum: number,
    m1: HandMove,
    m2: HandMove,
    nextH1: number,
    nextH2: number
  ) => {
    if (resolvedRoundRef.current >= rNum) return;
    resolvedRoundRef.current = rNum;

    setShownP1Move(m1);
    setShownP2Move(m2);
    setP1Hearts(nextH1);
    setP2Hearts(nextH2);
    p1HeartsRef.current = nextH1;
    p2HeartsRef.current = nextH2;

    const res = judgeRound(m1, m2);
    if (res === 'DRAW') {
      setStatusToast('🤝 Durang!');
      setHitSide(null);
      playArcadeSfx('draw', soundOnRef.current);
    } else if (res === 'P1') {
      setStatusToast(`💥 ${(p1 || meAsPlayer).name} zarba berdi!`);
      setHitSide('P2');
      playArcadeSfx(mySide === 'P1' ? 'hit' : 'lose', soundOnRef.current);
    } else {
      setStatusToast(`💥 ${p2.name} zarba berdi!`);
      setHitSide('P1');
      playArcadeSfx(mySide === 'P2' ? 'hit' : 'lose', soundOnRef.current);
    }

    setPhase('REVEAL');

    // Bot occasionally drops funny laugh / fire emojis into room chat just like screenshot!
    if (p2.isBot && Math.random() < 0.55) {
      const botReaction = ['😂😂😂😂😂', '🔥🔥🔥', '👏😎', '😱😂'][Math.floor(Math.random() * 4)];
      window.setTimeout(() => appendLocalChat(p2, botReaction), 550);
    }

    window.setTimeout(() => {
      setHitSide(null);
      if (nextH1 <= 0 || nextH2 <= 0) {
        // Match Finished! Award coins & auto-restart next match seamlessly!
        setPhase('MATCH_END');
        const winner = nextH1 > 0 ? p1 || meAsPlayer : p2;
        const didIWin = (mySide === 'P1' && nextH1 > 0) || (mySide === 'P2' && nextH2 > 0);
        setStatusToast(`🏆 ${winner.name} g‘olib! ${didIWin ? '(+300 🪙)' : '(+50 🪙)'}`);
        if (didIWin) playArcadeSfx('winMatch', soundOnRef.current);

        if (user) {
          const prize = didIWin ? 300 : 50;
          const nextCoins = (user.coins || 0) + prize;
          setStoredUser({ ...user, coins: nextCoins });
          syncProfileToSupabase({ id: user.id, coins: nextCoins })
            .then(() => refreshUser())
            .catch(() => {});
          saveWalletLedgerToSupabase(user.id, {
            id: `rps_${Date.now()}`,
            currency: 'COINS',
            amount: prize,
            description: didIWin ? 'Arkada 1v1 g‘alabasi 🏆' : 'Arkada 1v1 ishtiroki',
            created_at: new Date().toISOString(),
          }).catch(() => {});
        }

        appendLocalChat(winner, `🏆 Jangda g‘alaba qozondi! ❤️ ${Math.max(nextH1, nextH2)}`, 'SYSTEM');

        // Auto-start fresh 3-heart match after 2.6s so machine never dies!
        window.setTimeout(() => {
          if (mySide === 'P1' || p2.isBot) {
            if (duelChRef.current && !p2.isBot) {
              duelChRef.current.send({
                type: 'broadcast',
                event: 'duel:start',
                payload: { p1: p1 || meAsPlayer, p2 },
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

  // Connect 2 Real Human Players on a Live Duel Table
  const connectLiveTable = (code: string, side: 'P1' | 'P2') => {
    if (duelChRef.current) {
      supabase.removeChannel(duelChRef.current);
      duelChRef.current = null;
    }
    const clean = code.trim().toUpperCase();
    setTableCode(clean);
    setMySide(side);
    setPartnerModalOpen(false);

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
            payload: { p1: meAsPlayer, p2: { ...payload.guest, isBot: false } },
          });
        }
      })
      .on('broadcast', { event: 'duel:start' }, ({ payload }) => {
        if (!payload?.p1 || !payload?.p2) return;
        const resolvedSide: 'P1' | 'P2' = payload.p1.id === meAsPlayer.id ? 'P1' : 'P2';
        toast(`⚔️ Jonli bellashuv: ${payload.p1.name} vs ${payload.p2.name}!`, 'success');
        resetAndStartMatch(payload.p1, payload.p2, resolvedSide);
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
              payload: { code: clean, host: meAsPlayer },
            });
            toast(`Stol #${clean} ochildi! Do‘stingiz kirishi bilan boshlanadi`, 'info');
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

  // Continuous 5-Second Arcade Countdown Engine
  useEffect(() => {
    if (phase !== 'CHOOSING') return;

    // Bot locks in move naturally at t=3
    if (p2.isBot && !peerPickRef.current && timeLeft === 3) {
      const bm = randomMove();
      peerPickRef.current = bm;
      setPeerPick(bm);
    }

    // Resolve immediately once BOTH players have chosen!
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
  }, [phase, timeLeft, myPick, peerPick, mySide, p2.isBot]);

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
    if (openTables.length > 0) {
      const firstOpen = openTables.find((t) => t.host.id !== meAsPlayer.id);
      if (firstOpen) {
        connectLiveTable(firstOpen.code, 'P2');
        return;
      }
    }
    const pool = onlineCandidates.length > 0 ? onlineCandidates : CHALLENGERS;
    const nextOpp = pool.find((c) => c.id !== p2.id) || pool[0];
    toast(`Yangi raqib: ${nextOpp.name} ⚔️`, 'info');
    resetAndStartMatch(meAsPlayer, { ...nextOpp, isBot: true }, 'P1');
  };

  const sendChatMessage = async (rawText: string) => {
    const clean = rawText.trim();
    if (!clean || !user) return;
    appendLocalChat(meAsPlayer, clean, 'CHAT');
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
    const inviteMsg = `🎮 Tosh-Qaychi-Qog‘oz arkadasiga keling! Stol kodi: #${code}`;
    await sendRoomMessageToSupabase(GAME_CHAT_ROOM_ID, user, inviteMsg, 'SYSTEM').catch(() => {});
    navigator.clipboard?.writeText(`${window.location.origin}/games`).catch(() => {});
    toast(`Chaqiruv yuborildi! Stol: #${code}`, 'success');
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

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#1c162e] text-white relative overflow-hidden select-none">
      <GiftOverlay gift={activeGiftAnim} />

      {/* ===================================================================== */}
      {/* 1. TOP IMMERSIVE GAME-ROOM HEADER (< | Lv | Host | Tasks | 🔥 | •••)  */}
      {/* ===================================================================== */}
      <header className="relative z-30 px-2.5 pt-2.5 pb-1.5 bg-gradient-to-b from-[#3d2c44]/95 to-[#4f344d]/85 backdrop-blur-md flex items-center justify-between gap-2 border-b border-white/10">
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="p-1.5 rounded-full hover:bg-white/10 text-white active:scale-90 transition cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <span className="px-2 py-0.5 rounded-lg bg-black/35 border border-white/15 text-[10px] font-black text-amber-200 shrink-0">
            Lv{user?.wealthLevel || 3}
          </span>

          <div className="min-w-0">
            <div className="text-xs font-black text-white truncate leading-tight">
              {leftP.name} 🦋
            </div>
            <div className="text-[9.5px] font-bold text-white/70 truncate">
              [Arena] #{tableCode} • {leftP.name}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Yellow Tasks Pill Button (Exact Screenshot Match) */}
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

      {/* Quick Top-Right Dropdown Menu */}
      {menuOpen && (
        <div className="absolute top-12 right-3 z-50 w-44 rounded-2xl bg-slate-900/95 border border-white/20 shadow-2xl p-1.5 space-y-1">
          <button
            onClick={() => {
              setHelpOpen(true);
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <HelpCircle className="w-3.5 h-3.5 text-amber-300" /> Qoidalar
          </button>
          <button
            onClick={() => {
              navigator.clipboard?.writeText(window.location.href);
              toast('O‘yin havolasi nusxalandi 📋', 'success');
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5 text-sky-300" /> Havolani nusxalash
          </button>
          <button
            onClick={() => {
              swapAutoChallenger();
              setMenuOpen(false);
            }}
            className="w-full px-3 py-2 rounded-xl hover:bg-white/10 text-left text-xs font-bold flex items-center gap-2 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5 text-emerald-300" /> Raqibni almashtirish
          </button>
        </div>
      )}

      {/* ===================================================================== */}
      {/* 2. UPPER HALF: FULL-BLEED 3D CORAL-RED ARCADE MACHINE                 */}
      {/* ===================================================================== */}
      <section className="relative z-20 w-full bg-gradient-to-b from-[#c95c46] via-[#b44935] to-[#6e2216] border-b-4 border-[#3a0f08] shadow-[0_14px_32px_rgba(0,0,0,0.65)]">
        {/* Cabinet Side Pillars + Recessed CRT Monitor Screen */}
        <div className="px-2.5 pt-1.5">
          <div className="relative rounded-[18px] overflow-hidden border-x-[6px] border-t-[4px] border-b-[6px] border-[#52180e] bg-[#1e153b] shadow-[inset_0_10px_28px_rgba(0,0,0,0.85)]">
            {/* Illustrated Arena Ring Backdrop + Spotlights */}
            <img
              src="/assets/balcony-arena.jpg"
              alt=""
              className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-luminosity"
            />
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'radial-gradient(ellipse at 50% 0%, rgba(196,181,253,0.38) 0%, rgba(67,44,122,0.55) 52%, rgba(22,12,52,0.92) 100%)',
              }}
            />
            {/* Spotlight Beams + Octagon Ring Wireframe */}
            <svg
              viewBox="0 0 400 220"
              className="pointer-events-none absolute inset-0 w-full h-full opacity-45"
              preserveAspectRatio="none"
            >
              <polygon points="80,0 155,0 215,180 40,180" fill="rgba(255,255,255,0.09)" />
              <polygon points="320,0 245,0 185,180 360,180" fill="rgba(255,255,255,0.09)" />
              {/* Octagon Cage Floor */}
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
              {/* Red / Sword / Blue Split Capsule */}
              <div className="flex-1 relative flex items-center rounded-2xl border-2 border-white/90 overflow-visible shadow-[0_6px_16px_rgba(0,0,0,0.5)]">
                {/* Left Red Side */}
                <div
                  className={`flex-1 flex items-center gap-1.5 pl-1.5 pr-4 py-1 rounded-l-[14px] bg-gradient-to-r from-[#eb4034] to-[#d62c2c] transition ${
                    hitSide === 'P1' ? 'brightness-150 scale-[0.98]' : ''
                  }`}
                >
                  <div className="relative shrink-0">
                    <img
                      src={leftP.avatar || '/assets/avatar-abrorbek.jpg'}
                      alt={leftP.name}
                      className="w-9 h-9 rounded-full object-cover border-2 border-white shadow"
                    />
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
                      {leftP.name}
                    </div>
                  </div>
                </div>

                {/* Center Vertical Golden-Hilted Sword Crest */}
                <div className="absolute left-1/2 -translate-x-1/2 -top-2 z-30 pointer-events-none drop-shadow-[0_3px_6px_rgba(0,0,0,0.65)]">
                  <svg viewBox="0 0 36 48" className="w-8 h-10">
                    {/* Blade */}
                    <polygon points="14,6 22,6 24,30 18,38 12,30" fill="#bae6fd" stroke="#0284c7" strokeWidth="2" />
                    <line x1="18" y1="8" x2="18" y2="33" stroke="#ffffff" strokeWidth="1.8" />
                    {/* Gold Guard & Hilt */}
                    <rect x="7" y="28" width="22" height="5" rx="2.5" fill="#fbbf24" stroke="#92400e" strokeWidth="1.6" />
                    <rect x="15" y="33" width="6" height="9" rx="2" fill="#d97706" stroke="#78350f" strokeWidth="1.5" />
                    <circle cx="18" cy="43" r="3.5" fill="#fde047" stroke="#92400e" strokeWidth="1.5" />
                  </svg>
                </div>

                {/* Right Blue Side */}
                <div
                  className={`flex-1 flex items-center justify-end gap-1.5 pr-1.5 pl-4 py-1 rounded-r-[14px] bg-gradient-to-l from-[#3b72e6] to-[#2554c7] text-right transition ${
                    hitSide === 'P2' ? 'brightness-150 scale-[0.98]' : ''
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
                      {p2.name}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPartnerModalOpen(true)}
                    className="relative shrink-0 cursor-pointer"
                    title="Raqib tanlash"
                  >
                    <img
                      src={p2.avatar || '/assets/avatar-jasur.jpg'}
                      alt={p2.name}
                      className="w-9 h-9 rounded-full object-cover border-2 border-white shadow"
                    />
                  </button>
                </div>
              </div>

              {/* ? and 🎵 Circular Glass Buttons on Right */}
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

            {/* HANGING BLUE PENNANT COUNTDOWN FLAG + 2 BIG 3D HANDS */}
            <div className="relative z-10 pt-0.5 pb-2.5 px-3 flex flex-col items-center">
              {/* Blue Shield/Pennant Flag */}
              <div
                className="w-12 h-14 bg-gradient-to-b from-[#4f94f8] to-[#2563eb] border-2 border-sky-200/85 shadow-[0_6px_16px_rgba(29,78,216,0.65)] flex items-center justify-center"
                style={{ clipPath: 'polygon(0 0, 100% 0, 100% 76%, 50% 100%, 0 76%)' }}
              >
                <div className="w-8 h-8 -mt-2 rounded-full border border-dashed border-white/80 flex items-center justify-center">
                  <span className="text-lg font-black text-amber-200 drop-shadow-[0_2px_2px_rgba(0,0,0,0.6)]">
                    {phase === 'CHOOSING' ? timeLeft : '⚔️'}
                  </span>
                </div>
              </div>

              {/* Floating Round Status Pill (Non-blocking!) */}
              {statusToast && (
                <div className="absolute top-14 z-30 px-3 py-0.5 rounded-full bg-slate-950/80 border border-amber-300/60 text-[11px] font-black text-amber-200 shadow-lg">
                  {statusToast}
                </div>
              )}

              {/* 2 Giant Plump 3D Cartoon Hands Rising From Portals */}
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
                  isWinner={phase === 'REVEAL' && judgeRound(shownP1Move, shownP2Move) === 'P1'}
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
                  isWinner={phase === 'REVEAL' && judgeRound(shownP1Move, shownP2Move) === 'P2'}
                />
              </div>
            </div>

            {/* Glowing Purple Horizon Rim at Bottom of Screen */}
            <div className="h-2 bg-gradient-to-r from-[#5b21b6] via-[#a855f7] to-[#5b21b6]" />
          </div>
        </div>

        {/* Instruction Strip on Coral Cabinet Ledge */}
        <div className="text-center py-1.5 text-[10.5px] font-bold text-amber-100/90 tracking-tight">
          {myPick && phase === 'CHOOSING'
            ? '✓ Tanlov qabul qilindi — raqib kutilmoqda...'
            : 'Tugmani tanlang va barmoq topish o‘yinini o‘ynang'}
        </div>

        {/* SLANTED 3D ARCADE CONSOLE DECK (Equalizer Vents + Neon Tray + 3 Tiles) */}
        <div className="px-2.5 pb-2.5 flex items-center gap-2">
          {/* Left 6-Bar Arcade Equalizer */}
          <div className="flex flex-col gap-[3px] p-1.5 rounded-lg bg-[#2a1714] border border-black/50 shrink-0">
            {['bg-slate-400', 'bg-cyan-300', 'bg-teal-400', 'bg-lime-400', 'bg-amber-300', 'bg-orange-400'].map(
              (c, idx) => (
                <span key={idx} className={`w-4 h-1 rounded-2xs ${c}`} />
              )
            )}
          </div>

          {/* Recessed Glowing Aqua Tray with 3 Chunky Arcade Tiles */}
          <div className="flex-1 grid grid-cols-3 gap-2 p-2 rounded-2xl bg-gradient-to-b from-[#67e8f9] via-[#a7f3d0] to-[#38bdf8] border-2 border-[#47160d] shadow-[inset_0_3px_10px_rgba(0,0,0,0.4)]">
            {(
              [
                {
                  move: 'ROCK' as HandMove,
                  cls: 'from-[#e879f9] to-[#c026d3] border-[#86198f] shadow-[0_5px_0_#701a75]',
                },
                {
                  move: 'SCISSORS' as HandMove,
                  cls: 'from-[#a3e635] to-[#65a30d] border-[#3f6212] shadow-[0_5px_0_#365314]',
                },
                {
                  move: 'PAPER' as HandMove,
                  cls: 'from-[#38bdf8] to-[#0284c7] border-[#075985] shadow-[0_5px_0_#0c4a6e]',
                },
              ] as const
            ).map((b) => {
              const active = myPick === b.move;
              return (
                <button
                  key={b.move}
                  type="button"
                  disabled={phase !== 'CHOOSING'}
                  onClick={() => handlePressConsoleButton(b.move)}
                  className={`relative py-2 rounded-xl bg-gradient-to-b border-2 flex items-center justify-center transition-all cursor-pointer ${
                    b.cls
                  } ${
                    active
                      ? 'translate-y-[4px] shadow-none ring-2 ring-white brightness-110'
                      : 'active:translate-y-[4px] active:shadow-none hover:brightness-105'
                  }`}
                >
                  <ConsoleButtonGlyph kind={b.move} />
                  {active && (
                    <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-white text-slate-950 text-[9px] font-black flex items-center justify-center">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right 6-Bar Arcade Equalizer */}
          <div className="flex flex-col gap-[3px] p-1.5 rounded-lg bg-[#2a1714] border border-black/50 shrink-0">
            {['bg-slate-400', 'bg-cyan-300', 'bg-teal-400', 'bg-lime-400', 'bg-amber-300', 'bg-orange-400'].map(
              (c, idx) => (
                <span key={idx} className={`w-4 h-1 rounded-2xs ${c}`} />
              )
            )}
          </div>
        </div>

        {/* Arcade Coin Slot Lip */}
        <div className="h-2.5 bg-[#4a160e] flex items-center justify-center">
          <div className="w-36 h-1 rounded-full bg-amber-200/35" />
        </div>
      </section>

      {/* ===================================================================== */}
      {/* 3. LOWER HALF: TWILIGHT VOICE SEATS + CHEST + RECRUIT + VIP CHAT      */}
      {/* ===================================================================== */}
      <section className="relative flex-1 flex flex-col justify-between px-3 pt-2.5 pb-2 overflow-hidden bg-gradient-to-b from-[#352b47] via-[#4a3e5e] to-[#2c253d]">
        {/* Atmospheric Silhouette Backdrop */}
        <img
          src="/assets/stage-galaxy.jpg"
          alt=""
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-20 mix-blend-screen"
        />

        {/* 5-SEAT VOICE & QUEUE ROW + TREASURE CHEST */}
        <div className="relative z-10 flex items-start justify-between gap-1.5">
          <div className="flex items-start gap-2.5 overflow-x-auto no-scrollbar py-0.5">
            {/* Button 0: Cyan Invite / Partner Picker Circle */}
            <button
              type="button"
              onClick={() => setPartnerModalOpen(true)}
              className="w-11 h-11 rounded-full bg-gradient-to-br from-[#2dd4bf] to-[#06b6d4] text-white flex items-center justify-center shadow-lg shrink-0 active:scale-95 transition cursor-pointer"
              title="Sherik tanlash"
            >
              <UserPlus className="w-5 h-5" />
            </button>

            {/* Seat 1: Player 2 / Challenger */}
            <div className="flex flex-col items-center w-12 shrink-0">
              <div className="relative">
                <img
                  src={p2.avatar || '/assets/avatar-jasur.jpg'}
                  alt={p2.name}
                  className="w-11 h-11 rounded-full object-cover border-2 border-white/80 shadow"
                />
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-purple-500 border border-white flex items-center justify-center text-[8px]">
                  🎙️
                </span>
              </div>
              <span className="text-[9.5px] font-black text-white truncate w-full text-center mt-1">
                {p2.name}
              </span>
            </div>

            {/* Seat 2: You (Owner) */}
            <div className="flex flex-col items-center w-12 shrink-0">
              <div className="relative">
                <img
                  src={leftP.avatar || '/assets/avatar-abrorbek.jpg'}
                  alt={leftP.name}
                  className="w-11 h-11 rounded-full object-cover border-2 border-amber-300 shadow"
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

            {/* Seat 3: Spectator / Queue Mic Seat */}
            <button
              type="button"
              onClick={() => {
                if (seat3) setSeat3(null);
                else {
                  const pick = (onlineCandidates[1] || CHALLENGERS[1]);
                  setSeat3(pick);
                  toast(`${pick.name} navbat o‘rindig‘iga o‘tirdi`, 'info');
                }
              }}
              className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/15 border border-white/20 flex items-center justify-center shrink-0 overflow-hidden cursor-pointer"
              title="Navbat o‘rindig‘i"
            >
              {seat3 ? (
                <img src={seat3.avatar} alt={seat3.name} className="w-full h-full object-cover" />
              ) : (
                <Mic className="w-4 h-4 text-white/45" />
              )}
            </button>

            {/* Seat 4: Spectator / Queue Mic Seat */}
            <button
              type="button"
              onClick={() => {
                if (seat4) setSeat4(null);
                else {
                  const pick = (onlineCandidates[2] || CHALLENGERS[2]);
                  setSeat4(pick);
                  toast(`${pick.name} navbat o‘rindig‘iga o‘tirdi`, 'info');
                }
              }}
              className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/15 border border-white/20 flex items-center justify-center shrink-0 overflow-hidden cursor-pointer"
              title="Navbat o‘rindig‘i"
            >
              {seat4 ? (
                <img src={seat4.avatar} alt={seat4.name} className="w-full h-full object-cover" />
              ) : (
                <Mic className="w-4 h-4 text-white/45" />
              )}
            </button>
          </div>

          {/* Top-Right Golden Treasure Chest Widget */}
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

        {/* MIDDLE CHAT STREAM + RIGHT FLOATING GIFT BOX & "> RECRUIT" PILL */}
        <div className="relative z-10 flex-1 flex items-end justify-between gap-2 my-2 min-h-[120px]">
          {/* Scrolling VIP Chat Bubbles (Exact Screenshot Style) */}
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
                    😂😂😂😂😂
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

          {/* Right Floating Diamond Box + Coral "> Chaqirish" (Recruit) Button */}
          <div className="flex flex-col items-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setGiftDrawerOpen(true)}
              className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-400 via-purple-500 to-pink-500 border border-white/40 flex flex-col items-center justify-center shadow-lg active:scale-95 transition cursor-pointer"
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

        {/* Emoji Quick Picker Strip */}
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
        {/* 4. BOTTOM 6-CONTROL GAME-ROOM DOCK (EXACT SCREENSHOT FOOTER)        */}
        {/* =================================================================== */}
        <footer className="relative z-20 pt-1 pb-1 flex items-center gap-1.5">
          {/* 1. Mic Toggle */}
          <button
            type="button"
            onClick={toggleMicrophone}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition cursor-pointer ${
              micOn ? 'bg-emerald-500 text-white shadow' : 'bg-black/35 text-white/80 border border-white/15'
            }`}
          >
            {micOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
          </button>

          {/* 2. "Gaplashing..." Pill Input + Emoji Face */}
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

          {/* 3. Glowing Coral Gift Circle */}
          <button
            type="button"
            onClick={() => setGiftDrawerOpen(true)}
            className="w-9 h-9 rounded-full bg-gradient-to-br from-[#fb923c] to-[#f43f5e] text-white flex items-center justify-center shadow-md shrink-0 active:scale-90 transition cursor-pointer"
            title="Sovg‘a yuborish"
          >
            <Gift className="w-4 h-4" />
          </button>

          {/* 4. Quick Laugh / Chat Reaction */}
          <button
            type="button"
            onClick={() => sendChatMessage('😂😂😂😂😂')}
            className="w-9 h-9 rounded-full bg-black/35 border border-white/15 text-white/85 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
            title="Tezkor kulgi"
          >
            <MessageSquare className="w-4 h-4" />
          </button>

          {/* 5. Partner / Table Selector */}
          <button
            type="button"
            onClick={() => setPartnerModalOpen(true)}
            className="w-9 h-9 rounded-full bg-black/35 border border-white/15 text-white/85 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
            title="Sherik tanlash"
          >
            <UserPlus className="w-4 h-4" />
          </button>

          {/* 6. Next Challenger / Instant Rematch */}
          <button
            type="button"
            onClick={swapAutoChallenger}
            className="w-9 h-9 rounded-full bg-black/35 border border-white/15 text-amber-300 flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer"
            title="Yangi raqib"
          >
            <Gamepad2 className="w-4 h-4" />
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
          const catalogRes = await api<{ gifts: GiftItem[] }>('/store/gifts').catch(() => ({ gifts: [] as GiftItem[] }));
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
      {/* PARTNER & LIVE TABLE PICKER MODAL                                     */}
      {/* ===================================================================== */}
      {partnerModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={() => setPartnerModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-slate-900 border border-white/20 rounded-3xl p-4 text-white space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">⚔️ Sherik tanlash yoki Do‘st bilan o‘ynash</h3>
              <button onClick={() => setPartnerModalOpen(false)} className="p-1 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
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
                <Zap className="w-3.5 h-3.5 fill-current" /> Avto Raqib
              </button>
              <button
                type="button"
                onClick={() => connectLiveTable(String(Math.floor(1000 + Math.random() * 9000)), 'P1')}
                className="py-2.5 rounded-2xl bg-sky-500 text-white text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" /> Stol ochish
              </button>
            </div>

            <div className="flex gap-2">
              <input
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                placeholder="Do‘stingiz stol kodi (masalan: 4821)"
                className="flex-1 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white placeholder:text-white/40 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  if (joinInput.trim()) connectLiveTable(joinInput.trim(), 'P2');
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black cursor-pointer"
              >
                Kirish
              </button>
            </div>

            {openTables.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-black text-emerald-400">🟢 Ochiq do‘st stollari:</div>
                {openTables.map((tb) => (
                  <div key={tb.code} className="flex items-center justify-between bg-white/5 rounded-xl px-3 py-2">
                    <div className="flex items-center gap-2">
                      <Avatar src={tb.host.avatar} name={tb.host.name} size="xs" />
                      <span className="text-xs font-bold">{tb.host.name} (#{tb.code})</span>
                    </div>
                    <button
                      onClick={() => connectLiveTable(tb.code, 'P2')}
                      className="px-3 py-1 rounded-full bg-emerald-500 text-slate-950 text-[11px] font-black cursor-pointer"
                    >
                      Qo‘shilish
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold text-white/65">Sherikni tanlab darhol boshlash:</div>
              <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
                {onlineCandidates.map((c) => (
                  <div key={c.id} className="flex items-center justify-between bg-white/5 rounded-xl px-3 py-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar src={c.avatar} name={c.name} size="xs" vipLevel={c.vipLevel} />
                      <span className="text-xs font-bold truncate">{c.name}</span>
                    </div>
                    <button
                      onClick={() => {
                        setPartnerModalOpen(false);
                        resetAndStartMatch(meAsPlayer, { ...c, isBot: true }, 'P1');
                      }}
                      className="px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-black cursor-pointer"
                    >
                      O‘ynash
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DAILY TASKS MODAL ("Vazifa" Yellow Top Button)                        */}
      {/* ===================================================================== */}
      {tasksOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setTasksOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-slate-900 border border-amber-400/35 rounded-3xl p-4 text-white space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-black text-amber-300 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4" /> O‘yin vazifalari
              </span>
              <button onClick={() => setTasksOpen(false)} className="p-1 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-2">
              {tasksList.map((t) => (
                <div key={t.id} className="flex items-center justify-between bg-white/5 rounded-2xl px-3 py-2.5">
                  <div className="min-w-0 pr-2">
                    <div className="text-xs font-bold truncate">
                      {t.icon} {t.title}
                    </div>
                    <div className="text-[10px] font-black text-amber-300">+{t.reward} 🪙</div>
                  </div>
                  <button
                    disabled={t.claimed}
                    onClick={async () => {
                      try {
                        await api('/tasks/claim', { method: 'POST', body: JSON.stringify({ code: t.code }) });
                        await refreshUser();
                        openTasksDrawer();
                        toast(`+${t.reward} 🪙 olindi!`, 'success');
                      } catch (e: any) {
                        toast(e.message, 'info');
                      }
                    }}
                    className={`px-3 py-1 rounded-full text-[10.5px] font-black shrink-0 cursor-pointer ${
                      t.claimed ? 'bg-white/10 text-white/40' : 'bg-amber-400 text-slate-950'
                    }`}
                  >
                    {t.claimed ? <CheckCircle2 className="w-3.5 h-3.5" /> : 'Olish'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* RULES MODAL (?)                                                       */}
      {/* ===================================================================== */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-slate-900 border border-white/20 rounded-3xl p-5 text-white space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-amber-300">🎮 Arkada qoidalari</h3>
              <button onClick={() => setHelpOpen(false)} className="p-1 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="text-xs text-slate-200 space-y-1.5 font-medium">
              <li>• Har bir o‘yinchida <b>3 ta ❤️ yurak</b> bor.</li>
              <li>• 5 soniya ichida 3 ta 3D tugmadan birini bosing:</li>
              <li>• ✊ <b>Pushti (Tosh)</b> → ✌️ Qaychini yengadi</li>
              <li>• ✌️ <b>Yashil (Qaychi)</b> → 🖐️ Qog‘ozni yengadi</li>
              <li>• 🖐️ <b>Havorang (Qog‘oz)</b> → ✊ Toshni yengadi</li>
              <li>• 3 ta yurakni tugatgan g‘olib <b>+300 🪙</b> oladi va keyingi jang avtomatik boshlanadi!</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
