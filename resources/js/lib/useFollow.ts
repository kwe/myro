import { echo } from '@laravel/echo-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { User } from '../types';
import { newId } from './elements';
import { isWorldRect, sameRect, type WorldRect } from './viewing';

export interface SlideInfo {
    index: number;
    total: number;
    title: string;
    rect: WorldRect;
}

export interface Leader {
    user: User;
    /** The tab being followed, once it has answered: a user can have the board open in more than one. */
    client: string | null;
    rect: WorldRect | null;
    slide: SlideInfo | null;
}

export interface Presenter {
    user: User;
    client: string;
    slide: SlideInfo;
}

interface ViewMessage {
    from: string;
    rect: WorldRect;
    slide: SlideInfo | null;
}

interface FollowMessage {
    from: string;
    target: number | null;
}

/** Reverb stamps each whisper with the sender's signed presence id; the payload's own `user` could be anyone. */
interface WhisperMeta {
    user_id?: string | number;
}

interface Follower {
    user: number;
    name: string;
}

const SEND_EVERY = 80;
// Someone mid-drag or mid-sentence gets a Join button instead of having their screen pulled away.
const BUSY_FOR = 3000;

/**
 * Follow mode and presentation mode over the board's presence channel. Every tab can lead: it whispers its visible
 * board area whenever someone follows it or while it presents, and followers fit that area into their own screen...
 */
