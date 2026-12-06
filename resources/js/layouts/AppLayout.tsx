import { Link, router, usePage } from '@inertiajs/react';
import type { ReactNode } from 'react';

import { Logo } from '../components/Logo';
import { NotificationBell } from '../components/NotificationBell';
import type { SharedProps } from '../types';

export function AppLayout({ children }: { children: ReactNode }) {
    const { auth } = usePage<SharedProps>().props;

    return (
        <div className="min-h-screen bg-slate-50 text-slate-800">
            <header className="border-b border-slate-200 bg-white">
                <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
                    <Link href="/boards">
                        <Logo />
                    </Link>
                    {auth.user && (
                        <div className="flex items-center gap-4 text-sm">
                            <NotificationBell me={auth.user} />
                            <span className="text-slate-500">{auth.user.name}</span>
                            <button
                                type="button"
                                onClick={() => router.post('/logout')}
                                className="text-slate-600 hover:text-slate-900"
                            >
                                Log out
                            </button>
                        </div>
                    )}
                </div>
            </header>
            <main className="mx-auto max-w-6xl px-6 py-10">{children}</main>
        </div>
    );
}
