import { useState, useRef, useEffect } from 'react';
import { db } from '../lib/db';
import { useMessages } from '../hooks/useMessages';
import { User } from '../lib/types';
import { Button, Input } from '../components/ui';
import { Send } from 'lucide-react';

export default function ChatScreen({ user }: { user: User }) {
  const messages = useMessages(user.householdId);
  const [text, setText] = useState('');
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = () => {
    if (!text.trim()) return;
    db.addMessage(user.householdId, user.id, text.trim());
    setText('');
  };

  return (
    <div className="flex flex-col h-[calc(100vh-80px)] bg-white max-w-md mx-auto relative font-sans text-zinc-900">
      <div className="px-8 pt-10 pb-6">
        <h1 className="text-3xl font-extrabold tracking-tight">Diskusi 💬</h1>
        <p className="text-zinc-400 font-bold text-xs uppercase tracking-widest mt-1">Chat Keluarga</p>
      </div>

      <div className="flex-1 overflow-y-auto px-6 space-y-6">
        {messages.map(msg => {
          const isMe = msg.senderUserId === user.id;
          return (
            <div key={msg.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
              <div className={`max-w-[85%] px-5 py-4 rounded-[1.75rem] shadow-sm ${isMe ? 'bg-brand-blue text-white rounded-tr-none' : 'bg-zinc-50 text-zinc-900 border-2 border-white rounded-tl-none'}`}>
                <p className="text-[15px] font-medium leading-relaxed">{msg.body}</p>
              </div>
              <span className="text-[9px] font-black uppercase tracking-widest text-zinc-300 mt-2 px-2">
                {new Date(msg.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          );
        })}
        <div ref={endRef} />
      </div>

      <div className="p-6 bg-white flex gap-3 items-center">
        <div className="flex-1 bg-zinc-50 rounded-2xl px-2 border-2 border-zinc-50 focus-within:border-brand-blue/20 transition-all">
          <Input 
            className="border-none bg-transparent h-12 focus:ring-0 placeholder:text-zinc-300 font-bold" 
            placeholder="Ketik pesan..." 
            value={text} 
            onChange={e => setText(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSend()}
          />
        </div>
        <Button size="icon" className="w-12 h-12 rounded-2xl flex-shrink-0" onClick={handleSend}>
          <Send size={20} strokeWidth={3} className="ml-0.5" />
        </Button>
      </div>
    </div>
  );
}
