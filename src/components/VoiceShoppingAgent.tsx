import React from 'react';
import { Mic } from 'lucide-react';
import { AppRoute } from '../types';

interface VoiceShoppingAgentProps {
  activeProductId?: string;
  onNavigate: (route: AppRoute) => void;
}

/**
 * Floating Voice Agent shortcut shown on secondary pages (Catalogue / Cart / Product)
 * so the customer can return immediately to the primary Gemini Live Voice Studio.
 */
export const VoiceShoppingAgent: React.FC<VoiceShoppingAgentProps> = ({ onNavigate }) => {
  return (
    <button
      type="button"
      onClick={() => onNavigate('voice')}
      aria-label="Open FreshCart Live Voice Agent"
      className="fixed bottom-20 lg:bottom-6 right-5 z-40 group flex items-center gap-2.5 bg-fresh-green hover:bg-fresh-green-dark text-white pl-4 pr-5 py-3.5 rounded-full shadow-xl shadow-fresh-green/30 transition-all hover:scale-[1.03] active:scale-95 cursor-pointer"
    >
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white/15">
        <Mic className="w-4 h-4 text-white" />
      </span>
      <div className="text-left hidden sm:block">
        <p className="text-xs font-bold leading-none tracking-tight">Live Voice Agent</p>
        <p className="text-[10px] text-white/85 mt-0.5">Talk to analyze & add</p>
      </div>
    </button>
  );
};
