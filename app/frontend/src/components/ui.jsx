import React from "react";

const ICONS = {
  overview: "M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z",
  services: "M4 5h16v5H4zM4 14h16v5H4zM7.5 7.5h.01M7.5 16.5h.01",
  pipeline: "M6 8.5v7M8.5 6H13a5 5 0 0 1 5 5v4.5M6 8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM6 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5zM18 20.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  refresh: "M20 11a8 8 0 1 0-.7 4.5M20 5v6h-6",
  plus: "M12 5v14M5 12h14",
  trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  external: "M14 5h5v5M19 5l-8 8M17 14v5H5V7h5",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4"
};

export function Icon({ name, size = 18 }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

export function Badge({ tone, children }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}

export function Panel({ title, note, action, children, className = "" }) {
  return (
    <section className={`panel ${className}`}>
      <header className="panel-head">
        <div>
          <h2>{title}</h2>
          {note && <p>{note}</p>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

export function PageHead({ title, note, children }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        <p>{note}</p>
      </div>
      {children && <div className="page-actions">{children}</div>}
    </div>
  );
}

export function External({ href, children }) {
  return <a className="link" href={href} target="_blank" rel="noreferrer">{children}<Icon name="external" size={13} /></a>;
}

export function Facts({ items }) {
  return (
    <dl className="facts">
      {items.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value ?? "–"}</dd></div>)}
    </dl>
  );
}
