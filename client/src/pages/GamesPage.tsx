import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Gamepad2,
  Zap,
  Trophy,
  KeyRound,
  Play,
  Coins,
  Swords,
  Video,
  MessageCircle,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { fetchAllProfilesFromSupabase } from '../lib/supabaseSync';

export type ArcadeGameId = 'rps' | 'dice' | 'penalty' | 'cards';

export interface GameCatalogItem {
  id: ArcadeGameId;
  title: string;
  prize: number;
  coverImg: string;
  accentRing: string;
  glow: string;
}

export const ARCADE_GAMES_CATALOG: GameCatalogItem[] = [
  {
    id: 'rps',
    title: 'Tosh · Qaychi · Qog‘oz',
    prize: 300,
    coverImg: '/assets/game-cover-rps.jpg',
    accentRing: 'border-rose-400/60',
    glow: 'shadow-[0_14px_32px_rgba(225,29,72,0.28)]',
  },
  {
    id: 'penalty',
    title: 'Super Penalti',
    prize: 400,
    coverImg: '/assets/game-cover-penalty.jpg',
    accentRing: 'border-emerald-400/60',
    glow: 'shadow-[0_14px_32px_rgba(16,185,129,0.28)]',
  },
  {
    id: 'dice',
    title: 'Oltin Zar PK',
    prize: 350,
    coverImg: '/assets/game-cover-dice.jpg',
    accentRing: 'border-amber-400/60',
    glow: 'shadow-[0_14px_32px_rgba(217,119,6,0.28)]',
  },
  {
    id: 'cards',
    title: 'Shohona Karta',
    prize: 300,
    coverImg: '/assets/stage-palace.jpg',
    accentRing: 'border-indigo-400/60',
    glow: 'shadow-[0_14px_32px_rgba(99,102,241,0.28)]',
  },
];

export const RoyalCardsCoverArt: React.FC = () => (
  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
    <div className="absolute inset-0 bg-gradient-to-br from-indigo-950/55 via-purple-900/45 to-slate-950/80" />
    <svg viewBox="0 0 220 180" className="relative z-10 w-40 h-32 drop-shadow-[0_12px_20px_rgba(0,0,0,0.65)]">
      <defs>
        <linearGradient id="goldRimCard" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#fef3c7" />
          <stop offset="50%" stopColor="#fffbeb" />
          <stop offset="100%" stopColor="#fde68a" />
        </linearGradient>
      </defs>
      <circle cx="38" cy="40" r="3" fill="#fde047" opacity="0.85" />
      <circle cx="184" cy="36" r="2.5" fill="#c084fc" opacity="0.9" />
      <circle cx="176" cy="126" r="3" fill="#fde047" opacity="0.75" />

      <g transform="translate(56 36) rotate(-20 34 48)">
        <rect width="68" height="96" rx="10" fill="url(#goldRimCard)" stroke="#f59e0b" strokeWidth="2.5" />
        <rect x="5" y="5" width="58" height="86" rx="7" fill="none" stroke="#d97706" strokeWidth="1" strokeDasharray="3 2" />
        <polygon points="34,26 48,48 34,70 20,48" fill="#e11d48" />
        <polygon points="34,32 42,48 34,64 26,48" fill="#fda4af" opacity="0.6" />
      </g>

      <g transform="translate(96 36) rotate(20 34 48)">
        <rect width="68" height="96" rx="10" fill="url(#goldRimCard)" stroke="#f59e0b" strokeWidth="2.5" />
        <rect x="5" y="5" width="58" height="86" rx="7" fill="none" stroke="#d97706" strokeWidth="1" strokeDasharray="3 2" />
        <path
          d="M34 68 C34 68 16 54 16 40 C16 32 23 27 29 31 C32 33 34 36 34 36 C34 36 36 33 39 31 C45 27 52 32 52 40 C52 54 34 68 34 68 Z"
          fill="#dc2626"
        />
      </g>

      <g transform="translate(76 24)">
        <rect width="68" height="98" rx="11" fill="#ffffff" stroke="#fbbf24" strokeWidth="3" />
        <rect x="5" y="5" width="58" height="88" rx="8" fill="none" stroke="#f59e0b" strokeWidth="1.2" />
        <polygon
          points="20,40 24,26 34,34 44,26 48,40"
          fill="#f59e0b"
          stroke="#b45309"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path
          d="M34 43 C34 43 17 57 17 67 C17 73 22 77 28 75 C30 74 32 72 32 72 L29 82 L39 82 L36 72 C36 72 38 74 40 75 C46 77 51 73 51 67 C51 57 34 43 34 43 Z"
          fill="#1e1b4b"
        />
      </g>
    </svg>
  </div>
);

