import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Crown,
  Shield,
  Users,
  AlertTriangle,
  Lock,
  Megaphone,
  Link2,
  RefreshCw,
  Search,
  Send,
  Radio,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  Ban,
  CheckCircle2,
  FileText,
  Sparkles,
} from 'lucide-react';
import { useWorld } from '../context/WorldContext';
import { useAuth } from '../context/AuthContext';
import { setStoredUser } from '../lib/api';
import { clearGateSession, isGateSessionValid, verifyGatePin } from '../lib/security';
import {
  fetchAllProfilesFromSupabase,
  syncProfileToSupabase,
  fetchRoomsFromSupabase,
  closeRoomInSupabase,
  sendRoomMessageToSupabase,
} from '../lib/supabaseSync';
import { VIP_LEVELS_1_TO_12 } from '../lib/mythicCatalog';
import { Avatar } from '../components/Avatar';
import { RoomSummary, User } from '../types';
import {
  CONTINENTS_10,
  DATABASE_24_TABLES,
  MILITARY_RANKS_10,
  TECH_STACK_SPECS,
} from '../lib/worldEcosystemData';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

type MainTab = 'USERS' | 'ROOMS' | 'CONTROL' | 'ROLES';
type SubRoleTab = 'MANAGER' | 'SUPER_ADMIN' | 'ADMIN' | 'AGENT' | 'HOST' | 'BOSHLOVCHI';

