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
        throw new Error(`Request failed with ${response.status}`);
    }

    return response;
}
