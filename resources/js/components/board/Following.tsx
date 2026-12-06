import { memberColor } from '../../lib/colors';
import type { Leader, Presenter, SlideInfo } from '../../lib/useFollow';
import { icons } from './icons';

/** The colored frame and pill a follower sees, or an invitation to join a presentation they left. */
export function FollowBanner({
    leader,
    presenter,
    onStop,
    onJoin,
}: {
    leader: Leader | null;
    presenter: Presenter | null;
    onStop: () => void;
    onJoin: () => void;
}) {
    if (leader) {
        const color = memberColor(leader.user.id);

        return (
            <>
                <div
                    className="pointer-events-none absolute inset-0 border-4"
                    style={{ borderColor: color }}
                    data-testid="follow-frame"
                />
                <div
                    className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full py-1.5 pr-1.5 pl-4 text-sm font-medium text-white shadow-lg"
                    style={{ background: color }}
                >
                    <span>
                        {leader.slide ? `${leader.user.name} is presenting` : `Following ${leader.user.name}`}
                        {leader.slide && <span className="font-normal opacity-90"> · {slideLabel(leader.slide)}</span>}
                    </span>
                    <button
                        type="button"
                        onClick={onStop}
                        className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold hover:bg-white/30"
                    >
                        {leader.slide ? 'Leave' : 'Stop following'}
                    </button>
                </div>
            </>
        );
    }

    if (presenter) {
        return (
            <div className="absolute top-3 left-1/2 flex -translate-x-1/2 items-center gap-3 rounded-full border border-slate-200 bg-white py-1.5 pr-1.5 pl-4 text-sm shadow-lg">
                <span className="h-2 w-2 rounded-full" style={{ background: memberColor(presenter.user.id) }} />
                <span>
                    <span className="font-medium">{presenter.user.name}</span> is presenting
                </span>
                <button
                    type="button"
                    onClick={onJoin}
                    className="rounded-full bg-indigo-600 px-3 py-1 text-xs font-semibold text-white hover:bg-indigo-500"
                >
                    Join
                </button>
            </div>
        );
    }

    return null;
}

/** The presenter's slide controls, shown over the full-screen board. */
export function PresenterControls({
    slide,
    watching,
    onPrevious,
    onNext,
    onExit,
}: {
    slide: SlideInfo;
    watching: number;
    onPrevious: () => void;
    onNext: () => void;
    onExit: () => void;
}) {
    return (
        <div className="absolute bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-1 rounded-full bg-slate-900/90 p-1 text-sm text-white shadow-xl">
            <button
                type="button"
                title="Previous (←)"
                onClick={onPrevious}
                disabled={slide.index === 0}
                className="rounded-full p-2 hover:bg-white/10 disabled:opacity-30"
            >
                {icons.previous}
            </button>
            <span className="min-w-40 px-2 text-center">
                <span className="tabular-nums">
                    {slide.index + 1} / {slide.total}
                </span>
                <span className="text-slate-300"> · {slide.title}</span>
            </span>
            <button
                type="button"
                title="Next (→)"
                onClick={onNext}
                disabled={slide.index === slide.total - 1}
                className="rounded-full p-2 hover:bg-white/10 disabled:opacity-30"
            >
                {icons.next}
            </button>
            <span className="mx-1 h-5 w-px bg-white/20" />
            <span className="flex items-center gap-1.5 px-2 text-slate-300" title="People following along">
                {icons.eye}
                {watching}
            </span>
            <button type="button" onClick={onExit} className="rounded-full px-3 py-1.5 font-medium hover:bg-white/10">
                Exit
            </button>
        </div>
    );
}

function slideLabel(slide: SlideInfo): string {
    return `${slide.index + 1} of ${slide.total}: ${slide.title}`;
}
