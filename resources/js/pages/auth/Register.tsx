import { Head, Link, useForm } from '@inertiajs/react';
import type { FormEvent } from 'react';

import { AuthCard, Field } from './AuthCard';

export default function Register() {
    const form = useForm({ name: '', email: '', password: '', password_confirmation: '' });

    const submit = (event: FormEvent) => {
        event.preventDefault();
        form.post('/register', { onFinish: () => form.reset('password', 'password_confirmation') });
    };

    return (
        <AuthCard
            title="Create your Myro account"
            footer={
                <>
                    Already have an account?{' '}
                    <Link href="/login" className="text-indigo-600 hover:underline">
                        Log in
                    </Link>
                </>
            }
        >
            <Head title="Register" />
            <form onSubmit={submit} className="space-y-4">
                <Field
                    label="Name"
                    value={form.data.name}
                    onChange={(v) => form.setData('name', v)}
                    error={form.errors.name}
                    autoFocus
                />
                <Field
                    label="Email"
                    type="email"
                    value={form.data.email}
                    onChange={(v) => form.setData('email', v)}
                    error={form.errors.email}
                />
                <Field
                    label="Password"
                    type="password"
                    value={form.data.password}
                    onChange={(v) => form.setData('password', v)}
                    error={form.errors.password}
                />
                <Field
                    label="Confirm password"
                    type="password"
                    value={form.data.password_confirmation}
                    onChange={(v) => form.setData('password_confirmation', v)}
                    error={form.errors.password_confirmation}
                />
                <button
                    type="submit"
                    disabled={form.processing}
                    className="w-full rounded-lg bg-indigo-600 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                    Create account
                </button>
            </form>
        </AuthCard>
    );
}
