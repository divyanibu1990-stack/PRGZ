interface BrandLogoMarkProps {
  className?: string;
  size?: number;
}

/**
 * Compact geometric PRGZ SOLVEY emblem ("PS" precision prism monogram).
 */
export function BrandLogoMark({ className = '', size = 28 }: BrandLogoMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="prgzMarkGrad" x1="4" y1="4" x2="44" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7C3AED" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id="prgzEdgeGrad" x1="0" y1="0" x2="48" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#C4B5FD" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#60A5FA" stopOpacity="0.65" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="11" fill="#0B0E17" stroke="url(#prgzEdgeGrad)" strokeWidth="1.5" />
      <path
        d="M24 9L37 16.5V31.5L24 39L11 31.5V16.5L24 9Z"
        fill="url(#prgzMarkGrad)"
        fillOpacity="0.16"
        stroke="url(#prgzMarkGrad)"
        strokeWidth="1.8"
      />
      <path
        d="M17.5 30V18H23.2C25.5 18 27 19.3 27 21.3C27 23.3 25.5 24.6 23.2 24.6H19.8"
        stroke="#F4F6FB"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M25.5 29.4C26.4 30.1 27.6 30.5 29 30.5C31.1 30.5 32.5 29.4 32.5 27.7C32.5 26 31.2 25.1 29.1 24.6C27.2 24.1 26.2 23.4 26.2 22C26.2 20.5 27.5 19.5 29.4 19.5C30.6 19.5 31.6 19.8 32.3 20.3"
        stroke="url(#prgzEdgeGrad)"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
    </svg>
  );
}

/**
 * Hero centerpiece showcasing the official PRGZ SOLVEY logo emblem
 * in deep obsidian, royal violet, and sapphire blue.
 */
export function BrandLogoShowcase() {
  return (
    <div
      className="relative flex h-full min-h-[340px] lg:min-h-[430px] w-full flex-col items-center justify-center overflow-hidden rounded-2xl border border-[rgba(148,163,184,0.16)] bg-[#080a12] px-8 py-12"
      aria-label="PRGZ SOLVEY brand logo"
    >
      {/* Subtle architectural radial glow matching brand palette */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 38% 35%, rgba(124,58,237,0.28) 0%, rgba(124,58,237,0) 56%), radial-gradient(circle at 68% 68%, rgba(37,99,235,0.24) 0%, rgba(37,99,235,0) 58%)',
        }}
      />

      {/* Precision geometric grid hairlines */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.18]"
        viewBox="0 0 600 460"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <pattern id="prgzGrid" width="40" height="40" patternUnits="userSpaceOnUse">
            <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#94A3B8" strokeWidth="0.6" />
          </pattern>
        </defs>
        <rect width="600" height="460" fill="url(#prgzGrid)" />
        <circle cx="300" cy="210" r="158" fill="none" stroke="#7C3AED" strokeWidth="0.9" strokeOpacity="0.55" />
        <circle cx="300" cy="210" r="196" fill="none" stroke="#2563EB" strokeWidth="0.7" strokeOpacity="0.45" strokeDasharray="5 7" />
      </svg>

      {/* Primary Emblem */}
      <div className="relative z-10 flex flex-col items-center text-center">
        <svg
          width="176"
          height="176"
          viewBox="0 0 180 180"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          role="img"
          aria-label="PRGZ SOLVEY hexagonal PS emblem"
          className="drop-shadow-[0_18px_45px_rgba(124,58,237,0.32)]"
        >
          <defs>
            <linearGradient id="heroShieldOuter" x1="20" y1="16" x2="160" y2="164" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#9B6BFF" />
              <stop offset="50%" stopColor="#7C3AED" />
              <stop offset="100%" stopColor="#2563EB" />
            </linearGradient>
            <linearGradient id="heroShieldFill" x1="24" y1="18" x2="156" y2="162" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1B1338" />
              <stop offset="55%" stopColor="#0E1324" />
              <stop offset="100%" stopColor="#0B1933" />
            </linearGradient>
            <linearGradient id="heroMonogramAccent" x1="92" y1="58" x2="132" y2="122" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#C4B5FD" />
              <stop offset="100%" stopColor="#60A5FA" />
            </linearGradient>
          </defs>

          {/* Outer precision frame */}
          <path
            d="M90 12L157.5 51V129L90 168L22.5 129V51L90 12Z"
            fill="url(#heroShieldFill)"
            stroke="url(#heroShieldOuter)"
            strokeWidth="3"
          />
          {/* Inner architectural hexagon */}
          <path
            d="M90 28L143.7 59V121L90 152L36.3 121V59L90 28Z"
            fill="none"
            stroke="rgba(196,181,253,0.22)"
            strokeWidth="1.2"
          />

          {/* Bold stylized P */}
          <path
            d="M57 122V60H82.5C94.2 60 101.8 66.8 101.8 77.2C101.8 87.6 94.2 94.5 82.5 94.5H68.8"
            stroke="#F4F6FB"
            strokeWidth="8.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Stylized interlocking S */}
          <path
            d="M97 118.5C101.4 121.6 107.2 123.2 113.5 123.2C123.5 123.2 130.5 117.7 130.5 109.2C130.5 100.8 124.2 96.4 114.2 93.8C105 91.5 100 88.2 100 81.2C100 73.7 106.4 68.5 115.6 68.5C121.3 68.5 126.2 70.1 129.6 72.5"
            stroke="url(#heroMonogramAccent)"
            strokeWidth="8"
            strokeLinecap="round"
          />

          {/* Subtle corner anchor ticks */}
          <circle cx="90" cy="12" r="3.5" fill="#C4B5FD" />
          <circle cx="90" cy="168" r="3.5" fill="#60A5FA" />
        </svg>

        <div className="mt-7">
          <p
            className="text-3xl sm:text-4xl font-extrabold tracking-[0.14em] text-[#f4f6fb]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            PRGZ{' '}
            <span className="brand-text-gradient">SOLVEY</span>
          </p>
          <div className="mx-auto mt-3 h-[1px] w-40 bg-gradient-to-r from-transparent via-[#7c3aed]/70 to-transparent" />
          <p className="mt-3 text-xs tracking-[0.22em] text-[#98a2b8]">
            DIGITAL AGENCY & AUTOMATION
          </p>
        </div>
      </div>
    </div>
  );
}
