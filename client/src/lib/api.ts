import { MOCK_GIFTS } from './mockData';
import { ANIMATED_FRAMES, MYTHIC_DRAGONS, VIP_LEVELS_1_TO_12 } from './mythicCatalog';
import {
  syncProfileToSupabase,
  fetchAllProfilesFromSupabase,
  fetchRoomsFromSupabase,
  fetchRoomByIdFromSupabase,
  createRoomInSupabase,
  closeRoomInSupabase,
  fetchGiftsFromSupabase,
  fetchFamiliesFromSupabase,
  createFamilyInSupabase,
  saveMomentToSupabase,
  updateMomentInSupabase,
  fetchMomentsFromSupabase,
  saveMomentCommentToSupabase,
  fetchMomentCommentsFromSupabase,
  toggleFollowInSupabase,
  fetchFollowsFromSupabase,
  saveClaimedTaskToSupabase,
  fetchClaimedTasksFromSupabase,
  saveWalletLedgerToSupabase,
  fetchWalletLedgerFromSupabase,
  fetchDirectMessagesFromSupabase,
} from './supabaseSync';
import { hydrateRoomSettingsFromSupabase } from './roomSettings';
import { RoomSummary, User } from '../types';

const TOKEN_KEY = 'zoralive_token';
const USER_KEY = 'zoralive_user';
const OWNED_KEY = 'zoralive_owned_codes';
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/+$/, '');

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null): void {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  }
}

export function getStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setStoredUser(user: User | null): void {
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user));
  else localStorage.removeItem(USER_KEY);
}

function getOwnedCodes(): string[] {
  const u = getStoredUser();
  const key = u?.id ? `${OWNED_KEY}_${u.id}` : OWNED_KEY;
  try {
    const raw = localStorage.getItem(key);
    if (raw) {
      const parsed: string[] = JSON.parse(raw);
      const base = new Set(parsed);
      if (u?.activeFrame) base.add(u.activeFrame);
      if (u?.activeRide) base.add(u.activeRide);
      if (u?.activeBubble) base.add(u.activeBubble);
      return Array.from(base);
    }
  } catch {
    // ignore
  }
  const initial = new Set<string>();
  if (u?.activeFrame) initial.add(u.activeFrame);
  if (u?.activeRide) initial.add(u.activeRide);
  if (u?.activeBubble) initial.add(u.activeBubble);
  return Array.from(initial);
}

function addOwnedCode(code: string): void {
  if (!code) return;
  const u = getStoredUser();
  const key = u?.id ? `${OWNED_KEY}_${u.id}` : OWNED_KEY;
  const set = new Set(getOwnedCodes());
  set.add(code);
  localStorage.setItem(key, JSON.stringify(Array.from(set)));
}

const WHEEL_SECTORS = [
  { id: 's1', label: '0.5x', icon: '🍀', multiplier: 0.5, color: '#64748b' },
  { id: 's2', label: '1.5x', icon: '🪙', multiplier: 1.5, color: '#0ea5e9' },
  { id: 's3', label: '2x', icon: '💎', multiplier: 2, color: '#10b981' },
  { id: 's4', label: '0x', icon: '💨', multiplier: 0, color: '#334155' },
  { id: 's5', label: '3x', icon: '🔥', multiplier: 3, color: '#f97316' },
  { id: 's6', label: '5x', icon: '👑', multiplier: 5, color: '#eab308' },
  { id: 's7', label: '1.2x', icon: '⭐', multiplier: 1.2, color: '#8b5cf6' },
  { id: 's8', label: '10x', icon: '🐉', multiplier: 10, color: '#ff3366' },
];

// In-memory state synced with Supabase + localStorage
const LOCAL_DB_KEY = 'zoralive_local_database_v3';

let mockRooms: RoomSummary[] = [];
let mockMoments: any[] = [];
let mockFamilies: any[] = [];
let mockMyFamilyId: string | null = null;
let mockLedger: Array<{ id: string; currency: string; amount: number; description: string; created_at: string }> = [];
let mockClaimedTasks = new Set<string>();
let mockWheelRecent: Array<{ id: string; display_name: string; bet_amount: number; sector_label: string; multiplier: number; win_amount: number }> = [];
let mockFollows = new Set<string>();
let mockComments: Record<string, any[]> = {};

export function loadLocalDb() {
  try {
    const raw = localStorage.getItem(LOCAL_DB_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      if (Array.isArray(data.rooms)) mockRooms = data.rooms;
      if (Array.isArray(data.moments)) mockMoments = data.moments;
      if (Array.isArray(data.families)) mockFamilies = data.families;
      if (Array.isArray(data.ledger)) mockLedger = data.ledger;
      if (data.myFamilyId !== undefined) mockMyFamilyId = data.myFamilyId;
      if (Array.isArray(data.claimedTasks)) mockClaimedTasks = new Set(data.claimedTasks);
      if (Array.isArray(data.follows)) mockFollows = new Set(data.follows);
      if (data.comments) mockComments = data.comments;
    }
  } catch (e) {
    console.warn('Failed to load local DB:', e);
  }
}

