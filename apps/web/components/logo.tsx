export function LogoMark({ className = 'size-8' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="8" fill="#163D79" />
      <path d="M10 9.5h8.5a5 5 0 0 1 0 10H14v3.5h-4z" fill="#fff" />
      <rect x="14" y="13" width="4.6" height="3.5" rx="1" fill="#2563EB" />
      <rect x="9" y="24.5" width="14" height="2" rx="1" fill="#2563EB" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="text-[17px] font-bold tracking-tight text-ink">PrintNex</span>
    </span>
  );
}
