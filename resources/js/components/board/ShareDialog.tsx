import { router } from '@inertiajs/react';
import { useEffect, useRef, useState } from 'react';

import { initials, memberColor } from '../../lib/colors';
import type { Member, Role, Sharing, User } from '../../types';

interface Props {
    boardId: number;
    me: User;
    members: Member[];
    sharing: Sharing | null;
    onClose: () => void;
}

export const ROLE_LABELS: Record<Role, string> = {
    viewer: 'Can view',
    commenter: 'Can comment',
    editor: 'Can edit',
};

const ROLES = Object.keys(ROLE_LABELS) as Role[];
const visitOptions = { preserveScroll: true, preserveState: true };

export function ShareDialog({ boardId, me, members, sharing, onClose }: Props) {
    const isOwner = sharing !== null;

    const setRole = (member: Member, role: Role) =>
        router.patch(`/boards/${boardId}/members/${member.id}`, { role }, { ...visitOptions, only: ['members'] });

    const remove = (member: Member) =>
        router.delete(`/boards/${boardId}/members/${member.id}`, { ...visitOptions, only: ['members'] });

    const leave = () => router.delete(`/boards/${boardId}/members/${me.id}`);

    const dialog = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                onClose();
            } else if (event.key === 'Tab' && dialog.current) {
                trapTab(event, dialog.current);
            }
        };
        window.addEventListener('keydown', onKeyDown);

        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onClose]);

    // Move focus into the dialog so keyboard users (and the editor's shortcuts) stay out of the board behind it...
    useEffect(() => {
        const opener = document.activeElement as HTMLElement | null;
        dialog.current?.focus();

        return () => opener?.focus();
    }, []);

    return (
        <div
            className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/30 pt-24"
            onPointerDown={onClose}
        >
            <div
                ref={dialog}
                role="dialog"
                aria-modal="true"
                aria-label="Share board"
                tabIndex={-1}
                className="w-[28rem] rounded-2xl bg-white p-5 shadow-2xl outline-none"
                onPointerDown={(event) => event.stopPropagation()}
            >
                <div className="mb-4 flex items-center justify-between">
                    <h2 className="font-semibold text-slate-800">
                        {isOwner ? 'Share this board' : 'People on this board'}
                    </h2>
                    <button
                        type="button"
                        onClick={onClose}
                        className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
                        aria-label="Close"
                    >
                        ✕
                    </button>
                </div>

                {sharing && (
                    <>
                        <LinkRow
                            title="Invite link"
                            hint="People who open it sign in and join the board."
                            url={sharing.invite_url}
                        >
                            <button
                                type="button"
                                onClick={() =>
                                    router.post(`/boards/${boardId}/invite`, {}, { ...visitOptions, only: ['sharing'] })
                                }
                                className="text-xs text-slate-500 hover:text-slate-700"
                            >
                                New link
                            </button>
                            <RoleSelect
                                label="Invite role"
                                value={sharing.invite_role}
                                onChange={(invite_role) =>
                                    router.patch(
                                        `/boards/${boardId}/invite`,
                                        { invite_role },
                                        { ...visitOptions, only: ['sharing'] },
                                    )
                                }
                            />
                        </LinkRow>

                        <PublicLink boardId={boardId} url={sharing.public_url} />
                    </>
                )}

                <h3 className="mt-5 mb-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
                    Members · {members.length}
                </h3>
                <ul className="max-h-64 space-y-1 overflow-y-auto">
                    {members.map((member) => (
                        <li key={member.id} className="flex items-center gap-3 rounded-lg px-1 py-1.5">
                            <span
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
                                style={{ background: memberColor(member.id) }}
                            >
                                {initials(member.name)}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-sm text-slate-700">
                                {member.name}
                                {member.id === me.id && <span className="text-slate-400"> (you)</span>}
                            </span>
                            {member.is_owner ? (
                                <span className="text-xs text-slate-500">Owner</span>
                            ) : isOwner ? (
                                <>
                                    <RoleSelect
                                        label={`Role for ${member.name}`}
                                        value={member.role}
                                        onChange={(role) => setRole(member, role)}
                                    />
                                    <button
                                        type="button"
                                        onClick={() => remove(member)}
                                        className="text-xs text-slate-400 hover:text-red-600"
                                        aria-label={`Remove ${member.name}`}
                                    >
                                        Remove
                                    </button>
                                </>
                            ) : (
                                <span className="text-xs text-slate-500">{ROLE_LABELS[member.role]}</span>
                            )}
                        </li>
                    ))}
                </ul>

                {!isOwner && (
                    <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-4">
                        <p className="text-xs text-slate-500">Only the owner can invite people or change roles.</p>
                        <button
                            type="button"
                            onClick={leave}
                            className="text-xs font-medium text-red-600 hover:underline"
                        >
                            Leave board
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
}

function PublicLink({ boardId, url }: { boardId: number; url: string | null }) {
    const options = { ...visitOptions, only: ['sharing'] };
    const enable = () => router.post(`/boards/${boardId}/public-link`, {}, options);
    const disable = () => router.delete(`/boards/${boardId}/public-link`, options);

    if (!url) {
        return (
            <div className="mt-4 flex items-center justify-between rounded-xl border border-dashed border-slate-200 p-3">
                <div>
                    <p className="text-sm font-medium text-slate-700">Public link is off</p>
                    <p className="text-xs text-slate-500">Anyone with a public link can view, without signing in.</p>
                </div>
                <button
                    type="button"
                    onClick={enable}
                    className="rounded-lg border border-slate-200 px-3 py-1.5 text-sm hover:bg-slate-50"
                >
                    Create link
                </button>
            </div>
        );
    }

    return (
        <LinkRow
            title="Public read-only link"
            hint="Anyone with this link can view the board, without signing in."
            url={url}
        >
            <button type="button" onClick={enable} className="text-xs text-slate-500 hover:text-slate-700">
                New link
            </button>
            <button type="button" onClick={disable} className="text-xs text-red-600 hover:underline">
                Turn off
            </button>
        </LinkRow>
    );
}

function LinkRow({
    title,
    hint,
    url,
    children,
}: {
    title: string;
    hint: string;
    url: string;
    children: React.ReactNode;
}) {
    const [copied, setCopied] = useState(false);

    const copy = async () => {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
    };

    return (
        <div className="mt-4 rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex items-center justify-between gap-3">
                <div>
                    <p className="text-sm font-medium text-slate-700">{title}</p>
                    <p className="text-xs text-slate-500">{hint}</p>
                </div>
                <div className="flex shrink-0 items-center gap-3">{children}</div>
            </div>
            <div className="flex gap-2">
                <input
                    readOnly
                    value={url}
                    onFocus={(event) => event.currentTarget.select()}
                    className="min-w-0 flex-1 rounded-lg bg-slate-100 px-2 py-1.5 text-xs text-slate-600 outline-none"
                    aria-label={title}
                />
                <button
                    type="button"
                    onClick={() => void copy()}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-500"
                >
                    {copied ? 'Copied' : 'Copy'}
                </button>
            </div>
        </div>
    );
}

function RoleSelect({ label, value, onChange }: { label: string; value: Role; onChange: (role: Role) => void }) {
    return (
        <select
            aria-label={label}
            value={value}
            onChange={(event) => onChange(event.target.value as Role)}
            className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-700"
        >
            {ROLES.map((role) => (
                <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                </option>
            ))}
        </select>
    );
}

/** Keep Tab cycling through the dialog's own controls... */
function trapTab(event: KeyboardEvent, dialog: HTMLElement) {
    const focusable = [...dialog.querySelectorAll<HTMLElement>('button, input, select, a[href]')];
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;

    if (!first || !last) {
        return;
    }

    if (event.shiftKey && (active === first || active === dialog)) {
        event.preventDefault();
        last.focus();
    } else if (!event.shiftKey && (active === last || !dialog.contains(active))) {
        event.preventDefault();
        first.focus();
    }
}
