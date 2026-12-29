"use client";

import { useState } from "react";
import type { Recipe } from "@/lib/recipe";
import { SendButton } from "./Cooking";
import { pill } from "./screens";

/**
 * Home: a quiet greeting and one floating search box, in the spirit of a chat start page.
 * Type a dish and press Search it. The camera stays off here; it turns on after Start cooking.
 */
export default function Home({
  recipes,
  onSearch,
  onInspire,
  onOpen,
}: {
  recipes: Recipe[];
  onSearch: (text: string) => void;
  onInspire: () => void;
  onOpen: (id: string) => void;
}) {
  const [text, setText] = useState("");

  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-5 pb-[14vh]">
      <div className="w-full max-w-[720px]">
        <div className="mb-2 flex items-center justify-center gap-2 text-sm text-muted">
          <span className="inline-block h-2 w-2 rounded-full bg-brand" aria-hidden="true" />
          SignChef · cook hands-free in sign language
        </div>
        <h1 className="text-center font-serif text-4xl leading-tight text-ink sm:text-5xl">What&rsquo;s on your mind?</h1>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) onSearch(text.trim());
          }}
          className="mt-8 rounded-[20px] border border-line bg-paper p-3 pl-5 shadow-soft focus-within:border-brand-soft"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search a dish, like pancakes or fried rice"
            aria-label="What's on your mind?"
            className="min-h-12 w-full bg-transparent text-lg outline-none placeholder:text-muted"
          />
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="text-xs text-muted">Camera stays off until you start cooking</span>
            <div className="flex items-center gap-2">
              <span className="hidden text-sm text-muted sm:inline">Search it</span>
              <SendButton label="Search it" />
            </div>
          </div>
        </form>

        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {recipes.slice(0, 4).map((r) => (
            <button key={r.id} onClick={() => onOpen(r.id)} className={pill}>
              {r.title}
            </button>
          ))}
          <button onClick={onInspire} className={`${pill} text-forest`}>
            ✦ Give me some inspiration
          </button>
        </div>

        <nav aria-label="Sign tests" className="mt-12 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm text-muted">
          <a href="/translate" className="underline-offset-4 hover:text-brand hover:underline">Test my signing (camera to text)</a>
          <a href="/test-videos" className="underline-offset-4 hover:text-brand hover:underline">Reference sign videos</a>
        </nav>
      </div>
    </main>
  );
}
