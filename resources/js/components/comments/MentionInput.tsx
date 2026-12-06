import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';

import { initials, memberColor } from '../../lib/colors';
import type { User } from '../../types';

interface Props {
    value: string;
    onChange: (value: string) => void;
    onSubmit: () => void;
    members: User[];
    placeholder: string;
    rows?: number;
    autoFocus?: boolean;
}

interface Query {
    start: number;
    text: string;
}

/** A textarea that suggests board members after "@" and inserts "@Name". */
export function MentionInput({ value, onChange, onSubmit, members, placeholder, rows = 3, autoFocus }: Props) {
    const ref = useRef<HTMLTextAreaElement>(null);
    const [query, setQuery] = useState<Query | null>(null);
    const [active, setActive] = useState(0);
    const caret = useRef<number | null>(null);

    useLayoutEffect(() => {
        if (caret.current !== null) {
            ref.current?.setSelectionRange(caret.current, caret.current);
            caret.current = null;
        }
    }, [value]);

    const matches = query
        ? members.filter((member) => member.name.toLowerCase().startsWith(query.text.toLowerCase())).slice(0, 6)
        : [];

    const track = (text: string, caret: number) => {
        const before = text.slice(0, caret);
        const at = before.lastIndexOf('@');
        const typed = before.slice(at + 1);

        if (at >= 0 && (at === 0 || /\s/.test(before[at - 1])) && !/\n/.test(typed) && typed.length <= 40) {
            setQuery({ start: at, text: typed });
            setActive(0);
        } else {
            setQuery(null);
        }
    };

    const pick = (member: User) => {
        if (!query) {
            return;
        }

        const end = query.start + 1 + query.text.length;

        caret.current = query.start + member.name.length + 2;
        onChange(`${value.slice(0, query.start)}@${member.name} ${value.slice(end)}`);
        setQuery(null);
        ref.current?.focus();
    };

    const keyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
        if (matches.length > 0) {
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const step = event.key === 'ArrowDown' ? 1 : -1;
                setActive((index) => (index + step + matches.length) % matches.length);
                return;
            }
            if (event.key === 'Enter' || event.key === 'Tab') {
                event.preventDefault();
                pick(matches[active]);
                return;
            }
            if (event.key === 'Escape') {
                event.preventDefault();
                setQuery(null);
                return;
            }
        }

        if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
            event.preventDefault();
            onSubmit();
        }
    };

    return (
        <div className="relative">
            <textarea
                ref={ref}
                value={value}
                autoFocus={autoFocus}
                onChange={(event) => {
                    onChange(event.target.value);
                    track(event.target.value, event.target.selectionStart);
                }}
                onKeyDown={keyDown}
                onBlur={() => window.setTimeout(() => setQuery(null), 150)}
                rows={rows}
                placeholder={placeholder}
                className="w-full resize-none rounded-lg border border-slate-200 bg-white p-2 text-sm outline-none focus:border-indigo-400"
            />
            {matches.length > 0 && (
                <ul className="absolute bottom-full left-0 z-20 mb-1 w-56 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 shadow-lg">
                    {matches.map((member, index) => (
                        <li key={member.id}>
                            <button
                                type="button"
                                onMouseDown={(event) => {
                                    event.preventDefault();
                                    pick(member);
                                }}
                                className={`flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm ${index === active ? 'bg-indigo-50 text-indigo-700' : 'text-slate-700'}`}
                            >
                                <span
                                    className="flex h-5 w-5 items-center justify-center rounded-full text-[9px] font-semibold text-white"
                                    style={{ background: memberColor(member.id) }}
                                >
                                    {initials(member.name)}
                                </span>
                                {member.name}
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}

/** The members whose "@Name" appears in a comment body, matching the longest name first so "@Anna" never mentions Ann. */
export function mentionedIn(body: string, members: User[]): number[] {
    const pattern = mentionPattern(members);

    if (!pattern) {
        return [];
    }

    const names = new Set([...body.matchAll(pattern)].map((match) => match[1].slice(1)));

    return members.filter((member) => names.has(member.name)).map((member) => member.id);
}

function mentionPattern(members: User[]): RegExp | null {
    const names = members.map((member) => member.name).sort((a, b) => b.length - a.length);

    return names.length > 0 ? new RegExp(`(@(?:${names.map(escape).join('|')}))(?![\\p{L}\\p{N}_])`, 'gu') : null;
}

/** Splits a comment body so "@Name" mentions of members can be highlighted. */
export function MentionText({ body, members, me }: { body: string; members: User[]; me: User }) {
    const pattern = mentionPattern(members);

    if (!pattern) {
        return <>{body}</>;
    }

    return (
        <>
            {body.split(pattern).map((part, index) => {
                if (index % 2 === 0) {
                    return part;
                }

                const isMe = part === `@${me.name}`;

                return (
                    <span
                        key={index}
                        className={`rounded px-0.5 font-medium ${isMe ? 'bg-amber-100 text-amber-800' : 'bg-indigo-50 text-indigo-700'}`}
                    >
                        {part}
                    </span>
                );
            })}
        </>
    );
}

function escape(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
