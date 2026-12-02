import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Gamepad2,
  Flame,
  Zap,
  Users,
  Sparkles,
  Trophy,
  ChevronRight,
  KeyRound,
  Play,
  Coins,
  Swords,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { fetchAllProfilesFromSupabase } from '../lib/supabaseSync';

export type ArcadeGameId = 'rps' | 'dice' | 'penalty' | 'cards';

export interface GameCatalogItem {
  id: ArcadeGameId;
  title: string;
  subtitle: string;
  badge: string;
  prize: number;
  gradient: string;
  glow: string;
  emojiCluster: [string, string, string];
  playersTag: string;
}

export const ARCADE_GAMES_CATALOG: GameCatalogItem[] = [
  {
    id: 'rps',
    title: 'Tosh · Qaychi · Qog‘oz',
    subtitle: '3D Barmoqli Arkada • 3 ❤️ Jonli Duel',
    badge: 'TOP XIT',
    prize: 300,
    gradient: 'from-[#f43f5e] via-[#e11d48] to-[#881337]',
    glow: 'shadow-[0_14px_30px_rgba(225,29,72,0.32)]',
    emojiCluster: ['✊', '✌️', '🖐️'],
    playersTag: '1v1 Jonli',
  },
  {
    id: 'dice',
    title: 'Oltin Zar PK',
    subtitle: 'Qo‘sh 3D zar tashlash • Dubl = 2× zarba',
    badge: 'OMADLI',
    prize: 350,
    gradient: 'from-[#f59e0b] via-[#d97706] to-[#78350f]',
    glow: 'shadow-[0_14px_30px_rgba(217,119,6,0.3)]',
    emojiCluster: ['🎲', '⚡', '🎲'],
    playersTag: '1v1 Zar',
  },
  {
    id: 'penalty',
    title: 'Super Penalti 1v1',
    subtitle: 'Chap · O‘rta · O‘ng burchakka zarba',
    badge: 'SPORT PK',
    prize: 400,
    gradient: 'from-[#10b981] via-[#059669] to-[#064e3b]',
    glow: 'shadow-[0_14px_30px_rgba(16,185,129,0.28)]',
    emojiCluster: ['⚽', '🥅', '🧤'],
    playersTag: '1v1 Gol',
  },
  {
    id: 'cards',
    title: 'Shohona Karta Duel',
    subtitle: 'Tuz · Qirol · Dama sirli tanlov jangi',
    badge: 'VIP DUEL',
    prize: 300,
    gradient: 'from-[#6366f1] via-[#4f46e5] to-[#312e81]',
    glow: 'shadow-[0_14px_30px_rgba(99,102,241,0.3)]',
    emojiCluster: ['🃏', '👑', '♠️'],
    playersTag: '1v1 Karta',
  },
];

interface OpenLobbyTable {
  code: string;
  gameId: ArcadeGameId;
  host: {
    id: string;
    name: string;
    avatar: string;
    vipLevel?: number;
  };
  updatedAt: number;
}

interface QuickPartner {
  id: string;
  name: string;
  avatar: string;
  vipLevel: number;
  wealthLevel: number;
}

const FALLBACK_PARTNERS: QuickPartner[] = [
  { id: 'bot_mourad', name: 'MOURAD ⚡', avatar: '/assets/avatar-jasur.jpg', vipLevel: 9, wealthLevel: 12 },
  { id: 'bot_zooey', name: 'ZOOEY 🦋', avatar: '/assets/avatar-madina.jpg', vipLevel: 8, wealthLevel: 15 },
  { id: 'bot_sardor', name: 'Sardor King', avatar: '/assets/avatar-sardor.jpg', vipLevel: 6, wealthLevel: 9 },
  { id: 'bot_malika', name: 'Malika Star', avatar: '/assets/avatar-nilufar.jpg', vipLevel: 5, wealthLevel: 7 },
];