export function saveLocalDb() {
  try {
    const data = {
      rooms: mockRooms,
      moments: mockMoments,
      families: mockFamilies,
      ledger: mockLedger,
      myFamilyId: mockMyFamilyId,
      claimedTasks: Array.from(mockClaimedTasks),
      follows: Array.from(mockFollows),
      comments: mockComments,
    };
    localStorage.setItem(LOCAL_DB_KEY, JSON.stringify(data));
  } catch (e) {
    console.warn('Failed to save local DB:', e);
  }
}

if (typeof window !== 'undefined') {
  loadLocalDb();
  // Live Supabase initialization: fetch live rooms, room settings, and families
  hydrateRoomSettingsFromSupabase().catch(() => {});
  fetchRoomsFromSupabase().then((rooms) => {
    if (rooms && rooms.length) mockRooms = rooms;
  });
  fetchFamiliesFromSupabase().then((fams) => {
    if (fams && fams.length) {
      mockFamilies = fams.map((f: any) => ({
        id: f.id,
        tag: f.tag,
        name: f.name,
        badge: f.badge || '👑',
        level: Number(f.level) || 1,
        member_count: Number(f.member_count) || 1,
        honor_xp: 1000,
        leader_name: f.profiles?.display_name || 'Lider',
        members: [],
      }));
    }
  });
}

