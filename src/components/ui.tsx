import React from 'react';
import { cn } from "../lib/utils";

export function Button({ className, variant = 'default', size = 'default', ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'default' | 'outline' | 'ghost' | 'danger', size?: 'default' | 'sm' | 'icon' }) {
  const variants = {
    default: 'bg-brand-blue text-white hover:scale-[1.02] active:scale-[0.98] shadow-[0_4px_0_0_#2B76E0]',
    outline: 'border-2 border-zinc-200 text-zinc-900 bg-white hover:bg-zinc-50 active:scale-[0.98]',
    ghost: 'text-zinc-600 hover:bg-zinc-100 active:scale-[0.98]',
    danger: 'bg-red-500 text-white hover:scale-[1.02] active:scale-[0.98] shadow-[0_4px_0_0_#C53030]',
  }
  const sizes = {
    default: 'px-6 py-3 rounded-2xl',
    sm: 'px-4 py-2 text-[12px] rounded-xl',
    icon: 'p-3 rounded-2xl'
  }
  return <button className={cn("inline-flex items-center justify-center font-bold tracking-tight transition-all focus:outline-none focus:ring-2 focus:ring-brand-blue disabled:opacity-50 disabled:pointer-events-none", variants[variant], sizes[size], className)} {...props} />
}

export function Input({ className, ref, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { ref?: React.Ref<HTMLInputElement> }) {
  return <input ref={ref} className={cn("flex h-12 w-full rounded-2xl border-2 border-zinc-200 bg-white px-4 py-2 text-sm placeholder:text-zinc-400 focus:outline-none focus:border-brand-blue transition-all font-medium", className)} {...props} />
}
