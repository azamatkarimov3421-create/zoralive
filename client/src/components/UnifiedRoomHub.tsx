import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Gamepad2,
  Mic,
  Video,
  MessageCircle,
  Maximize2,
  Play,
  Sparkles,
  Swords,
  X,
  RefreshCw,
} from 'lucide-react';
import { ARCADE_GAMES_CATALOG, ArcadeGameId, RoyalCardsCoverArt } from '../pages/GamesPage';
import { supabase, isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from '../context/AuthContext';

export interface ParsedGameInvite {
  kind: 'GAME';
  gameId: ArcadeGameId;
  code: string;
  video: boolean;
  label: string;
}

export interface ParsedRoomInvite {
  kind: 'ROOM';
  roomType: 'VOICE' | 'VIDEO';
  roomId: string;
  title: string;
}

export function encodeGameInviteText(
  gameId: ArcadeGameId,
  code: string,
  title: string,
  video = false
): string {
  return `[JOIN_GAME:${gameId}:${code}:${video ? '1' : '0'}] 🎮 ${title} (#${code})`;
}

export function encodeRoomInviteText(
  roomType: 'VOICE' | 'VIDEO',
  roomId: string,
  title: string
): string {
  return `[JOIN_ROOM:${roomType}:${roomId}] ${roomType === 'VIDEO' ? '📹' : '🎙️'} ${title}`;
}

export function parseUnifiedInvite(text: string): ParsedGameInvite | ParsedRoomInvite | null {
  if (!text) return null;
  const gMatch = text.match(/\[JOIN_GAME:(rps|dice|penalty|cards):([A-Z0-9]+):(0|1)\]\s*(.*)/i);
  if (gMatch) {
    const gameId = gMatch[1].toLowerCase() as ArcadeGameId;
    const code = gMatch[2].toUpperCase();
    const video = gMatch[3] === '1';
    const meta = ARCADE_GAMES_CATALOG.find((g) => g.id === gameId) || ARCADE_GAMES_CATALOG[0];
    return {
      kind: 'GAME',
      gameId,
      code,
      video,
      label: gMatch[4]?.trim() || meta.title,
    };
  }
  const rMatch = text.match(/\[JOIN_ROOM:(VOICE|VIDEO):([^\]]+)\]\s*(.*)/i);
  if (rMatch) {
    return {
      kind: 'ROOM',
      roomType: rMatch[1].toUpperCase() as 'VOICE' | 'VIDEO',
      roomId: rMatch[2],
      title: rMatch[3]?.trim() || 'Jonli xona',
    };
  }
  return null;
}

export const ChatInviteBubbleCard: React.FC<{
  senderName?: string;
  text: string;
  returnQuery?: string;
}> = ({ senderName, text, returnQuery = '' }) => {
  const navigate = useNavigate();
  const parsed = parseUnifiedInvite(text);
  if (!parsed) return null;

  if (parsed.kind === 'ROOM') {
    const targetUrl =
      parsed.roomType === 'VIDEO' ? `/video/${parsed.roomId}` : `/voice/${parsed.roomId}`;
    return (
      <div className="my-0.5 p-2.5 rounded-2xl bg-gradient-to-r from-slate-900/95 via-indigo-950/95 to-slate-900/95 border border-indigo-400/50 text-white shadow-lg max-w-[290px]">
        <div className="flex items-center justify-between gap-2.5">
          <div className="min-w-0">
            <div className="text-[10px] font-black text-indigo-300 truncate">
              {senderName ? `${senderName} chaqirmoqda:` : 'Jonli xona taklifi'}
            </div>
            <div className="text-xs font-extrabold truncate mt-0.5">{parsed.title}</div>
          </div>
          <button
            type="button"
            onClick={() => navigate(targetUrl)}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 text-[11px] font-black shrink-0 flex items-center gap-1 active:scale-95 transition cursor-pointer shadow"
          >
            <Play className="w-3 h-3 fill-current" /> Kirish
          </button>
        </div>
      </div>
    );
  }

  const meta = ARCADE_GAMES_CATALOG.find((g) => g.id === parsed.gameId) || ARCADE_GAMES_CATALOG[0];
  const qs = `?join=${parsed.code}${parsed.video ? '&video=1' : ''}${returnQuery ? `&${returnQuery}` : ''}`;

  return (
    <div className="my-0.5 p-2 rounded-2xl bg-gradient-to-r from-slate-950/95 via-[#241738]/95 to-slate-900/95 border border-amber-300/55 text-white shadow-xl max-w-[300px]">
      <div className="flex items-center gap-2.5">
        <div className="relative w-12 h-12 rounded-xl overflow-hidden border border-white/25 shrink-0">
          <img src={meta.coverImg} alt={meta.title} className="w-full h-full object-cover" />
          {parsed.gameId === 'cards' && <RoyalCardsCoverArt />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[9.5px] font-black text-amber-300 truncate">
            {senderName ? `${senderName} o‘yinga chorladi` : 'Jonli Duel Taklifi'}
          </div>
          <div className="text-xs font-black truncate">{meta.title}</div>
          <div className="text-[10px] font-bold text-emerald-300 flex items-center gap-1">
            <span>#{parsed.code}</span>
            {parsed.video && <span>• 📹 Kamera</span>}
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate(`/games/play/${parsed.gameId}${qs}`)}
          className="px-3 py-2 rounded-xl bg-gradient-to-r from-amber-300 via-orange-400 to-rose-500 text-slate-950 text-[11px] font-black shrink-0 flex items-center gap-1 active:scale-95 transition cursor-pointer shadow-md"
        >
          <Play className="w-3 h-3 fill-current" /> O‘ynash
        </button>
      </div>
    </div>
  );
};

