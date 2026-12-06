import { Head, Link } from '@inertiajs/react';

import { Logo } from '../components/Logo';

const FEATURES = [
    ['Architecture shapes', 'Services, gateways, databases, clouds, actors, frames and smart connectors.'],
    ['Sticky notes', 'Brainstorm and plan with colour-coded notes right next to your diagrams.'],
    ['Comments', 'Discuss any element in a thread, with badges that show where the conversation is.'],
    ['Templates', 'Start from system architecture, flowcharts, cloud layouts, event-driven or retro boards.'],
    ['Realtime', 'See teammates’ cursors and edits live, powered by Laravel for Rust and Reverb.'],
];

export default function Welcome() {
    return (
        <>
            <Head title="Myro: collaborative architecture diagrams" />
            <div className="min-h-screen bg-gradient-to-b from-indigo-50 to-white text-slate-800">
                <header className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
                    <Logo className="text-lg" />
                    <nav className="flex items-center gap-4 text-sm">
                        <Link href="/login" className="text-slate-600 hover:text-slate-900">
                            Log in
                        </Link>
                        <Link
                            href="/register"
                            className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
                        >
                            Get started
                        </Link>
                    </nav>
                </header>

                <main className="mx-auto max-w-6xl px-6 pt-20 pb-24">
                    <h1 className="max-w-3xl text-5xl leading-tight font-semibold tracking-tight">
                        Draw your architecture <span className="text-indigo-600">together</span>, in real time.
                    </h1>
                    <p className="mt-5 max-w-2xl text-lg text-slate-600">
                        Myro is a shared canvas for system diagrams, notes and planning. Sketch services and data flows,
                        leave comments on any box, and watch your team build alongside you.
                    </p>
                    <div className="mt-8 flex gap-3">
                        <Link
                            href="/register"
                            className="rounded-lg bg-indigo-600 px-5 py-2.5 font-medium text-white hover:bg-indigo-500"
                        >
                            Create a free board
                        </Link>
                        <Link
                            href="/login"
                            className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 font-medium hover:border-slate-400"
                        >
                            Log in
                        </Link>
                    </div>

                    <ul className="mt-20 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                        {FEATURES.map(([title, body]) => (
                            <li key={title} className="rounded-xl border border-slate-200 bg-white p-4">
                                <h2 className="font-medium">{title}</h2>
                                <p className="mt-1 text-sm text-slate-500">{body}</p>
                            </li>
                        ))}
                    </ul>
                </main>
            </div>
        </>
    );
}
