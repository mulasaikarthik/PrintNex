// Original illustrations drawn for PrintNex. Decorative only (aria-hidden).

/** Isometric desktop printer with a sheet feeding out. */
export function PrinterIllustration({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 360 300" className={className} aria-hidden>
      <defs>
        <linearGradient id="pn-top" x1="0" x2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#e9eef7" />
        </linearGradient>
        <clipPath id="pn-slot">
          <rect x="96" y="150" width="168" height="110" />
        </clipPath>
      </defs>
      {/* shadow */}
      <ellipse cx="180" cy="262" rx="140" ry="16" fill="#163D79" opacity="0.08" />
      {/* input paper at the back */}
      <g transform="translate(118 34)">
        <path d="M0 40 L62 4 L124 40 L62 76 Z" fill="#fff" stroke="#d6deea" />
        <path d="M14 40 L62 12 L110 40" fill="none" stroke="#e3e8f0" />
      </g>
      {/* body: top, left, right faces */}
      <path d="M60 110 L180 52 L300 110 L180 168 Z" fill="url(#pn-top)" stroke="#d6deea" />
      <path d="M60 110 L180 168 L180 232 L60 174 Z" fill="#dfe6f1" />
      <path d="M300 110 L180 168 L180 232 L300 174 Z" fill="#c9d4e5" />
      {/* control panel */}
      <path d="M206 92 L258 118 L240 127 L188 101 Z" fill="#163D79" opacity="0.9" />
      <circle cx="248" cy="134" r="4" fill="#16A34A" className="animate-pulse-dot" />
      {/* output slot */}
      <path d="M92 168 L180 210 L268 168" fill="none" stroke="#163D79" strokeWidth="5" strokeLinecap="round" opacity="0.85" />
      {/* sheet coming out */}
      <g clipPath="url(#pn-slot)">
        <g className="animate-feed">
          <path d="M112 176 L180 208 L248 176 L248 196 L180 228 L112 196 Z" fill="#fff" stroke="#cfd8e6" />
          <path d="M140 192 L180 211 M146 199 L174 212" stroke="#2563EB" strokeWidth="3" strokeLinecap="round" opacity="0.7" />
        </g>
      </g>
      {/* brand stripe */}
      <path d="M60 150 L180 208 L180 214 L60 156 Z" fill="#2563EB" opacity="0.9" />
    </svg>
  );
}

/** Stylised QR card. Not a scannable code. */
export function QrCardIllustration({ className = '' }: { className?: string }) {
  const cells = [
    '1111111010111',
    '1000001001001',
    '1011101011101',
    '1011101000101',
    '1011101010111',
    '1000001011000',
    '1111111010101',
    '0000000001101',
    '1101011101011',
    '0110100100110',
    '1011111011101',
    '0100100110001',
    '1110101101011'
  ];
  return (
    <svg viewBox="0 0 150 180" className={className} aria-hidden>
      <rect x="1" y="1" width="148" height="178" rx="14" fill="#fff" stroke="#e3e8f0" />
      <g transform="translate(23 22)">
        {cells.flatMap((row, y) =>
          [...row].map((c, x) => (c === '1' ? <rect key={`${x}-${y}`} x={x * 8} y={y * 8} width="8" height="8" rx="1.5" fill="#17212D" /> : null))
        )}
      </g>
      <rect x="23" y="138" width="104" height="9" rx="4.5" fill="#163D79" />
      <rect x="45" y="154" width="60" height="7" rx="3.5" fill="#dbe7fe" />
    </svg>
  );
}

/** Phone showing an upload screen. */
export function PhoneIllustration({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 140 260" className={className} aria-hidden>
      <rect x="2" y="2" width="136" height="256" rx="22" fill="#17212D" />
      <rect x="9" y="12" width="122" height="236" rx="16" fill="#F4F6FA" />
      <rect x="52" y="18" width="36" height="6" rx="3" fill="#17212D" />
      <rect x="20" y="38" width="70" height="8" rx="4" fill="#17212D" />
      <rect x="20" y="52" width="52" height="6" rx="3" fill="#94a3b8" />
      <rect x="20" y="72" width="100" height="64" rx="10" fill="#fff" stroke="#2563EB" strokeDasharray="4 4" />
      <path d="M70 92 v22 M61 101 l9 -9 9 9" stroke="#2563EB" strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="20" y="146" width="100" height="26" rx="8" fill="#fff" stroke="#e3e8f0" />
      <rect x="28" y="155" width="12" height="9" rx="2" fill="#dc2626" opacity="0.8" />
      <rect x="46" y="156" width="52" height="7" rx="3.5" fill="#cbd5e1" />
      <rect x="20" y="180" width="48" height="22" rx="7" fill="#dbe7fe" />
      <rect x="72" y="180" width="48" height="22" rx="7" fill="#fff" stroke="#e3e8f0" />
      <rect x="20" y="214" width="100" height="24" rx="8" fill="#2563EB" />
    </svg>
  );
}
