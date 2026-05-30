import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { db } from '../lib/db';
import { useAuth } from '../contexts/auth';
import { Button, Input } from '../components/ui';
import { UserCheck } from 'lucide-react';

const PENDING_KEY = 'join-pending';

export default function JoinTrip() {
  const { token } = useParams<{ token: string }>();
  const [name, setName] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const { authUser, upsertProfile, signInWithGoogle } = useAuth();

  // Resume after OAuth redirect.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stashed = sessionStorage.getItem(PENDING_KEY);
      if (!stashed || !token || !authUser) return;
      if (cancelled) return;
      try {
        const payload = JSON.parse(stashed) as { name: string; token: string };
        if (payload.token !== token) {
          sessionStorage.removeItem(PENDING_KEY);
          return;
        }
        const trip = await db.joinTrip(token, authUser.id);
        if (!trip) {
          sessionStorage.removeItem(PENDING_KEY);
          alert('Link tidak valid atau sudah dipakai! 🛑');
          return;
        }
        await upsertProfile({
          id: authUser.id,
          displayName: payload.name || authUser.fullName || 'Shopper',
          householdId: trip.householdId,
          role: 'shopper',
        });
        sessionStorage.removeItem(PENDING_KEY);
        navigate(`/list/${trip.id}`);
      } catch (e) {
        console.error(e);
        sessionStorage.removeItem(PENDING_KEY);
        alert('Gagal bergabung. 🛡️');
      }
    })();
    return () => { cancelled = true; };
  }, [token, navigate, authUser, upsertProfile]);

  const handleJoin = async () => {
    if (!name || !token) return;
    setIsLoading(true);
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ name, token }));
      await signInWithGoogle(`${window.location.origin}/join/${token}`);
    } catch (e) {
      console.error(e);
      sessionStorage.removeItem(PENDING_KEY);
      alert('Gagal bergabung. Pastikan kamu login dengan Google ya! 🛡️');
      setIsLoading(false);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-[#FDFDFD] text-zinc-900 p-8 font-sans">
      <div className="w-full max-w-sm text-center">
        <div className="inline-flex items-center justify-center w-20 h-20 bg-brand-purple rounded-[2rem] shadow-lg mb-6 -rotate-3">
          <UserCheck size={40} className="text-white" strokeWidth={2.5} />
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight mb-2">Terima Titipan</h1>
        <p className="text-zinc-400 font-medium tracking-tight mb-12">Kamu diundang buat bantuin belanja! ✨</p>

        <div className="bg-white p-8 rounded-[2.5rem] shadow-xl border-2 border-zinc-50 relative text-left">
          <label className="block text-[13px] font-bold text-zinc-400 uppercase tracking-wider mb-2 ml-1">Nama Kamu 🛒</label>
          <Input
            value={name}
            onChange={e => setName(e.target.value)}
            placeholder="Siapa nih yang belanja?"
            className="mb-8"
          />

          <Button className="w-full text-lg py-5 bg-brand-purple shadow-[0_4px_0_0_#7C5DDF]" onClick={handleJoin} disabled={!name || isLoading}>
            {isLoading ? 'Menghubungkan... 🔌' : 'Bantu Belanja! 🚀'}
          </Button>
        </div>
      </div>
    </div>
  );
}
