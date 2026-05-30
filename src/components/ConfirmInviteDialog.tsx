import { UserCheck } from 'lucide-react';
import { Button } from './ui';

// Shown to a shopper who was assigned a list directly (pending invitation:
// draft + shopper_id = me + no invite_token). Accepting starts the trip;
// declining clears the assignment so the creator can reassign. "Nanti aja"
// dismisses locally so the shopper can browse the list before deciding.
export function ConfirmInviteDialog({
  listName,
  onConfirm,
  onDecline,
  onDismiss,
}: {
  listName: string;
  onConfirm: () => void;
  onDecline: () => void;
  onDismiss: () => void;
}) {
  return (
    <div className="fixed inset-0 bg-brand-blue/20 backdrop-blur-md z-[100] flex items-end sm:items-center justify-center p-6">
      <div className="bg-white w-full max-w-sm rounded-[3rem] p-10 shadow-2xl animate-in slide-in-from-bottom-12 duration-300">
        <div className="text-center mb-10">
          <div className="inline-flex items-center justify-center w-16 h-16 bg-brand-purple/10 rounded-3xl mb-4 text-brand-purple">
            <UserCheck size={32} strokeWidth={3} />
          </div>
          <h3 className="font-extrabold text-2xl tracking-tight mb-2">Diminta Belanja 🤝</h3>
          <p className="text-sm font-medium text-zinc-400">
            Kamu diminta buat belanja <span className="font-bold text-zinc-600">"{listName}"</span>. Mau bantu?
          </p>
        </div>

        <div className="space-y-4">
          <Button className="w-full bg-brand-green shadow-[0_4px_0_0_#1DA86D] h-14 text-lg" onClick={onConfirm}>
            Terima 🚀
          </Button>
          <Button
            variant="outline"
            className="w-full border-red-200 text-red-500 hover:bg-red-50 h-14"
            onClick={onDecline}
          >
            Tolak 🛑
          </Button>
        </div>

        <Button variant="ghost" className="w-full mt-6 text-zinc-400 font-bold" onClick={onDismiss}>
          Lihat Dulu 👀
        </Button>
      </div>
    </div>
  );
}
