"use client";

import { useState } from "react";
import { btnSoft } from "./screens";

/**
 * Home: one box, "What's on your mind?". Type a dish and press Search it.
 * The camera stays off here; it turns on only after Start cooking.
 */
export default function Home({ onSearch, onInspire }: { onSearch: (text: string) => void; onInspire: () => void }) {
  const [text, setText] = useState("");

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-4 pb-[12vh] text-center">
      <h1 className="text-7xl font-black tracking-tight sm:text-8xl">
        Sign<span className="text-gold">Chef</span>
      </h1>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (text.trim()) onSearch(text.trim());
        }}
        className="flex w-full max-w-2xl items-center gap-2 rounded-full border-2 border-ink bg-white py-1.5 pr-1.5 pl-6 focus-within:ring-4 focus-within:ring-sun"
      >
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="What's on your mind?"
          aria-label="What's on your mind?"
          className="min-h-12 flex-1 bg-transparent text-xl outline-none"
        />
        <button type="submit" className="flex min-h-11 items-center gap-2 rounded-full bg-ink px-5 font-extrabold text-butter">
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path
              fill="currentColor"
              d="M10 2a8 8 0 0 1 6.3 12.9l5.4 5.4-1.4 1.4-5.4-5.4A8 8 0 1 1 10 2zm0 2a6 6 0 1 0 0 12 6 6 0 0 0 0-12z"
            />
          </svg>
          Search it
        </button>
      </form>
      <button onClick={onInspire} className={`${btnSoft} text-xl`}>
        Give me some inspiration
      </button>
    </main>
  );
}
