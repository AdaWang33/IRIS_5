"use client";

import { useEffect, useState } from "react";

type Avatar = { id: string; name: string; preview: string | null };
export const AVATAR_KEY = "signchef.avatar.v1";

/** Lets the cook choose which Sign-Speak avatar signs answers to them. */
export default function AvatarPicker({ value, onChange }: { value: string | null; onChange: (id: string) => void }) {
  const [avatars, setAvatars] = useState<Avatar[] | null>(null);

  useEffect(() => {
    let off = false;
    fetch("/api/avatars")
      .then((r) => (r.ok ? r.json() : { avatars: [] }))
      .then((d) => !off && setAvatars(d.avatars ?? []))
      .catch(() => !off && setAvatars([]));
    return () => {
      off = true;
    };
  }, []);

  if (!avatars || avatars.length < 2) return null;
  return (
    <fieldset className="mt-6">
      <legend className="text-lg font-bold">Who signs your answers?</legend>
      <div className="mt-2 flex gap-3 overflow-x-auto pb-2">
        {avatars.map((a) => {
          const on = value ? value === a.id : a.id === "default-female";
          return (
            <button
              key={a.id}
              type="button"
              onClick={() => onChange(a.id)}
              aria-pressed={on}
              className={`w-28 shrink-0 overflow-hidden rounded-2xl border-4 bg-white text-sm font-bold ${
                on ? "border-ink" : "border-transparent"
              }`}
            >
              {a.preview ? (
                // eslint-disable-next-line @next/next/no-img-element -- remote preview from Sign-Speak
                <img src={a.preview} alt="" className="aspect-square w-full bg-amber-100 object-cover" />
              ) : (
                <div className="flex aspect-square w-full items-center justify-center bg-amber-100 text-3xl">🧑‍🍳</div>
              )}
              <div className="truncate px-2 py-1.5">{a.name}</div>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
