import React, { useEffect, useRef, useState } from 'react';
import {
  HelpCircle,
  Volume2,
  VolumeX,
  UserPlus,
  Zap,
  Users,
  Send,
  Trophy,
  RotateCcw,
  Shuffle,
  X,
  Copy,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import {
  fetchAllProfilesFromSupabase,
  syncProfileToSupabase,
  saveWalletLedgerToSupabase,
} from '../lib/supabaseSync';
import { setStoredUser } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { Avatar } from './Avatar';

type HandMove = 'ROCK' | 'SCISSORS' | 'PAPER';

interface DuelPlayer {
  id: string;
  name: string;
  avatar: string;
  vipLevel?: number;
  isBot?: boolean;
}

interface OpenTable {
  code: string;
  host: DuelPlayer;
  updatedAt: number;
}

interface DuelChatMsg {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  vipLevel?: number;
  text: string;
}

const ROUND_SECONDS = 5;
const MAX_HEARTS = 3;
const QUICK_EMOJIS = ['😂', '🔥', '😎', '👏', '😱', '🤝'];

const FALLBACK_CHALLENGERS: DuelPlayer[] = [
  { id: 'bot_mourad', name: 'MOURAD', avatar: '/assets/avatar-jasur.jpg', vipLevel: 9, isBot: true },
  { id: 'bot_madina', name: 'Madina ✨', avatar: '/assets/avatar-madina.jpg', vipLevel: 10, isBot: true },
  { id: 'bot_sardor', name: 'Sardor 👑', avatar: '/assets/avatar-sardor.jpg', vipLevel: 8, isBot: true },
  { id: 'bot_laylo', name: 'Laylo 🦋', avatar: '/assets/avatar-laylo.jpg', vipLevel: 7, isBot: true },
];

function randomMove(): HandMove {
  const arr: HandMove[] = ['ROCK', 'SCISSORS', 'PAPER'];
  return arr[Math.floor(Math.random() * arr.length)];
}

/**
 * Returns 'P1' | 'P2' | 'DRAW'
 */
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

// Lightweight WebAudio arcade sound synthesizer (zero external audio file failures)
function playArcadeTone(
  kind: 'tick' | 'pick' | 'hit' | 'lose' | 'draw' | 'winMatch',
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
      osc.frequency.setValueAtTime(660, now);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.start(now);
      osc.stop(now + 0.08);
    } else if (kind === 'pick') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.11);
      gain.gain.setValueAtTime(0.11, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.start(now);
      osc.stop(now + 0.12);
    } else if (kind === 'hit') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(440, now);
      osc.frequency.exponentialRampToValueAtTime(880, now + 0.18);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      osc.start(now);
      osc.stop(now + 0.22);
    } else if (kind === 'lose') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.25);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.start(now);
      osc.stop(now + 0.26);
    } else if (kind === 'draw') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.setValueAtTime(420, now + 0.14);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.start(now);
      osc.stop(now + 0.16);
    } else if (kind === 'winMatch') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(523, now);
      osc.frequency.setValueAtTime(659, now + 0.1);
      osc.frequency.setValueAtTime(784, now + 0.2);
      osc.frequency.setValueAtTime(1046, now + 0.3);
      gain.gain.setValueAtTime(0.13, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
      osc.start(now);
      osc.stop(now + 0.5);
    }
    setTimeout(() => ctx.close().catch(() => {}), 700);
  } catch {
    // ignore audio restrictions
  }
}

/**
 * Custom 3D-shaded Cartoon Hand rising from arcade portal (matches reference screenshot!)
 */