// ============================================================================
// EMBEDDED IN-ROOM LIVE MINI-GAME DOCK (VOICE + VIDEO + CHAT + GAME IN 1 PLACE!)
// ============================================================================
interface MiniRoundEvent {
  id: string;
  playerId: string;
  playerName: string;
  playerAvatar: string;
  gameId: ArcadeGameId;
  summary: string;
  score: number;
  won: boolean;
}

export const InRoomMiniGameDock: React.FC<{
  roomId: string;
  roomMode: 'VOICE' | 'VIDEO';
  initialGameId: ArcadeGameId;
  onClose: () => void;
  onAnnounceChat?: (msg: string) => void;
}> = ({ roomId, roomMode, initialGameId, onClose, onAnnounceChat }) => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [gameId, setGameId] = useState<ArcadeGameId>(initialGameId);
  const [lastResult, setLastResult] = useState<string>('Yurish tanlang — natija xonada jonli chiqadi!');
  const [myWins, setMyWins] = useState(0);
  const [oppWins, setOppWins] = useState(0);
  const [busy, setBusy] = useState(false);
  const [liveFeed, setLiveFeed] = useState<MiniRoundEvent[]>([]);

  useEffect(() => {
    setGameId(initialGameId);
  }, [initialGameId]);

  useEffect(() => {
    if (!isSupabaseConfigured || !roomId) return;
    const ch = supabase
      .channel(`zoralive:inroom_mini_${roomId}`, { config: { broadcast: { self: true } } })
      .on('broadcast', { event: 'mini:play' }, ({ payload }) => {
        if (!payload?.id) return;
        const ev = payload as MiniRoundEvent;
        setLiveFeed((prev) => (prev.some((x) => x.id === ev.id) ? prev : [ev, ...prev].slice(0, 3)));
        if (ev.playerId !== user?.id) {
          setLastResult(`${ev.playerName.split(' ')[0]}: ${ev.summary}`);
        }
      })
      .subscribe();

    return () => {
      supabase.removeChannel(ch);
    };
  }, [roomId, user?.id]);

  const broadcastMiniEvent = (summary: string, score: number, won: boolean) => {
    const ev: MiniRoundEvent = {
      id: `mg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      playerId: user?.id || 'guest',
      playerName: user?.displayName || 'O‘yinchi',
      playerAvatar: user?.avatar || '/assets/avatar-abrorbek.jpg',
      gameId,
      summary,
      score,
      won,
    };
    setLiveFeed((prev) => [ev, ...prev].slice(0, 3));
    if (isSupabaseConfigured && roomId) {
      supabase.channel(`zoralive:inroom_mini_${roomId}`).send({
        type: 'broadcast',
        event: 'mini:play',
        payload: ev,
      });
    }
  };

  const playRps = (pick: '✊' | '✌️' | '🖐️') => {
    if (busy) return;
    setBusy(true);
    const choices: Array<'✊' | '✌️' | '🖐️'> = ['✊', '✌️', '🖐️'];
    const bot = choices[Math.floor(Math.random() * 3)];
    const win =
      (pick === '✊' && bot === '✌️') ||
      (pick === '✌️' && bot === '🖐️') ||
      (pick === '🖐️' && bot === '✊');
    const draw = pick === bot;
    const txt = draw
      ? `${pick} vs ${bot} — Durang! ⚡`
      : win
      ? `${pick} vs ${bot} — Siz yutdingiz! 🏆`
      : `${pick} vs ${bot} — Raqib oldi! 🔥`;
    if (win) setMyWins((w) => w + 1);
    else if (!draw) setOppWins((w) => w + 1);
    setLastResult(txt);
    broadcastMiniEvent(txt, win ? 1 : 0, win);
    if (win && onAnnounceChat) onAnnounceChat(`🎮 Tosh-Qaychi: ${pick} vs ${bot} — Yutdim! 🏆`);
    window.setTimeout(() => setBusy(false), 320);
  };

  const playDice = () => {
    if (busy) return;
    setBusy(true);
    const d1 = 1 + Math.floor(Math.random() * 6);
    const d2 = 1 + Math.floor(Math.random() * 6);
    const opp1 = 1 + Math.floor(Math.random() * 6);
    const opp2 = 1 + Math.floor(Math.random() * 6);
    const mySum = d1 + d2;
    const oppSum = opp1 + opp2;
    const win = mySum >= oppSum;
    const faces = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
    const txt = `${faces[d1 - 1]}${faces[d2 - 1]} (${mySum}) vs ${oppSum} — ${win ? 'G‘alaba! 🏆' : 'Yana tashlang! 🎲'}`;
    if (win) setMyWins((w) => w + 1);
    else setOppWins((w) => w + 1);
    setLastResult(txt);
    broadcastMiniEvent(txt, mySum, win);
    if (mySum >= 10 && onAnnounceChat) {
      onAnnounceChat(`🎲 Oltin Zar: ${faces[d1 - 1]}${faces[d2 - 1]} (${mySum} ball) tashladim! 🔥`);
    }
    window.setTimeout(() => setBusy(false), 320);
  };

  const playPenalty = (zone: 'Chap' | 'Markaz' | 'O‘ng') => {
    if (busy) return;
    setBusy(true);
    const zones: Array<'Chap' | 'Markaz' | 'O‘ng'> = ['Chap', 'Markaz', 'O‘ng'];
    const keeper = zones[Math.floor(Math.random() * 3)];
    const goal = zone !== keeper;
    const txt = goal
      ? `⚽ ${zone} burchakka SUPER GOL! 🏆`
      : `🧤 Darvozabon (${keeper}) qaytardi!`;
    if (goal) setMyWins((w) => w + 1);
    else setOppWins((w) => w + 1);
    setLastResult(txt);
    broadcastMiniEvent(txt, goal ? 1 : 0, goal);
    if (goal && onAnnounceChat) onAnnounceChat(`⚽ Penalti: ${zone} burchakka GOL urdim! 🔥`);
    window.setTimeout(() => setBusy(false), 320);
  };

  const playCards = (idx: number) => {
    if (busy) return;
    setBusy(true);
    const deck = [
      { label: 'A♠', power: 14 },
      { label: 'K♥', power: 13 },
      { label: 'Q♦', power: 12 },
      { label: 'J♣', power: 11 },
      { label: '10♠', power: 10 },
    ];
    const mine = deck[(idx + Math.floor(Math.random() * 3)) % deck.length];
    const opp = deck[Math.floor(Math.random() * deck.length)];
    const win = mine.power >= opp.power;
    const txt = `🃏 ${mine.label} vs ${opp.label} — ${win ? 'Siz oldingiz! 👑' : 'Raqib ustun!'}`;
    if (win) setMyWins((w) => w + 1);
    else setOppWins((w) => w + 1);
    setLastResult(txt);
    broadcastMiniEvent(txt, mine.power, win);
    if (mine.power >= 13 && win && onAnnounceChat) {
      onAnnounceChat(`🃏 Shohona Karta: ${mine.label} bilan yutdim! 👑`);
    }
    window.setTimeout(() => setBusy(false), 320);
  };

  const openFull3DArena = () => {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const meta = ARCADE_GAMES_CATALOG.find((g) => g.id === gameId) || ARCADE_GAMES_CATALOG[0];
    const isVideo = roomMode === 'VIDEO';
    if (onAnnounceChat) {
      onAnnounceChat(encodeGameInviteText(gameId, code, meta.title, isVideo));
    }
    const backParam = roomMode === 'VIDEO' ? `fromVideo=${roomId}` : `fromVoice=${roomId}`;
    navigate(`/games/play/${gameId}?host=${code}${isVideo ? '&video=1' : ''}&${backParam}`);
  };

  return (
    <div className="mx-3 mb-2 rounded-3xl bg-gradient-to-br from-[#1b1333]/95 via-slate-950/95 to-[#2a1533]/95 backdrop-blur-2xl border border-amber-300/45 p-3 text-white shadow-2xl relative z-25 space-y-2.5">
      {/* Top Switcher Bar */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 bg-white/10 p-1 rounded-full border border-white/15">
          {(
            [
              ['rps', '✊✌️'],
              ['dice', '🎲'],
              ['penalty', '⚽'],
              ['cards', '🃏'],
            ] as const
          ).map(([id, icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setGameId(id)}
              className={`px-2.5 py-1 rounded-full text-xs font-black transition cursor-pointer ${
                gameId === id
                  ? 'bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 shadow'
                  : 'text-white/75 hover:text-white'
              }`}
            >
              {icon}
            </button>
          ))}
        </div>

        <span className="px-2 py-0.5 rounded-full bg-black/50 border border-amber-300/35 text-[10px] font-black text-amber-300">
          🏆 {myWins} : {oppWins}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={openFull3DArena}
            className="px-2.5 py-1 rounded-full bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-black flex items-center gap-1 cursor-pointer active:scale-95 transition"
            title="Katta 3D Arenaga xonadoshlar bilan o‘tish"
          >
            <Maximize2 className="w-3 h-3" /> 3D Arena
          </button>
          <button
            type="button"
            onClick={onClose}
            className="w-6 h-6 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center text-white/80 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Live Result Banner */}
      <div className="px-3 py-1.5 rounded-2xl bg-white/8 border border-white/12 text-xs font-extrabold text-amber-200 flex items-center justify-between gap-2">
        <span className="truncate">{lastResult}</span>
        {liveFeed[0] && liveFeed[0].playerId !== user?.id && (
          <span className="text-[10px] font-bold text-emerald-300 shrink-0">Jonli ⚡</span>
        )}
      </div>

      {/* Interactive Controls per Game */}
      {gameId === 'rps' && (
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ['✊', 'Tosh', 'from-fuchsia-500 to-purple-600'],
              ['✌️', 'Qaychi', 'from-lime-400 to-emerald-600'],
              ['🖐️', 'Qog‘oz', 'from-sky-400 to-blue-600'],
            ] as const
          ).map(([em, lbl, grad]) => (
            <button
              key={em}
              type="button"
              onClick={() => playRps(em)}
              className={`py-2 rounded-2xl bg-gradient-to-b ${grad} border border-white/30 text-white font-black text-xs flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition cursor-pointer`}
            >
              <span className="text-base">{em}</span>
              <span>{lbl}</span>
            </button>
          ))}
        </div>
      )}

      {gameId === 'dice' && (
        <button
          type="button"
          onClick={playDice}
          className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-amber-300 via-yellow-400 to-orange-500 text-slate-950 font-black text-xs flex items-center justify-center gap-2 shadow-lg active:scale-98 transition cursor-pointer"
        >
          <RefreshCw className="w-4 h-4" />
          <span>🎲 Zarni tashlash (Xona ichida duel)</span>
        </button>
      )}

      {gameId === 'penalty' && (
        <div className="grid grid-cols-3 gap-2">
          {(['Chap', 'Markaz', 'O‘ng'] as const).map((zone) => (
            <button
              key={zone}
              type="button"
              onClick={() => playPenalty(zone)}
              className="py-2 rounded-2xl bg-gradient-to-b from-emerald-400 to-teal-600 border border-emerald-200/50 text-slate-950 font-black text-xs flex items-center justify-center gap-1 shadow-md active:scale-95 transition cursor-pointer"
            >
              <span>⚽</span>
              <span>{zone}</span>
            </button>
          ))}
        </div>
      )}

      {gameId === 'cards' && (
        <div className="grid grid-cols-3 gap-2">
          {['🃏 1-Karta', '👑 2-Karta', '♠️ 3-Karta'].map((lbl, idx) => (
            <button
              key={lbl}
              type="button"
              onClick={() => playCards(idx)}
              className="py-2 rounded-2xl bg-gradient-to-b from-indigo-400 to-purple-700 border border-amber-300/50 text-white font-black text-xs shadow-md active:scale-95 transition cursor-pointer"
            >
              {lbl}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

// ============================================================================
// UNIFIED HUB SHEET ("HAMMASINI BIRLASHTIRUVCHI MARKAZ")
// Connects: Voice Chat <-> Video Stream <-> 1v1 DM Chat <-> 4 Arcade Games
// ============================================================================
export interface HubParticipant {
  id: string;
  name: string;
  avatar: string;
}

export const UnifiedRoomHubSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  currentContext: 'VOICE' | 'VIDEO' | 'CHAT' | 'GAME';
  roomId?: string;
  roomTitle?: string;
  participants?: HubParticipant[];
  onStartInlineMiniGame?: (gameId: ArcadeGameId) => void;
  onPostInviteMessage?: (inviteText: string) => void;
}> = ({
  open,
  onClose,
  currentContext,
  roomId,
  roomTitle,
  participants = [],
  onStartInlineMiniGame,
  onPostInviteMessage,
}) => {
  const navigate = useNavigate();
  const [selectedPartner, setSelectedPartner] = useState<HubParticipant | null>(
    participants[0] || null
  );

  useEffect(() => {
    if (participants.length > 0 && !selectedPartner) {
      setSelectedPartner(participants[0]);
    }
  }, [participants, selectedPartner]);

  if (!open) return null;

  const launch3DGame = (gameId: ArcadeGameId, withVideo: boolean) => {
    const code = String(Math.floor(1000 + Math.random() * 9000));
    const meta = ARCADE_GAMES_CATALOG.find((g) => g.id === gameId) || ARCADE_GAMES_CATALOG[0];

    if (onPostInviteMessage) {
      onPostInviteMessage(encodeGameInviteText(gameId, code, meta.title, withVideo));
    }

    const params = new URLSearchParams();
    params.set('host', code);
    if (withVideo) params.set('video', '1');
    if (currentContext === 'VOICE' && roomId) params.set('fromVoice', roomId);
    if (currentContext === 'VIDEO' && roomId) params.set('fromVideo', roomId);
    if (currentContext === 'CHAT' && selectedPartner) params.set('fromPeer', selectedPartner.id);
    if (selectedPartner) {
      params.set('oppId', selectedPartner.id);
      params.set('oppName', selectedPartner.name);
      params.set('oppAvatar', selectedPartner.avatar);
    }

    onClose();
    navigate(`/games/play/${gameId}?${params.toString()}`);
  };

  const switchRoomMode = (target: 'VOICE' | 'VIDEO' | 'CHAT') => {
    onClose();
    if (target === 'CHAT') {
      if (selectedPartner) navigate(`/social?tab=chat&peer=${selectedPartner.id}`);
      else navigate('/social?tab=chat');
      return;
    }
    const targetRoomId = roomId || `room_${Date.now()}`;
    if (onPostInviteMessage && currentContext !== target) {
      onPostInviteMessage(
        encodeRoomInviteText(target, targetRoomId, roomTitle || 'Jonli muloqot xonasi')
      );
    }
    navigate(target === 'VIDEO' ? `/video/${targetRoomId}` : `/voice/${targetRoomId}`);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[88vh] overflow-y-auto no-scrollbar rounded-[32px] bg-gradient-to-b from-[#1c1433] via-slate-950 to-[#120d21] border border-white/20 p-4 text-white shadow-[0_24px_64px_rgba(0,0,0,0.75)] space-y-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-2xl bg-gradient-to-br from-rose-500 via-amber-400 to-violet-600 flex items-center justify-center shadow-lg">
              <Sparkles className="w-4 h-4 text-white" />
            </span>
            <div>
              <h3 className="text-sm font-black leading-tight">Yagona O‘yin va Suhbat Markazi</h3>
              <p className="text-[10.5px] font-semibold text-white/65">
                Chat • Ovoz • Video • O‘yin — hammasi bir joyda
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 4-World Unified Mode Bar */}
        <div className="grid grid-cols-4 gap-1.5 bg-white/6 p-1.5 rounded-2xl border border-white/12">
          <button
            type="button"
            onClick={() => switchRoomMode('VOICE')}
            className={`py-2 rounded-xl text-[10.5px] font-black flex flex-col items-center gap-1 transition cursor-pointer ${
              currentContext === 'VOICE'
                ? 'bg-emerald-500 text-slate-950 shadow'
                : 'text-white/80 hover:bg-white/10'
            }`}
          >
            <Mic className="w-4 h-4" />
            <span>Ovozli</span>
          </button>

          <button
            type="button"
            onClick={() => switchRoomMode('VIDEO')}
            className={`py-2 rounded-xl text-[10.5px] font-black flex flex-col items-center gap-1 transition cursor-pointer ${
              currentContext === 'VIDEO'
                ? 'bg-violet-500 text-white shadow'
                : 'text-white/80 hover:bg-white/10'
            }`}
          >
            <Video className="w-4 h-4" />
            <span>Kamera</span>
          </button>

          <button
            type="button"
            onClick={() => {
              onClose();
              navigate('/games');
            }}
            className={`py-2 rounded-xl text-[10.5px] font-black flex flex-col items-center gap-1 transition cursor-pointer ${
              currentContext === 'GAME'
                ? 'bg-amber-400 text-slate-950 shadow'
                : 'text-white/80 hover:bg-white/10'
            }`}
          >
            <Gamepad2 className="w-4 h-4" />
            <span>Arena</span>
          </button>

          <button
            type="button"
            onClick={() => switchRoomMode('CHAT')}
            className={`py-2 rounded-xl text-[10.5px] font-black flex flex-col items-center gap-1 transition cursor-pointer ${
              currentContext === 'CHAT'
                ? 'bg-rose-500 text-white shadow'
                : 'text-white/80 hover:bg-white/10'
            }`}
          >
            <MessageCircle className="w-4 h-4" />
            <span>Chat</span>
          </button>
        </div>

        {/* Roommates / Active Peer Selector */}
        {participants.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-extrabold text-white/75 px-0.5">
              Kim bilan birga o‘ynaysiz:
            </div>
            <div className="flex items-center gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
              {participants.map((p) => {
                const active = selectedPartner?.id === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedPartner(p)}
                    className="flex flex-col items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <img
                      src={p.avatar || '/assets/avatar-jasur.jpg'}
                      alt={p.name}
                      className={`w-11 h-11 rounded-full object-cover object-top border-2 transition ${
                        active ? 'border-amber-300 scale-105 shadow-md' : 'border-white/25 opacity-75'
                      }`}
                    />
                    <span className="text-[10px] font-bold truncate max-w-[58px]">
                      {p.name.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 4 Visual Games Grid with BOTH In-Room Mini Mode & Full 3D + Camera Launch */}
        <div className="grid grid-cols-2 gap-2.5">
          {ARCADE_GAMES_CATALOG.map((g) => (
            <div
              key={g.id}
              className="rounded-3xl overflow-hidden bg-white/8 border border-white/15 flex flex-col justify-between shadow-lg"
            >
              <div className="relative h-22 w-full overflow-hidden">
                <img src={g.coverImg} alt={g.title} className="w-full h-full object-cover" />
                {g.id === 'cards' && <RoyalCardsCoverArt />}
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/25 to-transparent" />
                <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/65 text-[9.5px] font-black text-amber-300">
                  +{g.prize} 🪙
                </span>
                <div className="absolute bottom-1.5 left-2.5 right-2 text-xs font-black truncate">
                  {g.title}
                </div>
              </div>

              <div className="p-2 space-y-1.5">
                {onStartInlineMiniGame && (
                  <button
                    type="button"
                    onClick={() => {
                      onStartInlineMiniGame(g.id);
                      onClose();
                    }}
                    className="w-full py-1.5 rounded-xl bg-emerald-400/20 hover:bg-emerald-400/30 border border-emerald-300/45 text-emerald-200 text-[10.5px] font-black flex items-center justify-center gap-1 active:scale-95 transition cursor-pointer"
                  >
                    <Play className="w-3 h-3 fill-current" /> Shu xonada o‘ynash
                  </button>
                )}

                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => launch3DGame(g.id, currentContext === 'VIDEO')}
                    className="py-1.5 rounded-xl bg-gradient-to-r from-amber-300 to-orange-400 text-slate-950 text-[10px] font-black flex items-center justify-center gap-1 active:scale-95 transition cursor-pointer"
                  >
                    <Swords className="w-3 h-3" /> 3D Duel
                  </button>
                  <button
                    type="button"
                    onClick={() => launch3DGame(g.id, true)}
                    className="py-1.5 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-[10px] font-black flex items-center justify-center gap-1 active:scale-95 transition cursor-pointer"
                  >
                    <Video className="w-3 h-3" /> +Kamera
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
