import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { db } from '../lib/db';
import { useAuth } from '../contexts/auth';
import { Button, Input } from '../components/ui';
import { ShoppingBag } from 'lucide-react';

type Role = 'sender' | 'shopper' | 'helper';
type Mode = 'login' | 'register';
const PENDING_KEY = 'onboarding-pending';

function GoogleMark() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden="true" className="shrink-0">
      <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z" />
      <path fill="#FF3D00" d="m6.306 14.691 6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z" />
      <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z" />
      <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z" />
    </svg>
  );
}

export default function Onboarding() {
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [householdName, setHouseholdName] = useState('');
  const [role, setRole] = useState<Role>('sender');
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const { authUser, user, authResolved, upsertProfile, signInWithGoogle } = useAuth();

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

  // A user who signed in via "Masuk" but has no profile yet (brand-new Google
  // account) lands here with a session but no household — they MUST register.
  // Derive that rather than flipping state in an effect (which the project's
  // lint rules forbid): force register mode and prefill the name from Google.
  const mustRegister =
    authResolved && !!authUser && !user && !sessionStorage.getItem(PENDING_KEY);
  const effectiveMode: Mode = mustRegister ? 'register' : mode;
  // Suggested name from Google, used until the user types over it.
  const nameValue = name || (mustRegister ? authUser?.fullName ?? '' : '');

  const handleLogin = async () => {
    setIsLoading(true);
    try {
      sessionStorage.removeItem(PENDING_KEY);
      await signInWithGoogle(window.location.origin + '/');
      // Browser is now redirecting to Google; nothing else to do.
    } catch (e) {
      console.error(e);
      alert('Gagal masuk dengan Google. 🛡️');
      setIsLoading(false);
    }
  };

  const handleRegister = async () => {
    if (!nameValue || !householdName) return;
    setIsLoading(true);
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ name: nameValue, householdName, role }));
      await signInWithGoogle(window.location.origin + '/');
      // Browser is now redirecting to Google; nothing else to do.
    } catch (e) {
      console.error(e);
      sessionStorage.removeItem(PENDING_KEY);
      alert('Gagal daftar dengan Google. 🛡️');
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

          {/* Masuk / Daftar toggle */}
          <div className="flex gap-2 p-1.5 bg-zinc-100 rounded-2xl">
            {(['login', 'register'] as const).map(m => (
              <button
                key={m}
                className={`flex-1 py-2.5 text-[13px] rounded-xl font-bold tracking-tight transition-all ${effectiveMode === m ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-400 hover:text-zinc-600'}`}
                onClick={() => setMode(m)}
                disabled={isLoading}
              >
                {m === 'login' ? 'Masuk' : 'Daftar'}
              </button>
            ))}
          </div>

          {effectiveMode === 'register' && (
            <div className="space-y-6">
              <div>
                <label className="block text-[13px] font-bold text-zinc-400 uppercase tracking-wider mb-2 ml-1">Nama Kamu 👋</label>
                <Input value={nameValue} onChange={e => setName(e.target.value)} placeholder="Misal: Arif" />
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
          )}

          {effectiveMode === 'login' && (
            <p className="text-center text-zinc-400 font-medium tracking-tight">
              Sudah punya akun? Masuk pakai Google buat lanjut belanja. 🛒
            </p>
          )}

          <div className="pt-2">
            {effectiveMode === 'login' ? (
              <Button
                variant="outline"
                className="w-full text-base py-5 gap-3"
                onClick={handleLogin}
                disabled={isLoading}
              >
                <GoogleMark />
                {isLoading ? 'Menghubungkan... 🔌' : 'Masuk dengan Google'}
              </Button>
            ) : (
              <Button
                variant="outline"
                className="w-full text-base py-5 gap-3"
                onClick={handleRegister}
                disabled={!nameValue || !householdName || isLoading}
              >
                <GoogleMark />
                {isLoading ? 'Menghubungkan... 🔌' : 'Daftar dengan Google'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
