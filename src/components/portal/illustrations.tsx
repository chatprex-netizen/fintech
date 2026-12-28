import React from "react";

export function HeroLoanVector({ className = "w-full max-w-[340px]" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 420 320"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="heroPurple" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#580eeb" />
          <stop offset="100%" stopColor="#8b5cf6" />
        </linearGradient>
        <linearGradient id="heroMint" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#00fca8" />
          <stop offset="100%" stopColor="#00c885" />
        </linearGradient>
        <linearGradient id="heroSoft" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#580eeb" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#00fca8" stopOpacity="0.18" />
        </linearGradient>
      </defs>

      {/* Mancha orgánica suave transparente */}
      <path
        d="M58 176C42 110 92 44 176 34C260 24 358 64 374 146C390 228 318 286 226 284C134 282 74 242 58 176Z"
        fill="url(#heroSoft)"
      />

      {/* Hojas decorativas */}
      <path d="M96 248C66 228 52 192 64 156C92 172 108 206 96 248Z" fill="#580eeb" fillOpacity="0.22" />
      <path d="M332 244C358 222 368 186 354 154C328 172 316 206 332 244Z" fill="#00fca8" fillOpacity="0.35" />

      {/* Teléfono principal */}
      <rect x="136" y="42" width="148" height="236" rx="24" fill="#18181b" />
      <rect x="144" y="50" width="132" height="220" rx="18" fill="#ffffff" />
      <rect x="188" y="56" width="44" height="5" rx="2.5" fill="#e4e4e7" />

      {/* Tarjeta superior dentro del celular */}
      <rect x="156" y="72" width="108" height="68" rx="12" fill="url(#heroPurple)" />
      <text x="168" y="94" fill="#e2d4ff" fontSize="10" fontWeight="500" fontFamily="system-ui, sans-serif">
        Préstamo inmediato
      </text>
      <text x="168" y="118" fill="#ffffff" fontSize="20" fontWeight="700" fontFamily="system-ui, sans-serif">
        S/ 1,000
      </text>
      <rect x="168" y="126" width="48" height="6" rx="3" fill="#00fca8" />

      {/* Checklist en pantalla */}
      <rect x="156" y="152" width="108" height="26" rx="8" fill="#f4f4f5" />
      <circle cx="170" cy="165" r="7" fill="url(#heroMint)" />
      <path d="M167 165L169.3 167.3L173.5 162.8" stroke="#18181b" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="184" y="162" width="64" height="6" rx="3" fill="#a1a1aa" />

      <rect x="156" y="184" width="108" height="26" rx="8" fill="#f4f4f5" />
      <circle cx="170" cy="197" r="7" fill="url(#heroMint)" />
      <path d="M167 197L169.3 199.3L173.5 194.8" stroke="#18181b" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="184" y="194" width="52" height="6" rx="3" fill="#a1a1aa" />

      {/* Botón aprobado en app */}
      <rect x="156" y="224" width="108" height="30" rx="10" fill="#00fca8" />
      <text x="181" y="243" fill="#18181b" fontSize="11" fontWeight="700" fontFamily="system-ui, sans-serif">
        Desembolsado
      </text>

      {/* Tarjeta flotante izquierda (Rayo / Inmediato) */}
      <rect x="52" y="96" width="96" height="58" rx="14" fill="#ffffff" stroke="#e4e4e7" strokeWidth="1.5" />
      <circle cx="76" cy="125" r="14" fill="#f3edff" />
      <path d="M78 116L70 126H76L74 134L82 124H76L78 116Z" fill="#580eeb" />
      <rect x="98" y="116" width="38" height="6" rx="3" fill="#18181b" />
      <rect x="98" y="128" width="28" height="5" rx="2.5" fill="#00c885" />

      {/* Tarjeta flotante derecha (Gráfico crecimiento) */}
      <rect x="272" y="76" width="98" height="66" rx="14" fill="#ffffff" stroke="#e4e4e7" strokeWidth="1.5" />
      <rect x="286" y="114" width="10" height="16" rx="3" fill="#e2d4ff" />
      <rect x="302" y="104" width="10" height="26" rx="3" fill="#8b5cf6" />
      <rect x="318" y="94" width="10" height="36" rx="3" fill="#580eeb" />
      <rect x="334" y="86" width="10" height="44" rx="3" fill="#00fca8" />

      {/* Monedas doradas / menta */}
      <circle cx="102" cy="242" r="20" fill="#fbbf24" />
      <circle cx="102" cy="242" r="14" fill="#fde68a" />
      <text x="96" y="247" fill="#92400e" fontSize="14" fontWeight="700" fontFamily="system-ui, sans-serif">
        S/
      </text>

      <circle cx="316" cy="248" r="16" fill="url(#heroMint)" />
      <path d="M310 248L314 252L322 243" stroke="#18181b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function InstantTransferVector({ className = "w-full max-w-[300px]" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 360 260"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="trPurple" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#580eeb" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
        <linearGradient id="trMint" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#00fca8" />
          <stop offset="100%" stopColor="#00d18b" />
        </linearGradient>
      </defs>

      <ellipse cx="180" cy="145" rx="145" ry="95" fill="#580eeb" fillOpacity="0.07" />

      {/* Tarjeta bancaria */}
      <rect x="44" y="66" width="176" height="112" rx="16" fill="url(#trPurple)" />
      <rect x="62" y="88" width="32" height="22" rx="5" fill="#00fca8" />
      <rect x="62" y="128" width="94" height="7" rx="3.5" fill="#e2d4ff" fillOpacity="0.8" />
      <rect x="62" y="144" width="60" height="7" rx="3.5" fill="#e2d4ff" fillOpacity="0.5" />

      {/* Billetera digital flotante */}
      <rect x="174" y="102" width="136" height="92" rx="16" fill="#ffffff" stroke="#e4e4e7" strokeWidth="1.5" />
      <circle cx="204" cy="134" r="16" fill="url(#trMint)" />
      <path d="M198 134L202 138L211 129" stroke="#18181b" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="230" y="125" width="62" height="8" rx="4" fill="#18181b" />
      <rect x="230" y="139" width="44" height="6" rx="3" fill="#a1a1aa" />
      <rect x="190" y="164" width="104" height="14" rx="7" fill="#f3edff" />
      <rect x="190" y="164" width="68" height="14" rx="7" fill="#580eeb" />

      {/* Escudo de seguridad */}
      <path
        d="M276 40L304 51V73C304 90 292 104 276 110C260 104 248 90 248 73V51L276 40Z"
        fill="#18181b"
      />
      <path d="M268 74L274 80L285 68" stroke="#00fca8" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ClientFinanceVector({ className = "w-full max-w-[260px]" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 320 220"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="cfMint" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#00fca8" />
          <stop offset="100%" stopColor="#00d18b" />
        </linearGradient>
      </defs>

      {/* Fondo orgánico */}
      <path
        d="M36 122C24 72 68 24 148 20C228 16 296 58 292 122C288 186 218 204 146 198C74 192 48 172 36 122Z"
        fill="#ffffff"
        fillOpacity="0.14"
      />

      {/* Clipboard / Checklist */}
      <rect x="44" y="34" width="96" height="128" rx="14" fill="#ffffff" />
      <rect x="74" y="26" width="36" height="14" rx="7" fill="#00fca8" />
      <rect x="58" y="58" width="16" height="16" rx="4" fill="url(#cfMint)" />
      <path d="M62 66L65 69L70 63" stroke="#18181b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="82" y="63" width="44" height="6" rx="3" fill="#d4d4d8" />

      <rect x="58" y="86" width="16" height="16" rx="4" fill="url(#cfMint)" />
      <path d="M62 94L65 97L70 91" stroke="#18181b" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="82" y="91" width="38" height="6" rx="3" fill="#d4d4d8" />

      <rect x="58" y="114" width="16" height="16" rx="4" fill="#f3edff" />
      <rect x="82" y="119" width="44" height="6" rx="3" fill="#e4e4e7" />

      {/* Gráfico circular + barras */}
      <rect x="164" y="42" width="116" height="92" rx="14" fill="#ffffff" />
      <circle cx="204" cy="88" r="24" fill="#f3edff" />
      <path d="M204 88V64A24 24 0 0 1 228 88H204Z" fill="#00fca8" />
      <path d="M204 88H228A24 24 0 0 1 186 104L204 88Z" fill="#580eeb" />
      <rect x="238" y="72" width="28" height="6" rx="3" fill="#580eeb" />
      <rect x="238" y="84" width="22" height="6" rx="3" fill="#00c885" />
      <rect x="238" y="96" width="26" height="6" rx="3" fill="#d4d4d8" />

      {/* Monedas */}
      <circle cx="152" cy="166" r="18" fill="#fbbf24" />
      <circle cx="152" cy="166" r="12" fill="#fde68a" />
      <text x="146" y="171" fill="#92400e" fontSize="12" fontWeight="700" fontFamily="system-ui, sans-serif">
        S/
      </text>
      <rect x="184" y="150" width="84" height="32" rx="10" fill="#00fca8" />
      <text x="197" y="170" fill="#18181b" fontSize="11" fontWeight="700" fontFamily="system-ui, sans-serif">
        100 % online
      </text>
    </svg>
  );
}