const ArcadeCartoonHand: React.FC<{
  move: HandMove;
  shaking: boolean;
  mirrored?: boolean;
  winnerGlow?: boolean;
}> = ({ move, shaking, mirrored = false, winnerGlow = false }) => {
  const uid = React.useId().replace(/:/g, '');
  const mainGrad = `skinMain_${uid}`;
  const shadeGrad = `skinShade_${uid}`;

  return (
    <div
      className={`relative flex flex-col items-center select-none transition-transform duration-300 ${
        shaking ? 'animate-bounce' : 'scale-105'
      }`}
      style={{ transform: mirrored ? 'scaleX(-1)' : undefined }}
    >
      {winnerGlow && (
        <div className="absolute -inset-3 rounded-full bg-amber-400/35 blur-xl animate-pulse pointer-events-none" />
      )}

      {/* Hand SVG */}
      <svg viewBox="0 0 120 135" className="w-24 h-28 sm:w-28 sm:h-32 drop-shadow-[0_8px_12px_rgba(0,0,0,0.55)] relative z-10">
        <defs>
          <linearGradient id={mainGrad} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#ffd6b0" />
            <stop offset="55%" stopColor="#f6b483" />
            <stop offset="100%" stopColor="#de8c59" />
          </linearGradient>
          <linearGradient id={shadeGrad} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#eab082" />
            <stop offset="100%" stopColor="#c97847" />
          </linearGradient>
        </defs>

        {/* Wrist stem rising from portal */}
        <rect x="38" y="88" width="44" height="44" rx="14" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="3" />

        {move === 'ROCK' && (
          <g>
            {/* Palm base */}
            <rect x="24" y="42" width="72" height="56" rx="24" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="3" />
            {/* 4 curled fingers */}
            <rect x="25" y="34" width="18" height="30" rx="9" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            <rect x="43" y="30" width="18" height="32" rx="9" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            <rect x="61" y="32" width="18" height="31" rx="9" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            <rect x="78" y="37" width="17" height="28" rx="8.5" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            {/* Thumb tucked across front */}
            <path
              d="M28 66 Q56 56 76 68 Q78 80 56 82 Q30 82 28 66 Z"
              fill={`url(#${mainGrad})`}
              stroke="#8c4a27"
              strokeWidth="3"
            />
          </g>
        )}

        {move === 'SCISSORS' && (
          <g>
            {/* V-shaped Index & Middle fingers raised high */}
            <g transform="rotate(-13 46 62)">
              <rect x="35" y="6" width="20" height="58" rx="10" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="3" />
            </g>
            <g transform="rotate(13 68 62)">
              <rect x="57" y="6" width="20" height="58" rx="10" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="3" />
            </g>
            {/* Palm */}
            <rect x="26" y="48" width="68" height="50" rx="22" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="3" />
            {/* Curled ring & pinky */}
            <rect x="64" y="46" width="16" height="26" rx="8" fill={`url(#${shadeGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            <rect x="79" y="50" width="15" height="24" rx="7.5" fill={`url(#${shadeGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            {/* Thumb */}
            <path
              d="M28 66 Q52 54 68 68 Q68 80 48 82 Q28 80 28 66 Z"
              fill={`url(#${mainGrad})`}
              stroke="#8c4a27"
              strokeWidth="3"
            />
          </g>
        )}

        {move === 'PAPER' && (
          <g>
            {/* 5 open spread fingers */}
            <g transform="rotate(-24 30 68)">
              <rect x="14" y="34" width="17" height="44" rx="8.5" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            </g>
            <g transform="rotate(-9 44 58)">
              <rect x="34" y="12" width="17" height="52" rx="8.5" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            </g>
            <rect x="52" y="7" width="17" height="56" rx="8.5" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            <g transform="rotate(9 76 58)">
              <rect x="69" y="13" width="17" height="51" rx="8.5" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            </g>
            <g transform="rotate(21 90 66)">
              <rect x="84" y="24" width="15" height="44" rx="7.5" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="2.8" />
            </g>
            {/* Open Palm */}
            <rect x="27" y="46" width="66" height="52" rx="22" fill={`url(#${mainGrad})`} stroke="#8c4a27" strokeWidth="3" />
            <path d="M40 68 Q60 60 78 70" fill="none" stroke="#b96d40" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        )}
      </svg>

      {/* Dark Purple Portal Hole at Bottom */}
      <div className="-mt-4 w-24 h-6 rounded-full bg-[#1a0b3b] border-2 border-indigo-400/45 shadow-[inset_0_4px_10px_rgba(0,0,0,0.95),0_0_14px_rgba(139,92,246,0.45)]" />
    </div>
  );
};

/**
 * White Silhouette Icons for the 3 Arcade Console Push-Buttons
 */
const ButtonHandGlyph: React.FC<{ kind: HandMove }> = ({ kind }) => {
  if (kind === 'ROCK') {
    return (
      <svg viewBox="0 0 64 64" className="w-11 h-11 drop-shadow-[0_2px_4px_rgba(0,0,0,0.28)]">
        <path
          fill="#ffffff"
          d="M18 24a6 6 0 0 1 11-3 6 6 0 0 1 11 0 6 6 0 0 1 10 4v11c0 11-8 18-19 18S13 47 13 36v-6a6 6 0 0 1 5-6zm4 12h18a4 4 0 0 0 0-8H22a4 4 0 0 0 0 8z"
        />
      </svg>
    );
  }
  if (kind === 'SCISSORS') {
    return (
      <svg viewBox="0 0 64 64" className="w-11 h-11 drop-shadow-[0_2px_4px_rgba(0,0,0,0.28)]">
        <path
          fill="#ffffff"
          d="M25 8a5.5 5.5 0 0 1 5.3 4.1L33 24l3.2-11.9a5.5 5.5 0 1 1 10.6 2.8L42.5 31H45a6 6 0 0 1 6 6v5c0 9.9-8.1 16-18 16s-18-6.1-18-16v-5a6 6 0 0 1 6-6h2.2L19.7 14.9A5.5 5.5 0 0 1 25 8z"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 64 64" className="w-11 h-11 drop-shadow-[0_2px_4px_rgba(0,0,0,0.28)]">
      <path
        fill="#ffffff"
        d="M31 7a4 4 0 0 1 4 4v15h2V12a4 4 0 1 1 8 0v15h2V17a3.8 3.8 0 1 1 7.6 0v21c0 11-8.5 19-19.6 19-9.5 0-16.8-5.5-19.8-14.2l-3.7-10.5a4 4 0 0 1 7.4-2.8L21 35V12a4 4 0 1 1 8 0v14h2V11a4 4 0 0 1 4-4z"
      />
    </svg>
  );
};

export const RpsArcadeGame: React.FC = () => {
  const { user, refreshUser, toast } = useAuth();

  // Audio & Help
  const [soundOn, setSoundOn] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);

  // Matchmaking & Players
  const [phase, setPhase] = useState<'IDLE' | 'SEARCHING' | 'WAITING_PARTNER' | 'CHOOSING' | 'REVEAL' | 'FINISHED'>('IDLE');
  const [tableCode, setTableCode] = useState<string | null>(null);
  const [joinInput, setJoinInput] = useState('');
  const [openTables, setOpenTables] = useState<OpenTable[]>([]);
  const [onlineCandidates, setOnlineCandidates] = useState<DuelPlayer[]>([]);

  // P1 is Left (Red), P2 is Right (Blue)
  const [p1, setP1] = useState<DuelPlayer | null>(null);
  const [p2, setP2] = useState<DuelPlayer | null>(null);
  const [mySide, setMySide] = useState<'P1' | 'P2'>('P1');

  // Round & Hearts State
  const [round, setRound] = useState(1);
  const [timeLeft, setTimeLeft] = useState(ROUND_SECONDS);
  const [p1Hearts, setP1Hearts] = useState(MAX_HEARTS);
  const [p2Hearts, setP2Hearts] = useState(MAX_HEARTS);
  const [myPick, setMyPick] = useState<HandMove | null>(null);
  const [peerPick, setPeerPick] = useState<HandMove | null>(null);
  const [shownP1Move, setShownP1Move] = useState<HandMove>('ROCK');
  const [shownP2Move, setShownP2Move] = useState<HandMove>('ROCK');
  const [roundBanner, setRoundBanner] = useState<string>('');
  const [hitSide, setHitSide] = useState<'P1' | 'P2' | null>(null);
  const [rewarded, setRewarded] = useState(false);

  // Live Lounge Chat / Emojis below arcade cabinet
  const [chatMsgs, setChatMsgs] = useState<DuelChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');

  // Refs for realtime callbacks
  const lobbyChRef = useRef<any>(null);
  const queueChRef = useRef<any>(null);
  const duelChRef = useRef<any>(null);
  const searchTimeoutRef = useRef<number | null>(null);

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
    avatar: user?.avatar || '',
    vipLevel: user?.vipLevel || 0,
  };

  // Load real ZoraLive profiles for partner selection & smart auto-match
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
            avatar: u.avatar,
            vipLevel: u.vipLevel,
            isBot: true, // Used when challenged offline/solo
          }));
        setOnlineCandidates(others.length > 0 ? others : FALLBACK_CHALLENGERS);
      })
      .catch(() => setOnlineCandidates(FALLBACK_CHALLENGERS));
  }, [user?.id]);

  // 1. Global Open Tables Lobby (`zoralive:rps_lobby`)
  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const ch = supabase
      .channel('zoralive:rps_lobby', { config: { broadcast: { self: true } } })
      .on('broadcast', { event: 'table:announce' }, ({ payload }) => {
        if (!payload?.code) return;
        setOpenTables((prev) => {
          const rest = prev.filter((t) => t.code !== payload.code && Date.now() - t.updatedAt < 40_000);
          if (payload.closed) return rest;
          return [{ code: payload.code, host: payload.host, updatedAt: Date.now() }, ...rest].slice(0, 8);
        });
      })
      .subscribe();
    lobbyChRef.current = ch;

    const cleanId = window.setInterval(() => {
      setOpenTables((prev) => prev.filter((t) => Date.now() - t.updatedAt < 40_000));
    }, 8000);

    return () => {
      window.clearInterval(cleanId);
      supabase.removeChannel(ch);
      lobbyChRef.current = null;
    };
  }, []);

  // Keep announcing table while waiting for real partner
  useEffect(() => {
    if (phase !== 'WAITING_PARTNER' || !tableCode || mySide !== 'P1') return;
    const announce = () => {
      lobbyChRef.current?.send({
        type: 'broadcast',
        event: 'table:announce',
        payload: { code: tableCode, host: meAsPlayer },
      });
    };
    announce();
    const id = window.setInterval(announce, 4000);
    return () => {
      window.clearInterval(id);
      lobbyChRef.current?.send({
        type: 'broadcast',
        event: 'table:announce',
        payload: { code: tableCode, closed: true },
      });
    };
  }, [phase, tableCode, mySide, user?.id]);

  const cleanupChannels = () => {
    if (searchTimeoutRef.current) {
      window.clearTimeout(searchTimeoutRef.current);
      searchTimeoutRef.current = null;
    }
    if (queueChRef.current) {
      supabase.removeChannel(queueChRef.current);
      queueChRef.current = null;
    }
    if (duelChRef.current) {
      supabase.removeChannel(duelChRef.current);
      duelChRef.current = null;
    }
  };

  useEffect(() => {
    return () => cleanupChannels();
  }, []);

  const pushChat = (sender: DuelPlayer, text: string) => {
    setChatMsgs((prev) => [
      ...prev.slice(-14),
      {
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        senderId: sender.id,
        senderName: sender.name,
        senderAvatar: sender.avatar,
        vipLevel: sender.vipLevel,
        text,
      },
    ]);
  };

  // Start a clean Round 1
  const beginDuelMatch = (left: DuelPlayer, right: DuelPlayer, side: 'P1' | 'P2') => {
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
    setRoundBanner('');
    setHitSide(null);
    setRewarded(false);
    setTimeLeft(ROUND_SECONDS);
    setPhase('CHOOSING');
  };

  // Apply authoritative round resolution (used by both P1 & P2)
  const applyRoundResolution = (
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

    const outcome = judgeRound(m1, m2);
    if (outcome === 'DRAW') {
      setRoundBanner('🤝 Durang! Qayta raund');
      setHitSide(null);
      playArcadeTone('draw', soundOnRef.current);
    } else if (outcome === 'P1') {
      setRoundBanner('💥 Chap tomon zarba berdi! (-1 ❤️)');
      setHitSide('P2');
      playArcadeTone(mySide === 'P1' ? 'hit' : 'lose', soundOnRef.current);
    } else {
      setRoundBanner('💥 O‘ng tomon zarba berdi! (-1 ❤️)');
      setHitSide('P1');
      playArcadeTone(mySide === 'P2' ? 'hit' : 'lose', soundOnRef.current);
    }

    setPhase('REVEAL');

    window.setTimeout(() => {
      setHitSide(null);
      if (nextH1 <= 0 || nextH2 <= 0) {
        setPhase('FINISHED');
      } else if (mySide === 'P1' || p2?.isBot) {
        // Host / Solo advances to next round
        const nextR = rNum + 1;
        if (duelChRef.current && !p2?.isBot) {
          duelChRef.current.send({
            type: 'broadcast',
            event: 'duel:next',
            payload: { round: nextR },
          });
        }
        startNextRound(nextR);
      }
    }, 2200);
  };

  const startNextRound = (nextR: number) => {
    setRound(nextR);
    roundRef.current = nextR;
    setMyPick(null);
    setPeerPick(null);
    myPickRef.current = null;
    peerPickRef.current = null;
    setShownP1Move('ROCK');
    setShownP2Move('ROCK');
    setRoundBanner('');
    setTimeLeft(ROUND_SECONDS);
    setPhase('CHOOSING');
  };

  // Connect to a Live 2-Player Supabase Duel Channel
  const joinLiveDuelChannel = (code: string, side: 'P1' | 'P2', initialOpponent?: DuelPlayer) => {
    if (duelChRef.current) {
      supabase.removeChannel(duelChRef.current);
      duelChRef.current = null;
    }
    const cleanCode = code.trim().toUpperCase();
    setTableCode(cleanCode);
    setMySide(side);

    if (!isSupabaseConfigured) {
      // Offline fallback -> bot challenger
      const bot = initialOpponent || FALLBACK_CHALLENGERS[0];
      beginDuelMatch(meAsPlayer, { ...bot, isBot: true }, 'P1');
      return;
    }

    const ch = supabase
      .channel(`zoralive:rps_duel_${cleanCode}`, {
        config: { broadcast: { self: true }, presence: { key: meAsPlayer.id } },
      })
      .on('broadcast', { event: 'duel:join' }, ({ payload }) => {
        if (!payload?.guest || payload.guest.id === meAsPlayer.id) return;
        if (side === 'P1') {
          const guest: DuelPlayer = payload.guest;
          ch.send({
            type: 'broadcast',
            event: 'duel:start',
            payload: { p1: meAsPlayer, p2: guest },
          });
        }
      })
      .on('broadcast', { event: 'duel:start' }, ({ payload }) => {
        if (!payload?.p1 || !payload?.p2) return;
        const myResolvedSide: 'P1' | 'P2' = payload.p1.id === meAsPlayer.id ? 'P1' : 'P2';
        beginDuelMatch(payload.p1, payload.p2, myResolvedSide);
      })
      .on('broadcast', { event: 'duel:pick' }, ({ payload }) => {
        if (!payload || payload.senderId === meAsPlayer.id) return;
        if (payload.round !== roundRef.current) return;
        peerPickRef.current = payload.move;
        setPeerPick(payload.move);
      })
      .on('broadcast', { event: 'duel:resolve' }, ({ payload }) => {
        if (!payload) return;
        applyRoundResolution(
          payload.round,
          payload.p1Move,
          payload.p2Move,
          payload.p1Hearts,
          payload.p2Hearts
        );
      })
      .on('broadcast', { event: 'duel:next' }, ({ payload }) => {
        if (!payload?.round || payload.round <= roundRef.current) return;
        startNextRound(payload.round);
      })
      .on('broadcast', { event: 'duel:chat' }, ({ payload }) => {
        if (!payload?.text || payload.sender?.id === meAsPlayer.id) return;
        pushChat(payload.sender, payload.text);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          if (side === 'P2') {
            ch.send({
              type: 'broadcast',
              event: 'duel:join',
              payload: { guest: meAsPlayer },
            });
          } else if (initialOpponent && !initialOpponent.isBot) {
            // Auto-matched P1 starts immediately once subscribed
            window.setTimeout(() => {
              ch.send({
                type: 'broadcast',
                event: 'duel:start',
                payload: { p1: meAsPlayer, p2: initialOpponent },
              });
            }, 350);
          }
        }
      });

    duelChRef.current = ch;
  };

  // MODE 1: AUTO-MATCHMAKING ("⚡ Avto Sherik")
  const startAutoMatchmaking = () => {
    cleanupChannels();
    setPartnerModalOpen(false);
    setPhase('SEARCHING');
    setP1(meAsPlayer);
    setP2(null);

    const pickSmartBotFallback = () => {
      if (queueChRef.current) {
        supabase.removeChannel(queueChRef.current);
        queueChRef.current = null;
      }
      const pool = onlineCandidates.length > 0 ? onlineCandidates : FALLBACK_CHALLENGERS;
      const chosen = { ...pool[Math.floor(Math.random() * pool.length)], isBot: true };
      toast(`Sherik topildi: ${chosen.name}! ⚔️`, 'success');
      beginDuelMatch(meAsPlayer, chosen, 'P1');
    };

    if (!isSupabaseConfigured) {
      searchTimeoutRef.current = window.setTimeout(pickSmartBotFallback, 1600);
      return;
    }

    let matched = false;
    const qCh = supabase
      .channel('zoralive:rps_queue', { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'seek' }, ({ payload }) => {
        if (matched || !payload?.player || payload.player.id === meAsPlayer.id) return;
        matched = true;
        if (searchTimeoutRef.current) window.clearTimeout(searchTimeoutRef.current);
        const other: DuelPlayer = { ...payload.player, isBot: false };
        const sortedIds = [meAsPlayer.id, other.id].sort();
        const sharedCode = `M_${sortedIds.join('_').replace(/[^a-zA-Z0-9]/g, '').slice(-10)}`;
        const amP1 = sortedIds[0] === meAsPlayer.id;

        qCh.send({
          type: 'broadcast',
          event: 'paired',
          payload: { targetId: other.id, partner: meAsPlayer, code: sharedCode },
        });

        window.setTimeout(() => {
          supabase.removeChannel(qCh);
          queueChRef.current = null;
          toast(`Jonli raqib topildi: ${other.name}! ⚔️`, 'success');
          joinLiveDuelChannel(sharedCode, amP1 ? 'P1' : 'P2', other);
        }, 150);
      })
      .on('broadcast', { event: 'paired' }, ({ payload }) => {
        if (matched || payload?.targetId !== meAsPlayer.id || !payload?.partner) return;
        matched = true;
        if (searchTimeoutRef.current) window.clearTimeout(searchTimeoutRef.current);
        const other: DuelPlayer = { ...payload.partner, isBot: false };
        const sortedIds = [meAsPlayer.id, other.id].sort();
        const amP1 = sortedIds[0] === meAsPlayer.id;
        supabase.removeChannel(qCh);
        queueChRef.current = null;
        toast(`Jonli raqib topildi: ${other.name}! ⚔️`, 'success');
        joinLiveDuelChannel(payload.code, amP1 ? 'P1' : 'P2', other);
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          qCh.send({ type: 'broadcast', event: 'seek', payload: { player: meAsPlayer } });
        }
      });

    queueChRef.current = qCh;
    searchTimeoutRef.current = window.setTimeout(() => {
      if (!matched) pickSmartBotFallback();
    }, 2800);
  };

  // MODE 2: CREATE / JOIN PARTNER TABLE ("👥 Sherik Tanlash")
  const createFriendTable = () => {
    cleanupChannels();
    setPartnerModalOpen(false);
    const code = String(Math.floor(1000 + Math.random() * 9000));
    setP1(meAsPlayer);
    setP2(null);
    setPhase('WAITING_PARTNER');
    joinLiveDuelChannel(code, 'P1');
    toast(`Stol ochildi! Kod: ${code}`, 'info');
  };

  const joinFriendTable = (code: string) => {
    if (!code.trim()) return;
    cleanupChannels();
    setPartnerModalOpen(false);
    setPhase('SEARCHING');
    joinLiveDuelChannel(code.trim(), 'P2');
  };

  // ROUND COUNTDOWN & HOST/BOT RESOLUTION ENGINE
  useEffect(() => {
    if (phase !== 'CHOOSING') return;

    // Bot picks a move naturally between t=3 and t=2
    if (p2?.isBot && !peerPickRef.current && timeLeft === 3) {
      const bm = randomMove();
      peerPickRef.current = bm;
      setPeerPick(bm);
    }

    // If BOTH players already locked in, resolve early after a crisp 350ms beat!
    if (myPick && peerPick && (mySide === 'P1' || p2?.isBot)) {
      const tEarly = window.setTimeout(() => {
        if (phaseRef.current !== 'CHOOSING') return;
        const m1 = mySide === 'P1' ? myPick : peerPick;
        const m2 = mySide === 'P1' ? peerPick : myPick;
        const res = judgeRound(m1, m2);
        const nextH1 = res === 'P2' ? Math.max(0, p1HeartsRef.current - 1) : p1HeartsRef.current;
        const nextH2 = res === 'P1' ? Math.max(0, p2HeartsRef.current - 1) : p2HeartsRef.current;

        if (duelChRef.current && !p2?.isBot) {
          duelChRef.current.send({
            type: 'broadcast',
            event: 'duel:resolve',
            payload: { round: roundRef.current, p1Move: m1, p2Move: m2, p1Hearts: nextH1, p2Hearts: nextH2 },
          });
        } else {
          applyRoundResolution(roundRef.current, m1, m2, nextH1, nextH2);
        }
      }, 380);
      return () => window.clearTimeout(tEarly);
    }

    if (timeLeft <= 0) {
      // Auto-pick if player didn't tap in time
      const finalMy = myPickRef.current || randomMove();
      const finalPeer = peerPickRef.current || randomMove();
      if (!myPickRef.current) setMyPick(finalMy);

      if (mySide === 'P1' || p2?.isBot) {
        const m1 = mySide === 'P1' ? finalMy : finalPeer;
        const m2 = mySide === 'P1' ? finalPeer : finalMy;
        const res = judgeRound(m1, m2);
        const nextH1 = res === 'P2' ? Math.max(0, p1HeartsRef.current - 1) : p1HeartsRef.current;
        const nextH2 = res === 'P1' ? Math.max(0, p2HeartsRef.current - 1) : p2HeartsRef.current;

        if (duelChRef.current && !p2?.isBot) {
          duelChRef.current.send({
            type: 'broadcast',
            event: 'duel:resolve',
            payload: { round: roundRef.current, p1Move: m1, p2Move: m2, p1Hearts: nextH1, p2Hearts: nextH2 },
          });
        } else {
          applyRoundResolution(roundRef.current, m1, m2, nextH1, nextH2);
        }
      }
      return;
    }

    const id = window.setTimeout(() => {
      playArcadeTone('tick', soundOnRef.current);
      setTimeLeft((s) => Math.max(0, s - 1));
    }, 1000);
    return () => window.clearTimeout(id);
  }, [phase, timeLeft, myPick, peerPick, mySide, p2?.isBot]);

  // Bot fun emoji reaction occasionally on REVEAL
  useEffect(() => {
    if (phase !== 'REVEAL' || !p2?.isBot) return;
    if (Math.random() < 0.55) {
      const em = ['😂😂😂', '🔥🔥', '👏😎', '😱'][Math.floor(Math.random() * 4)];
      const t = window.setTimeout(() => pushChat(p2, em), 650);
      return () => window.clearTimeout(t);
    }
  }, [phase, round]);

  // Award Coins on Match Finish
  useEffect(() => {
    if (phase !== 'FINISHED' || rewarded || !user) return;
    setRewarded(true);
    const didWin = (mySide === 'P1' && p1Hearts > 0) || (mySide === 'P2' && p2Hearts > 0);
    if (didWin) playArcadeTone('winMatch', soundOnRef.current);
    const prize = didWin ? 300 : 50;
    const nextCoins = (user.coins || 0) + prize;
    setStoredUser({ ...user, coins: nextCoins });
    syncProfileToSupabase({ id: user.id, coins: nextCoins })
      .then(() => refreshUser())
      .catch(() => {});
    saveWalletLedgerToSupabase(user.id, {
      id: `rps_${Date.now()}`,
      currency: 'COINS',
      amount: prize,
      description: didWin ? 'Tosh-Qaychi-Qog‘oz g‘alabasi 🏆' : 'Tosh-Qaychi-Qog‘oz ishtiroki',
      created_at: new Date().toISOString(),
    }).catch(() => {});
    toast(didWin ? `🏆 G‘alaba! +${prize} 🪙 tanga oldingiz!` : `O‘yin tugadi! +${prize} 🪙`, 'success');
  }, [phase, rewarded, user?.id]);

  const handleSelectMove = (move: HandMove) => {
    if (phase !== 'CHOOSING') return;
    setMyPick(move);
    myPickRef.current = move;
    playArcadeTone('pick', soundOn);
    if (duelChRef.current && !p2?.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:pick',
        payload: { round, senderId: meAsPlayer.id, move },
      });
    }
  };

  const handleSendReactionOrChat = (text: string) => {
    const clean = text.trim();
    if (!clean) return;
    pushChat(meAsPlayer, clean);
    if (duelChRef.current && !p2?.isBot) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:chat',
        payload: { sender: meAsPlayer, text: clean },
      });
    }
  };

  const handleRematch = () => {
    if (!p1 || !p2) {
      startAutoMatchmaking();
      return;
    }
    if (p2.isBot) {
      beginDuelMatch(p1, p2, 'P1');
    } else if (duelChRef.current) {
      duelChRef.current.send({
        type: 'broadcast',
        event: 'duel:start',
        payload: { p1, p2 },
      });
    }
  };

  const leftPlayer = p1 || meAsPlayer;
  const rightPlayer = p2;
  const iWonMatch =
    phase === 'FINISHED' && ((mySide === 'P1' && p1Hearts > 0) || (mySide === 'P2' && p2Hearts > 0));

  return (
    <div className="space-y-3 select-none">
      {/* ===================================================================== */}
      {/* 3D CORAL-RED RETRO-MODERN ARCADE CABINET (EXACT SCREENSHOT AESTHETIC) */}
      {/* ===================================================================== */}
      <div className="relative rounded-[30px] p-2.5 sm:p-3 bg-gradient-to-b from-[#d9654c] via-[#b84a35] to-[#7c291c] border-2 border-[#f4957e]/70 shadow-[0_22px_50px_rgba(0,0,0,0.45),inset_0_2px_2px_rgba(255,255,255,0.45)]">
        {/* Inner Recessed Dark Bezel & CRT Arena Screen */}
        <div className="relative rounded-[22px] overflow-hidden border-[4px] border-[#591a10] bg-gradient-to-b from-[#2b1f52] via-[#432c7a] to-[#1e1142] shadow-[inset_0_8px_24px_rgba(0,0,0,0.75)]">
          {/* Subtle Octagon Ring Perspective Lines */}
          <div
            className="pointer-events-none absolute inset-0 opacity-25"
            style={{
              backgroundImage:
                'radial-gradient(circle at 50% 62%, rgba(167,139,250,0.45) 0%, transparent 62%), repeating-linear-gradient(90deg, rgba(255,255,255,0.06) 0px, rgba(255,255,255,0.06) 1px, transparent 1px, transparent 28px)',
            }}
          />

          {/* TOP VS HUD BAR (Red P1 | Sword | Blue P2 + ? & Sound Icons) */}
          <div className="relative z-20 px-2.5 pt-2.5 flex items-center justify-between gap-1.5">
            <div className="flex-1 relative flex items-center rounded-2xl border-2 border-white/85 overflow-hidden shadow-lg bg-slate-900/60">
              {/* Left Red Player */}
              <div
                className={`flex-1 flex items-center gap-1.5 px-2 py-1.5 bg-gradient-to-r from-[#e13b3b] to-[#c92a2a] transition ${
                  hitSide === 'P1' ? 'animate-pulse brightness-150' : ''
                }`}
              >
                <Avatar src={leftPlayer.avatar} name={leftPlayer.name} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-0.5 text-[11px] leading-none">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className={i < p1Hearts ? 'scale-100 transition' : 'opacity-35 grayscale'}>
                        {i < p1Hearts ? '❤️' : '🤍'}
                      </span>
                    ))}
                  </div>
                  <div className="text-[10px] font-black text-white truncate mt-1">
                    {leftPlayer.name}
                  </div>
                </div>
              </div>

              {/* Center Sword Emblem */}
              <div className="w-7 h-7 -mx-3.5 relative z-10 rounded-full bg-gradient-to-b from-amber-300 to-amber-500 border-2 border-white flex items-center justify-center text-xs shadow-md shrink-0">
                ⚔️
              </div>

              {/* Right Blue Player */}
              <div
                className={`flex-1 flex items-center justify-end gap-1.5 px-2 py-1.5 bg-gradient-to-l from-[#2b5fd9] to-[#1e40af] text-right transition ${
                  hitSide === 'P2' ? 'animate-pulse brightness-150' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-end gap-0.5 text-[11px] leading-none">
                    {[0, 1, 2].map((i) => (
                      <span key={i} className={i < p2Hearts ? 'scale-100 transition' : 'opacity-35 grayscale'}>
                        {i < p2Hearts ? '❤️' : '🤍'}
                      </span>
                    ))}
                  </div>
                  <div className="text-[10px] font-black text-white truncate mt-1">
                    {rightPlayer ? rightPlayer.name : 'Sherik...'}
                  </div>
                </div>
                {rightPlayer ? (
                  <Avatar src={rightPlayer.avatar} name={rightPlayer.name} size="sm" />
                ) : (
                  <button
                    type="button"
                    onClick={() => setPartnerModalOpen(true)}
                    className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 border border-dashed border-white/80 flex items-center justify-center text-white shrink-0 cursor-pointer"
                    title="Sherik tanlash"
                  >
                    <UserPlus className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {/* Right ? and Sound Buttons */}
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setHelpOpen(true)}
                className="w-7 h-7 rounded-full bg-black/45 hover:bg-black/65 border border-white/35 text-white flex items-center justify-center cursor-pointer"
                title="O‘yin qoidalari"
              >
                <HelpCircle className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSoundOn((v) => !v)}
                className="w-7 h-7 rounded-full bg-black/45 hover:bg-black/65 border border-white/35 text-white flex items-center justify-center cursor-pointer"
                title="Ovoz"
              >
                {soundOn ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5 text-rose-300" />}
              </button>
            </div>
          </div>

          {/* CENTER ARENA STAGE (Hanging Blue Countdown Pennant + 2 Portal Hands) */}
          <div className="relative z-10 h-52 sm:h-56 flex flex-col justify-between items-center px-4 pt-1 pb-3">
            {/* Hanging Blue Countdown Pennant Banner */}
            <div className="relative flex flex-col items-center">
              <div
                className="w-14 h-16 bg-gradient-to-b from-[#3b82f6] to-[#1d4ed8] border-2 border-sky-200/80 shadow-[0_6px_18px_rgba(37,99,235,0.65)] flex items-center justify-center"
                style={{ clipPath: 'polygon(0 0, 100% 0, 100% 76%, 50% 100%, 0 76%)' }}
              >
                <div className="w-9 h-9 -mt-2 rounded-full border border-dashed border-white/75 flex items-center justify-center">
                  <span className="text-xl font-black text-amber-200 drop-shadow">
                    {phase === 'CHOOSING' ? timeLeft : phase === 'REVEAL' ? '!' : '★'}
                  </span>
                </div>
              </div>
              {roundBanner && (
                <div className="mt-1 px-3 py-0.5 rounded-full bg-black/65 border border-amber-300/50 text-[11px] font-black text-amber-200 shadow-lg">
                  {roundBanner}
                </div>
              )}
            </div>

            {/* Arena Center Overlays for IDLE / SEARCHING / WAITING / FINISHED */}
            {phase === 'IDLE' && (
              <div className="absolute inset-x-4 bottom-4 top-16 z-20 rounded-2xl bg-slate-950/75 backdrop-blur-md border border-white/20 flex flex-col items-center justify-center p-4 text-center space-y-3">
                <div className="text-xs font-black text-white">
                  ⚔️ 2 kishilik Tosh • Qaychi • Qog‘oz Arenasi
                </div>
                <div className="flex items-center gap-2 w-full max-w-xs">
                  <button
                    type="button"
                    onClick={startAutoMatchmaking}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition cursor-pointer"
                  >
                    <Zap className="w-4 h-4 fill-current" />
                    <span>Avto Sherik</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPartnerModalOpen(true)}
                    className="flex-1 py-2.5 px-3 rounded-xl bg-sky-500 hover:bg-sky-400 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition cursor-pointer"
                  >
                    <Users className="w-4 h-4" />
                    <span>Sherik tanlash</span>
                  </button>
                </div>
              </div>
            )}

            {phase === 'SEARCHING' && (
              <div className="absolute inset-x-4 bottom-4 top-16 z-20 rounded-2xl bg-slate-950/80 backdrop-blur-md border border-amber-300/30 flex flex-col items-center justify-center p-4 text-center space-y-2">
                <div className="w-10 h-10 rounded-full border-3 border-amber-400 border-t-transparent animate-spin" />
                <div className="text-xs font-black text-amber-200">Raqib avtomatik tanlanmoqda...</div>
              </div>
            )}

            {phase === 'WAITING_PARTNER' && (
              <div className="absolute inset-x-4 bottom-4 top-16 z-20 rounded-2xl bg-slate-950/85 backdrop-blur-md border border-sky-400/40 flex flex-col items-center justify-center p-3 text-center space-y-2">
                <div className="text-xs font-black text-white">Sherik kutilmoqda...</div>
                <button
                  type="button"
                  onClick={() => {
                    if (tableCode) {
                      navigator.clipboard?.writeText(tableCode);
                      toast(`Kod nusxalandi: ${tableCode}`, 'info');
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-sky-500/25 border border-sky-300/50 text-sky-200 text-xs font-black cursor-pointer"
                >
                  <span>Stol kodi: {tableCode}</span>
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <p className="text-[10.5px] text-slate-300">
                  Do‘stingiz «Sherik tanlash» bo‘limidan darhol qo‘shilishi mumkin
                </p>
              </div>
            )}

            {phase === 'FINISHED' && (
              <div className="absolute inset-x-4 bottom-3 top-14 z-20 rounded-2xl bg-slate-950/88 backdrop-blur-md border border-amber-400/50 flex flex-col items-center justify-center p-3 text-center space-y-2.5">
                <div className="flex items-center gap-1.5 text-sm font-black text-amber-300">
                  <Trophy className="w-5 h-5" />
                  <span>{iWonMatch ? 'G‘ALABA! +300 🪙' : 'MAG‘LUBIYAT (+50 🪙)'}</span>
                </div>
                <div className="flex items-center gap-2 w-full max-w-xs">
                  <button
                    type="button"
                    onClick={handleRematch}
                    className="flex-1 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Qayta o‘ynash</span>
                  </button>
                  <button
                    type="button"
                    onClick={startAutoMatchmaking}
                    className="flex-1 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Shuffle className="w-3.5 h-3.5" />
                    <span>Yangi sherik</span>
                  </button>
                </div>
              </div>
            )}

            {/* LEFT & RIGHT 3D CARTOON HANDS RISING FROM PURPLE PORTALS */}
            <div className="w-full flex items-end justify-around pt-2">
              <ArcadeCartoonHand
                move={phase === 'REVEAL' || phase === 'FINISHED' ? shownP1Move : mySide === 'P1' && myPick ? myPick : 'ROCK'}
                shaking={phase === 'CHOOSING'}
                winnerGlow={phase === 'REVEAL' && judgeRound(shownP1Move, shownP2Move) === 'P1'}
              />
              <ArcadeCartoonHand
                move={phase === 'REVEAL' || phase === 'FINISHED' ? shownP2Move : mySide === 'P2' && myPick ? myPick : 'ROCK'}
                shaking={phase === 'CHOOSING'}
                mirrored
                winnerGlow={phase === 'REVEAL' && judgeRound(shownP1Move, shownP2Move) === 'P2'}
              />
            </div>
          </div>

          {/* Neon Violet Bottom Horizon Glow */}
          <div className="h-2 bg-gradient-to-r from-indigo-500 via-fuchsia-400 to-indigo-500 opacity-80" />
        </div>

        {/* Instruction Strip on Coral Bezel */}
        <div className="text-center py-2 text-[11px] font-extrabold text-amber-100/95 tracking-tight drop-shadow-xs">
          {phase === 'CHOOSING'
            ? myPick
              ? '✓ Tanlovingiz qabul qilindi — natijani kuting!'
              : 'Tugmani bosing va Tosh-Qaychi-Qog‘oz tanlang!'
            : 'Raund: ' + round + ' • 3 ta yurakgacha davom etadi'}
        </div>

        {/* =================================================================== */}
        {/* SLANTED ARCADE CONTROL CONSOLE DECK (LED BARS + 3 GLOWING BUTTONS) */}
        {/* =================================================================== */}
        <div className="rounded-2xl bg-gradient-to-b from-[#c8553d] to-[#8f311f] p-2.5 border-t border-[#f6a592]/50 shadow-inner flex items-center gap-2">
          {/* Left Arcade LED Equalizer Grille */}
          <div className="hidden xs:flex flex-col gap-1 p-1.5 rounded-xl bg-slate-900/75 border border-black/40">
            {['bg-cyan-400', 'bg-cyan-400', 'bg-emerald-400', 'bg-lime-400', 'bg-amber-400'].map((c, i) => (
              <span key={i} className={`w-4 h-1.5 rounded-xs ${c} opacity-90`} />
            ))}
          </div>

          {/* Recessed Cyan Tray with 3 Chunky 3D Arcade Push-Buttons */}
          <div className="flex-1 grid grid-cols-3 gap-2.5 p-2 rounded-2xl bg-gradient-to-b from-cyan-300/90 via-sky-400/85 to-teal-300/90 border-2 border-[#591a10] shadow-[inset_0_4px_10px_rgba(0,0,0,0.35)]">
            {(
              [
                {
                  move: 'ROCK' as HandMove,
                  label: 'Tosh',
                  cls: 'from-[#f472b6] to-[#db2777] border-[#9d174d] shadow-[0_6px_0_#831843]',
                },
                {
                  move: 'SCISSORS' as HandMove,
                  label: 'Qaychi',
                  cls: 'from-[#a3e635] to-[#65a30d] border-[#3f6212] shadow-[0_6px_0_#365314]',
                },
                {
                  move: 'PAPER' as HandMove,
                  label: 'Qog‘oz',
                  cls: 'from-[#38bdf8] to-[#0284c7] border-[#075985] shadow-[0_6px_0_#0c4a6e]',
                },
              ] as const
            ).map((btn) => {
              const selected = myPick === btn.move;
              const disabled = phase !== 'CHOOSING';
              return (
                <button
                  key={btn.move}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectMove(btn.move)}
                  className={`relative py-2.5 rounded-2xl bg-gradient-to-b border-2 flex flex-col items-center justify-center transition-all cursor-pointer ${
                    btn.cls
                  } ${
                    selected
                      ? 'translate-y-1 shadow-none ring-3 ring-white brightness-110'
                      : 'hover:brightness-105 active:translate-y-1 active:shadow-none'
                  } ${disabled ? 'opacity-75' : ''}`}
                >
                  <ButtonHandGlyph kind={btn.move} />
                  <span className="text-[10px] font-black text-white drop-shadow mt-0.5">{btn.label}</span>
                  {selected && (
                    <span className="absolute top-1 right-1.5 w-4 h-4 rounded-full bg-white text-slate-950 text-[10px] font-black flex items-center justify-center shadow">
                      ✓
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right Arcade LED Equalizer Grille */}
          <div className="hidden xs:flex flex-col gap-1 p-1.5 rounded-xl bg-slate-900/75 border border-black/40">
            {['bg-cyan-400', 'bg-cyan-400', 'bg-emerald-400', 'bg-lime-400', 'bg-amber-400'].map((c, i) => (
              <span key={i} className={`w-4 h-1.5 rounded-xs ${c} opacity-90`} />
            ))}
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 2-PLAYER SEATS & LIVE EMOJI / CHAT LOUNGE (EXACT SCREENSHOT BOTTOM)   */}
      {/* ===================================================================== */}
      <div className="rounded-3xl bg-slate-900/90 backdrop-blur-2xl border border-white/15 p-3.5 text-white space-y-3 shadow-xl">
        {/* Seats + Partner Controls Row */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            {/* Invite / Change Partner Teal Circle Button */}
            <button
              type="button"
              onClick={() => setPartnerModalOpen(true)}
              className="w-11 h-11 rounded-full bg-gradient-to-br from-teal-400 to-cyan-500 text-white flex items-center justify-center shadow-lg active:scale-95 transition cursor-pointer shrink-0"
              title="Sherik tanlash yoki stol ochish"
            >
              <UserPlus className="w-5 h-5" />
            </button>

            {/* Seat 1 */}
            <div className="flex flex-col items-center">
              <Avatar src={leftPlayer.avatar} name={leftPlayer.name} size="sm" vipLevel={leftPlayer.vipLevel} />
              <span className="text-[10px] font-extrabold text-white/90 max-w-[64px] truncate mt-1">
                {leftPlayer.name}
              </span>
            </div>

            {/* Seat 2 */}
            <div className="flex flex-col items-center">
              {rightPlayer ? (
                <>
                  <Avatar src={rightPlayer.avatar} name={rightPlayer.name} size="sm" vipLevel={rightPlayer.vipLevel} />
                  <span className="text-[10px] font-extrabold text-white/90 max-w-[64px] truncate mt-1">
                    {rightPlayer.name}
                  </span>
                </>
              ) : (
                <button
                  type="button"
                  onClick={startAutoMatchmaking}
                  className="w-9 h-9 rounded-full bg-white/10 border border-dashed border-white/35 flex items-center justify-center text-white/60 hover:text-white cursor-pointer"
                >
                  +
                </button>
              )}
            </div>
          </div>

          {/* Quick Match / Switch Partner Button */}
          <button
            type="button"
            onClick={startAutoMatchmaking}
            className="px-3.5 py-2 rounded-full bg-gradient-to-r from-rose-500 to-orange-500 text-white text-xs font-black flex items-center gap-1 shadow-lg active:scale-95 transition cursor-pointer shrink-0"
          >
            <Zap className="w-3.5 h-3.5 fill-current" />
            <span>Avto raqib</span>
          </button>
        </div>

        {/* Live Reaction Bubbles Feed */}
        {chatMsgs.length > 0 && (
          <div className="space-y-1.5 max-h-24 overflow-y-auto pr-1">
            {chatMsgs.slice(-4).map((m) => (
              <div key={m.id} className="flex items-center gap-2 text-xs">
                <Avatar src={m.senderAvatar} name={m.senderName} size="xs" />
                <div className="px-2.5 py-1 rounded-2xl bg-white/10 border border-white/10">
                  <span className="font-black text-amber-300 mr-1.5">{m.senderName}:</span>
                  <span>{m.text}</span>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Quick Emoji Strip + Inline Chat Input */}
        <div className="flex items-center gap-1.5">
          <div className="flex items-center gap-1">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => handleSendReactionOrChat(em.repeat(3))}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 text-sm flex items-center justify-center active:scale-90 transition cursor-pointer"
              >
                {em}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendReactionOrChat(chatInput);
              setChatInput('');
            }}
            className="flex-1 flex items-center gap-1.5 bg-white/10 border border-white/15 rounded-full px-3 py-1.5 min-w-0"
          >
            <input
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Yozing..."
              className="flex-1 bg-transparent text-xs text-white placeholder:text-white/45 focus:outline-none min-w-0"
            />
            <button type="submit" className="text-amber-300 cursor-pointer">
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* PARTNER SELECTION & LIVE OPEN TABLES MODAL                            */}
      {/* ===================================================================== */}
      {partnerModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
          onClick={() => setPartnerModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-slate-900 border border-white/15 rounded-3xl p-4 text-white space-y-3.5 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black">⚔️ Sherik tanlash (1v1)</h3>
              <button
                type="button"
                onClick={() => setPartnerModalOpen(false)}
                className="p-1.5 rounded-full bg-white/10 text-white/75 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={startAutoMatchmaking}
                className="py-2.5 rounded-2xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 fill-current" />
                <span>Avto Sherik</span>
              </button>
              <button
                type="button"
                onClick={createFriendTable}
                className="py-2.5 rounded-2xl bg-sky-500 text-white text-xs font-black flex items-center justify-center gap-1 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Stol ochish</span>
              </button>
            </div>

            {/* Join by 4-digit table code */}
            <div className="flex gap-2">
              <input
                value={joinInput}
                onChange={(e) => setJoinInput(e.target.value.toUpperCase())}
                placeholder="Stol kodi (masalan: 4821)"
                maxLength={12}
                className="flex-1 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold text-white placeholder:text-white/40 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => joinFriendTable(joinInput)}
                className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-black cursor-pointer"
              >
                Kirish
              </button>
            </div>

            {/* Live Open Friend Tables */}
            {openTables.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-black text-emerald-400">🟢 Ochiq jonli stollar:</div>
                {openTables.map((tb) => (
                  <div
                    key={tb.code}
                    className="flex items-center justify-between bg-white/5 border border-white/10 rounded-xl px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar src={tb.host.avatar} name={tb.host.name} size="xs" />
                      <div className="min-w-0">
                        <div className="text-xs font-black truncate">{tb.host.name}</div>
                        <div className="text-[10px] text-white/50">Kod: #{tb.code}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => joinFriendTable(tb.code)}
                      className="px-3 py-1 rounded-full bg-emerald-500 text-slate-950 text-[11px] font-black cursor-pointer"
                    >
                      O‘ynash
                    </button>
                  </div>
                ))}
              </div>
            )}

            {/* Direct Partner Selection List */}
            <div className="space-y-1.5">
              <div className="text-[11px] font-black text-white/70">O‘yinchini tanlab darhol boshlash:</div>
              <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                {onlineCandidates.map((cand) => (
                  <div
                    key={cand.id}
                    className="flex items-center justify-between bg-white/5 border border-white/10 rounded-xl px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar src={cand.avatar} name={cand.name} size="xs" vipLevel={cand.vipLevel} />
                      <span className="text-xs font-bold truncate">{cand.name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        cleanupChannels();
                        setPartnerModalOpen(false);
                        beginDuelMatch(meAsPlayer, { ...cand, isBot: true }, 'P1');
                      }}
                      className="px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-black cursor-pointer"
                    >
                      Tanlash
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* RULES MODAL (?)                                                       */}
      {/* ===================================================================== */}
      {helpOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setHelpOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs bg-slate-900 border border-white/20 rounded-3xl p-5 text-white space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-amber-300">🎮 O‘yin qoidalari</h3>
              <button onClick={() => setHelpOpen(false)} className="p-1 rounded-full bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <ul className="text-xs text-slate-200 space-y-1.5 font-medium">
              <li>• Har bir ishtirokchida <b>3 ta ❤️ yurak</b> bor.</li>
              <li>• Har raundda <b>5 soniya</b> ichida tugmani tanlang:</li>
              <li>• ✊ <b>Tosh</b> → ✌️ Qaychini yengadi</li>
              <li>• ✌️ <b>Qaychi</b> → 🖐️ Qog‘ozni yengadi</li>
              <li>• 🖐️ <b>Qog‘oz</b> → ✊ Toshni yengadi</li>
              <li>• Raqibning 3 ta yuragini tugatgan g‘olib <b>+300 🪙</b> oladi!</li>
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
