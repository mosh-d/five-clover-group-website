"use client";

import { Children, Fragment, isValidElement, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { IoCheckmark, IoChevronDown } from "react-icons/io5";

// The PMS's dropdown (owner, 2026-12-04: "Build a custom dropdown menu for
// the PMS"), in place of the browser's own <select>, which drew a grey
// system list that matched nothing else on the page.
//
// A drop-in for <select>: the same <option> and <optgroup> children, the same
// value and id, and onChange is called with an event-like { target: { value } }
// - so `onChange={(e) => setX(e.target.value)}` works unchanged, and a
// <label htmlFor> still names it. Values are compared as text, as a <select>
// compares them. `className` styles the button (field.select, filter.select).
//
// The list floats over the page - out of a table's scroll box or a dialog,
// never clipped by them - below the button, or above it when there is no
// room below, and follows the button if the page scrolls. It is the ARIA
// "select-only combobox": the focus stays on the button; arrows, Home, End
// and typing the first letters move through the choices; Enter or Space
// picks; Escape and Tab close it. On a closed one, arrows open it.

const textOf = (node) => {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement(node)) return textOf(node.props.children);
  return "";
};

// <option>s and <optgroup>s, through fragments and arrays, in order.
function readOptions(children, group = null, out = []) {
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === Fragment) return readOptions(child.props.children, group, out);
    if (child.type === "optgroup") {
      out.push({ kind: "group", label: child.props.label, key: `g${out.length}` });
      return readOptions(child.props.children, child.props.label, out);
    }
    if (child.type === "option") {
      const { value, children: label, disabled, hidden } = child.props;
      const text = textOf(label);
      out.push({ kind: "option", value: value === undefined ? text : String(value ?? ""), label, text, disabled: Boolean(disabled), hidden: Boolean(hidden), group, key: `o${out.length}` });
    }
  });
  return out;
}

const GAP = 6;
const EDGE = 8;