interface OpenLobbyTable {
  code: string;
  gameId: ArcadeGameId;
  video?: boolean;
  host: {
    id: string;
    name: string;
    avatar: string;
  };
}

interface QuickPartner {
  id: string;
  name: string;
  avatar: string;
  vipLevel?: number;
  wealthLevel?: number;
}

const FALLBACK_PARTNERS: QuickPartner[] = [
  { id: 'bot_mourad', name: 'Mourad', avatar: '/assets/avatar-jasur.jpg', vipLevel: 9, wealthLevel: 12 },
  { id: 'bot_zooey', name: 'Zooey', avatar: '/assets/avatar-madina.jpg', vipLevel: 8, wealthLevel: 15 },
  { id: 'bot_sardor', name: 'Sardor', avatar: '/assets/avatar-sardor.jpg', vipLevel: 6, wealthLevel: 9 },
  { id: 'bot_laylo', name: 'Laylo', avatar: '/assets/avatar-laylo.jpg', vipLevel: 7, wealthLevel: 11 },
  { id: 'bot_aziz', name: 'Azizbek', avatar: '/assets/avatar-azizbek.jpg', vipLevel: 5, wealthLevel: 8 },
];

export const GamesPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, toast } = useAuth();
  const [joinCode, setJoinCode] = useState('');
  const [openTables, setOpenTables] = useState<OpenLobbyTable[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(18);
  const [partners, setPartners] = useState<QuickPartner[]>(FALLBACK_PARTNERS);
  const [selectedPartner, setSelectedPartner] = useState<QuickPartner | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchAllProfilesFromSupabase()
      .then((rows) => {
        if (cancelled || !rows?.length) return;
        const mapped = rows
          .filter((r) => r.id !== user?.id)
          .slice(0, 10)
          .map((r, idx) => ({
            id: r.id,
            name: (r.displayName || 'O‘yinchi').split(' ')[0],
            avatar: r.avatar || FALLBACK_PARTNERS[idx % FALLBACK_PARTNERS.length].avatar,
            vipLevel: r.vipLevel || 1,
            wealthLevel: r.wealthLevel || 3,
          }));
        if (mapped.length > 0) setPartners(mapped);
      })
      .catch(() => {});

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
        if (payload.host) {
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
            ].slice(0, 6);
          });
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await ch.track({ id: user.id, name: user.displayName });
        }
      });

    return () => {
      cancelled = true;
      supabase.removeChannel(ch);
    };
  }, [user?.id]);

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase().replace('#', '');
    if (clean.length < 3) {
      toast('4 xonali kod kiriting', 'info');
      return;
    }
    navigate(`/games/play/rps?join=${encodeURIComponent(clean)}`);
  };

  return (
    <div className="min-h-screen app-shell pb-28">
      {/* STICKY CRYSTAL HEADER */}
      <header className="sticky top-0 z-30 glass-header px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#ff3366] via-[#f43f5e] to-[#fb923c] text-white flex items-center justify-center shadow-md shrink-0">
            <Gamepad2 className="w-5 h-5" />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="text-base font-black text-slate-900 tracking-tight">O‘yinlar</h1>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10.5px] font-black text-emerald-700">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {onlineCount}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => navigate('/profile?tab=wallet')}
            className="px-2.5 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-black flex items-center gap-1 shadow-2xs active:scale-95 transition cursor-pointer"
          >
            <Coins className="w-3.5 h-3.5 text-amber-500" />
            <span>{(user?.coins || 0).toLocaleString()}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/profile?tab=tasks')}
            className="w-8 h-8 rounded-full bg-slate-900 text-amber-300 flex items-center justify-center shadow-xs active:scale-90 transition cursor-pointer"
            title="Vazifalar"
          >
            <Trophy className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="px-3.5 pt-3.5 space-y-4">
        {/* 1. ONLINE PLAYERS, VIDEO-DUEL & AUTO-PK CAROUSEL */}
        <section className="card-white rounded-[26px] p-3 space-y-2.5">
          <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-0.5">
            {/* Instant Auto-PK Orb */}
            <button
              type="button"
              onClick={() => navigate('/games/play/rps?auto=1')}
              className="flex flex-col items-center gap-1 shrink-0 w-15 active:scale-95 transition cursor-pointer"
            >
              <div className="w-13 h-13 rounded-full bg-gradient-to-br from-[#ff3366] via-[#f43f5e] to-[#fb923c] text-white flex items-center justify-center shadow-[0_6px_16px_rgba(244,63,94,0.4)] ring-2 ring-rose-200">
                <Zap className="w-6 h-6 fill-current" />
              </div>
              <span className="text-[10.5px] font-black text-rose-600 truncate w-full text-center">
                Avto PK
              </span>
            </button>

            {/* Video Chat + Game Orb */}
            <button
              type="button"
              onClick={() => navigate('/games/play/rps?video=1')}
              className="flex flex-col items-center gap-1 shrink-0 w-15 active:scale-95 transition cursor-pointer"
            >
              <div className="w-13 h-13 rounded-full bg-gradient-to-br from-violet-500 via-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-[0_6px_16px_rgba(124,58,237,0.4)] ring-2 ring-violet-200">
                <Video className="w-5.5 h-5.5" />
              </div>
              <span className="text-[10.5px] font-black text-violet-700 truncate w-full text-center">
                Video O‘yin
              </span>
            </button>

            {/* Open Waiting Tables */}
            {openTables.map((t) => (
              <button
                key={t.code}
                type="button"
                onClick={() =>
                  navigate(`/games/play/${t.gameId}?join=${t.code}${t.video ? '&video=1' : ''}`)
                }
                className="flex flex-col items-center gap-1 shrink-0 w-15 active:scale-95 transition cursor-pointer"
              >
                <div className="relative">
                  <img
                    src={t.host.avatar || '/assets/avatar-jasur.jpg'}
                    alt=""
                    className="w-13 h-13 rounded-full object-cover ring-2 ring-emerald-500 p-0.5 bg-white"
                  />
                  <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.2 rounded-full bg-emerald-500 text-white text-[8.5px] font-black shadow">
                    #{t.code}
                  </span>
                </div>
                <span className="text-[10.5px] font-extrabold text-slate-800 truncate w-full text-center">
                  {t.host.name}
                </span>
              </button>
            ))}

            {/* Selectable Online People -> Opens Video/Game Invite Card */}
            {partners.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPartner(p)}
                className="flex flex-col items-center gap-1 shrink-0 w-15 active:scale-95 transition cursor-pointer"
              >
                <div className="relative">
                  <img
                    src={p.avatar}
                    alt={p.name}
                    className="w-13 h-13 rounded-full object-cover object-top ring-2 ring-indigo-200 p-0.5 bg-white shadow-xs"
                  />
                  <span className="absolute bottom-0 right-0 w-4.5 h-4.5 rounded-full bg-emerald-500 text-white border-2 border-white flex items-center justify-center shadow">
                    <Video className="w-2.5 h-2.5" />
                  </span>
                </div>
                <span className="text-[10.5px] font-bold text-slate-700 truncate w-full text-center">
                  {p.name}
                </span>
              </button>
            ))}
          </div>

          {/* Room-Code Input */}
          <form onSubmit={handleJoinByCode} className="flex items-center gap-2 pt-0.5">
            <div className="flex-1 flex items-center gap-2 bg-slate-100/90 border border-slate-200/80 rounded-2xl px-3 py-2">
              <KeyRound className="w-4 h-4 text-indigo-500 shrink-0" />
              <input
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value)}
                placeholder="#KOD (4821)"
                maxLength={8}
                className="w-full bg-transparent text-xs font-extrabold text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-9 h-9 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0 active:scale-90 transition cursor-pointer shadow-xs"
              title="Kod bilan kirish"
            >
              <Play className="w-4 h-4 fill-current ml-0.5" />
            </button>
          </form>
        </section>

        {/* 2. FULL-BLEED 3D ARTWORK GAME CARDS */}
        <section className="grid grid-cols-2 gap-3">
          {ARCADE_GAMES_CATALOG.map((game) => (
            <button
              key={game.id}
              type="button"
              onClick={() => navigate(`/games/play/${game.id}`)}
              className={`group relative aspect-[4/4.7] rounded-[28px] overflow-hidden border-2 ${game.accentRing} ${game.glow} text-left active:scale-[0.97] transition cursor-pointer bg-slate-950`}
            >
              <img
                src={game.coverImg}
                alt={game.title}
                className="absolute inset-0 w-full h-full object-cover group-hover:scale-106 transition duration-500"
              />
              {game.id === 'cards' && <RoyalCardsCoverArt />}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/10 to-slate-950/35" />

              <div className="absolute top-2.5 right-2.5 z-20 px-2.5 py-0.5 rounded-full bg-black/55 backdrop-blur-md border border-amber-300/45 flex items-center gap-1 text-[10.5px] font-black text-amber-300 shadow">
                <span>🪙</span>
                <span>+{game.prize}</span>
              </div>

              <div className="absolute bottom-2.5 inset-x-2.5 z-20 flex items-end justify-between gap-1.5">
                <div className="min-w-0">
                  <span className="inline-flex items-center gap-1 px-2 py-0.2 rounded-full bg-white/15 backdrop-blur-md text-[9px] font-black text-emerald-300 mb-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" /> 1v1 • Video
                  </span>
                  <div className="text-[13.5px] font-black text-white leading-tight drop-shadow">
                    {game.title}
                  </div>
                </div>

                <span className="w-9 h-9 rounded-full bg-gradient-to-br from-amber-300 to-orange-500 text-slate-950 flex items-center justify-center shrink-0 shadow-[0_4px_14px_rgba(245,158,11,0.55)] group-hover:scale-105 transition">
                  <Play className="w-4 h-4 fill-current ml-0.5" />
                </span>
              </div>
            </button>
          ))}
        </section>
      </main>

      {/* =================================================================== */}
      {/* PLAYER ACTION SHEET: VIDEO CALL -> GAME OR INSTANT DUEL             */}
      {/* =================================================================== */}
      {selectedPartner && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/65 backdrop-blur-sm p-3"
          onClick={() => setSelectedPartner(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-[30px] bg-gradient-to-b from-[#1a1438] to-[#110d24] border border-white/20 p-4 text-white space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <img
                    src={selectedPartner.avatar}
                    alt={selectedPartner.name}
                    className="w-14 h-14 rounded-full object-cover object-top border-2 border-emerald-400 shadow-lg"
                  />
                  <span className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full bg-emerald-400 border-2 border-[#1a1438]" />
                </div>
                <div>
                  <div className="text-base font-black">{selectedPartner.name}</div>
                  <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-emerald-300">
                    <span>● Onlayn</span>
                    <span>•</span>
                    <span className="text-amber-300">Lv{selectedPartner.wealthLevel || 5}</span>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedPartner(null)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Primary CTA: Open 1v1 Video Chat & Transition Into Game */}
            <button
              type="button"
              onClick={() =>
                navigate(`/games/play/rps?partner=${encodeURIComponent(selectedPartner.id)}&video=1`)
              }
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-violet-500 via-purple-500 to-pink-500 text-white text-xs font-black flex items-center justify-center gap-2 shadow-[0_10px_24px_rgba(168,85,247,0.45)] active:scale-[0.98] transition cursor-pointer"
            >
              <Video className="w-4 h-4" />
              <span>Video Chat ochib o‘ynash</span>
            </button>

            {/* Pick Specific Game Directly With This Person */}
            <div className="space-y-2">
              <div className="text-[11px] font-extrabold text-white/75 flex items-center gap-1">
                <Swords className="w-3.5 h-3.5 text-amber-300" /> O‘yinni tanlab darhol boshlash:
              </div>
              <div className="grid grid-cols-4 gap-2">
                {ARCADE_GAMES_CATALOG.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() =>
                      navigate(`/games/play/${g.id}?partner=${encodeURIComponent(selectedPartner.id)}`)
                    }
                    className="group relative h-16 rounded-2xl overflow-hidden border border-white/25 hover:border-amber-300 active:scale-95 transition cursor-pointer"
                  >
                    <img src={g.coverImg} alt={g.title} className="w-full h-full object-cover" />
                    <span className="absolute inset-x-0 bottom-0 bg-black/70 text-[9px] font-black py-0.5 truncate px-1">
                      {g.title.split(' ')[0]}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Secondary DM Action */}
            <button
              type="button"
              onClick={() => navigate('/social')}
              className="w-full py-2.5 rounded-2xl bg-white/8 hover:bg-white/12 border border-white/15 text-xs font-bold text-white/85 flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4 text-sky-300" />
              <span>Xabar yozish</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
