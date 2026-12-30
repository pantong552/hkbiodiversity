'use client';

import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Filter, Dog, Leaf, ChevronDown, Check } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

export type TaxaType = 'fauna' | 'flora' | 'fungi' | 'algae';

export function SeaweedIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
    >
      <path d="M12 21c-1.5-3 1.5-6 0-9s1.5-6 0-9" />
      <path d="M7 21c-1.5-2.5 1-5-.5-7.5S7.5 8.5 6.5 6" />
      <path d="M17 21c1.5-2.5-1-5 .5-7.5S16.5 8.5 17.5 6" />
      <path d="M4 21h16" />
    </svg>
  );
}

function MushroomIcon({ className }: { className?: string }) {
  return (
    <svg 
      viewBox="0 0 24 24" 
      fill="none" 
      stroke="currentColor" 
      strokeWidth="2" 
      strokeLinecap="round" 
      strokeLinejoin="round" 
      className={className}
    >
      <path d="M12 3C6.5 3 2.5 7.5 2.5 12.5c0 .3.2.5.5.5h18c.3 0 .5-.2.5-.5C21.5 7.5 17.5 3 12 3z" />
      <path d="M10 13v6a2 2 0 0 0 4 0v-6" />
      <circle cx="7.5" cy="8" r="1" fill="currentColor" />
      <circle cx="16.5" cy="8" r="1" fill="currentColor" />
      <circle cx="12" cy="6" r="1" fill="currentColor" />
    </svg>
  );
}

interface TaxaGroupSwitcherProps {
  activeType: TaxaType;
  onChange: (type: TaxaType) => void;
  compact?: boolean;
  variant?: 'default' | 'header' | 'filter';
}

export default function TaxaGroupSwitcher({
  activeType,
  onChange,
  variant = 'header',
}: TaxaGroupSwitcherProps) {
  const { language } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const isFilterVariant = variant === 'filter';

  const options = [
    { 
      id: 'fauna' as const, 
      label: language === 'zh' ? '動物 (Fauna)' : 'Fauna',
      icon: Dog,
      iconColor: 'text-emerald-600',
      activeBg: 'bg-emerald-50 text-emerald-950 border-emerald-200/80',
    },
    { 
      id: 'flora' as const, 
      label: language === 'zh' ? '植物 (Flora)' : 'Flora',
      icon: Leaf,
      iconColor: 'text-emerald-600',
      activeBg: 'bg-emerald-50 text-emerald-950 border-emerald-200/80',
    },
    { 
      id: 'fungi' as const, 
      label: language === 'zh' ? '真菌 (Fungi)' : 'Fungi',
      icon: MushroomIcon,
      iconColor: 'text-emerald-600',
      activeBg: 'bg-emerald-50 text-emerald-950 border-emerald-200/80',
    },
    {
      id: 'algae' as const,
      label: language === 'zh' ? '藻類 (Algae)' : 'Algae',
      icon: SeaweedIcon,
      iconColor: 'text-emerald-600',
      activeBg: 'bg-emerald-50 text-emerald-950 border-emerald-200/80',
    },
  ];

  const currentOption = options.find(o => o.id === activeType) || options[0];

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div className="relative inline-block text-left w-full" ref={dropdownRef}>
      {/* Prominent Header-style Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        aria-expanded={isOpen}
        className={isFilterVariant ? `
          group w-full flex min-h-9 items-center justify-between gap-3 px-3 py-1.5
          bg-slate-50/50 hover:bg-white border border-slate-100 hover:border-emerald-100
          rounded-xl transition-colors duration-200 cursor-pointer outline-none
          focus-visible:ring-2 focus-visible:ring-emerald-600
          ${isOpen ? 'bg-white border-emerald-200 shadow-sm ring-2 ring-emerald-50/50' : ''}
        ` : `
          group w-full flex items-center justify-between gap-3 px-3.5 py-2.5
          bg-white hover:bg-emerald-50/40 border-2 border-emerald-600/30 hover:border-emerald-600/60
          rounded-2xl transition-all duration-200 cursor-pointer outline-none select-none shadow-sm hover:shadow-md active:scale-[0.99]
          ${isOpen ? 'ring-4 ring-emerald-500/20 border-emerald-600 shadow-md bg-white' : ''}
        `}
      >
        {isFilterVariant ? (
          <div className="flex min-w-0 items-center gap-1.5">
            <Filter className="h-3 w-3 shrink-0 text-emerald-500" aria-hidden="true" />
            <span className="shrink-0 text-[11px] font-black text-slate-400">
              {language === 'zh' ? '生物區系' : 'Biota'}
            </span>
            <span className="truncate text-[11px] font-black text-slate-700">
              {currentOption.label}
            </span>
          </div>
        ) : (
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="rounded-xl bg-emerald-600 p-1.5 text-white shadow-xs transition-transform group-hover:scale-105">
              <Filter className="h-4 w-4" aria-hidden="true" />
            </div>
            <span className="truncate text-sm font-black tracking-tight text-slate-900">
              {currentOption.label}
            </span>
          </div>
        )}
        <ChevronDown
          className={`shrink-0 font-bold transition-transform duration-300 ${
            isFilterVariant
              ? `h-3 w-3 text-slate-400 ${isOpen ? 'rotate-180 text-emerald-600' : 'group-hover:text-slate-600'}`
              : `h-4 w-4 text-emerald-600 ${isOpen ? 'rotate-180 text-emerald-700' : 'group-hover:text-emerald-700'}`
          }`}
          aria-hidden="true"
        />
      </button>

      {/* Dropdown Menu */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 4 }}
            exit={{ opacity: 0, scale: 0.96, y: -4 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
            className="absolute left-0 right-0 z-[120] mt-1.5 p-1.5 bg-white/95 backdrop-blur-xl border border-slate-200/90 rounded-2xl shadow-2xl ring-1 ring-black/5"
          >
            <div className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-400 border-b border-slate-100 mb-1">
              {isFilterVariant
                ? (language === 'zh' ? '生物區系' : 'Biota')
                : (language === 'zh' ? '切換物種類別' : 'Switch Taxa Group')}
            </div>
            
            {options.map((option) => {
              const isSelected = activeType === option.id;
              const Icon = option.icon;

              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => {
                    onChange(option.id);
                    setIsOpen(false);
                  }}
                  className={`
                    w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-black transition-all duration-150 cursor-pointer
                    ${isSelected 
                      ? `${option.activeBg} border shadow-2xs` 
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }
                  `}
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${isSelected ? option.iconColor : 'text-slate-400'}`} />
                    <span>{option.label}</span>
                  </div>

                  {isSelected && (
                    <Check className={`w-4 h-4 ${option.iconColor}`} />
                  )}
                </button>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}




