import { router, usePage } from '@inertiajs/react';
import { useEcho } from '@laravel/echo-react';
import { useEffect, useRef, useState } from 'react';

import { initials, memberColor } from '../lib/colors';
import type { NotificationItem, SharedProps, User } from '../types';

export function NotificationBell({ me }: { me: User }) {
    const { notifications } = usePage<SharedProps>().props;
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);

    useEcho(`users.${me.id}`, 'NotificationCreated', () => {
        router.reload({ only: ['notifications'] });
    });

    useEffect(() => {
        if (!open) {
            return;
        }

        const close = (event: PointerEvent) => {
            if (!ref.current?.contains(event.target as Node)) {
                setOpen(false);
            }
        };
        window.addEventListener('pointerdown', close);

        return () => window.removeEventListener('pointerdown', close);
    }, [open]);

    const visit = (notification: NotificationItem) => {
        setOpen(false);
        router.patch(`/notifications/${notification.id}`, {}, { preserveState: false });
    };

    const markAllRead = () => {
        router.post('/notifications/read', {}, { only: ['notifications'], preserveScroll: true, preserveState: true });
    };

    return (
        <div ref={ref} className="relative" onPointerDown={(event) => event.stopPropagation()}>
            <button
                type="button"
                onClick={() => setOpen((value) => !value)}
                className={`relative rounded-lg p-1.5 ${open ? 'bg-slate-100 text-slate-800' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'}`}
                aria-label={`Notifications${notifications.unread ? ` (${notifications.unread} unread)` : ''}`}
            >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.8}>
                    <path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" strokeLinejoin="round" />
                    <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" strokeLinecap="round" />
                </svg>
                {notifications.unread > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-semibold text-white">
                        {notifications.unread > 9 ? '9+' : notifications.unread}
                    </span>
                )}
            </button>

            {open && (
                <div className="absolute right-0 z-50 mt-2 w-80 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl">
                    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                        <span className="text-sm font-semibold text-slate-800">Notifications</span>
                        {notifications.unread > 0 && (
                            <button
                                type="button"
                                onClick={markAllRead}
                                className="text-xs text-indigo-600 hover:underline"
                            >
                                Mark all read
                            </button>
                        )}
                    </div>
                    <ul className="max-h-96 overflow-y-auto">
                        {notifications.items.length === 0 && (
                            <li className="px-4 py-6 text-center text-sm text-slate-400">
                                You're all caught up. Mentions and replies show up here.
                            </li>
                        )}
                        {notifications.items.map((notification) => (
                            <li key={notification.id}>
                                <button
                                    type="button"
                                    onClick={() => visit(notification)}
                                    className={`flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 ${notification.read_at ? '' : 'bg-indigo-50/60'}`}
                                >
                                    <span
                                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-semibold text-white"
                                        style={{ background: memberColor(notification.actor_id) }}
                                    >
                                        {initials(notification.actor_name)}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-sm text-slate-700">
                                            <strong className="font-medium text-slate-900">
                                                {notification.actor_name}
                                            </strong>{' '}
                                            {notification.kind === 'mention' ? 'mentioned you' : 'replied'} on{' '}
                                            <strong className="font-medium text-slate-900">
                                                {notification.board_name}
                                            </strong>
                                        </span>
                                        <span className="mt-0.5 block truncate text-xs text-slate-500">
                                            {notification.excerpt}
                                        </span>
                                        <span className="mt-0.5 block text-[11px] text-slate-400">
                                            {timeAgo(notification.created_at)}
                                        </span>
                                    </span>
                                    {!notification.read_at && (
                                        <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                                    )}
                                </button>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}

export function timeAgo(iso: string): string {
    const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);

    if (seconds < 60) {
        return 'just now';
    }
    if (seconds < 3600) {
        return `${Math.floor(seconds / 60)}m ago`;
    }
    if (seconds < 86400) {
        return `${Math.floor(seconds / 3600)}h ago`;
    }

    return new Date(iso).toLocaleDateString();
}
