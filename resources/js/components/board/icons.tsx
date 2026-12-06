import type { ReactNode } from 'react';

function Icon({ children }: { children: ReactNode }) {
    return (
        <svg
            viewBox="0 0 24 24"
            width="20"
            height="20"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            {children}
        </svg>
    );
}

export const icons = {
    select: (
        <Icon>
            <path d="M5 3l14 8-6 2-2 6z" />
        </Icon>
    ),
    hand: (
        <Icon>
            <path d="M8 13V5.5a1.5 1.5 0 013 0V12m0-1V4.5a1.5 1.5 0 013 0V12m0-6.5a1.5 1.5 0 013 0V15a6 6 0 01-6 6h-1a6 6 0 01-5-2.7L3.4 15a1.5 1.5 0 012.4-1.8L8 15" />
        </Icon>
    ),
    rect: (
        <Icon>
            <rect x="3.5" y="6" width="17" height="12" rx="1" />
        </Icon>
    ),
    rounded: (
        <Icon>
            <rect x="3.5" y="6" width="17" height="12" rx="5" />
        </Icon>
    ),
    ellipse: (
        <Icon>
            <ellipse cx="12" cy="12" rx="9" ry="6.5" />
        </Icon>
    ),
    diamond: (
        <Icon>
            <path d="M12 3l9 9-9 9-9-9z" />
        </Icon>
    ),
    hexagon: (
        <Icon>
            <path d="M7 5h10l4 7-4 7H7l-4-7z" />
        </Icon>
    ),
    cylinder: (
        <Icon>
            <ellipse cx="12" cy="6" rx="7" ry="2.5" />
            <path d="M5 6v12c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6" />
        </Icon>
    ),
    cloud: (
        <Icon>
            <path d="M7 18a4 4 0 01-.6-8A5.5 5.5 0 0117 8.5a4.5 4.5 0 01.5 9.5z" />
        </Icon>
    ),
    person: (
        <Icon>
            <circle cx="12" cy="7" r="3.5" />
            <path d="M5 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5" />
        </Icon>
    ),
    sticky: (
        <Icon>
            <path d="M4 4h16v11l-5 5H4z" />
            <path d="M15 20v-5h5" />
        </Icon>
    ),
    text: (
        <Icon>
            <path d="M5 6V4h14v2M12 4v16M9 20h6" />
        </Icon>
    ),
    frame: (
        <Icon>
            <path d="M7 3v18M17 3v18M3 7h18M3 17h18" />
        </Icon>
    ),
    library: (
        <Icon>
            <rect x="4" y="4" width="7" height="7" rx="1.5" />
            <rect x="13" y="4" width="7" height="7" rx="1.5" />
            <rect x="4" y="13" width="7" height="7" rx="1.5" />
            <path d="M16.5 13.5v6M13.5 16.5h6" />
        </Icon>
    ),
    connector: (
        <Icon>
            <path d="M5 19L19 5M19 5h-6M19 5v6" />
        </Icon>
    ),
    comment: (
        <Icon>
            <path d="M4 5h16v11H9l-5 4z" />
        </Icon>
    ),
    trash: (
        <Icon>
            <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
        </Icon>
    ),
    front: (
        <Icon>
            <rect x="9" y="9" width="11" height="11" rx="1" fill="currentColor" fillOpacity=".2" />
            <path d="M15 5V4H4v11h1" />
        </Icon>
    ),
    back: (
        <Icon>
            <rect x="4" y="4" width="11" height="11" rx="1" />
            <path d="M9 19v1h11V9h-1" />
        </Icon>
    ),
    group: (
        <Icon>
            <rect x="3" y="3" width="18" height="18" rx="2" strokeDasharray="3 2.5" />
            <rect x="6.5" y="6.5" width="6" height="5" rx="1" />
            <rect x="11.5" y="12.5" width="6" height="5" rx="1" />
        </Icon>
    ),
    ungroup: (
        <Icon>
            <rect x="3" y="3" width="8" height="7" rx="1" />
            <rect x="13" y="14" width="8" height="7" rx="1" />
            <path d="M15 4h5v5M4 15v5h5" strokeDasharray="2 2" />
        </Icon>
    ),
    duplicate: (
        <Icon>
            <rect x="8" y="8" width="12" height="12" rx="1.5" />
            <path d="M16 8V4H4v12h4" />
        </Icon>
    ),
    undo: (
        <Icon>
            <path d="M9 14L4 9l5-5" />
            <path d="M4 9h10a6 6 0 010 12h-3" />
        </Icon>
    ),
    redo: (
        <Icon>
            <path d="M15 14l5-5-5-5" />
            <path d="M20 9H10a6 6 0 000 12h3" />
        </Icon>
    ),
    layoutRight: (
        <Icon>
            <rect x="2" y="9" width="6" height="6" rx="1" />
            <rect x="16" y="3" width="6" height="6" rx="1" />
            <rect x="16" y="15" width="6" height="6" rx="1" />
            <path d="M8 12h4v-6h4M12 12v6h4" />
        </Icon>
    ),
    layoutDown: (
        <Icon>
            <rect x="9" y="2" width="6" height="6" rx="1" />
            <rect x="3" y="16" width="6" height="6" rx="1" />
            <rect x="15" y="16" width="6" height="6" rx="1" />
            <path d="M12 8v4H6v4M12 12h6v4" />
        </Icon>
    ),
    present: (
        <Icon>
            <rect x="3" y="4" width="18" height="13" rx="2" />
            <path d="M10 8.5v5l4-2.5z" />
            <path d="M12 17v3M8 21h8" />
        </Icon>
    ),
    previous: (
        <Icon>
            <path d="M15 5l-7 7 7 7" />
        </Icon>
    ),
    next: (
        <Icon>
            <path d="M9 5l7 7-7 7" />
        </Icon>
    ),
    eye: (
        <Icon>
            <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
            <circle cx="12" cy="12" r="3" />
        </Icon>
    ),
    history: (
        <Icon>
            <path d="M3 12a9 9 0 103-6.7L3 8" />
            <path d="M3 3v5h5M12 7v5l3 3" />
        </Icon>
    ),
};
