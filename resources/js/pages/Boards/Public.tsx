import { Head, Link, router, usePage } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

import { Editor } from '../../components/board/Editor';
import { Logo } from '../../components/Logo';
import { useUndoHistory } from '../../lib/useUndoHistory';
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

/** A signed-out, read-only view of a board shared with a public link; it checks for edits every so often and reloads only when there are some... */
const noChange = () => {};

export default function Public({ board }: Props) {
    const { auth } = usePage<SharedProps>().props;
    const elementsRef = useRef<Elements>(board.elements);
    const history = useUndoHistory(elementsRef, noChange);
    const [selection, setSelection] = useState<string[]>([]);
    const [gone, setGone] = useState(false);
    const version = useRef(board.updated_at);

    elementsRef.current = board.elements;

    useEffect(() => {
        const check = async () => {
            if (document.visibilityState !== 'visible') {
                return;
            }

            const response = await fetch(`${window.location.pathname}/version`, {
                headers: { Accept: 'application/json' },
            });

            if (response.status === 404) {
                window.clearInterval(timer);
                setGone(true);
                return;
            }

            const { updated_at } = (await response.json()) as { updated_at: string };

            if (response.ok && updated_at !== version.current) {
                version.current = updated_at;
                router.reload({ only: ['board'] });
            }
        };

        const timer = window.setInterval(() => void check().catch(() => {}), REFRESH_MS);

        return () => window.clearInterval(timer);
    }, []);

    return (
        <>
            <Head title={board.name}>
                <meta name="robots" content="noindex" />
                <meta name="referrer" content="no-referrer" />
            </Head>

            {gone && (
                <div className="fixed inset-x-0 top-14 z-50 bg-amber-50 px-4 py-2 text-center text-sm text-amber-800">
                    This link is no longer available. The owner turned it off or replaced it.
                </div>
            )}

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
                        boardName={board.name}
                        elements={board.elements}
                        elementsRef={elementsRef}
                        change={noChange}
                        history={history}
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