function buildMockStoreItems() {
  const owned = new Set(getOwnedCodes());
  return [
    // 12 Animated Frames
    ...ANIMATED_FRAMES.map((f) => ({
      id: f.id,
      type: 'FRAME',
      code: f.code,
      name: f.nameUz,
      name_uz: f.nameUz,
      price: f.price,
      vip_tier: f.vipTier || 0,
      owned: owned.has(f.code),
    })),
    // Classic Rides + VIP 5-8 Riders + All 10 Dragon Rides (ALL FREE / OPEN)
    { id: 'st-rd-horse', type: 'RIDE', code: 'ride-horse', name_uz: '🐎 Zirhli Ritsar Oti (VIP 5)', price: 0, vip_tier: 5, owned: owned.has('ride-horse'), image: '/assets/gift-crown.jpg' },
    { id: 'st-rd-mecha', type: 'RIDE', code: 'ride-mecha', name_uz: '🦾 Mexa Ajdarho (VIP 6)', price: 0, vip_tier: 6, owned: owned.has('ride-mecha'), image: '/assets/gift-dragon.jpg' },
    { id: 'st-rd-lambo', type: 'RIDE', code: 'ride-lambo', name_uz: '🏎️ Lyuks Sport Avto (VIP 7)', price: 0, vip_tier: 7, owned: owned.has('ride-lambo'), image: '/assets/gift-car.jpg' },
    { id: 'st-rd-jet', type: 'RIDE', code: 'ride-jet', name_uz: '✈️ Shaxsiy Layner (VIP 8)', price: 0, vip_tier: 8, owned: owned.has('ride-jet'), image: '/assets/gift-yacht.jpg' },
    ...MYTHIC_DRAGONS.map((d) => ({
      id: `st-drg-${d.id}`,
      type: 'RIDE',
      code: d.rideCode,
      name_uz: `🐉 ${d.name} (${d.titleUz})`,
      price: 0,
      vip_tier: d.vipUnlock || 0,
      owned: owned.has(d.rideCode),
      image: d.image,
    })),
    // Chat Bubbles
    { id: 'st-bb-neon', type: 'BUBBLE', code: 'bubble-neon', name_uz: 'Neon Chat Pufagi', price: 0, vip_tier: 1, owned: owned.has('bubble-neon') },
    { id: 'st-bb-rose', type: 'BUBBLE', code: 'bubble-rose', name_uz: 'Pushti Chat Pufagi', price: 0, vip_tier: 3, owned: owned.has('bubble-rose') },
    { id: 'st-bb-gold', type: 'BUBBLE', code: 'bubble-gold', name_uz: 'Oltin Animatsiyali Chat', price: 0, vip_tier: 4, owned: owned.has('bubble-gold') },
    { id: 'st-bb-cosmic', type: 'BUBBLE', code: 'bubble-cosmic', name_uz: 'Cheksiz Kosmik VIP Chat', price: 0, vip_tier: 11, owned: owned.has('bubble-cosmic') },
    // VIP 1-12
    ...VIP_LEVELS_1_TO_12.map((v) => ({
      id: `st-vip-${v.level}`,
      type: 'VIP',
      code: `vip-${v.level}`,
      name_uz: `VIP ${v.level} — ${v.tierName}`,
      price: v.price,
      vip_tier: v.level,
      owned: false,
    })),
  ];
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const isCapacitor =
    typeof window !== 'undefined' &&
    (Boolean((window as any).Capacitor) ||
      window.location.protocol === 'capacitor:' ||
      (window.location.hostname === 'localhost' && !window.location.port));

  const isLocal =
    typeof window !== 'undefined' &&
    (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;

  // If inside Capacitor on Android/iOS without remote backend, or offline:
  // immediately serve fast local database with 0ms latency for buttery-smooth 60fps performance!
  if (isCapacitor && !API_BASE) {
    return handleMockRequest<T>(cleanPath, options);
  }

  // If deployed remotely (Vercel) without external backend, immediately serve fast mock
  if (!API_BASE && !isLocal) {
    return handleMockRequest<T>(cleanPath, options);
  }

  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const targetUrl = API_BASE ? `${API_BASE}/api${cleanPath}` : `/api${cleanPath}`;

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(targetUrl, {
      ...options,
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      return data as T;
    }
  } catch {
    // Network error, 404/405/500, or timeout - proceed to mock
  }

  return await handleMockRequest<T>(cleanPath, options);
}

async function handleMockRequest<T>(rawPath: string, options: RequestInit): Promise<T> {
  const result = await executeMockRequest<T>(rawPath, options);
  const method = (options.method || 'GET').toUpperCase();
  if (method !== 'GET') {
    saveLocalDb();
  }
  return result;
}

async function executeMockRequest<T>(rawPath: string, options: RequestInit): Promise<T> {
  const [path, queryStr] = rawPath.split('?');
  const params = new URLSearchParams(queryStr || '');
  const method = (options.method || 'GET').toUpperCase();
  let body: any = {};
  if (options.body && typeof options.body === 'string') {
    try {
      body = JSON.parse(options.body);
    } catch {
      body = {};
    }
  }

  const storedUser = getStoredUser();
  if (!storedUser && path !== '/auth/login' && path !== '/auth/register' && path !== '/store/gifts') {
    throw new Error('Avtorizatsiya talab qilinadi');
  }
  const currentUser: User = storedUser as User;

  // 1. Auth routes
  if (path === '/auth/me') {
    return { user: currentUser } as unknown as T;
  }

  if (path === '/auth/login' || path === '/auth/register') {
    const username = (body.username || 'foydalanuvchi').trim();
    const uid = Math.floor(Math.random() * 800000) + 100000;
    const newUser: User = {
      id: `user_${Date.now()}`,
      uid,
      username: username.toLowerCase(),
      displayName: (body.displayName || username).trim(),
      avatar: '',
      bio: 'ZoraLive a’zosi',
      country: 'UZ',
      gender: 'other',
      role: 'USER',
      coins: 5000,
      diamonds: 0,
      wealthXp: 200,
      charmXp: 0,
      wealthLevel: 1,
      wealthProgress: 13,
      wealthNextXp: 1500,
      charmLevel: 1,
      charmProgress: 0,
      charmNextXp: 1200,
      vipLevel: 0,
      vipExpiresAt: null,
      activeFrame: '',
      activeRide: '',
      activeBubble: '',
      agencyId: null,
      isBanned: false,
      hostedMinutes: 0,
      followersCount: 0,
      followingCount: 0,
    };
    setStoredUser(newUser);
    setToken(newUser.id);
    return { token: newUser.id, user: newUser } as unknown as T;
  }

  // 2. Rooms
  if (path.startsWith('/rooms')) {
    if (path === '/rooms' && method === 'POST') {
      const newRoom: RoomSummary = {
        id: `room_${Date.now()}`,
        roomNumber: Math.floor(Math.random() * 8000) + 1000,
        title: body.title || 'Yangi Ovozli Xona',
        type: body.type === 'VIDEO' ? 'VIDEO' : body.type === 'GAME' ? 'GAME' : 'VOICE',
        theme: body.theme || 'gold',
        cover: '/assets/stage-palace.jpg',
        country: 'UZ',
        hostId: currentUser.id,
        hostName: currentUser.displayName,
        hostAvatar: currentUser.avatar,
        hostFrame: currentUser.activeFrame || '',
        hostVip: currentUser.vipLevel || 0,
        hostUid: currentUser.uid || 100888,
        seatCount: Number(body.maxCapacity || body.seatCount) || 8,
        maxCapacity: Number(body.maxCapacity || body.seatCount) || 8,
        isLocked: Boolean(body.isLocked),
        roomPassword: String(body.password || ''),
        isLive: true,
        isFeatured: true,
        totalGifts: 0,
        viewerCount: 1,
        hasPk: false,
        occupiedSeats: 1,
      };
      mockRooms.unshift(newRoom);
      saveLocalDb();
      await createRoomInSupabase(currentUser, newRoom.title, newRoom.type, newRoom.id);
      return { room: newRoom } as unknown as T;
    }

    if (path.endsWith('/close')) {
      const m = path.match(/^\/rooms\/([^/?]+)\/close$/);
      if (m?.[1]) {
        mockRooms = mockRooms.filter((r) => r.id !== m[1]);
        saveLocalDb();
        await closeRoomInSupabase(m[1]);
      }
      return { ok: true } as unknown as T;
    }

    if (path.endsWith('/report')) {
      return { ok: true } as unknown as T;
    }

    const roomIdMatch = path.match(/^\/rooms\/([^/?]+)/);
    if (roomIdMatch) {
      const rId = roomIdMatch[1];
      const supaRoom = await fetchRoomByIdFromSupabase(rId);
      const found = supaRoom || mockRooms.find((r) => r.id === rId) || {
        id: rId,
        roomNumber: 8801,
        title: `${currentUser.displayName} xonasi`,
        type: 'VOICE' as const,
        theme: 'light',
        cover: currentUser.avatar || '/assets/stage-palace.jpg',
        country: currentUser.country || 'UZ',
        hostId: currentUser.id,
        hostName: currentUser.displayName,
        hostAvatar: currentUser.avatar,
        hostFrame: currentUser.activeFrame || '',
        hostVip: currentUser.vipLevel || 0,
        hostUid: currentUser.uid,
        seatCount: 8,
        isLive: true,
        isFeatured: true,
        totalGifts: 0,
        viewerCount: 1,
        hasPk: false,
        occupiedSeats: 1,
      };
      return {
        room: {
          ...found,
          notice: `Xush kelibsiz! ${found.title} — jonli suhbatlar va sovg‘alar ✨`,
          isFollowing: mockFollows.has(found.hostId),
          host: {
            id: found.hostId,
            displayName: found.hostName,
            avatar: found.hostAvatar,
            activeFrame: found.hostFrame,
            vipLevel: found.hostVip,
          },
        },
      } as unknown as T;
    }

    const typeFilter = params.get('type');
    const q = (params.get('q') || '').toLowerCase().trim();
    const onlyFollowing = params.get('following') === '1';

    if (onlyFollowing) {
      const cloudFollows = await fetchFollowsFromSupabase(currentUser.id);
      if (cloudFollows.length > 0) {
        mockFollows = new Set(cloudFollows);
      }
    }

    const supaRooms = await fetchRoomsFromSupabase();
    let list = supaRooms !== null ? supaRooms : [...mockRooms];
    if (onlyFollowing) list = list.filter((r) => mockFollows.has(r.hostId));
    else if (typeFilter && typeFilter !== 'ALL') list = list.filter((r) => r.type === typeFilter);
    if (q) {
      list = list.filter(
        (r) =>
          r.title.toLowerCase().includes(q) ||
          r.hostName.toLowerCase().includes(q) ||
          String(r.roomNumber).includes(q)
      );
    }
    return { rooms: list } as unknown as T;
  }

  // 3. Store & Gifts (Full MOCK_GIFTS with all 10 Mythic Dragons + custom Supabase gifts)
  if (path === '/store/gifts') {
    const baseGifts = MOCK_GIFTS.map((g) => ({ ...g, price: 0 }));
    const liveGifts = await fetchGiftsFromSupabase();
    if (liveGifts && liveGifts.length > 0) {
      const knownNames = new Set(baseGifts.map((b) => b.name_uz.toLowerCase()));
      const extra = liveGifts
        .filter((lg: any) => !knownNames.has(String(lg.name_uz || '').toLowerCase()))
        .map((lg: any) => ({
          ...lg,
          icon: String(lg.icon || '').startsWith('/') ? '🎁' : lg.icon || '🎁',
          price: 0,
        }));
      return { gifts: [...baseGifts, ...extra] } as unknown as T;
    }
    return { gifts: baseGifts } as unknown as T;
  }

  if (path === '/store/items') {
    return { items: buildMockStoreItems() } as unknown as T;
  }

  if (path === '/store/buy') {
    const items = buildMockStoreItems();
    const found = items.find((i) => i.id === body.itemId || i.code === body.code);
    const price = 0;
    const itemType = found?.type || body.itemType;
    const code = found?.code || body.code;

    currentUser.wealthXp = (currentUser.wealthXp || 0) + 100;

    if (itemType === 'VIP') {
      const tierNum = Number(found?.vip_tier || String(code).replace('vip-', '') || 1);
      const vipMeta = VIP_LEVELS_1_TO_12[Math.min(12, Math.max(1, tierNum)) - 1];
      currentUser.vipLevel = tierNum;
      if (vipMeta) {
        currentUser.activeFrame = vipMeta.frameCode;
        currentUser.activeBubble = vipMeta.bubbleCode;
        addOwnedCode(vipMeta.frameCode);
        addOwnedCode(vipMeta.bubbleCode);
      }
    } else if (itemType === 'FRAME' && code) {
      currentUser.activeFrame = code;
      addOwnedCode(code);
    } else if (itemType === 'RIDE' && code) {
      currentUser.activeRide = code;
      addOwnedCode(code);
    } else if (itemType === 'BUBBLE' && code) {
      currentUser.activeBubble = code;
      addOwnedCode(code);
    }

    const buyTx = {
      id: `tx_${Date.now()}`,
      currency: 'COINS',
      amount: -price,
      description: `Do‘kon: ${found?.name_uz || code}`,
      created_at: new Date().toISOString(),
    };
    mockLedger.unshift(buyTx);
    saveLocalDb();
    saveWalletLedgerToSupabase(currentUser.id, buyTx).catch(() => {});
    setStoredUser(currentUser);
    syncProfileToSupabase(currentUser);
    return { ok: true, user: currentUser } as unknown as T;
  }

  if (path === '/store/equip') {
    const { itemType, itemCode } = body;
    if (itemType === 'FRAME') currentUser.activeFrame = itemCode || '';
    else if (itemType === 'RIDE') currentUser.activeRide = itemCode || '';
    else if (itemType === 'BUBBLE') currentUser.activeBubble = itemCode || '';
    setStoredUser(currentUser);
    syncProfileToSupabase(currentUser);
    return { ok: true, user: currentUser } as unknown as T;
  }

  // 4. Lucky Wheel
  if (path === '/games/wheel/config') {
    return { sectors: WHEEL_SECTORS, recent: mockWheelRecent } as unknown as T;
  }

  if (path === '/games/wheel/spin') {
    const bet = Math.max(0, Number(body.bet || 50));
    const sectorIndex = Math.floor(Math.random() * WHEEL_SECTORS.length);
    const sector = WHEEL_SECTORS[sectorIndex];
    const winAmount = Math.round(Math.max(50, bet) * sector.multiplier);
    currentUser.coins = (currentUser.coins || 0) + winAmount;
    setStoredUser(currentUser);
    syncProfileToSupabase({ id: currentUser.id, coins: currentUser.coins });
    mockWheelRecent.unshift({
      id: `w_${Date.now()}`,
      display_name: currentUser.displayName,
      bet_amount: bet,
      sector_label: sector.label,
      multiplier: sector.multiplier,
      win_amount: winAmount,
    });
    mockWheelRecent = mockWheelRecent.slice(0, 12);
    return { sectorIndex, sector, bet, winAmount, coins: currentUser.coins } as unknown as T;
  }

  // 5. Moments (Synced with Supabase)
  if (path === '/moments') {
    if (method === 'POST') {
      const newM = {
        id: `m_${Date.now()}`,
        userId: currentUser.id,
        displayName: currentUser.displayName,
        avatar: currentUser.avatar,
        frame: currentUser.activeFrame || '',
        vipLevel: currentUser.vipLevel || 0,
        content: body.content || '',
        imageUrl: body.imageUrl || '',
        likesCount: 0,
        commentsCount: 0,
        liked: false,
        likedBy: [] as string[],
        createdAt: new Date().toISOString(),
      };
      mockMoments.unshift(newM);
      saveLocalDb();
      saveMomentToSupabase(newM).catch(() => {});
      return { moment: newM } as unknown as T;
    }
    const cloudMoments = await fetchMomentsFromSupabase();
    if (cloudMoments.length > 0) {
      const mergedMap = new Map<string, any>();
      for (const cm of cloudMoments) mergedMap.set(cm.id, cm);
      for (const lm of mockMoments) {
        if (!mergedMap.has(lm.id)) mergedMap.set(lm.id, lm);
      }
      mockMoments = Array.from(mergedMap.values()).sort(
        (a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime()
      );
      saveLocalDb();
    }
    const hydrated = mockMoments.map((m) => ({
      ...m,
      liked: Array.isArray(m.likedBy) ? m.likedBy.includes(currentUser.id) : Boolean(m.liked),
    }));
    return { moments: hydrated } as unknown as T;
  }

  const momentLikeMatch = path.match(/^\/moments\/([^/]+)\/like$/);
  if (momentLikeMatch) {
    const m = mockMoments.find((x) => x.id === momentLikeMatch[1]);
    if (m) {
      const likedBy: string[] = Array.isArray(m.likedBy) ? [...m.likedBy] : [];
      const hasLiked = likedBy.includes(currentUser.id);
      if (hasLiked) {
        m.likedBy = likedBy.filter((id) => id !== currentUser.id);
        m.liked = false;
        m.likesCount = Math.max(0, (m.likesCount || 0) - 1);
      } else {
        m.likedBy = [...likedBy, currentUser.id];
        m.liked = true;
        m.likesCount = (m.likesCount || 0) + 1;
      }
      saveLocalDb();
      updateMomentInSupabase(m).catch(() => {});
      return { liked: m.liked } as unknown as T;
    }
    return { liked: true } as unknown as T;
  }

  const momentCommentMatch = path.match(/^\/moments\/([^/]+)\/comments$/);
  if (momentCommentMatch) {
    const mid = momentCommentMatch[1];
    if (method === 'POST') {
      const comment = {
        id: `c_${Date.now()}`,
        display_name: currentUser.displayName,
        content: body.content || body.text || 'Ajoyib!',
        created_at: new Date().toISOString(),
      };
      mockComments[mid] = [...(mockComments[mid] || []), comment];
      const m = mockMoments.find((x) => x.id === mid);
      if (m) {
        m.commentsCount = (m.commentsCount || 0) + 1;
        updateMomentInSupabase(m).catch(() => {});
      }
      saveLocalDb();
      saveMomentCommentToSupabase(mid, currentUser.id, comment).catch(() => {});
      return { comment } as unknown as T;
    }
    const cloudComments = await fetchMomentCommentsFromSupabase(mid);
    if (cloudComments.length > 0) {
      const cMap = new Map<string, any>();
      for (const cc of cloudComments) cMap.set(cc.id, cc);
      for (const lc of mockComments[mid] || []) {
        if (!cMap.has(lc.id)) cMap.set(lc.id, lc);
      }
      mockComments[mid] = Array.from(cMap.values());
      saveLocalDb();
    }
    return { comments: mockComments[mid] || [] } as unknown as T;
  }

  // 6. Families / Clans
  if (path.startsWith('/families')) {
    if (path === '/families/create') {
      const clan = {
        id: `clan_${Date.now()}`,
        tag: (body.tag || 'NEW').toUpperCase().slice(0, 4),
        name: body.name || 'Yangi Klan',
        badge: body.badge || '👑',
        level: 1,
        member_count: 1,
        honor_xp: 1000,
        leader_name: currentUser.displayName,
        members: [
          {
            id: currentUser.id,
            display_name: currentUser.displayName,
            avatar: currentUser.avatar,
            vip_level: currentUser.vipLevel,
            wealth_xp: currentUser.wealthXp,
          },
        ],
      };
      mockFamilies.unshift(clan);
      mockMyFamilyId = clan.id;
      saveLocalDb();
      createFamilyInSupabase(clan.name, clan.tag, currentUser);
      return { family: clan } as unknown as T;
    }
    if (path === '/families/leave') {
      mockMyFamilyId = null;
      saveLocalDb();
      return { ok: true } as unknown as T;
    }
    const joinMatch = path.match(/^\/families\/([^/]+)\/join$/);
    if (joinMatch) {
      mockMyFamilyId = joinMatch[1];
      saveLocalDb();
      return { ok: true } as unknown as T;
    }
    const supaFamilies = await fetchFamiliesFromSupabase();
    const familyList = supaFamilies && supaFamilies.length > 0 ? supaFamilies : mockFamilies;
    const myFamily = familyList.find((f: any) => f.id === mockMyFamilyId) || null;
    return { families: familyList, myFamily } as unknown as T;
  }

  // 7. Tasks
  const BASE_TASKS = [
    { id: 't1', code: 'daily_checkin', icon: '🎁', title: 'Kundalik kirish bonusi', reward: 500 },
    { id: 't2', code: 'watch_5m', icon: '📺', title: '5 daqiqa jonli efir ko‘rish', reward: 350 },
    { id: 't3', code: 'send_dragon', icon: '🐉', title: '1 ta sovg‘a yuborish', reward: 1000 },
    { id: 't4', code: 'chat_room', icon: '🎙️', title: 'Ovozli yoki Video xonada suhbatlashish', reward: 400 },
  ];

  if (path === '/tasks') {
    const cloudTasks = await fetchClaimedTasksFromSupabase(currentUser.id);
    if (cloudTasks.length > 0) {
      cloudTasks.forEach((tc) => mockClaimedTasks.add(tc));
      saveLocalDb();
    }
    return {
      tasks: BASE_TASKS.map((t) => ({
        ...t,
        claimed: mockClaimedTasks.has(t.id) || mockClaimedTasks.has(t.code),
      })),
    } as unknown as T;
  }

  if (path === '/tasks/claim') {
    const code = String(body.code || body.taskId || 't1');
    const taskMeta = BASE_TASKS.find((t) => t.code === code || t.id === code);
    if (mockClaimedTasks.has(code) || (taskMeta && (mockClaimedTasks.has(taskMeta.id) || mockClaimedTasks.has(taskMeta.code)))) {
      throw new Error('Bu vazifa allaqachon olingan');
    }
    mockClaimedTasks.add(code);
    if (taskMeta) {
      mockClaimedTasks.add(taskMeta.id);
      mockClaimedTasks.add(taskMeta.code);
    }
    const reward = taskMeta?.reward || 500;
    currentUser.coins = (currentUser.coins || 0) + reward;
    setStoredUser(currentUser);
    syncProfileToSupabase({ id: currentUser.id, coins: currentUser.coins });
    const taskTx = {
      id: `tx_${Date.now()}`,
      currency: 'COINS',
      amount: reward,
      description: `Vazifa: ${taskMeta?.title || 'Kundalik mukofot'}`,
      created_at: new Date().toISOString(),
    };
    mockLedger.unshift(taskTx);
    saveLocalDb();
    saveClaimedTaskToSupabase(currentUser.id, taskMeta?.code || code).catch(() => {});
    saveWalletLedgerToSupabase(currentUser.id, taskTx).catch(() => {});
    return { reward, coins: currentUser.coins } as unknown as T;
  }

  // 8. Wallet (All packs free for open testing + Supabase synced ledger)
  const TOPUP_PACKAGES = [
    { id: 'pkg-1', coins: 5000, bonus: 0, priceUsd: 0, priceUzs: 0, badge: 'Tekin' },
    { id: 'pkg-2', coins: 15000, bonus: 1500, priceUsd: 0, priceUzs: 0, badge: 'Tekin' },
    { id: 'pkg-3', coins: 50000, bonus: 5000, priceUsd: 0, priceUzs: 0, badge: 'Tekin' },
    { id: 'pkg-4', coins: 150000, bonus: 25000, priceUsd: 0, priceUzs: 0, badge: 'VIP Tekin' },
    { id: 'pkg-5', coins: 500000, bonus: 100000, priceUsd: 0, priceUzs: 0, badge: 'Cheksiz Tekin' },
  ];

  if (path === '/wallet') {
    const cloudLedger = await fetchWalletLedgerFromSupabase(currentUser.id);
    if (cloudLedger.length > 0) {
      const txMap = new Map<string, any>();
      for (const tx of cloudLedger) txMap.set(tx.id, tx);
      for (const ltx of mockLedger) {
        if (!txMap.has(ltx.id)) txMap.set(ltx.id, ltx);
      }
      mockLedger = Array.from(txMap.values()).sort(
        (a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      );
      saveLocalDb();
    }
    return {
      coins: currentUser.coins,
      diamonds: currentUser.diamonds,
      packages: TOPUP_PACKAGES,
      ledger: mockLedger,
    } as unknown as T;
  }

  if (path === '/wallet/topup') {
    const pkg = TOPUP_PACKAGES.find((p) => p.id === body.packageId);
    const added = pkg ? pkg.coins + pkg.bonus : Number(body.coins || body.amount || 5000);
    currentUser.coins += added;
    setStoredUser(currentUser);
    syncProfileToSupabase({ id: currentUser.id, coins: currentUser.coins });
    const topupTx = {
      id: `tx_${Date.now()}`,
      currency: 'COINS',
      amount: added,
      description: `${body.provider || 'Click'} orqali to‘ldirish (+${added.toLocaleString()})`,
      created_at: new Date().toISOString(),
    };
    mockLedger.unshift(topupTx);
    saveLocalDb();
    saveWalletLedgerToSupabase(currentUser.id, topupTx).catch(() => {});
    return { added, coins: currentUser.coins } as unknown as T;
  }

  if (path === '/wallet/exchange') {
    const diamonds = Number(body.diamonds || 100);
    if (currentUser.diamonds < diamonds) throw new Error('Olmoslar yetarli emas');
    const coinsGain = diamonds * 2;
    currentUser.diamonds -= diamonds;
    currentUser.coins += coinsGain;
    setStoredUser(currentUser);
    syncProfileToSupabase(currentUser);
    const exTx = {
      id: `tx_${Date.now()}`,
      currency: 'COINS',
      amount: coinsGain,
      description: `${diamonds} 💎 almashtirildi`,
      created_at: new Date().toISOString(),
    };
    mockLedger.unshift(exTx);
    saveLocalDb();
    saveWalletLedgerToSupabase(currentUser.id, exTx).catch(() => {});
    return { coinsGain, coins: currentUser.coins, diamonds: currentUser.diamonds } as unknown as T;
  }

  if (path === '/wallet/withdraw') {
    throw new Error('Bu ilovada pul yechish va daromad olish mavjud emas');
  }

  // 9. Agency (Real user-created agencies only, no hardcoded demo ZORA77)
  if (path.startsWith('/agency')) {
    const agKey = 'zoralive_agencies_v1';
    const storedAgencies: any[] = (() => {
      try {
        const raw = localStorage.getItem(agKey);
        return raw ? JSON.parse(raw) : [];
      } catch {
        return [];
      }
    })();

    if (path === '/agency/create' && method === 'POST') {
      const name = String(body.name || '').trim();
      const code = String(body.code || '').trim().toUpperCase();
      if (!name || !code) throw new Error('Agentlik nomi va kodini kiriting');
      const created = {
        id: `ag_${Date.now()}`,
        name,
        code,
        ownerId: currentUser.id,
        members: [currentUser.id],
      };
      storedAgencies.push(created);
      localStorage.setItem(agKey, JSON.stringify(storedAgencies));
      currentUser.agencyId = created.id;
      setStoredUser(currentUser);
      return { agency: created } as unknown as T;
    }

    if (path === '/agency/join' && method === 'POST') {
      const code = String(body.code || '').trim().toUpperCase();
      const found = storedAgencies.find((a) => a.code === code);
      if (!found) throw new Error('Bunday agentlik kodi topilmadi');
      if (!found.members.includes(currentUser.id)) found.members.push(currentUser.id);
      localStorage.setItem(agKey, JSON.stringify(storedAgencies));
      currentUser.agencyId = found.id;
      setStoredUser(currentUser);
      return { agency: found } as unknown as T;
    }

    if (path === '/agency/leave' && method === 'POST') {
      for (const a of storedAgencies) {
        a.members = (a.members || []).filter((id: string) => id !== currentUser.id);
      }
      localStorage.setItem(agKey, JSON.stringify(storedAgencies));
      currentUser.agencyId = null;
      setStoredUser(currentUser);
      return { ok: true } as unknown as T;
    }

    const myAg = storedAgencies.find(
      (a) => a.id === currentUser.agencyId || (a.members || []).includes(currentUser.id)
    );
    const liveProfiles = myAg ? await fetchAllProfilesFromSupabase() : [];
    const roster = myAg ? liveProfiles.filter((u) => (myAg.members || []).includes(u.id)) : [];
    return {
      myAgency: myAg || null,
      roster,
    } as unknown as T;
  }

  // 10. Users, Leaderboard & Directory
  if (path === '/users/leaderboard') {
    const type = params.get('type') || 'wealth';
    if (type === 'agency') {
      const storedAgencies: any[] = (() => {
        try {
          const raw = localStorage.getItem('zoralive_agencies_v1');
          return raw ? JSON.parse(raw) : [];
        } catch {
          return [];
        }
      })();
      return {
        agencies: storedAgencies.map((a) => ({
          id: a.id,
          name: a.name,
          code: a.code,
          total_earned: 0,
          host_count: (a.members || []).length,
        })),
      } as unknown as T;
    }
    const liveProfiles = await fetchAllProfilesFromSupabase();
    const users = [...liveProfiles].sort((a, b) =>
      type === 'charm' ? b.charmXp - a.charmXp : b.wealthXp - a.wealthXp
    );
    return { users } as unknown as T;
  }

  if (path === '/users/directory') {
    const q = (params.get('q') || '').toLowerCase();
    const [liveProfiles, cloudFollows] = await Promise.all([
      fetchAllProfilesFromSupabase(),
      fetchFollowsFromSupabase(currentUser.id),
    ]);
    if (cloudFollows.length > 0) {
      mockFollows = new Set(cloudFollows);
      saveLocalDb();
    }
    const list = liveProfiles
      .filter((u) => !q || u.displayName.toLowerCase().includes(q) || u.username.toLowerCase().includes(q))
      .map((u) => ({ ...u, isFollowing: mockFollows.has(u.id) }));
    return { users: list } as unknown as T;
  }

  const followMatch = path.match(/^\/users\/([^/]+)\/follow$/);
  if (followMatch) {
    const tid = followMatch[1];
    let following: boolean;
    if (mockFollows.has(tid)) {
      mockFollows.delete(tid);
      following = false;
    } else {
      mockFollows.add(tid);
      following = true;
    }
    currentUser.followingCount = mockFollows.size;
    setStoredUser(currentUser);
    saveLocalDb();
    toggleFollowInSupabase(currentUser.id, tid, following).catch(() => {});
    syncProfileToSupabase({ id: currentUser.id, followingCount: currentUser.followingCount });
    return { following } as unknown as T;
  }

  if (path === '/users/profile') {
    Object.assign(currentUser, {
      displayName: body.displayName || currentUser.displayName,
      bio: body.bio !== undefined ? body.bio : currentUser.bio,
      avatar: body.avatar !== undefined ? body.avatar : currentUser.avatar,
      gender: body.gender !== undefined ? body.gender : currentUser.gender,
      country: body.country !== undefined ? body.country : currentUser.country,
    });
    setStoredUser(currentUser);
    syncProfileToSupabase({
      id: currentUser.id,
      displayName: currentUser.displayName,
      bio: currentUser.bio,
      avatar: currentUser.avatar,
      gender: currentUser.gender,
      country: currentUser.country,
    });
    return { user: currentUser } as unknown as T;
  }

  // 11. Messages (Synced with Supabase)
  if (path === '/messages/conversations') {
    const [liveProfiles, cloudDms] = await Promise.all([
      fetchAllProfilesFromSupabase(),
      fetchDirectMessagesFromSupabase(currentUser.id),
    ]);
    const peers = liveProfiles.filter((u) => u.id !== currentUser.id);
    const dmStore: Record<string, any[]> = (() => {
      try {
        return JSON.parse(localStorage.getItem('zoralive_dms_v1') || '{}');
      } catch {
        return {};
      }
    })();
    if (cloudDms.length > 0) {
      for (const msg of cloudDms) {
        const key = [msg.sender_id, msg.receiver_id].sort().join('__');
        const list = dmStore[key] || [];
        if (!list.some((x) => x.id === msg.id)) {
          dmStore[key] = [...list, msg].sort(
            (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
          );
        }
      }
      try {
        localStorage.setItem('zoralive_dms_v1', JSON.stringify(dmStore));
      } catch {
        // ignore
      }
    }
    return {
      conversations: peers.slice(0, 12).map((peer) => {
        const key = [currentUser.id, peer.id].sort().join('__');
        const thread = dmStore[key] || [];
        const last = thread[thread.length - 1];
        return {
          peer,
          lastMessage: last ? last.content : 'Suhbat boshlash uchun yozing...',
          updatedAt: last ? last.created_at : new Date().toISOString(),
        };
      }),
    } as unknown as T;
  }

  const dmMatch = path.match(/^\/messages\/([^/]+)$/);
  if (dmMatch) {
    const peerId = dmMatch[1];
    const key = [currentUser.id, peerId].sort().join('__');
    let thread: any[] = [];
    const dmStore: Record<string, any[]> = (() => {
      try {
        return JSON.parse(localStorage.getItem('zoralive_dms_v1') || '{}');
      } catch {
        return {};
      }
    })();
    thread = dmStore[key] || [];
    const cloudThread = await fetchDirectMessagesFromSupabase(currentUser.id, peerId);
    if (cloudThread.length > 0) {
      const mMap = new Map<string, any>();
      for (const m of thread) mMap.set(m.id, m);
      for (const m of cloudThread) mMap.set(m.id, m);
      thread = Array.from(mMap.values()).sort(
        (a, b) => new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime()
      );
      dmStore[key] = thread.slice(-80);
      try {
        localStorage.setItem('zoralive_dms_v1', JSON.stringify(dmStore));
      } catch {
        // ignore
      }
    }
    return { messages: thread } as unknown as T;
  }

  // 12. Admin
  if (path.startsWith('/admin')) {
    const [liveProfiles, liveRooms] = await Promise.all([
      fetchAllProfilesFromSupabase(),
      fetchRoomsFromSupabase(),
    ]);
    return {
      stats: {
        users: liveProfiles.length,
        liveRooms: (liveRooms || mockRooms).length,
        totalGifts: 0,
        pendingPayouts: 0,
        openReports: 0,
      },
      users: liveProfiles,
      rooms: liveRooms || mockRooms,
      payouts: [],
      reports: [],
    } as unknown as T;
  }

  return {} as unknown as T;
}
