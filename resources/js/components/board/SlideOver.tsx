import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

const DURATION_MS = 300;

/**
 * Side panel that slides in from the right edge, pushing the canvas aside rather than covering its
 * controls. By default it stays mounted while closed so drafts survive; `unmountWhenClosed` drops the
 * panel once it has slid out, for panels that should load fresh each time they open.
 */
export function SlideOver({
    open,
    unmountWhenClosed = false,
    children,
}: {
    open: boolean;
    unmountWhenClosed?: boolean;
    children: ReactNode;
}) {
    const [mounted, setMounted] = useState(open);

    useEffect(() => {
        if (open) {
            setMounted(true);

            return;
        }

        const timeout = setTimeout(() => setMounted(false), DURATION_MS);

        return () => clearTimeout(timeout);
    }, [open]);

    return (
        <div
            inert={!open}
            className={`flex shrink-0 justify-start overflow-hidden transition-[width,visibility] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none ${open ? 'visible w-80' : 'invisible w-0'}`}
        >
            {(open || mounted || !unmountWhenClosed) && children}
        </div>
    );
}
