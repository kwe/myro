export function Logo({ className = '' }: { className?: string }) {
    return (
        <span className={`inline-flex items-center gap-2 font-semibold tracking-tight ${className}`}>
            <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
                <rect x="2" y="2" width="28" height="28" rx="8" fill="#6366f1" />
                <rect x="8" y="9" width="7" height="6" rx="1.5" fill="#fff" />
                <rect x="17" y="17" width="7" height="6" rx="1.5" fill="#fef08a" />
                <path d="M15 12h4.5v5" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            </svg>
            Myro
        </span>
    );
}
