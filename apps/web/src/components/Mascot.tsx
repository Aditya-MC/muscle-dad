/** Inline version of assets/mascot.svg (keep in sync). Decorative by default. */
export function Mascot({ className, label }: { className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 512 512"
      className={className}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <g strokeLinecap="round" strokeLinejoin="round">
        <path d="M170 356 L94 342 L100 256" fill="none" stroke="#d9a47c" strokeWidth="46" />
        <path d="M342 356 L418 342 L412 256" fill="none" stroke="#d9a47c" strokeWidth="46" />
        <circle cx="126" cy="330" r="32" fill="#d9a47c" />
        <circle cx="386" cy="330" r="32" fill="#d9a47c" />
        <circle cx="100" cy="240" r="28" fill="#d9a47c" />
        <circle cx="412" cy="240" r="28" fill="#d9a47c" />
        <path d="M106 318 Q126 298 148 316" fill="none" stroke="#b9805a" strokeWidth="6" />
        <path d="M406 318 Q386 298 364 316" fill="none" stroke="#b9805a" strokeWidth="6" />
        <path d="M150 344 Q256 300 362 344 L380 512 L132 512 Z" fill="#d9a47c" />
        <rect x="226" y="268" width="60" height="56" rx="18" fill="#d9a47c" />
        <path d="M184 326 L214 320 Q256 372 298 320 L328 326 L350 512 L162 512 Z" fill="#1f4fe0" />
        <path d="M202 430 L310 430" fill="none" stroke="#f7f8f9" strokeWidth="10" />
        <circle cx="183" cy="222" r="15" fill="#d9a47c" />
        <circle cx="329" cy="222" r="15" fill="#d9a47c" />
        <circle cx="256" cy="212" r="74" fill="#e4b48e" />
        <path d="M182 198 C182 140 216 114 256 114 C296 114 330 140 330 198 Z" fill="#14181c" />
        <path d="M170 196 Q256 222 342 196 L342 208 Q256 234 170 208 Z" fill="#2c343b" />
        <circle cx="256" cy="160" r="15" fill="#1f4fe0" />
        <circle cx="229" cy="232" r="7.5" fill="#14181c" />
        <circle cx="283" cy="232" r="7.5" fill="#14181c" />
        <ellipse cx="256" cy="250" rx="10" ry="9" fill="#c98f66" />
        <path
          d="M256 258 C240 248 214 252 204 274 C222 266 240 274 256 268 C272 274 290 266 308 274 C298 252 272 248 256 258 Z"
          fill="#3b2a1f"
        />
        <path d="M238 284 Q256 296 274 284" fill="none" stroke="#14181c" strokeWidth="5" />
      </g>
    </svg>
  );
}