export function useFollow(
    channelName: string,
    me: User,
    members: User[],
    canPresent: (userId: number) => boolean = () => true,
) {
    const [leader, setLeader] = useState<Leader | null>(null);
    const [followers, setFollowers] = useState<Record<string, Follower>>({});
    const [presenter, setPresenter] = useState<Presenter | null>(null);

    const clientId = useRef(newId()).current;
    const membersRef = useRef(members);
    const lastActivity = useRef(0);
    const leaderRef = useRef(leader);
    const followersRef = useRef(followers);
    const slideRef = useRef<SlideInfo | null>(null);
    const rectRef = useRef<WorldRect | null>(null);
    const lastSent = useRef(0);
    const sendTimer = useRef<number | undefined>(undefined);
    // Presentations someone stepped out of: they shouldn't pull that person back in on the next slide.
    const dismissed = useRef(new Set<string>());

    leaderRef.current = leader;
    followersRef.current = followers;
    membersRef.current = members;
    const canPresentRef = useRef(canPresent);
    canPresentRef.current = canPresent;

    useEffect(() => {
        const active = () => {
            lastActivity.current = performance.now();
        };
        const events = ['pointerdown', 'keydown', 'wheel'] as const;

        events.forEach((event) => window.addEventListener(event, active, { capture: true, passive: true }));

        return () => events.forEach((event) => window.removeEventListener(event, active, { capture: true }));
    }, []);

    const whisper = useCallback(
        (event: string, data: Record<string, unknown>) => {
            echo()
                .join(channelName)
                .whisper(event, { from: clientId, ...data });
        },
        [channelName, clientId],
    );

    const sendView = useCallback(() => {
        window.clearTimeout(sendTimer.current);
        sendTimer.current = undefined;

        const rect = rectRef.current;
        const audience = slideRef.current !== null || Object.keys(followersRef.current).length > 0;

        if (rect && audience) {
            lastSent.current = performance.now();
            whisper('view', { rect, slide: slideRef.current });
        }
    }, [whisper]);

    /** Called whenever this tab's view of the board changes; only whispered when someone is watching. */
    const publishView = useCallback(
        (rect: WorldRect) => {
            // While following, pass the leader's area on unchanged (see onView): re-sending our own fitted view
            // would grow a little on every hop, and two people following each other would zoom out forever.
            if (leaderRef.current) {
                return;
            }

            rectRef.current = rect;

            const wait = SEND_EVERY - (performance.now() - lastSent.current);

            if (wait <= 0) {
                sendView();
            } else if (sendTimer.current === undefined) {
                sendTimer.current = window.setTimeout(sendView, wait);
            }
        },
        [sendView],
    );

    const follow = useCallback(
        (user: User, client: string | null = null) => {
            const next = { user, client, rect: null, slide: null };
            dismissed.current.clear();
            leaderRef.current = next;
            setLeader(next);
            whisper('follow', { target: user.id });
        },
        [whisper],
    );

    const unfollow = useCallback(() => {
        const current = leaderRef.current;

        if (!current) {
            return;
        }

        if (current.slide && current.client) {
            dismissed.current.add(current.client);
        }

        leaderRef.current = null;
        setLeader(null);
        whisper('follow', { target: null });
    }, [whisper]);

    /** Start, move through or (with null) end this tab's presentation. */
    const present = useCallback(
        (slide: SlideInfo | null) => {
            const was = slideRef.current;
            slideRef.current = slide;

            if (slide) {
                if (leaderRef.current) {
                    leaderRef.current = null;
                    setLeader(null);
                    whisper('follow', { target: null });
                }

                sendView();
            } else if (was) {
                // Everyone who came along for the presentation stops following with it.
                followersRef.current = {};
                setFollowers({});
                whisper('present-end', {});
            }
        },
        [sendView, whisper],
    );

    // A layout effect so its cleanup whispers goodbye before useBoardSync's effect cleanup leaves the channel.
    useLayoutEffect(() => {
        const channel = echo().join(channelName);

        const sender = (meta: WhisperMeta | undefined): User | null => {
            const id = Number(meta?.user_id);

            if (meta?.user_id === undefined || !Number.isInteger(id)) {
                return null;
            }

            return membersRef.current.find((member) => member.id === id) ?? { id, name: 'Someone' };
        };

        const onView = (message: ViewMessage, meta?: WhisperMeta) => {
            const user = sender(meta);

            if (message.from === clientId || !user || !isWorldRect(message.rect)) {
                return;
            }

            // Only editors may move everyone's screens; anyone else's slide is treated as an ordinary view.
            const slide =
                message.slide && isWorldRect(message.slide.rect) && canPresentRef.current(user.id)
                    ? message.slide
                    : null;

            if (slide) {
                setPresenter({ user, client: message.from, slide });
            }

            const current = leaderRef.current;
            const following = current?.user.id === user.id && (current.client ?? message.from) === message.from;
            const idle = performance.now() - lastActivity.current > BUSY_FOR;
            const joins =
                slide && idle && slideRef.current === null && !current?.slide && !dismissed.current.has(message.from);

            if (!following && !joins) {
                return;
            }

            if (!following) {
                whisper('follow', { target: user.id });
            }

            const next = { user, client: message.from, rect: message.rect, slide };
            leaderRef.current = next;
            setLeader(next);

            if (!sameRect(rectRef.current, message.rect)) {
                rectRef.current = message.rect;
                sendView();
            }
        };

        const onFollow = (message: FollowMessage, meta?: WhisperMeta) => {
            const user = sender(meta);

            if (message.from === clientId || !user) {
                return;
            }

            const { [message.from]: _previous, ...rest } = followersRef.current;
            const next =
                message.target === me.id ? { ...rest, [message.from]: { user: user.id, name: user.name } } : rest;

            followersRef.current = next;
            setFollowers(next);

            if (message.target === me.id) {
                sendView();
            }
        };

        const onPresentEnd = (message: { from: string }) => {
            dismissed.current.delete(message.from);
            setPresenter((current) => (current?.client === message.from ? null : current));

            if (leaderRef.current?.client === message.from && leaderRef.current.slide) {
                leaderRef.current = null;
                setLeader(null);
                whisper('follow', { target: null });
            }
        };

        const onViewRequest = () => {
            if (slideRef.current) {
                sendView();
            }
        };

        // Tabs leave without presence noticing when the same user still has the board open elsewhere.
        const onGone = (message: { from: string }) => {
            const { [message.from]: _gone, ...rest } = followersRef.current;
            followersRef.current = rest;
            setFollowers(rest);

            const current = leaderRef.current;

            if (current?.client === message.from && !current.slide) {
                // Keep following the person: whichever of their other tabs answers first takes over.
                const next = { ...current, client: null };
                leaderRef.current = next;
                setLeader(next);
                whisper('follow', { target: current.user.id });
            }
        };

        // Fires on every (re)subscribe: catch up on a presentation already running and re-announce who we follow.
        channel.here(() => {
            channel.whisper('view-request', { from: clientId });

            if (leaderRef.current) {
                whisper('follow', { target: leaderRef.current.user.id });
            }
        });

        channel
            .listenForWhisper('view', onView)
            .listenForWhisper('follow', onFollow)
            .listenForWhisper('present-end', onPresentEnd)
            .listenForWhisper('view-request', onViewRequest)
            .listenForWhisper('view-gone', onGone);

        const goodbye = () => {
            if (slideRef.current) {
                channel.whisper('present-end', { from: clientId });
            }

            channel.whisper('view-gone', { from: clientId });

            if (leaderRef.current) {
                channel.whisper('follow', { from: clientId, target: null });
            }
        };

        window.addEventListener('pagehide', goodbye);

        return () => {
            window.removeEventListener('pagehide', goodbye);
            window.clearTimeout(sendTimer.current);
            goodbye();
            channel
                .stopListeningForWhisper('view', onView)
                .stopListeningForWhisper('follow', onFollow)
                .stopListeningForWhisper('present-end', onPresentEnd)
                .stopListeningForWhisper('view-request', onViewRequest)
                .stopListeningForWhisper('view-gone', onGone);
        };
    }, [channelName, clientId, me.id, sendView, whisper]);

    // Presence only says a user has gone once their last tab closes; drop whatever we knew about them then.
    useEffect(() => {
        const here = new Set(members.map((member) => member.id));

        if (members.length === 0) {
            return;
        }

        setFollowers((all) => Object.fromEntries(Object.entries(all).filter(([, f]) => here.has(f.user))));
        setPresenter((current) => (current && !here.has(current.user.id) ? null : current));
        setLeader((current) => (current && !here.has(current.user.id) ? null : current));
    }, [members]);

    return {
        leader,
        presenter,
        followers: Object.values(followers),
        follow,
        unfollow,
        present,
        publishView,
    };
}