export const GovernanceSuitePage: React.FC = () => {
  const navigate = useNavigate();
  const { user: currentUser, refreshUser, toast } = useAuth();
  const {
    state,
    promoteRank,
    toggleEmergencyStop,
    toggleManagerPermission,
    addAuditLog,
  } = useWorld();

  const [unlocked, setUnlocked] = useState<boolean>(() => isGateSessionValid('owner'));
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [pinChecking, setPinChecking] = useState(false);

  const [mainTab, setMainTab] = useState<MainTab>('USERS');
  const [subRoleTab, setSubRoleTab] = useState<SubRoleTab>('MANAGER');
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);

  const [twoFaCode, setTwoFaCode] = useState('');
  const [liveUsers, setLiveUsers] = useState<User[]>([]);
  const [liveRooms, setLiveRooms] = useState<RoomSummary[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [customCoinMap, setCustomCoinMap] = useState<Record<string, string>>({});
  const [broadcastText, setBroadcastText] = useState('');
  const [loadingLive, setLoadingLive] = useState(false);

  const [eventTitle, setEventTitle] = useState('');
  const [events, setEvents] = useState<Array<{ id: string; title: string; time: string }>>([]);

  const loadLiveSupabaseData = async () => {
    setLoadingLive(true);
    try {
      const [profiles, rooms] = await Promise.all([
        fetchAllProfilesFromSupabase(),
        fetchRoomsFromSupabase(),
      ]);
      setLiveUsers(profiles || []);
      setLiveRooms(rooms || []);
    } finally {
      setLoadingLive(false);
    }
  };

  useEffect(() => {
    if (!unlocked) return;
    loadLiveSupabaseData();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadLiveSupabaseData();
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [unlocked]);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pinChecking) return;
    setPinChecking(true);
    setPinError('');
    try {
      const res = await verifyGatePin('owner', pinInput);
      if (res.ok) {
        setUnlocked(true);
        setPinInput('');
        addAuditLog(currentUser?.displayName || 'EGA', 'OWNER', 'Ega Paneliga kirildi', true);
        toast('👑 Ega Paneli ochildi', 'success');
      } else {
        setPinError(res.error || 'Kod noto‘g‘ri');
        addAuditLog(currentUser?.displayName || 'NOMA‘LUM', 'SECURITY', 'Noto‘g‘ri PIN urinishi', true);
        toast(res.error || 'Kod noto‘g‘ri', 'error');
      }
    } finally {
      setPinChecking(false);
    }
  };

  const handleLockPanel = () => {
    clearGateSession('owner');
    setUnlocked(false);
    setPinInput('');
    toast('🔒 Panel qulflandi', 'info');
  };

  const updateMemberLive = async (target: User, patch: Partial<User>, actionDesc: string) => {
    const merged: User = { ...target, ...patch };
    await syncProfileToSupabase({ id: target.id, ...patch });
    const isLocal =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    if (isLocal || API_BASE) {
      fetch(`${API_BASE}/api/admin/users/${target.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      }).catch(() => {});
    }
    setLiveUsers((prev) => prev.map((u) => (u.id === target.id ? merged : u)));
    if (currentUser && currentUser.id === target.id) {
      setStoredUser(merged);
      await refreshUser();
    }
    addAuditLog(currentUser?.displayName || 'EGA', 'OWNER', `${target.displayName}: ${actionDesc}`, true);
    toast(`${target.displayName} — ${actionDesc}`, 'success');
  };

  const handleBroadcast = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = broadcastText.trim();
    if (!msg) return;
    setBroadcastText('');
    const sender: User =
      currentUser || {
        id: 'owner_sys',
        uid: 100001,
        username: 'owner',
        displayName: '👑 Ega',
        avatar: '',
        bio: '',
        country: 'UZ',
        role: 'OWNER',
        coins: 0,
        diamonds: 0,
        wealthXp: 0,
        charmXp: 0,
        wealthLevel: 10,
        charmLevel: 10,
        vipLevel: 12,
        vipExpiresAt: null,
        activeFrame: '',
        activeRide: '',
        activeBubble: '',
        agencyId: null,
        isBanned: false,
        hostedMinutes: 0,
      } as User;
    for (const r of liveRooms) {
      await sendRoomMessageToSupabase(r.id, sender, `📢 EGA: ${msg}`, 'SYSTEM');
    }
    addAuditLog(sender.displayName, 'OWNER', `E’lon: ${msg}`, true);
    toast('📢 E’lon yuborildi', 'success');
  };

  const handleCloseLiveRoom = async (r: RoomSummary) => {
    await closeRoomInSupabase(r.id);
    setLiveRooms((prev) => prev.filter((x) => x.id !== r.id));
    addAuditLog(currentUser?.displayName || 'EGA', 'OWNER', `Xona yopildi: ${r.title}`, true);
    toast(`Yopildi: ${r.title}`, 'info');
  };

  const handleCreateEvent = (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventTitle.trim()) return;
    setEvents((prev) => [{ id: `ev-${Date.now()}`, title: eventTitle.trim(), time: 'Hozir' }, ...prev]);
    addAuditLog('Host', 'HOST', `Tadbir: ${eventTitle.trim()}`);
    toast('Tadbir qo‘shildi', 'success');
    setEventTitle('');
  };

  const filteredUsers = liveUsers.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.displayName.toLowerCase().includes(q) ||
      u.username.toLowerCase().includes(q) ||
      String(u.uid).includes(q)
    );
  });

  const dragonCount = liveUsers.filter((u) => u.activeRide && u.activeRide.includes('dragon') && u.activeRide !== 'none').length;
  const vipCount = liveUsers.filter((u) => u.vipLevel > 0).length;
  const currentRankMeta = MILITARY_RANKS_10[state.rankLevel - 1] || MILITARY_RANKS_10[0];

  // LOCKED VIEW
  if (!unlocked) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center p-5 relative overflow-hidden">
        <div className="pointer-events-none absolute -top-36 -left-36 w-80 h-80 bg-amber-500/20 rounded-full blur-[120px]" />
        <div className="pointer-events-none absolute -bottom-36 -right-36 w-80 h-80 bg-indigo-500/20 rounded-full blur-[120px]" />

        <button
          onClick={() => navigate(-1)}
          className="absolute top-4 left-4 p-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white transition cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>

        <form
          onSubmit={handleUnlockSubmit}
          className="w-full max-w-xs bg-slate-900/80 backdrop-blur-2xl border border-amber-400/35 rounded-3xl p-6 shadow-2xl space-y-4 relative z-10 text-center"
        >
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 flex items-center justify-center mx-auto shadow-lg">
            <Crown className="w-7 h-7" />
          </div>
          <h1 className="text-lg font-black text-white">Ega Paneli</h1>

          <input
            type="password"
            inputMode="numeric"
            autoFocus
            value={pinInput}
            onChange={(e) => {
              setPinInput(e.target.value);
              if (pinError) setPinError('');
            }}
            placeholder="PIN kod"
            className="w-full px-4 py-3 rounded-2xl bg-black/50 border border-white/15 text-center text-base font-black tracking-[0.35em] text-white placeholder:text-slate-500 placeholder:tracking-normal placeholder:text-xs focus:outline-none focus:border-amber-400"
          />

          {pinError && (
            <div className="text-[11px] font-bold text-rose-400 bg-rose-500/10 border border-rose-500/30 rounded-xl px-3 py-1.5">
              {pinError}
            </div>
          )}

          <button
            type="submit"
            disabled={pinChecking}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-amber-400 via-amber-500 to-yellow-500 text-slate-950 font-black text-sm shadow-lg hover:brightness-110 active:scale-95 transition cursor-pointer disabled:opacity-60"
          >
            {pinChecking ? 'Tekshirilmoqda...' : 'Kirish'}
          </button>
        </form>
      </div>
    );
  }

  // UNLOCKED EXECUTIVE DASHBOARD
  return (
    <div className="min-h-screen bg-slate-950 text-white pb-12 relative overflow-x-hidden">
      {/* Subtle Ambient Gold/Indigo Glow */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
        <div className="absolute -top-32 left-1/4 w-96 h-96 bg-amber-500/10 rounded-full blur-[130px]" />
        <div className="absolute bottom-0 right-1/4 w-96 h-96 bg-indigo-600/12 rounded-full blur-[130px]" />
      </div>

      {/* Minimal Sticky Top Bar */}
      <header className="sticky top-0 z-40 bg-slate-950/80 backdrop-blur-2xl border-b border-white/10 px-4 py-3">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => navigate('/')}
              className="p-2 rounded-full bg-white/10 hover:bg-white/15 text-white transition cursor-pointer"
              title="Chiqish"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-300 to-amber-500 text-slate-950 flex items-center justify-center shadow">
                <Crown className="w-4 h-4" />
              </span>
              <span className="text-sm font-black tracking-tight">Ega Paneli</span>
            </div>
            {state.emergencyStopped && (
              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-[10px] font-black animate-pulse">
                STOP
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              onClick={loadLiveSupabaseData}
              className="p-2 rounded-full bg-white/10 hover:bg-white/15 text-amber-300 transition cursor-pointer"
              title="Yangilash"
            >
              <RefreshCw className={`w-4 h-4 ${loadingLive ? 'animate-spin' : ''}`} />
            </button>
            <button
              onClick={handleLockPanel}
              className="flex items-center gap-1 px-3 py-1.5 rounded-full bg-amber-400/15 border border-amber-400/35 text-amber-300 text-xs font-black hover:bg-amber-400/25 transition cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              <span>Qulflash</span>
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 max-w-3xl mx-auto px-3.5 pt-4 space-y-4">
        {/* 4 Compact Stat Tiles */}
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: 'A’zolar', val: liveUsers.length, accent: 'text-amber-300' },
            { label: 'Xonalar', val: liveRooms.length, accent: 'text-emerald-400' },
            { label: 'Ajdarho', val: dragonCount, accent: 'text-purple-300' },
            { label: 'VIP', val: vipCount, accent: 'text-sky-300' },
          ].map((s) => (
            <div
              key={s.label}
              className="rounded-2xl bg-white/[0.06] border border-white/10 px-3 py-2.5 text-center backdrop-blur-xl"
            >
              <div className={`text-lg font-black leading-tight ${s.accent}`}>{s.val}</div>
              <div className="text-[10px] font-bold text-slate-400 mt-0.5">{s.label}</div>
            </div>
          ))}
        </div>

        {/* 4 Clean Primary Tabs */}
        <div className="grid grid-cols-4 gap-1.5 p-1 rounded-2xl bg-white/[0.06] border border-white/10">
          {(
            [
              { id: 'USERS', label: 'A’zolar', icon: Users },
              { id: 'ROOMS', label: 'Xonalar', icon: Radio },
              { id: 'CONTROL', label: 'Nazorat', icon: Shield },
              { id: 'ROLES', label: 'Bo‘limlar', icon: SlidersHorizontal },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = mainTab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setMainTab(t.id)}
                className={`py-2 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-amber-400 to-amber-500 text-slate-950 shadow-md'
                    : 'text-slate-300 hover:bg-white/5'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* TAB 1: USERS */}
        {mainTab === 'USERS' && (
          <div className="space-y-3">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Ism, @username yoki ID..."
                className="w-full pl-10 pr-4 py-2.5 rounded-2xl bg-white/[0.07] border border-white/12 text-xs font-semibold text-white placeholder:text-slate-400 focus:outline-none focus:border-amber-400/70"
              />
            </div>

            <div className="space-y-2">
              {filteredUsers.map((u) => {
                const isOpen = expandedUserId === u.id;
                const hasDrg = Boolean(u.activeRide && u.activeRide.includes('dragon') && u.activeRide !== 'none');
                return (
                  <div
                    key={u.id}
                    className="rounded-2xl bg-white/[0.06] border border-white/10 overflow-hidden transition"
                  >
                    {/* Compact Summary Row */}
                    <button
                      type="button"
                      onClick={() => setExpandedUserId(isOpen ? null : u.id)}
                      className="w-full p-3 flex items-center justify-between gap-2 text-left hover:bg-white/[0.04] transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar src={u.avatar} name={u.displayName} size="sm" frame={u.activeFrame} vipLevel={u.vipLevel} />
                        <div className="min-w-0">
                          <div className="text-xs font-black text-white truncate flex items-center gap-1.5">
                            <span>{u.displayName}</span>
                            {u.role !== 'USER' && (
                              <span className="px-1.5 py-0.2 rounded-md bg-amber-400/20 text-amber-300 text-[9px] font-black">
                                {u.role}
                              </span>
                            )}
                            {u.isBanned && (
                              <span className="px-1.5 py-0.2 rounded-md bg-rose-500/25 text-rose-300 text-[9px] font-black">
                                BLOK
                              </span>
                            )}
                          </div>
                          <div className="text-[10.5px] font-bold text-slate-400 flex items-center gap-2 mt-0.5">
                            <span>ID {u.uid}</span>
                            <span className="text-amber-300">🪙 {u.coins.toLocaleString()}</span>
                            <span className="text-sky-300">💎 {u.diamonds.toLocaleString()}</span>
                          </div>
                        </div>
                      </div>
                      <span className="p-1.5 rounded-full bg-white/5 text-slate-300 shrink-0">
                        {isOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </span>
                    </button>

                    {/* Expandable Controls */}
                    {isOpen && (
                      <div className="px-3 pb-3 pt-2 border-t border-white/10 space-y-2.5 bg-black/25">
                        {/* Flexible Coins / Diamonds Row */}
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <div className="flex items-center gap-1 bg-white/10 border border-white/15 rounded-xl px-2.5 py-1">
                            <input
                              type="number"
                              min={1}
                              value={customCoinMap[u.id] ?? ''}
                              onChange={(e) =>
                                setCustomCoinMap((prev) => ({ ...prev, [u.id]: e.target.value }))
                              }
                              placeholder="Summa"
                              className="w-20 bg-transparent text-xs font-bold text-white placeholder:text-slate-400 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const amt = Math.max(0, Math.floor(Number(customCoinMap[u.id]) || 0));
                                if (!amt) return;
                                updateMemberLive(u, { coins: (u.coins || 0) + amt }, `+${amt.toLocaleString()} 🪙`);
                                setCustomCoinMap((prev) => ({ ...prev, [u.id]: '' }));
                              }}
                              className="px-2 py-0.5 rounded-lg bg-amber-400 text-slate-950 text-[10.5px] font-black cursor-pointer"
                            >
                              +🪙
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const amt = Math.max(0, Math.floor(Number(customCoinMap[u.id]) || 0));
                                if (!amt) return;
                                updateMemberLive(u, { diamonds: (u.diamonds || 0) + amt }, `+${amt.toLocaleString()} 💎`);
                                setCustomCoinMap((prev) => ({ ...prev, [u.id]: '' }));
                              }}
                              className="px-2 py-0.5 rounded-lg bg-sky-400 text-slate-950 text-[10.5px] font-black cursor-pointer"
                            >
                              +💎
                            </button>
                          </div>

                          <button
                            onClick={() => updateMemberLive(u, { coins: (u.coins || 0) + 10000 }, '+10K 🪙')}
                            className="px-2.5 py-1.5 rounded-xl bg-amber-400/20 text-amber-300 text-[10.5px] font-black cursor-pointer"
                          >
                            +10K
                          </button>
                          <button
                            onClick={() => updateMemberLive(u, { coins: (u.coins || 0) + 100000 }, '+100K 🪙')}
                            className="px-2.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-[10.5px] font-black cursor-pointer"
                          >
                            +100K
                          </button>
                          <button
                            onClick={() => updateMemberLive(u, { diamonds: (u.diamonds || 0) + 1000 }, '+1K 💎')}
                            className="px-2.5 py-1.5 rounded-xl bg-sky-400/20 text-sky-300 text-[10.5px] font-black cursor-pointer"
                          >
                            +1K 💎
                          </button>

                          {currentUser?.id !== u.id && (
                            <>
                              <button
                                onClick={() =>
                                  updateMemberLive(u, { coins: Math.max(0, (u.coins || 0) - 1000) }, '-1K 🪙')
                                }
                                className="px-2.5 py-1.5 rounded-xl bg-orange-500/20 text-orange-300 text-[10.5px] font-black cursor-pointer"
                              >
                                -1K
                              </button>
                              <button
                                onClick={() =>
                                  updateMemberLive(u, { isBanned: !u.isBanned }, !u.isBanned ? 'Bloklandi' : 'Ochildi')
                                }
                                className={`px-2.5 py-1.5 rounded-xl text-[10.5px] font-black flex items-center gap-1 cursor-pointer ${
                                  u.isBanned
                                    ? 'bg-emerald-500/20 text-emerald-300'
                                    : 'bg-rose-500/20 text-rose-300'
                                }`}
                              >
                                <Ban className="w-3 h-3" />
                                <span>{u.isBanned ? 'Ochish' : 'Blok'}</span>
                              </button>
                            </>
                          )}
                        </div>

                        {/* VIP / Dragon / Role Compact Selectors */}
                        <div className="grid grid-cols-3 gap-1.5">
                          <select
                            value={u.vipLevel || 0}
                            onChange={(e) => {
                              const lvl = Number(e.target.value);
                              const vipMeta = lvl > 0 ? VIP_LEVELS_1_TO_12[lvl - 1] : null;
                              updateMemberLive(
                                u,
                                {
                                  vipLevel: lvl,
                                  activeFrame: vipMeta ? vipMeta.frameCode : '',
                                  activeBubble: vipMeta ? vipMeta.bubbleCode : '',
                                },
                                lvl > 0 ? `VIP ${lvl}` : 'VIP 0'
                              );
                            }}
                            className="px-2 py-1.5 rounded-xl bg-slate-900 border border-white/15 text-[11px] font-bold text-white"
                          >
                            <option value={0}>VIP yo‘q</option>
                            {VIP_LEVELS_1_TO_12.map((v) => (
                              <option key={v.level} value={v.level}>
                                VIP {v.level}
                              </option>
                            ))}
                          </select>

                          <select
                            value={hasDrg ? u.activeRide : ''}
                            onChange={(e) =>
                              updateMemberLive(u, { activeRide: e.target.value }, e.target.value ? 'Ajdarho ON' : 'Ajdarho OFF')
                            }
                            className="px-2 py-1.5 rounded-xl bg-slate-900 border border-white/15 text-[11px] font-bold text-white"
                          >
                            <option value="">🐉 Yo‘q</option>
                            <option value="ride-dragon-xaldris">🐉 Xaldris</option>
                          </select>

                          <select
                            value={u.role || 'USER'}
                            onChange={(e) => updateMemberLive(u, { role: e.target.value as any }, e.target.value)}
                            className="px-2 py-1.5 rounded-xl bg-slate-900 border border-white/15 text-[11px] font-bold text-white"
                          >
                            <option value="USER">USER</option>
                            <option value="HOST">HOST</option>
                            <option value="AGENT">AGENT</option>
                            <option value="ADMIN">ADMIN</option>
                            <option value="SUPER_ADMIN">SUPER_ADMIN</option>
                            <option value="MANAGER">MANAGER</option>
                            <option value="OWNER">OWNER</option>
                          </select>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: ROOMS & BROADCAST */}
        {mainTab === 'ROOMS' && (
          <div className="space-y-3">
            <form
              onSubmit={handleBroadcast}
              className="rounded-2xl bg-white/[0.06] border border-white/10 p-3 flex items-center gap-2"
            >
              <Megaphone className="w-4 h-4 text-amber-400 shrink-0" />
              <input
                value={broadcastText}
                onChange={(e) => setBroadcastText(e.target.value)}
                placeholder="Barcha xonalarga e’lon..."
                className="flex-1 bg-transparent text-xs font-semibold text-white placeholder:text-slate-400 focus:outline-none"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-black flex items-center gap-1 cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Yuborish</span>
              </button>
            </form>

            <div className="space-y-2">
              {liveRooms.length === 0 ? (
                <div className="rounded-2xl bg-white/[0.04] border border-white/10 py-10 text-center text-xs font-bold text-slate-400">
                  Jonli xonalar yo‘q
                </div>
              ) : (
                liveRooms.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-2xl bg-white/[0.06] border border-white/10 p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white truncate">{r.title}</div>
                      <div className="text-[10.5px] font-bold text-slate-400">
                        {r.hostName} • 👥 {r.viewerCount}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => navigate(r.type === 'VIDEO' ? `/video/${r.id}` : `/voice/${r.id}`)}
                        className="px-3 py-1.5 rounded-xl bg-emerald-500 text-slate-950 text-[11px] font-black cursor-pointer"
                      >
                        Kirish
                      </button>
                      <button
                        onClick={() => handleCloseLiveRoom(r)}
                        className="px-3 py-1.5 rounded-xl bg-rose-500/20 text-rose-300 text-[11px] font-black cursor-pointer"
                      >
                        Yopish
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* TAB 3: CONTROL (PERMISSIONS, 2FA STOP, AUDIT LOG) */}
        {mainTab === 'CONTROL' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Manager Permissions */}
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-2">
                <div className="text-xs font-black text-amber-300 flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5" />
                  <span>Manager ruxsatlari</span>
                </div>
                {(
                  [
                    ['manageAdmins', 'Adminlar'],
                    ['assignAgents', 'Agentlar'],
                    ['controlRooms', 'Xonalar'],
                    ['viewReports', 'Hisobotlar'],
                  ] as const
                ).map(([k, lbl]) => (
                  <div key={k} className="flex items-center justify-between py-1 border-b border-white/10 last:border-0">
                    <span className="text-xs font-bold text-slate-200">{lbl}</span>
                    <button
                      onClick={() => toggleManagerPermission(k)}
                      className={`px-3 py-1 rounded-full text-[10px] font-black cursor-pointer ${
                        state.managerPermissions[k]
                          ? 'bg-emerald-400 text-slate-950'
                          : 'bg-white/10 text-slate-400'
                      }`}
                    >
                      {state.managerPermissions[k] ? 'ON' : 'OFF'}
                    </button>
                  </div>
                ))}
              </div>

              {/* Emergency Stop */}
              <div className="rounded-2xl bg-rose-500/10 border border-rose-500/30 p-3.5 space-y-2.5">
                <div className="text-xs font-black text-rose-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Favqulodda to‘xtatish</span>
                </div>
                <div className="flex gap-2">
                  <input
                    type="password"
                    value={twoFaCode}
                    onChange={(e) => setTwoFaCode(e.target.value)}
                    placeholder="PIN"
                    className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs font-bold text-white focus:outline-none"
                  />
                  <button
                    onClick={() => {
                      if (toggleEmergencyStop(twoFaCode)) setTwoFaCode('');
                    }}
                    className={`px-4 py-2 rounded-xl text-xs font-black text-white cursor-pointer ${
                      state.emergencyStopped ? 'bg-emerald-500 text-slate-950' : 'bg-rose-600'
                    }`}
                  >
                    {state.emergencyStopped ? 'Yoqish' : 'STOP'}
                  </button>
                </div>
              </div>
            </div>

            {/* Unified Audit Log */}
            <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-2">
              <div className="text-xs font-black text-slate-200 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-sky-400" />
                <span>Harakatlar jurnali</span>
              </div>
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {state.auditLogs.slice(0, 20).map((log) => (
                  <div
                    key={log.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[11px] ${
                      log.critical ? 'bg-amber-400/10 border border-amber-400/25' : 'bg-white/[0.04]'
                    }`}
                  >
                    <div className="min-w-0 truncate">
                      <span className="font-black text-amber-300 mr-1.5">{log.actor}</span>
                      <span className="text-slate-200">{log.actionUz}</span>
                    </div>
                    <span className="text-[10px] font-bold text-slate-400 shrink-0">{log.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: COMPACT SUB-ROLES */}
        {mainTab === 'ROLES' && (
          <div className="space-y-3">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              {(
                [
                  ['MANAGER', 'Manager'],
                  ['SUPER_ADMIN', 'Tizim'],
                  ['ADMIN', 'Admin'],
                  ['AGENT', 'Unvonlar'],
                  ['HOST', 'Tadbir'],
                  ['BOSHLOVCHI', 'Taklif'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setSubRoleTab(id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-black whitespace-nowrap transition cursor-pointer ${
                    subRoleTab === id
                      ? 'bg-white text-slate-950'
                      : 'bg-white/10 text-slate-300 hover:bg-white/15'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {subRoleTab === 'MANAGER' && (
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-2">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-xl bg-white/5">
                    <div className="text-base font-black">{state.kingdoms.length}</div>
                    <div className="text-[10px] text-slate-400">Davlat</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/5">
                    <div className="text-base font-black">{CONTINENTS_10.length}</div>
                    <div className="text-[10px] text-slate-400">Qit’a</div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white/5">
                    <div className="text-base font-black text-emerald-400">{liveRooms.length}</div>
                    <div className="text-[10px] text-slate-400">Faol xona</div>
                  </div>
                </div>
                <div className="space-y-1.5">
                  {state.kingdoms.map((k) => (
                    <div key={k.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/5 text-xs">
                      <span className="font-black">{k.flag} {k.nameUz}</span>
                      <span className="text-[11px] text-slate-300">{k.soldiersCount} • {k.territoriesCount} hudud</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {subRoleTab === 'SUPER_ADMIN' && (
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {TECH_STACK_SPECS.map((t) => (
                    <div key={t.systemUz} className="p-2.5 rounded-xl bg-white/5">
                      <div className="text-[10px] text-slate-400">{t.systemUz}</div>
                      <div className="text-xs font-black text-white mt-0.5">{t.tech}</div>
                    </div>
                  ))}
                </div>
                <div className="text-[11px] font-bold text-emerald-400">
                  ✓ {DATABASE_24_TABLES.length} jadval faol
                </div>
              </div>
            )}

            {subRoleTab === 'ADMIN' && (
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-5 text-center space-y-1.5">
                <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto" />
                <div className="text-xs font-black">Ochiq shikoyatlar yo‘q</div>
              </div>
            )}

            {subRoleTab === 'AGENT' && (
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-2">
                <div className="text-xs font-black text-amber-300">
                  {currentRankMeta.badge} {currentRankMeta.level}. {currentRankMeta.titleUz}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {MILITARY_RANKS_10.map((r) => {
                    const isCur = state.rankLevel === r.level;
                    return (
                      <button
                        key={r.level}
                        disabled={isCur}
                        onClick={() => promoteRank(r.level, 'Ega Paneli')}
                        className={`px-3 py-2 rounded-xl text-left text-xs font-black flex items-center justify-between transition cursor-pointer ${
                          isCur ? 'bg-amber-400 text-slate-950' : 'bg-white/5 text-white hover:bg-white/10'
                        }`}
                      >
                        <span className="truncate">{r.badge} {r.titleUz}</span>
                        {isCur && <Sparkles className="w-3.5 h-3.5 shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {subRoleTab === 'HOST' && (
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 space-y-2.5">
                <form onSubmit={handleCreateEvent} className="flex gap-2">
                  <input
                    value={eventTitle}
                    onChange={(e) => setEventTitle(e.target.value)}
                    placeholder="Tadbir nomi..."
                    className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/15 text-xs text-white focus:outline-none"
                  />
                  <button type="submit" className="px-4 py-2 rounded-xl btn-brand text-xs font-black cursor-pointer">
                    Ochish
                  </button>
                </form>
                {events.map((ev) => (
                  <div key={ev.id} className="flex items-center justify-between px-3 py-2 rounded-xl bg-white/5 text-xs">
                    <span className="font-black">{ev.title}</span>
                    <span className="text-[10px] text-slate-400">{ev.time}</span>
                  </div>
                ))}
              </div>
            )}

            {subRoleTab === 'BOSHLOVCHI' && (
              <div className="rounded-2xl bg-white/[0.06] border border-white/10 p-3.5 flex items-center justify-between gap-2">
                <div className="text-xs font-bold text-slate-200 truncate">
                  {`https://zoralive.vercel.app/?ref=${currentUser?.uid || 'OWNER'}`}
                </div>
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(`https://zoralive.vercel.app/?ref=${currentUser?.uid || 'OWNER'}`);
                    toast('Nusxalandi 📋', 'success');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-sky-400 text-slate-950 text-xs font-black flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5" />
                  <span>Nusxalash</span>
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
};
