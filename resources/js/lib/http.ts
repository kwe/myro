import { echo } from '@laravel/echo-react';

function xsrfToken(): string {
    const match = document.cookie.match(/(?:^|; )XSRF-TOKEN=([^;]*)/);

    return match ? decodeURIComponent(match[1]) : '';
}

function socketId(): string | undefined {
    try {
        return echo().socketId();
    } catch {
        return undefined;
    }
}

export class HttpError extends Error {
    constructor(
        public status: number,
        public errors: Record<string, string[]> = {},
    ) {
        super(`Request failed with ${status}`);
    }

    /** Network failures and server errors may pass on a retry; other client errors never will. */
    get retryable(): boolean {
        return this.status >= 500 || this.status === 429;
    }
}

export async function sendJson(method: string, url: string, body: unknown, keepalive = false): Promise<Response> {
    const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'X-XSRF-TOKEN': xsrfToken(),
        'X-Requested-With': 'XMLHttpRequest',
    };
    const socket = socketId();

    if (socket) {
        headers['X-Socket-ID'] = socket;
    }

    const response = await fetch(url, {
        method,
        headers,
        body: JSON.stringify(body),
        credentials: 'same-origin',
        keepalive,
    });

    if (!response.ok) {
        const body = response.status === 422 ? await response.json().catch(() => ({})) : {};

        throw new HttpError(response.status, body.errors ?? {});
    }

    return response;
}
