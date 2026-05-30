import { useRef } from "react";
import { motion, PanInfo, useAnimation } from "motion/react";
import { Check, X, Camera } from "lucide-react";
import { Item } from "../lib/types";

interface Props {
  key?: string;
  item: Item;
  onBought: (item: Item) => void;
  onProblem: (item: Item) => void;
}

export function SwipeableItem({ item, onBought, onProblem }: Props) {
  const controls = useAnimation();
  const x = useRef(0);
  
  const handleDragEnd = async (event: any, info: PanInfo) => {
    const offset = info.offset.x;
    const velocity = info.velocity.x;
    
    // Swipe Right (Bought)
    if (offset > 100 || velocity > 500) {
      await controls.start({ x: window.innerWidth, opacity: 0 });
      onBought(item);
    } 
    // Swipe Left (Problem)
    else if (offset < -100 || velocity < -500) {
      await controls.start({ x: -window.innerWidth, opacity: 0 });
      onProblem(item);
    } 
    // Snap back
    else {
      controls.start({ x: 0, opacity: 1 });
    }
  };

  if (item.status !== 'pending') {
    return null;
  }

  return (
    <div className="relative mb-4 overflow-hidden touch-pan-y group rounded-[2rem]">
      {/* Background Indicators */}
      <div className="absolute inset-0 flex justify-between items-center px-8 bg-zinc-50 border-2 border-zinc-100 rounded-[2rem]">
        <div className="text-brand-green font-extrabold text-xl flex items-center gap-3">
          <Check size={28} strokeWidth={3} />
          <span>Beli!</span>
        </div>
        <div className="text-red-500 font-extrabold text-xl flex items-center gap-3">
          <span>Duh..</span>
          <X size={28} strokeWidth={3} />
        </div>
      </div>
      
      {/* Draggable Card */}
      <motion.div
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.8}
        onDrag={(e, info) => { x.current = info.offset.x; }}
        onDragEnd={handleDragEnd}
        animate={controls}
        className="relative bg-white border-2 border-zinc-100 p-6 rounded-[2rem] flex items-center cursor-grab active:cursor-grabbing hover:border-brand-blue/20 transition-all shadow-sm"
      >
        <div className="w-16 h-16 bg-zinc-50 rounded-2xl mr-5 flex-shrink-0 flex items-center justify-center overflow-hidden">
          {item.referenceImageUrl ? (
            <img src={item.referenceImageUrl} alt={item.name} className="w-full h-full object-cover" />
          ) : (
            <Camera size={24} className="text-zinc-200" strokeWidth={2.5} />
          )}
        </div>
        <div className="flex-1">
          <h3 className="font-extrabold text-xl text-zinc-900 leading-tight mb-1">{item.name}</h3>
          <div className="flex items-center gap-2">
            {item.brand && <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">{item.brand}</p>}
            {item.variant && <p className="text-[11px] font-bold text-zinc-400 uppercase tracking-widest">{item.variant}</p>}
            <div className="text-[10px] font-black uppercase tracking-widest text-brand-blue bg-brand-blue/10 px-2 py-0.5 rounded-lg">
              x{item.quantity}
            </div>
          </div>
        </div>
      </motion.div>
    </div>
  );
}
