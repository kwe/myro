export function Highlight({ text, term }: { text: string; term: string }) {
    const needle = term.trim().toLowerCase();
    const at = needle ? text.toLowerCase().indexOf(needle) : -1;

    if (at < 0) return <>{text}</>;

    return (
        <>
            {text.slice(0, at)}
            <mark className="rounded bg-amber-100 px-0.5 text-inherit">{text.slice(at, at + needle.length)}</mark>
            {text.slice(at + needle.length)}
        </>
    );
}
