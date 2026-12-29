"use client";

import { useState, type ReactNode } from "react";

type Recent = { recipe: string; title: string; when: string };

/** 1.5px-stroke line icons. */
function Icon({ d, size = 18 }: { d: string; size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const ICONS = {
  panel: "M4 5h16v14H4zM9.5 5v14",
  plus: "M12 5v14M5 12h14",
  book: "M5 4.5h9.5A3.5 3.5 0 0 1 18 8v11.5H8.5A3.5 3.5 0 0 1 5 16zM5 16a3.5 3.5 0 0 1 3.5-3.5H18",
  hand: "M8 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5V4.5a1.5 1.5 0 0 1 3 0V11m0-4.5a1.5 1.5 0 0 1 3 0V14a6 6 0 0 1-6 6h-.6a6 6 0 0 1-5-2.7L3.8 14a1.5 1.5 0 0 1 2.5-1.7L8 14.5",
  film: "M4 5h16v14H4zM8 5v14M16 5v14M4 9.5h4M4 14.5h4M16 9.5h4M16 14.5h4",
  menu: "M4 7h16M4 12h16M4 17h16",
};

/**
 * Slim, collapsible left sidebar: start a new cook, browse recipes, recent cooks,
 * and the two sign test pages. On phones it opens over the page from a menu button.
 */
export default function Sidebar({
  recent,
  collapsed,
  onToggle,
  onHome,
  onRecipes,
  onRecent,
  children,
}: {
  recent: Recent[];
  collapsed: boolean;
  onToggle: () => void;
  onHome: () => void;
  onRecipes: () => void;
  onRecent: (recipeTitle: string) => void;
  children: ReactNode;
}) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const item = "flex min-h-9 w-full items-center gap-2.5 rounded-lg px-2.5 text-left text-sm text-ink hover:bg-sand-hover";
  const close = (fn: () => void) => () => {
    setMobileOpen(false);
    fn();
  };

  const body = (wide: boolean) => (
    <>
      <div className="flex items-center justify-between gap-2 px-1 pb-3">
        {wide && (
          <button onClick={close(onHome)} className="rounded-lg px-1.5 font-serif text-xl text-ink">
            SignChef
          </button>
        )}
        <button
          onClick={() => (mobileOpen ? setMobileOpen(false) : onToggle())}
          aria-label={wide ? "Collapse sidebar" : "Expand sidebar"}
          title={wide ? "Collapse sidebar" : "Expand sidebar"}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-sand-hover hover:text-ink"
        >
          <Icon d={ICONS.panel} />
        </button>
      </div>
      <nav className="flex flex-col gap-0.5">
        <button onClick={close(onHome)} className={item} title="New cook">
          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-terracotta text-paper">
            <Icon d={ICONS.plus} size={14} />
          </span>
          {wide && "New cook"}
        </button>
        <button onClick={close(onRecipes)} className={item} title="Recipes">
          <span className="flex w-6 justify-center text-muted">
            <Icon d={ICONS.book} />
          </span>
          {wide && "Recipes"}
        </button>
      </nav>

      {wide && recent.length > 0 && (
        <div className="mt-6 min-h-0 flex-1 overflow-y-auto">
          <div className="px-2.5 pb-1 text-xs text-muted">Recent cooks</div>
          <ul className="flex flex-col gap-0.5">
            {recent.slice(0, 8).map((r, i) => (
              <li key={i}>
                <button onClick={close(() => onRecent(r.recipe))} className={`${item} flex-col items-start gap-0 py-1.5`}>
                  <span className="w-full truncate">{r.recipe}</span>
                  <span className="w-full truncate text-xs text-muted">
                    {r.title} · {r.when}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={`${wide && recent.length ? "" : "mt-auto"} border-t-0 pt-4`}>
        {wide && <div className="px-2.5 pb-1 text-xs text-muted">Sign tests</div>}
        <a href="/translate" className={item} title="Camera to text">
          <span className="flex w-6 justify-center text-muted">
            <Icon d={ICONS.hand} />
          </span>
          {wide && "Camera to text"}
        </a>
        <a href="/test-videos" className={item} title="Reference videos">
          <span className="flex w-6 justify-center text-muted">
            <Icon d={ICONS.film} />
          </span>
          {wide && "Reference videos"}
        </a>
      </div>
    </>
  );

  return (
    <div className="flex min-h-screen">
      {/* Desktop */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col bg-sand p-3 transition-[width] duration-150 ease-out md:flex ${
          collapsed ? "w-[60px]" : "w-[252px]"
        }`}
      >
        {body(!collapsed)}
      </aside>

      {/* Phone */}
      <button
        onClick={() => setMobileOpen(true)}
        aria-label="Open menu"
        className="fixed top-3 left-3 z-30 flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-paper text-ink shadow-soft md:hidden"
      >
        <Icon d={ICONS.menu} />
      </button>
      {mobileOpen && (
        <div className="fixed inset-0 z-40 md:hidden">
          <button aria-label="Close menu" className="absolute inset-0 bg-ink/20" onClick={() => setMobileOpen(false)} />
          <aside className="relative flex h-full w-[252px] flex-col bg-sand p-3 shadow-soft">{body(true)}</aside>
        </div>
      )}

      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
