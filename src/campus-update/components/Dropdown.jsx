import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Icon } from './Icons.jsx';

const toItem = (o) => (typeof o === 'string' ? { value: o, label: o } : o);

/**
 * One dropdown for the whole app.
 * options: strings, or { value, label }. Lists longer than 7 get a search box.
 * The menu opens above or below the field, whichever has room, and is never clipped by a dialog.
 */
export default function Dropdown({ id, value, options, onChange, placeholder = 'Select', disabled, error, ariaLabel, describedBy }) {
  const auto = useId();
  const uid = id || auto;
  const items = useMemo(() => options.map(toItem), [options]);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const menuRef = useRef(null);
  const searchRef = useRef(null);
  const optionRefs = useRef([]);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [pos, setPos] = useState(null);

  const searchable = items.length > 7;
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? items.filter((i) => i.label.toLowerCase().includes(q)) : items;
  }, [items, query]);
  const selected = items.find((i) => i.value === value);

  const close = (refocus = false) => {
    setOpen(false);
    setQuery('');
    setPos(null);
    if (refocus) triggerRef.current?.focus();
  };

  const place = () => {
    const el = triggerRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const want = Math.min(menuRef.current?.offsetHeight || 300, 300);
    const below = window.innerHeight - r.bottom;
    const flip = below < want + 16 && r.top > below;
    setPos({
      left: r.left,
      width: r.width,
      top: flip ? undefined : r.bottom + 6,
      bottom: flip ? window.innerHeight - r.top + 6 : undefined,
    });
  };

  useLayoutEffect(() => {
    if (!open) return undefined;
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, shown.length]);

  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (!rootRef.current?.contains(e.target)) close(); };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // When the menu opens, move focus into it (search box if there is one, else the chosen option).
  useEffect(() => {
    if (!open || !pos) return;
    if (searchable) { searchRef.current?.focus(); return; }
    const at = Math.max(0, shown.findIndex((i) => i.value === value));
    optionRefs.current[at]?.focus();
    optionRefs.current[at]?.scrollIntoView?.({ block: 'nearest' });
  }, [open, pos === null]);

  const choose = (item) => {
    onChange(item.value);
    close(true);
  };
  const focusOption = (i) => {
    const el = optionRefs.current[i];
    el?.focus();
    el?.scrollIntoView?.({ block: 'nearest' });
  };

  const onTriggerKey = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setOpen(true); }
    if (e.key === 'Escape' && open) { e.preventDefault(); close(); }
  };
  const onOptionKey = (e, i) => {
    const n = shown.length;
    if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'Tab') close();
    else if (e.key === 'ArrowDown') { e.preventDefault(); focusOption((i + 1) % n); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); focusOption((i - 1 + n) % n); }
    else if (e.key === 'Home') { e.preventDefault(); focusOption(0); }
    else if (e.key === 'End') { e.preventDefault(); focusOption(n - 1); }
    else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (searchable) { setQuery((q) => q + e.key); searchRef.current?.focus(); return; }
      // Type a letter to jump to the next option that starts with it.
      const k = e.key.toLowerCase();
      const next = [...shown.keys()].map((x) => (x + i + 1) % n).find((x) => shown[x].label.toLowerCase().startsWith(k));
      if (next !== undefined) focusOption(next);
    }
  };
  const onSearchKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); close(true); }
    else if (e.key === 'ArrowDown') { e.preventDefault(); focusOption(0); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[0]) choose(shown[0]); }
  };

  return (
    <div className={'dd' + (error ? ' bad' : '')} ref={rootRef}>
      <button
        ref={triggerRef}
        id={uid}
        type="button"
        className="dd-trigger"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${uid}-list` : undefined}
        aria-label={ariaLabel}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={describedBy}
        onClick={() => (open ? close() : setOpen(true))}
        onKeyDown={onTriggerKey}
      >
        <span className={'dd-value' + (selected ? '' : ' ph')}>{selected ? selected.label : value || placeholder}</span>
        <Icon n="down" s={16} w={1.8} c="currentColor" />
      </button>
      {open && pos && (
        <div ref={menuRef} className="dd-menu" style={{ left: pos.left, width: pos.width, top: pos.top, bottom: pos.bottom }}>
          {searchable && (
            <div className="dd-search">
              <Icon n="search" s={15} w={1.8} />
              <input ref={searchRef} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey} placeholder="Search" aria-label="Search options" autoComplete="off" />
            </div>
          )}
          <div id={`${uid}-list`} className="dd-list" role="listbox" aria-label={ariaLabel}>
            {shown.length === 0 && <p className="dd-empty">No matches</p>}
            {shown.map((item, i) => (
              <button
                key={item.value}
                ref={(el) => { optionRefs.current[i] = el; }}
                type="button"
                role="option"
                aria-selected={item.value === value}
                className="dd-option"
                onClick={() => choose(item)}
                onKeyDown={(e) => onOptionKey(e, i)}
              >
                <span>{item.label}</span>
                {item.value === value && <Icon n="check" s={16} w={2.2} />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
