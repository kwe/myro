import { Link } from '@inertiajs/react';
import type { ReactNode } from 'react';

import { Logo } from '../../components/Logo';

export function AuthCard({ title, children, footer }: { title: string; children: ReactNode; footer: ReactNode }) {
    return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4">
            <Link href="/" className="mb-6 text-xl text-slate-800">
                <Logo />
            </Link>
            <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
                <h1 className="mb-5 text-lg font-semibold text-slate-800">{title}</h1>
                {children}
            </div>
            <p className="mt-4 text-sm text-slate-500">{footer}</p>
        </div>
    );
}

interface FieldProps {
    label: string;
    value: string;
    onChange: (value: string) => void;
    error?: string;
    type?: string;
    autoFocus?: boolean;
}

export function Field({ label, value, onChange, error, type = 'text', autoFocus }: FieldProps) {
    return (
        <label className="block">
            <span className="mb-1 block text-sm font-medium text-slate-700">{label}</span>
            <input
                type={type}
                value={value}
                autoFocus={autoFocus}
                onChange={(event) => onChange(event.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />
            {error && <span className="mt-1 block text-xs text-red-600">{error}</span>}
        </label>
    );
}
