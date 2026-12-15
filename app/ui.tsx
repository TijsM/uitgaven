"use client";

import { useState } from "react";

export const euro = (n: number) => new Intl.NumberFormat("nl-NL", { style: "currency", currency: "EUR" }).format(n);

export const hoursLabel = (n: number) => `${n.toLocaleString("nl-NL", { maximumFractionDigits: 2 })} u`;

export const pad = (n: number) => String(n).padStart(2, "0");
export const dayOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const timeOf = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

export const parseMoney = (s: string) => (s.trim() ? Number(s.replace(/\s/g, "").replace(",", ".")) : null);

export const monthLabel = (ym: string) => {
  const label = new Date(`${ym}-01T12:00:00`).toLocaleDateString("nl-NL", { month: "long", year: "numeric" });
  return label.charAt(0).toUpperCase() + label.slice(1);
};

export const shortDate = (d: string) =>
  new Date(`${d}T12:00:00`).toLocaleDateString("nl-NL", { day: "numeric", month: "short" });

// Text field with a dropdown of existing options. Opening it shows every option;
// typing filters the list, and anything typed that isn't in it becomes a new option.
export function Combo({
  options,
  value,
  onChange,
  disabled,
}: {
  options: string[];
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const shown = options.filter((o) => o.toLowerCase().includes(filter.toLowerCase()));

  return (
    <div className="combo">
      <input
        value={value}
        disabled={disabled}
        onFocus={() => {
          setFilter("");
          setOpen(true);
        }}
        onBlur={() => setOpen(false)}
        onChange={(e) => {
          onChange(e.target.value);
          setFilter(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), e.currentTarget.blur())}
      />
      {open && shown.length > 0 && (
        <ul className="combo-list">
          {shown.map((o) => (
            <li
              key={o}
              className={o === value ? "on" : undefined}
              // mousedown fires before the input's blur, so the pick isn't lost
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(o);
                setOpen(false);
                (document.activeElement as HTMLElement | null)?.blur();
              }}
            >
              {o}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