export const GamesPage: React.FC = () => {
  const navigate = useNavigate();
  const { user, toast } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<'ALL' | 'DUEL' | 'LUCKY'>('ALL');
  const [joinCode, setJoinCode] = useState('');
  const [openTables, setOpenTables] = useState<OpenLobbyTable[]>([]);
  const [onlineCount, setOnlineCount] = useState<number>(18);
  const [partners, setPartners] = useState<QuickPartner[]>(FALLBACK_PARTNERS);

  useEffect(() => {
    let cancelled = false;
    fetchAllProfilesFromSupabase()
      .then((rows) => {
        if (cancelled || !rows?.length) return;
        const mapped = rows
          .filter((r) => r.id !== user?.id)
          .slice(0, 10)
          .map((r) => ({
            id: r.id,
            name: r.displayName || 'O‘yinchi',
            avatar: r.avatar || '/assets/avatar-jasur.jpg',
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
        setOnlineCount(Math.max(12, cnt + 14));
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
                host: payload.host,
                updatedAt: Date.now(),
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

  const visibleGames = ARCADE_GAMES_CATALOG.filter((g) => {
    if (selectedCategory === 'DUEL') return g.id === 'rps' || g.id === 'penalty';
    if (selectedCategory === 'LUCKY') return g.id === 'dice' || g.id === 'cards';
    return true;
  });

  const heroGame = ARCADE_GAMES_CATALOG[0];

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.trim().toUpperCase().replace('#', '');
    if (clean.length < 3) {
      toast('4 xonali stol kodini kiriting', 'info');
      return;
    }
    navigate(`/games/play/rps?join=${encodeURIComponent(clean)}`);
  };

  return (
    <div className="min-h-screen app-shell pb-28">
      {/* ================================================================= */}
      {/* STICKY CRYSTAL HEADER                                             */}
      {/* ================================================================= */}
      <header className="sticky top-0 z-30 glass-header px-4 pt-3.5 pb-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#ff3366] via-[#f43f5e] to-[#fb923c] text-white flex items-center justify-center shadow-md shrink-0">
            <Gamepad2 className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-black text-slate-900 leading-tight truncate">
              O‘yinlar Arenasi
            </h1>
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold text-slate-500">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              <span>{onlineCount} ta o‘yinchi onlayn</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => navigate('/profile?tab=wallet')}
            className="px-2.5 py-1.5 rounded-full bg-amber-50 border border-amber-200/90 text-amber-800 text-xs font-black flex items-center gap-1 shadow-xs active:scale-95 transition cursor-pointer"
          >
            <Coins className="w-3.5 h-3.5 text-amber-500" />
            <span>{(user?.coins || 0).toLocaleString()}</span>
          </button>
          <button
            type="button"
            onClick={() => navigate('/profile?tab=tasks')}
            className="w-8 h-8 rounded-full bg-slate-900 text-amber-300 flex items-center justify-center shadow-sm active:scale-90 transition cursor-pointer"
            title="Kunlik vazifalar"
          >
            <Trophy className="w-4 h-4" />
          </button>
        </div>
      </header>

      <main className="px-3.5 pt-3.5 space-y-4 max-w-2xl mx-auto">
        {/* ================================================================= */}
        {/* 1. FEATURED 3D HERO BANNER (TOSH · QAYCHI · QOG'OZ ARKADA)        */}
        {/* ================================================================= */}
        <section
          className={`relative rounded-[28px] overflow-hidden p-4 text-white bg-gradient-to-br ${heroGame.gradient} ${heroGame.glow} border border-white/25`}
        >
          {/* Ambient Glow Orbs */}
          <div className="pointer-events-none absolute -top-12 -right-10 w-44 h-44 rounded-full bg-amber-300/25 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-12 -left-10 w-40 h-40 rounded-full bg-purple-500/30 blur-2xl" />

          <div className="relative z-10 flex items-center justify-between gap-3">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-300 text-slate-950 text-[10px] font-black tracking-wide shadow">
                <Flame className="w-3 h-3 fill-current" /> ASOSIY 3D DUEL
              </div>
              <h2 className="text-lg font-black leading-tight tracking-tight">
                {heroGame.title}
              </h2>
              <p className="text-xs font-semibold text-white/85 leading-snug">
                Sherik tanlang yoki avto-raqib toping • Ovozli chat va sovg‘ali 3D arkada xonasi!
              </p>
              <div className="flex items-center gap-2 pt-0.5 text-[11px] font-extrabold text-amber-200">
                <span>🏆 Mukofot: +{heroGame.prize} 🪙</span>
                <span>•</span>
                <span>❤️❤️❤️ 3 jon</span>
              </div>
            </div>

            {/* Floating Animated 3D Hand Trio */}
            <div className="shrink-0 w-24 h-24 rounded-3xl bg-black/25 backdrop-blur-md border border-white/25 flex flex-col items-center justify-center relative animate-soft-float">
              <div className="text-3xl leading-none drop-shadow-md">✌️</div>
              <div className="flex items-center gap-2 mt-1 text-xl leading-none">
                <span>✊</span>
                <span>🖐️</span>
              </div>
              <span className="mt-1 px-1.5 py-0.2 rounded-full bg-emerald-400/25 border border-emerald-300/50 text-[8.5px] font-black text-emerald-200">
                JONLI 1v1
              </span>
            </div>
          </div>

          {/* Dual Action Buttons: Choose Partner vs Instant Auto-Match */}
          <div className="relative z-10 grid grid-cols-2 gap-2 mt-3.5">
            <button
              type="button"
              onClick={() => navigate('/games/play/rps')}
              className="py-2.5 px-3 rounded-2xl bg-white text-rose-700 text-xs font-black flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition cursor-pointer"
            >
              <Users className="w-4 h-4" />
              <span>Kirish · Sherik tanlash</span>
            </button>
            <button
              type="button"
              onClick={() => navigate('/games/play/rps?auto=1')}
              className="py-2.5 px-3 rounded-2xl bg-gradient-to-r from-amber-300 to-yellow-400 text-slate-950 text-xs font-black flex items-center justify-center gap-1.5 shadow-lg active:scale-95 transition cursor-pointer"
            >
              <Zap className="w-4 h-4 fill-current" />
              <span>Tezkor Avto-Duel</span>
            </button>
          </div>
        </section>

        {/* ================================================================= */}
        {/* 2. QUICK CODE JOIN & LIVE OPEN TABLES                             */}
        {/* ================================================================= */}
        <section className="card-white rounded-3xl p-3.5 space-y-2.5">
          <form onSubmit={handleJoinByCode} className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder="Do‘stingiz stol kodi (masalan: 4821)"
              maxLength={8}
              className="flex-1 bg-slate-100/90 border border-slate-200/80 rounded-2xl px-3 py-2 text-xs font-bold text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-indigo-400"
            />
            <button
              type="submit"
              className="px-3.5 py-2 rounded-2xl bg-slate-900 text-white text-xs font-black shrink-0 active:scale-95 transition cursor-pointer"
            >
              Kirish
            </button>
          </form>

          {openTables.length > 0 && (
            <div className="pt-1 space-y-1.5">
              <div className="text-[10.5px] font-black text-emerald-600 uppercase tracking-wide flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                Hozir sherik kutayotgan ochiq stollar ({openTables.length})
              </div>
              <div className="space-y-1.5">
                {openTables.map((t) => (
                  <div
                    key={t.code}
                    className="flex items-center justify-between p-2 rounded-2xl bg-emerald-50/80 border border-emerald-200/80"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={t.host.avatar || '/assets/avatar-jasur.jpg'}
                        alt=""
                        className="w-8 h-8 rounded-full object-cover border border-emerald-400"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-black text-slate-900 truncate">{t.host.name}</div>
                        <div className="text-[10px] font-bold text-emerald-700">
                          Stol #{t.code} • Sherik kutmoqda...
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate(`/games/play/${t.gameId}?join=${t.code}`)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500 text-white text-xs font-black shadow-xs active:scale-95 transition cursor-pointer"
                    >
                      Qo‘shilish ▶
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* ================================================================= */}
        {/* 3. SELECTABLE GAMES GRID (O'YINNI TANLASH)                        */}
        {/* ================================================================= */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between px-0.5">
            <div className="flex items-center gap-1.5">
              <Swords className="w-4 h-4 text-rose-500" />
              <h3 className="text-sm font-black text-slate-900">O‘yinni tanlang</h3>
            </div>
            <div className="flex items-center gap-1 bg-white/75 border border-white rounded-full p-0.5 shadow-2xs">
              {(
                [
                  { id: 'ALL', label: 'Barchasi' },
                  { id: 'DUEL', label: 'Tezkor PK' },
                  { id: 'LUCKY', label: 'Omadli' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setSelectedCategory(tab.id)}
                  className={`px-2.5 py-1 rounded-full text-[10.5px] font-black transition cursor-pointer ${
                    selectedCategory === tab.id
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            {visibleGames.map((game) => (
              <div
                key={game.id}
                onClick={() => navigate(`/games/play/${game.id}`)}
                className={`group relative rounded-[24px] p-3.5 text-white bg-gradient-to-br ${game.gradient} ${game.glow} border border-white/25 flex flex-col justify-between min-h-[168px] overflow-hidden active:scale-[0.98] transition cursor-pointer`}
              >
                <div className="pointer-events-none absolute -right-6 -top-6 w-24 h-24 rounded-full bg-white/15 blur-xl group-hover:scale-125 transition" />

                <div className="relative z-10 flex items-center justify-between gap-1">
                  <span className="px-2 py-0.5 rounded-full bg-black/30 backdrop-blur-md text-[9px] font-black tracking-wide text-amber-200 border border-white/15">
                    {game.badge}
                  </span>
                  <span className="text-[10px] font-extrabold text-white/90">
                    +{game.prize} 🪙
                  </span>
                </div>

                {/* Animated Center Icon Trio */}
                <div className="relative z-10 my-2.5 py-2 rounded-2xl bg-black/20 border border-white/15 flex items-center justify-center gap-2 text-2xl shadow-inner">
                  <span className="group-hover:-translate-y-0.5 transition">{game.emojiCluster[0]}</span>
                  <span className="text-3xl drop-shadow group-hover:scale-110 transition">{game.emojiCluster[1]}</span>
                  <span className="group-hover:-translate-y-0.5 transition">{game.emojiCluster[2]}</span>
                </div>

                <div className="relative z-10 space-y-1.5">
                  <div>
                    <div className="text-sm font-black leading-tight truncate">{game.title}</div>
                    <div className="text-[10px] font-semibold text-white/80 line-clamp-1 mt-0.5">
                      {game.subtitle}
                    </div>
                  </div>
                  <div className="pt-1 flex items-center justify-between">
                    <span className="text-[9.5px] font-bold text-white/85 flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-300" />
                      {game.playersTag}
                    </span>
                    <span className="px-2.5 py-1 rounded-full bg-white text-slate-950 text-[10px] font-black flex items-center gap-0.5 shadow">
                      <Play className="w-2.5 h-2.5 fill-current" /> Kirish
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* ================================================================= */}
        {/* 4. ONLINE SHERIKLAR (TAYYOR O'YINCHILAR BILAN BOSHLASH)           */}
        {/* ================================================================= */}
        <section className="card-white rounded-3xl p-3.5 space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <h3 className="text-xs font-black text-slate-900">Onlayn sherik tanlab o‘ynash</h3>
            </div>
            <button
              type="button"
              onClick={() => navigate('/games/play/rps')}
              className="text-[11px] font-extrabold text-rose-600 flex items-center gap-0.5 cursor-pointer"
            >
              Barchasi <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {partners.slice(0, 4).map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => navigate(`/games/play/rps?partner=${encodeURIComponent(p.id)}`)}
                className="p-2.5 rounded-2xl bg-slate-50 hover:bg-rose-50/60 border border-slate-200/70 flex items-center gap-2 text-left active:scale-95 transition cursor-pointer"
              >
                <div className="relative shrink-0">
                  <img
                    src={p.avatar}
                    alt={p.name}
                    className="w-10 h-10 rounded-full object-cover border-2 border-white shadow-xs"
                  />
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-black text-slate-900 truncate">{p.name}</div>
                  <div className="text-[9.5px] font-extrabold text-rose-600 mt-0.5">
                    ⚔️ Duelga chorlash
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
};
