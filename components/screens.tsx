"use client";

import { useState } from "react";
import type { Recipe } from "@/lib/recipe";
import RecipeArt from "./RecipeArt";

export const btn = "min-h-11 rounded-xl px-5 py-2.5 font-medium disabled:opacity-50";
/** Terracotta, for the one main action on a screen. */
export const btnPrimary = `${btn} bg-terracotta text-paper hover:bg-terracotta-deep`;
/** Ghost button: thin warm border, fills softly on hover. */
export const btnSoft = `${btn} border border-line bg-transparent text-ink hover:bg-sand-hover`;
/** Small pill, for suggestions and status. */
export const pill = "inline-flex min-h-9 items-center gap-1.5 rounded-full border border-line bg-paper px-3.5 py-1 text-sm text-ink hover:bg-sand-hover";
export const card = "rounded-2xl border border-line bg-paper shadow-soft";

/* ---------- Inspiration ---------- */

export function Inspire({
  recipes,
  note,
  history,
  onOpen,
  onHome,
}: {
  recipes: Recipe[];
  note: string | null;
  history: { recipe: string; title: string; when: string }[];
  onOpen: (id: string) => void;
  onHome: () => void;
}) {
  return (
    <main className="mx-auto max-w-5xl px-6 pt-16 pb-12 md:pt-10">
      <button onClick={onHome} className={`${btnSoft} min-h-9 px-3 py-1 text-sm`}>
        ← Home
      </button>
      <h1 className="mt-5 font-serif text-4xl">Need ideas?</h1>
      <p className="mt-2 text-lg text-muted">{note ?? "Pick a recipe to see what you'll need."}</p>
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {recipes.map((r) => (
          <button key={r.id} onClick={() => onOpen(r.id)} className={`${card} overflow-hidden text-left hover:border-terracotta-soft`}>
            <RecipeArt id={r.id} />
            <div className="p-4">
              <div className="font-serif text-xl">{r.title}</div>
              <div className="text-muted">
                {r.minutes} min · {r.steps.length} steps · {r.servings}
              </div>
            </div>
          </button>
        ))}
      </div>
      {history.length > 0 && (
        <>
          <h2 className="mt-10 font-serif text-2xl">Your past sessions</h2>
          <ul className="mt-2 space-y-2">
            {history.slice(0, 5).map((h, i) => (
              <li key={i} className={`${card} flex flex-wrap justify-between gap-2 px-4 py-2`}>
                <span>
                  <b>{h.recipe}</b> · {h.title}
                </span>
                <span className="text-muted">{h.when}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

/* ---------- Recipe page ---------- */

export function RecipePage({ recipe, onStart, onBack }: { recipe: Recipe; onStart: () => void; onBack: () => void }) {
  const prep = recipe.steps.filter((s) => s.phase === "prep").length;
  const cook = recipe.steps.length - prep;
  return (
    <main className="mx-auto max-w-5xl px-6 pt-16 pb-12 md:pt-10">
      <button onClick={onBack} className={`${btnSoft} min-h-9 px-3 py-1 text-sm`}>
        ← Back
      </button>
      <div className="mt-5 grid items-center gap-5 md:grid-cols-2">
        <RecipeArt id={recipe.id} className="overflow-hidden rounded-2xl" />
        <div>
          <h1 className="font-serif text-4xl leading-tight sm:text-5xl">{recipe.title}</h1>
          <p className="mt-3 text-lg text-muted">
            About {recipe.minutes} minutes · {recipe.servings} · {prep} prep steps, then {cook} cooking steps
          </p>
        </div>
      </div>
      <div className="mt-5 grid gap-4 md:grid-cols-2">
        <section className={`${card} p-5`}>
          <h2 className="font-serif text-2xl">You&rsquo;ll need</h2>
          <ul className="mt-2 list-disc space-y-1 pl-6 text-lg">
            {recipe.ingredients.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        </section>
        <section className={`${card} p-5`}>
          <h2 className="font-serif text-2xl">Ready?</h2>
          <p className="mt-2 text-lg">
            Prop up your phone or laptop where the camera can see your hands. Then sign while you cook:
          </p>
          <ul className="mt-2 space-y-1 text-lg">
            <li>
              <b>Open palm</b>, held for a second: wakes SignChef
            </li>
            <li>
              Then <b>NEXT</b>, <b>BACK</b>, <b>TIMER 5 MINUTES</b>, <b>FINISHED</b>, or ask a question
            </li>
          </ul>
          <button onClick={onStart} className={`${btnPrimary} mt-5 px-6 text-lg`}>
            Start cooking
          </button>
        </section>
      </div>
    </main>
  );
}

/* ---------- Camera permission explainer ---------- */

export function Permission({
  error,
  busy,
  resuming,
  onAllow,
  onBack,
  children,
}: {
  children?: React.ReactNode;
  error: string | null;
  busy: boolean;
  resuming: boolean;
  onAllow: () => void;
  onBack: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-[720px] flex-col justify-center px-6 py-10">
      <h1 className="font-serif text-4xl leading-tight">{resuming ? "Turn the camera back on?" : "SignChef needs your camera"}</h1>
      <ul className="mt-5 space-y-3 text-lg">
        <li>📷 The camera stays on while you cook, and turns off when you leave the <b>Congratulations</b> page to rate your meal.</li>
        <li>✋ Your hands are watched on this device for the wake sign. That video doesn&rsquo;t leave your device.</li>
        <li>🔒 Video goes to Sign-Speak to read your signs only after you make the wake sign, until you finish that request.</li>
      </ul>
      {children}
      {error && <p className="mt-5 rounded-xl bg-[#f6e3dc] p-4 text-lg text-[#8f3b22]">{error}</p>}
      <div className="mt-6 flex flex-wrap gap-3">
        <button onClick={onAllow} disabled={busy} className={`${btnPrimary} px-6 text-lg`}>
          {busy ? "Starting…" : "Turn on camera"}
        </button>
        <button onClick={onBack} className={btnSoft}>
          Not now
        </button>
      </div>
    </main>
  );
}

/* ---------- Congratulations ---------- */

export function Finished({
  recipe,
  stepNumber,
  allDone,
  camera,
  cameraNote,
  listening,
  onBack,
  onNext,
}: {
  recipe: Recipe;
  stepNumber: number;
  allDone: boolean;
  /** The live camera preview, while it is still on. */
  camera: React.ReactNode | null;
  cameraNote: string;
  listening: boolean;
  onBack: () => void;
  onNext: () => void;
}) {
  return (
    <main className="mx-auto flex min-h-screen max-w-[768px] flex-col justify-center px-6 py-10">
      {camera ? (
        <div className="flex flex-wrap items-center gap-4">
          <div
            className={`relative w-56 overflow-hidden rounded-2xl border bg-[#1a1915] ${
              listening ? "border-terracotta ring-4 ring-terracotta-soft/30" : "border-line"
            }`}
          >
            {camera}
            <div className="absolute top-1.5 left-1.5 rounded-full bg-black/70 px-2 py-0.5 text-xs font-semibold text-white">
              <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-red-500" />
              Camera on
            </div>
          </div>
          <p className="max-w-xs text-lg font-semibold" aria-live="polite">
            {cameraNote}
          </p>
        </div>
      ) : (
        <div className="inline-flex self-start rounded-full border border-line bg-paper px-3.5 py-1 text-sm text-muted">Camera off</div>
      )}
      <RecipeArt id={recipe.id} className="mt-5 max-w-sm overflow-hidden rounded-2xl" />
      <div className="mt-5 text-sm font-medium tracking-wide text-gold">
        {allDone ? `All ${recipe.steps.length} steps done` : `Finished at step ${stepNumber} of ${recipe.steps.length}`}
      </div>
      <h1 className="mt-1 font-serif text-5xl leading-tight sm:text-6xl">Congratulations! You made it!</h1>
      <div className="mt-6 flex flex-wrap gap-3">
        <button onClick={onNext} className={`${btnPrimary} px-6 text-lg`}>
          Next: rate it →
        </button>
        <button onClick={onBack} className={btnSoft}>
          ← Back, I&rsquo;m not done
        </button>
      </div>
      <p className="mt-3 text-muted">
        {camera ? "The camera turns off when you go on to rating." : "Back turns the camera on again."}
      </p>
    </main>
  );
}

/* ---------- Feedback ---------- */

function Stars({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <fieldset className="mt-5">
      <legend className="text-lg font-semibold">{label}</legend>
      <div className="mt-1 flex gap-1">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} star${n > 1 ? "s" : ""}`}
            aria-pressed={n === value}
            onClick={() => onChange(n)}
            className={`min-h-14 px-1 text-5xl leading-none ${n <= value ? "text-terracotta" : "text-line"}`}
          >
            ★
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export function Feedback({
  recipe,
  onDone,
}: {
  recipe: Recipe;
  onDone: (r: { experience: number; recipe: number; comment: string } | null) => void;
}) {
  const [experience, setExperience] = useState(0);
  const [recipeStars, setRecipeStars] = useState(0);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!experience) return setError("Pick 1 to 5 stars for how cooking with SignChef went.");
    setSaving(true);
    setError(null);
    const rating = { experience, recipe: recipeStars, comment: comment.trim() };
    const res = await fetch("/api/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        experience_rating: experience,
        recipe_rating: recipeStars || null,
        recipe_id: recipe.id,
        comment: rating.comment || null,
      }),
    }).catch(() => null);
    setSaving(false);
    if (!res?.ok) {
      setError("Couldn't save your feedback right now. You can skip.");
      return;
    }
    onDone(rating);
  };

  return (
    <main className="mx-auto max-w-[720px] px-6 pt-16 pb-12 md:pt-12">
      <h1 className="font-serif text-4xl leading-tight">How did it go?</h1>
      <form onSubmit={submit}>
        <Stars label="How did you like cooking with SignChef?" value={experience} onChange={setExperience} />
        <Stars label={`How did you like the ${recipe.title.toLowerCase()} recipe?`} value={recipeStars} onChange={setRecipeStars} />
        <label htmlFor="fb-comment" className="mt-5 block text-lg font-semibold">
          Anything to tell us? (optional)
        </label>
        <textarea
          id="fb-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          rows={3}
          maxLength={2000}
          className="mt-1 w-full rounded-2xl border border-line bg-paper p-3 text-base shadow-soft outline-none focus:border-terracotta-soft"
        />
        {error && <p className="mt-3 text-[#8f3b22]">{error}</p>}
        <div className="mt-5 flex flex-wrap gap-3">
          <button disabled={saving} className={`${btnPrimary} px-6 text-lg`}>
            {saving ? "Saving…" : "See my results"}
          </button>
          <button type="button" onClick={() => onDone(null)} className={btnSoft}>
            Skip
          </button>
        </div>
      </form>
    </main>
  );
}

/* ---------- Results ---------- */

export function resultTitle(recipe: Recipe, allDone: boolean, timers: number, questions: number): string {
  const word = recipe.title.split(" ").pop()!.replace(/s$/, "");
  if (allDone && (timers || questions)) return `${word[0].toUpperCase()}${word.slice(1)} Pro`;
  if (allDone) return "Recipe Finisher";
  return "Kitchen Explorer";
}

export function Results({
  recipe,
  title,
  stats,
  rating,
  onHome,
  onAgain,
}: {
  recipe: Recipe;
  title: string;
  stats: [string, string | number][];
  rating: { experience: number; recipe: number; comment: string } | null;
  onHome: () => void;
  onAgain: () => void;
}) {
  return (
    <main className="mx-auto max-w-[768px] px-6 pt-16 pb-12 md:pt-12">
      <section className="rounded-3xl border border-line bg-sand p-6 shadow-soft">
        <RecipeArt id={recipe.id} className="max-w-xs overflow-hidden rounded-2xl" />
        <div className="mt-4 font-semibold">{recipe.title}</div>
        <h1 className="font-serif text-4xl leading-tight sm:text-5xl">{title}</h1>
        <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {stats.map(([label, value]) => (
            <div key={label} className="rounded-xl border border-line bg-paper p-3">
              {label}
              <b className="block font-serif text-3xl font-normal">{value}</b>
            </div>
          ))}
        </div>
      </section>
      {rating && (
        <p className={`${card} mt-4 p-4 text-lg`}>
          Thanks! You gave SignChef <b className="text-terracotta">{"★".repeat(rating.experience)}</b>
          {rating.recipe ? (
            <>
              {" "}
              and the recipe <b className="text-terracotta">{"★".repeat(rating.recipe)}</b>
            </>
          ) : null}
          .
        </p>
      )}
      <div className="mt-5 flex flex-wrap gap-3">
        <button onClick={onHome} className={`${btnPrimary} px-6 text-lg`}>
          Cook something else
        </button>
        <button onClick={onAgain} className={btnSoft}>
          Cook this again
        </button>
      </div>
    </main>
  );
}
