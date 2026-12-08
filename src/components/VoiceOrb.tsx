import React from 'react';
import { Loader2, Mic, MicOff, Volume2 } from 'lucide-react';

export type OrbVisualState =
  | 'idle'
  | 'connecting'
  | 'listening'
  | 'speaking'
  | 'processing'
  | 'muted';

interface VoiceOrbProps {
  state: OrbVisualState;
  inputLevel: number;
  outputLevel: number;
  onClick: () => void;
  disabled?: boolean;
}

export const VoiceOrb: React.FC<VoiceOrbProps> = ({
  state,
  inputLevel,
  outputLevel,
  onClick,
  disabled,
}) => {
  const energy =
    state === 'speaking'
      ? Math.max(0.18, outputLevel)
      : state === 'listening'
      ? Math.max(0.08, inputLevel)
      : 0;

  const isActive = state === 'listening' || state === 'speaking';

  const buttonTone =
    state === 'speaking'
      ? 'bg-[#0F6A40] ring-fresh-green/25'
      : state === 'listening'
      ? 'bg-fresh-green ring-emerald-500/25'
      : state === 'processing' || state === 'connecting'
      ? 'bg-fresh-green-dark ring-amber-400/25'
      : state === 'muted'
      ? 'bg-slate-700 ring-slate-300'
      : 'bg-fresh-green hover:bg-fresh-green-dark ring-fresh-green/15';

  const bars = [0.45, 0.78, 1, 0.72, 0.48];

  return (
    <div className="relative flex items-center justify-center w-36 h-36 sm:w-40 sm:h-40 select-none">
      {/* Subtle ring only when active */}
      <div
        className={`absolute inset-2 rounded-full border transition-all duration-150 pointer-events-none ${
          isActive ? 'border-fresh-green/40 opacity-100' : 'border-border-subtle opacity-70'
        }`}
        style={{
          transform: isActive ? `scale(${1 + energy * 0.14})` : 'scale(1)',
        }}
      />

      {/* Crisp Interactive Microphone Control */}
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={
          state === 'idle'
            ? 'Start live voice conversation'
            : state === 'listening'
            ? 'End live voice conversation'
            : state === 'speaking'
            ? 'Interrupt or end voice conversation'
            : 'Toggle voice conversation'
        }
        className={`relative z-10 w-28 h-28 rounded-full ${buttonTone} ring-8 text-white shadow-md flex flex-col items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-fresh-green/40 cursor-pointer`}
      >
        {state === 'connecting' || state === 'processing' ? (
          <Loader2 className="w-8 h-8 animate-spin text-white" />
        ) : state === 'speaking' || state === 'listening' ? (
          <div className="flex items-center justify-center gap-1.5 h-9" aria-hidden="true">
            {bars.map((weight, i) => {
              const h = Math.max(
                8,
                Math.min(34, 10 + energy * 30 * weight + (i === 2 ? 4 : 0))
              );
              return (
                <span
                  key={i}
                  className="w-1.5 rounded-full bg-white transition-all duration-100"
                  style={{ height: `${h}px` }}
                />
              );
            })}
          </div>
        ) : state === 'muted' ? (
          <MicOff className="w-8 h-8 text-white/90" />
        ) : (
          <Mic className="w-8 h-8 text-white" />
        )}

        <span className="mt-1.5 text-[11px] font-semibold tracking-wide text-white/95">
          {state === 'idle'
            ? 'Tap to talk'
            : state === 'connecting'
            ? 'Connecting'
            : state === 'listening'
            ? 'Listening'
            : state === 'speaking'
            ? 'Speaking'
            : state === 'muted'
            ? 'Mic muted'
            : 'Processing'}
        </span>
      </button>

      {state === 'speaking' && (
        <div className="absolute bottom-2 right-3 z-20 w-8 h-8 rounded-full bg-white border border-border-subtle shadow-sm flex items-center justify-center text-fresh-green">
          <Volume2 className="w-4 h-4" />
        </div>
      )}
    </div>
  );
};
