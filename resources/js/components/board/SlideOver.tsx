import type { ReactNode } from 'react';

/**
 * Side panel that slides in from the right edge. It stays mounted while closed so it can
 * animate out (and keep drafts), and it pushes the canvas aside rather than covering its controls.
 */
export function SlideOver({ open, children }: { open: boolean; children: ReactNode }) {
    return (
        <div
            inert={!open}
            className={`flex shrink-0 justify-start overflow-hidden transition-[width,visibility] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${open ? 'visible w-80' : 'invisible w-0'}`}
        >
            {children}
        </div>
    );
}
