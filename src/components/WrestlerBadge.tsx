import type { WrestlerId } from '../game/types';

interface Props {
  id: WrestlerId;
  className?: string;
}

/** Crisp stylized late-90s broadcast fighter silhouette portraits */
export function WrestlerBadge({ id, className = 'w-12 h-12' }: Props) {
  switch (id) {
    case 'stonebreaker':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="bg-stb" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1e3a8a" />
              <stop offset="100%" stopColor="#091536" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="6" fill="url(#bg-stb)" />
          {/* Hazard gold diagonal slash */}
          <polygon points="0,50 64,22 64,34 0,62" fill="#facc15" opacity="0.28" />
          {/* Broad shoulders + black brawler vest */}
          <path d="M6 64 L12 44 L24 40 L40 40 L52 44 L58 64 Z" fill="#181d27" stroke="#020617" strokeWidth="2" />
          <path d="M24 40 L32 58 L40 40 Z" fill="#e8b38c" />
          {/* Neck */}
          <rect x="25" y="34" width="14" height="9" fill="#d49c74" />
          {/* Bald angular PS1 head */}
          <polygon points="21,15 32,10 43,15 45,30 37,39 27,39 19,30" fill="#e8b38c" stroke="#0f172a" strokeWidth="2" />
          {/* Head shine */}
          <polygon points="26,14 35,13 31,19" fill="#fff3e6" opacity="0.55" />
          {/* Intense brow */}
          <path d="M22 23 L30 25 L22 26 Z M42 23 L34 25 L42 26 Z" fill="#2b1e16" />
          {/* Goatee */}
          <path d="M26 31 L38 31 L36 39 L28 39 Z" fill="#3b2b20" />
          <rect x="29" y="33" width="6" height="2" fill="#e8b38c" />
        </svg>
      );

    case 'titan':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="bg-ttn" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0369a1" />
              <stop offset="100%" stopColor="#091536" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="6" fill="url(#bg-ttn)" />
          <polygon points="36,4 48,4 30,32 42,32 18,60 26,36 16,36" fill="#38bdf8" opacity="0.3" />
          {/* Muscular bare shoulders */}
          <path d="M4 64 L12 43 L24 39 L40 39 L52 43 L60 64 Z" fill="#c4865a" stroke="#0f172a" strokeWidth="2" />
          <rect x="25" y="34" width="14" height="8" fill="#a86f46" />
          {/* Head */}
          <polygon points="20,16 32,12 44,16 45,30 37,39 27,39 19,30" fill="#c4865a" stroke="#0f172a" strokeWidth="2" />
          {/* Buzzcut */}
          <polygon points="19,19 21,12 32,9 43,12 45,19 32,16" fill="#18181b" />
          {/* Iconic reflective wrap-around shades */}
          <polygon points="18,21 46,21 44,28 34,27 32,25 30,27 20,28" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.5" />
          <polygon points="21,22 29,22 26,26 21,26" fill="#7dd3fc" opacity="0.7" />
          <polygon points="35,22 43,22 40,26 35,26" fill="#7dd3fc" opacity="0.7" />
          {/* Confident smirk */}
          <path d="M27 33 Q33 36 38 32" stroke="#2c1608" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </svg>
      );

    case 'relampago':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="bg-rlm" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#0284c7" />
              <stop offset="100%" stopColor="#0c2461" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="6" fill="url(#bg-rlm)" />
          <polygon points="0,12 64,44 64,54 0,22" fill="#facc15" opacity="0.32" />
          {/* Shoulders */}
          <path d="M8 64 L15 44 L25 40 L39 40 L49 44 L56 64 Z" fill="#d99e73" stroke="#0f172a" strokeWidth="2" />
          <rect x="26" y="34" width="12" height="8" fill="#bf855c" />
          {/* Golden wing crest fins */}
          <polygon points="32,3 38,14 26,14" fill="#facc15" stroke="#0f172a" strokeWidth="1.5" />
          <polygon points="10,18 21,19 19,27" fill="#facc15" stroke="#0f172a" strokeWidth="1.5" />
          <polygon points="54,18 43,19 45,27" fill="#facc15" stroke="#0f172a" strokeWidth="1.5" />
          {/* Cobalt Lucha Mask */}
          <polygon points="20,16 32,10 44,16 45,30 37,39 27,39 19,30" fill="#0284c7" stroke="#0f172a" strokeWidth="2" />
          {/* Gold lightning mask trim */}
          <polygon points="20,21 30,24 32,14 34,24 44,21 43,28 32,27 21,28" fill="#facc15" />
          {/* White glowing eyes */}
          <polygon points="22,23 29,25 23,26" fill="#ffffff" />
          <polygon points="42,23 35,25 41,26" fill="#ffffff" />
          {/* Open mouth cutout */}
          <rect x="26" y="31" width="12" height="6" rx="2" fill="#d99e73" stroke="#facc15" strokeWidth="1.2" />
          <rect x="29" y="33" width="6" height="2" fill="#ffffff" />
        </svg>
      );

    case 'viper':
      return (
        <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
          <defs>
            <linearGradient id="bg-vpr" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#991b1b" />
              <stop offset="100%" stopColor="#0f172a" />
            </linearGradient>
          </defs>
          <rect width="64" height="64" rx="6" fill="url(#bg-vpr)" />
          <polygon points="0,36 64,10 64,20 0,46" fill="#ef4444" opacity="0.35" />
          {/* Massive juggernaut singlet shoulders */}
          <path d="M2 64 L10 41 L24 38 L40 38 L54 41 L62 64 Z" fill="#b91c1c" stroke="#0f172a" strokeWidth="2" />
          <polygon points="26,38 38,38 35,64 29,64" fill="#111827" />
          <rect x="25" y="33" width="14" height="8" fill="#111827" />
          {/* Blazing crimson mohawk */}
          <polygon points="27,15 32,2 37,15" fill="#ef4444" stroke="#0f172a" strokeWidth="1.6" />
          {/* Black armored mask */}
          <polygon points="19,16 32,11 45,16 46,31 38,40 26,40 18,31" fill="#171717" stroke="#020617" strokeWidth="2" />
          {/* Crimson viper fangs & visor */}
          <polygon points="20,21 32,26 44,21 44,28 32,31 20,28" fill="#dc2626" />
          <polygon points="22,23 29,26 23,26" fill="#fef08a" />
          <polygon points="42,23 35,26 41,26" fill="#fef08a" />
          <polygon points="26,33 30,38 32,34 34,38 38,33" fill="#dc2626" />
        </svg>
      );
  }
}