export default function Select({
  id,
  name,
  value,
  onChange,
  className = "",
  disabled = false,
  autoFocus = false,
  children,
  ...rest
}) {
  const ownId = useId();
  const buttonId = id || `pms-select-${ownId}`;
  const listId = `${buttonId}-list`;
  const items = useMemo(() => readOptions(children), [children]);
  const options = useMemo(() => items.filter((item) => item.kind === "option"), [items]);
  const current = String(value ?? "");
  // A <select> whose value matches none of its options shows the first one.
  const selected = options.find((o) => o.value === current) || options.find((o) => !o.hidden) || null;

  const buttonRef = useRef(null);
  const listRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [place, setPlace] = useState(null);
  // Where the list is drawn: the PMS's own root, so it keeps the brand's colours.
  const [host, setHost] = useState(null);
  const typed = useRef({ text: "", at: 0 });

  const choosable = useCallback((i) => i >= 0 && i < options.length && !options[i].disabled && !options[i].hidden, [options]);
  const step = useCallback(
    (from, by) => {
      for (let i = from + by; i >= 0 && i < options.length; i += by) if (choosable(i)) return i;
      return from;
    },
    [options, choosable],
  );

  const openList = () => {
    if (disabled) return;
    const at = options.indexOf(selected);
    setActive(choosable(at) ? at : step(-1, 1));
    setHost(buttonRef.current?.closest(".admin-root") || document.body);
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };
  const choose = (i) => {
    if (!choosable(i)) return;
    const next = options[i].value;
    close();
    if (next !== current) {
      const target = { value: next, id: buttonId, name };
      onChange?.({ target, currentTarget: target, preventDefault() {}, stopPropagation() {} });
    }
  };

  useEffect(() => {
    if (autoFocus) buttonRef.current?.focus();
  }, [autoFocus]);

  // Where the list floats: under the button, or over it when there is more
  // room above; at least the button's width, never off the screen.
  const measure = useCallback(() => {
    const button = buttonRef.current;
    if (!button) return;
    const r = button.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - GAP - EDGE;
    const above = r.top - GAP - EDGE;
    const up = below < 220 && above > below;
    const room = Math.max(140, up ? above : below);
    const left = Math.min(Math.max(EDGE, r.left), Math.max(EDGE, window.innerWidth - EDGE - r.width));
    setPlace({
      left,
      minWidth: r.width,
      maxWidth: window.innerWidth - left - EDGE,
      maxHeight: Math.min(room, window.innerHeight * 0.6),
      ...(up ? { bottom: window.innerHeight - r.top + GAP } : { top: r.bottom + GAP }),
    });
  }, []);

  useLayoutEffect(() => {
    if (!open) return undefined;
    measure();
    let frame = 0;
    const follow = (e) => {
      // Scrolling inside the list itself doesn't move the button.
      if (e?.target && listRef.current?.contains(e.target)) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    window.addEventListener("scroll", follow, true);
    window.addEventListener("resize", follow);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", follow, true);
      window.removeEventListener("resize", follow);
    };
  }, [open, measure]);

  // A press anywhere else closes it, without taking the focus back.
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => {
      if (buttonRef.current?.contains(e.target) || listRef.current?.contains(e.target)) return;
      close(false);
    };
    document.addEventListener("pointerdown", away, true);
    return () => document.removeEventListener("pointerdown", away, true);
  }, [open]);

  // The highlighted choice stays in view.
  useEffect(() => {
    if (!open || active < 0) return;
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, place]);

  const typeAhead = (key) => {
    const now = Date.now();
    const text = (now - typed.current.at < 700 ? typed.current.text : "") + key.toLowerCase();
    typed.current = { text, at: now };
    const start = open ? active : options.indexOf(selected);
    const order = [...options.keys()].map((k) => (start + 1 + k) % options.length);
    // Repeating one letter cycles through the choices starting with it.
    const same = text.length > 1 && [...text].every((c) => c === text[0]);
    const match = order.find((i) => choosable(i) && options[i].text.trim().toLowerCase().startsWith(same ? text[0] : text));
    if (match === undefined) return;
    if (!open) openList();
    setActive(match);
  };

  const onKeyDown = (e) => {
    if (disabled) return;
    const key = e.key;
    if (!open) {
      if (["ArrowDown", "ArrowUp", "Enter", " ", "Home", "End"].includes(key)) {
        e.preventDefault();
        openList();
      } else if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        typeAhead(key);
      }
      return;
    }
    if (key === "ArrowDown") setActive((i) => step(i, 1));
    else if (key === "ArrowUp") setActive((i) => step(i, -1));
    else if (key === "Home") setActive(step(-1, 1));
    else if (key === "End") setActive(step(options.length, -1));
    else if (key === "PageDown") setActive((i) => [...Array(8)].reduce((at) => step(at, 1), i));
    else if (key === "PageUp") setActive((i) => [...Array(8)].reduce((at) => step(at, -1), i));
    else if (key === "Enter" || (key === " " && Date.now() - typed.current.at > 700)) choose(active);
    else if (key === "Escape") {
      // Closes the list only, never the dialog it is in.
      e.stopPropagation();
      e.nativeEvent?.stopImmediatePropagation?.();
    } else if (key === "Tab") {
      close(false);
      return;
    } else if (key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      typeAhead(key);
    } else return;
    e.preventDefault();
    if (key === "Escape") close();
  };

  return (
    <>
      <button
        {...rest}
        ref={buttonRef}
        id={buttonId}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
        // No orange edge, open or focused (owner, 2026-12-04: "Remove the
        // orange borders from this dropdown. They look ugly here"): a quiet
        // darker hairline instead, and a soft grey ring for the keyboard.
        className={`${className} inline-flex items-center justify-between gap-3 text-left min-w-0 focus:border-(--text-color)/35! focus:ring-0! focus-visible:ring-4! focus-visible:ring-(--text-color)/12! ${open ? "border-(--text-color)/35!" : ""}`}
      >
        {/* Every choice in one cell, all but the chosen one invisible: the
            button is as wide as its longest choice, as a <select> is, so it
            doesn't jump in width as the choice changes. */}
        <span className="grid min-w-0 flex-1">
          {options.map((o) => (
            <span key={o.key} aria-hidden={o !== selected} className={`col-start-1 row-start-1 truncate ${o === selected ? "" : "invisible h-0"}`}>
              {o.label}
            </span>
          ))}
        </span>
        <IoChevronDown size={16} aria-hidden="true" className={`shrink-0 opacity-60 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {open &&
        host &&
        place &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            aria-labelledby={buttonId}
            tabIndex={-1}
            // Clicks inside never take the focus off the button.
            onMouseDown={(e) => e.preventDefault()}
            style={place}
            className="pms-select-list fixed z-[3000] overflow-y-auto overscroll-contain rounded-xl bg-(--card) p-1.5 shadow-(--shadow-lift) ring-1 ring-(--accent-2) text-2xl text-(--text-color)"
          >
            {items.map((item) => {
              if (item.kind === "group") {
                return (
                  <li key={item.key} role="presentation" className="px-3 pt-3 pb-1 text-sm font-bold uppercase tracking-[0.16em] text-(--text-color)/50 first:pt-1.5">
                    {item.label}
                  </li>
                );
              }
              const i = options.indexOf(item);
              if (item.hidden) return null;
              const isChosen = item === selected;
              return (
                <li
                  key={item.key}
                  id={`${listId}-${i}`}
                  data-index={i}
                  role="option"
                  aria-selected={isChosen}
                  aria-disabled={item.disabled || undefined}
                  onPointerMove={() => !item.disabled && active !== i && setActive(i)}
                  onClick={() => choose(i)}
                  className={`flex items-center gap-3 rounded-lg py-2.5 pr-3 ${item.group ? "pl-6" : "pl-3"} whitespace-nowrap ${
                    item.disabled ? "opacity-40 cursor-not-allowed" : "cursor-pointer"
                  } ${i === active && !item.disabled ? "bg-(--emphasis)/10 text-(--black)" : ""} ${isChosen ? "font-semibold text-(--emphasis)" : ""}`}
                >
                  <span className="flex-1">{item.label}</span>
                  <IoCheckmark size={18} aria-hidden="true" className={`shrink-0 ${isChosen ? "" : "invisible"}`} />
                </li>
              );
            })}
          </ul>,
          host,
        )}
    </>
  );
}
