import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { db } from '../lib/db';
import { useAuth } from '../contexts/auth';
import { Button } from '../components/ui';
import { UserCheck } from 'lucide-react';

const PENDING_KEY = 'join-pending';

export default function JoinTrip() {
  const { token } = useParams<{ token: string }>();
  const [isLoading, setIsLoading] = useState(false);
  const navigate = useNavigate();
  const { authUser, upsertProfile, signInWithGoogle } = useAuth();
  const joining = useRef(false);

  // Resume after OAuth redirect: Google already gave us the name, so just join
  // the trip and create the profile from the Google account.
  useEffect(() => {
    let cancelled = false;
    const stashed = sessionStorage.getItem(PENDING_KEY);
    if (!stashed || !token || !authUser || joining.current) return;
    joining.current = true;
    (async () => {
      try {
        const payload = JSON.parse(stashed) as { token: string };
        if (payload.token !== token) {
          sessionStorage.removeItem(PENDING_KEY);
          joining.current = false;
          return;
        }
        const trip = await db.joinTrip(token, authUser.id);
        if (!trip) {
          sessionStorage.removeItem(PENDING_KEY);
          joining.current = false;
          if (!cancelled) alert('Link tidak valid atau sudah dipakai! 🛑');
          return;
        }
        await upsertProfile({
          id: authUser.id,
          displayName: authUser.fullName || 'Shopper',
        });
        sessionStorage.removeItem(PENDING_KEY);
        if (!cancelled) navigate(`/list/${trip.id}`);
      } catch (e) {
        console.error(e);
        sessionStorage.removeItem(PENDING_KEY);
        joining.current = false;
        if (!cancelled) alert('Gagal bergabung. 🛡️');
      }
    })();
    return () => { cancelled = true; };
  }, [token, navigate, authUser, upsertProfile]);

  const handleJoin = async () => {
    if (!token) return;
    setIsLoading(true);
    try {
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({ token }));
      await signInWithGoogle(`${window.location.origin}/join/${token}`);
    } catch (e) {
      console.error(e);
      sessionStorage.removeItem(PENDING_KEY);
      alert('Gagal bergabung. Pastikan kamu login dengan Google ya! 🛡️');
      setIsLoading(false);
    }
  };

  // After OAuth we briefly have a session while the join completes.
  const finishing = !!authUser && !!sessionStorage.getItem(PENDING_KEY);

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-[#FDFDFD] text-zinc-900 p-8 font-sans">
      <div className="w-full max-w-sm text-center">
        <div className="inline-flex items-center justify-center w-20 h-20 bg-brand-purple rounded-[2rem] shadow-lg mb-6 -rotate-3">
          <UserCheck size={40} className="text-white" strokeWidth={2.5} />
        </div>
        <h1 className="text-3xl font-extrabold tracking-tight mb-2">Terima Titipan</h1>
        <p className="text-zinc-400 font-medium tracking-tight mb-12">Kamu diundang buat bantuin belanja! ✨</p>

        <div className="bg-white p-8 rounded-[2.5rem] shadow-xl border-2 border-zinc-50 relative">
          <p className="text-zinc-400 font-medium tracking-tight mb-8">
            Masuk pakai Google buat mulai bantuin belanja. 🛒
          </p>

          <Button className="w-full text-lg py-5 gap-3 bg-brand-purple shadow-[0_4px_0_0_#7C5DDF]" onClick={handleJoin} disabled={isLoading || finishing}>
            {isLoading || finishing ? 'Menghubungkan... 🔌' : 'Bantu Belanja! 🚀'}
          </Button>
        </div>
      </div>
    </div>
  );
}
