import { Head, Link, router, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

import { Editor } from '../../components/board/Editor';
import { Logo } from '../../components/Logo';
import type { Elements, SharedProps } from '../../types';

interface Props {
    board: {
        name: string;
        elements: Elements;
        owner: string;
        updated_at: string;
    };
}

const REFRESH_MS = 15_000;

/** A signed-out, read-only view of a board shared with a public link; it picks up edits by reloading every so often... */
export default function Public({ board }: Props) {
    const { auth } = usePage<SharedProps>().props;
    const elementsRef = useRef<Elements>(board.elements);
    const [selection, setSelection] = useState<string[]>([]);

    elementsRef.current = board.elements;

    useEffect(() => {
        const timer = window.setInterval(() => {
            if (document.visibilityState === 'visible') {
                router.reload({ only: ['board'] });
            }
        }, REFRESH_MS);

        return () => window.clearInterval(timer);
    }, []);

    return (
        <>
            <Head title={board.name} />

            <div className="flex h-screen flex-col bg-white text-slate-800">
                <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 px-4">
                    <Link href="/" className="text-slate-800">
                        <Logo />
                    </Link>
                    <span className="text-slate-300">/</span>
                    <span className="font-medium">{board.name}</span>
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
                        Read-only · shared by {board.owner}
                    </span>
                    <Link
                        href={auth.user ? '/boards' : '/register'}
                        className="ml-auto rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-500"
                    >
                        {auth.user ? 'Your boards' : 'Make your own board'}
                    </Link>
                </header>

                <div className="min-h-0 flex-1">
                    <Editor
                        elements={board.elements}
                        elementsRef={elementsRef}
                        change={() => {}}
                        cursors={{}}
                        moveCursor={() => {}}
                        commentCounts={{}}
                        selection={selection.filter((id) => id in board.elements)}
                        onSelectionChange={setSelection}
                        readOnly
                    />
                </div>
            </div>
        </>
    );
}
