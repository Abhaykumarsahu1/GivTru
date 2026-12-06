import { useState, useRef, useEffect, useId } from "react";

const css = `
.gt-sel { position: relative; display: inline-block; }
.gt-sel-trigger {
    display: flex; align-items: center; gap: 10px; width: 100%;
    padding: 12px 14px 12px 16px;
    background: #fff;
    border: 1px solid var(--border-strong);
    border-radius: var(--radius-md);
    font-family: var(--font-sans); font-size: 14px; font-weight: 600;
    color: var(--text); white-space: nowrap; cursor: pointer;
    transition: border-color .15s, box-shadow .15s, transform .15s;
}
.gt-sel-trigger:hover { border-color: var(--primary); box-shadow: 0 4px 12px rgba(34,197,94,.14); transform: translateY(-1px); }
.gt-sel-trigger:focus-visible,
.gt-sel.is-open .gt-sel-trigger { outline: none; border-color: var(--primary); box-shadow: 0 0 0 3px rgba(34,197,94,.22); transform: none; }
.gt-sel-chev { margin-left: auto; flex-shrink: 0; color: var(--text-muted); transition: transform .2s; }
.gt-sel.is-open .gt-sel-chev { transform: rotate(180deg); }

.gt-sel-menu {
    position: absolute; top: calc(100% + 8px); left: 0; min-width: 100%;
    margin: 0; padding: 6px; list-style: none;
    background: #fff; border: 1px solid var(--border); border-radius: 14px;
    box-shadow: 0 16px 40px rgba(15,23,42,.14);
    z-index: 200;
    animation: gt-sel-in .14s ease;
}
.gt-sel.align-right .gt-sel-menu { left: auto; right: 0; }
@keyframes gt-sel-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }

.gt-sel-opt {
    display: flex; align-items: center; justify-content: space-between; gap: 18px;
    padding: 9px 12px; border-radius: 9px;
    font-size: 14px; font-weight: 600; color: var(--text);
    white-space: nowrap; cursor: pointer;
}
.gt-sel-opt.is-active { background: rgba(34,197,94,.10); }
.gt-sel-opt.is-selected { color: var(--primary-ink); }
.gt-sel-opt[aria-disabled="true"] { color: var(--text-dim); cursor: default; }
.gt-sel-check { color: var(--primary); flex-shrink: 0; }

/* pill variant (network switcher) */
.gt-sel.pill .gt-sel-trigger { border-radius: 999px; padding: 9px 12px 9px 14px; background: rgba(255,255,255,.9); }
.gt-sel-dot { width: 8px; height: 8px; border-radius: 50%; background: #22c55e; flex-shrink: 0; }
.gt-sel.warn .gt-sel-trigger { border-color: #f59e0b; background: #fffbeb; }
.gt-sel.warn .gt-sel-dot { background: #f59e0b; }

@media (prefers-reduced-motion: reduce) {
    .gt-sel-trigger, .gt-sel-chev { transition: none; }
    .gt-sel-menu { animation: none; }
}
`;

const Chevron = () => (
    <svg className="gt-sel-chev" width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M5 7.5l5 5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);
const Check = () => (
    <svg className="gt-sel-check" width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
);

/**
 * options: [{ value, label, disabled? }]
 * value / onChange(value): same idea as a native select, but onChange gets the VALUE, not an event
 * variant: "default" | "pill"     align: "left" | "right"     warn: amber styling (pill)
 */
export default function GtSelect({ value, onChange, options, variant = "default", align = "left", warn = false, ariaLabel }) {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState(-1);
    const rootRef = useRef(null);
    const triggerRef = useRef(null);
    const listId = useId();

    const selectedIdx = options.findIndex((o) => String(o.value) === String(value));
    const selected = options[selectedIdx];

    useEffect(() => {
        if (!open) return;
        const onDown = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
        document.addEventListener("mousedown", onDown);
        return () => document.removeEventListener("mousedown", onDown);
    }, [open]);

    const move = (from, dir) => {
        const n = options.length;
        for (let i = 1; i <= n; i++) {
            const j = (((from + dir * i) % n) + n) % n;
            if (!options[j].disabled) return j;
        }
        return from;
    };

    const openMenu = () => {
        setActive(selectedIdx >= 0 ? selectedIdx : move(-1, 1));
        setOpen(true);
    };

    const choose = (i) => {
        const o = options[i];
        if (!o || o.disabled) return;
        onChange(o.value);
        setOpen(false);
        triggerRef.current?.focus();
    };

    const onKeyDown = (e) => {
        switch (e.key) {
            case "ArrowDown": e.preventDefault(); open ? setActive(move(active, 1)) : openMenu(); break;
            case "ArrowUp":   e.preventDefault(); open ? setActive(move(active, -1)) : openMenu(); break;
            case "Home":      if (open) { e.preventDefault(); setActive(move(-1, 1)); } break;
            case "End":       if (open) { e.preventDefault(); setActive(move(0, -1)); } break;
            case "Enter":
            case " ":         e.preventDefault(); open ? choose(active) : openMenu(); break;
            case "Escape":    if (open) { e.preventDefault(); setOpen(false); } break;
            case "Tab":       setOpen(false); break;
            default: break;
        }
    };

    const cls = ["gt-sel", variant === "pill" && "pill", align === "right" && "align-right", warn && "warn", open && "is-open"]
        .filter(Boolean).join(" ");

    return (
        <div className={cls} ref={rootRef}>
            <style>{css}</style>
            <button
                type="button"
                ref={triggerRef}
                className="gt-sel-trigger"
                aria-haspopup="listbox"
                aria-expanded={open}
                aria-controls={listId}
                aria-label={ariaLabel}
                onClick={() => (open ? setOpen(false) : openMenu())}
                onKeyDown={onKeyDown}
            >
                {variant === "pill" && <span className="gt-sel-dot" />}
                <span>{selected ? selected.label : ""}</span>
                <Chevron />
            </button>

            {open && (
                <ul className="gt-sel-menu" role="listbox" id={listId}>
                    {options.map((o, i) => (
                        <li
                            key={String(o.value)}
                            role="option"
                            aria-selected={i === selectedIdx}
                            aria-disabled={o.disabled ? "true" : undefined}
                            className={`gt-sel-opt${i === active ? " is-active" : ""}${i === selectedIdx ? " is-selected" : ""}`}
                            onMouseEnter={() => !o.disabled && setActive(i)}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => choose(i)}
                        >
                            <span>{o.label}</span>
                            {i === selectedIdx && <Check />}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
}