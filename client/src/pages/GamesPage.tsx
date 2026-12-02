import React from 'react';
import { Gamepad2, Coins } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { RpsArcadeGame } from '../components/RpsArcadeGame';

export const GamesPage: React.FC = () => {
  const { user } = useAuth();

  return (
    <div className="min-h-screen app-shell pb-24">
      <header className="sticky top-0 z-30 glass-header px-4 pt-3 pb-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-2xl bg-gradient-to-br from-[#d9654c] to-[#9a3412] text-white flex items-center justify-center shadow-md">
            <Gamepad2 className="w-4 h-4" />
          </span>
          <div>
            <h1 className="text-base font-black text-slate-900 leading-tight">O‘yin Arenasi</h1>
            <p className="text-[10.5px] font-bold text-slate-500">1v1 Tosh • Qaychi • Qog‘oz</p>
          </div>
        </div>

        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200/90 text-amber-800 text-xs font-black shadow-2xs">
          <Coins className="w-3.5 h-3.5 text-amber-500" />
          <span>{(user?.coins || 0).toLocaleString()}</span>
        </div>
      </header>

      <main className="px-3 pt-3 max-w-md mx-auto">
        <RpsArcadeGame />
      </main>
    </div>
  );
};
