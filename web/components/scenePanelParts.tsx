export const panel = "pointer-events-auto max-h-full overflow-y-auto rounded-lg bg-[rgba(20,30,44,.88)] shadow-[0_6px_18px_rgba(0,0,0,.35)] [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,.35)_transparent]";
export const button = "min-h-12 cursor-pointer rounded-lg px-3 leading-tight disabled:cursor-default disabled:opacity-50";
export const secondary = button + " bg-white/15 enabled:hover:bg-white/25";
export const primary = button + " bg-[#226e4e] font-bold enabled:hover:brightness-115";
export const title = "font-display text-2xl leading-tight font-semibold sm:text-4xl";
export const caption = "text-sm tracking-wider text-slate-200 uppercase";

export const back = <><span aria-hidden>‹ </span>Back</>;

export function seed() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

export function Progress({ step }: { step: number }) {
  return (
    <p className={caption + " mb-3 flex items-center gap-1.5"}>
      <span className="mr-1.5">Step {step} of 3</span>
      {[1, 2, 3].map(n => <span key={n} className={"h-2 w-8 rounded-full " + (step >= n ? "bg-white" : "bg-white/30")} />)}
    </p>
  );
}
