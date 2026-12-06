import { Head, Link, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';

import { AuthCard, Field } from './AuthCard';

export default function Login() {
    const form = useForm({ email: '', password: '', remember: true });

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.post('/login', { onFinish: () => form.reset('password') });
    };

    return (
        <AuthCard
            title="Log in to Myro"
            footer={
                <>
                    New here?{' '}
                    <Link href="/register" className="text-indigo-600 hover:underline">
                        Create an account
                    </Link>
                </>
            }
        >
            <Head title="Log in" />
            <form onSubmit={submit} className="space-y-4">
                <Field
                    label="Email"
                    type="email"
                    value={form.data.email}
                    onChange={(v) => form.setData('email', v)}
                    error={form.errors.email}
                    autoFocus
                />
                <Field
                    label="Password"
                    type="password"
                    value={form.data.password}
                    onChange={(v) => form.setData('password', v)}
                    error={form.errors.password}
                />
                <label className="flex items-center gap-2 text-sm text-slate-600">
                    <input
                        type="checkbox"
                        checked={form.data.remember}
                        onChange={(event) => form.setData('remember', event.target.checked)}
                    />
                    Remember me
                </label>
                <button
                    type="submit"
                    disabled={form.processing}
                    className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                    Log in
                </button>
            </form>
        </AuthCard>
    );
}
