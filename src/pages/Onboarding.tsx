import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/db';
import { useAuth } from '../contexts/auth';
import { Button, Input } from '../components/ui';
import { ShoppingBag } from 'lucide-react';

type Role = 'sender' | 'shopper' | 'helper';
const PENDING_KEY = 'onboarding-pending';

export default function Onboarding() {
  const [name, setName] = useState('');
  const [householdName, setHouseholdName] = useState('');
  const [role, setRole] = useState<Role>('sender');
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const { authUser, user, upsertProfile, signInWithGoogle } = useAuth();

  // Resume after OAuth redirect: if a session + stashed payload exist and the
  // profile row doesn't yet, finish the household + user creation now.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stashed = sessionStorage.getItem(PENDING_KEY);
      if (!stashed || !authUser) return;
      if (user) {
        sessionStorage.removeItem(PENDING_KEY);
        navigate('/');
        return;
      }
      if (cancelled) return;
      try {
        const payload = JSON.parse(stashed) as { name: string; householdName: string; role: Role };
        const hh = await db.createHousehold(payload.householdName);
        await upsertProfile({
          id: authUser.id,
          displayName: payload.name || authUser.fullName || 'User',
          householdId: hh.id,
          role: payload.role,
        });
        sessionStorage.removeItem(PENDING_KEY);
        navigate('/');
      } catch (e) {
        console.error(e);
        sessionStorage.removeItem(PENDING_KEY);
        alert('Gagal menyelesaikan pendaftaran. Coba lagi ya! 🛡️');
      }
    })();
    return () => { cancelled = true; };
  }, [navigate, authUser, user, upsertProfile]);

  const handleJoin = async () => {
    if (!name || !householdName) return;
    setIsLoading(true);
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ name, householdName, role }));
      await signInWithGoogle(window.location.origin + '/');
      // Browser is now redirecting to Google; nothing else to do.
    } catch (e) {
      console.error(e);
      sessionStorage.removeItem(PENDING_KEY);
      alert('Gagal masuk dengan Google. 🛡️');
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-[#FDFDFD] text-zinc-900 p-8 font-sans">
      <div className="w-full max-w-sm">
        <div className="mb-12 text-center">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-brand-yellow rounded-[2rem] shadow-lg mb-6 rotate-3">
            <ShoppingBag size={40} className="text-white" strokeWidth={2.5} />
          </div>
          <h1 className="text-4xl font-extrabold tracking-tight mb-2">Belanja Bulanan</h1>
          <p className="text-zinc-400 font-medium tracking-tight">Belanja jadi makin seru bareng-bareng! ✨</p>
        </div>

        <div className="space-y-8 bg-white p-8 rounded-[2.5rem] shadow-xl border-2 border-zinc-50 relative">
          <div className="absolute -top-3 -right-3 w-12 h-12 bg-brand-blue rounded-full border-4 border-white shadow-lg flex items-center justify-center text-white font-bold rotate-12">
            Go!
          </div>

          <div className="space-y-6">
            <div>
              <label className="block text-[13px] font-bold text-zinc-400 uppercase tracking-wider mb-2 ml-1">Nama Kamu 👋</label>
              <Input value={name} onChange={e => setName(e.target.value)} placeholder="Misal: Arif" />
            </div>

            <div>
              <label className="block text-[13px] font-bold text-zinc-400 uppercase tracking-wider mb-2 ml-1">Nama Rumah Tangga 🏠</label>
              <Input value={householdName} onChange={e => setHouseholdName(e.target.value)} placeholder="Keluarga..." />
            </div>

            <div>
              <label className="block text-[13px] font-bold text-zinc-400 uppercase tracking-wider mb-2 ml-1">Peran Kamu 🎭</label>
              <div className="flex gap-3">
                {(['sender', 'shopper'] as const).map(r => (
                  <button
                    key={r}
                    className={`flex-1 py-4 text-[13px] rounded-2xl border-2 font-bold transition-all ${role === r ? 'bg-brand-blue border-brand-blue text-white shadow-lg scale-[1.02]' : 'bg-white border-zinc-100 text-zinc-400 hover:border-zinc-200 active:scale-[0.98]'}`}
                    onClick={() => setRole(r)}
                  >
                    {r === 'sender' ? '✍️ Pembuat' : '🛒 Belanja'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="pt-4">
            <Button className="w-full text-lg py-5" onClick={handleJoin} disabled={!name || !householdName || isLoading}>
              {isLoading ? 'Menghubungkan... 🔌' : 'Mulai Sekarang! 🚀'}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
