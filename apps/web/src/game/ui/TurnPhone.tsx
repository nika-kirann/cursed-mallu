import { useState } from "react";
import { canTurnItself, goSideways } from "../sideways";

/** Shown over the game while a phone is held upright. */
export function TurnPhone({ onLeave }: { onLeave: () => void }) {
  const [self, setSelf] = useState(canTurnItself);
  return (
    <div role="dialog" aria-modal="true" aria-label="Turn your phone sideways" data-testid="turn" className="absolute inset-0 z-40 flex flex-col items-center justify-center overflow-y-auto bg-night/92 px-7 py-8 text-center">
      <div aria-hidden="true" className="turning-phone mb-9 h-32 w-18 rounded-xl border-4 border-lamp p-1.5">
        <div className="size-full rounded-sm bg-lamp/25" />
      </div>
      <p lang="ml" className="text-xl font-semibold text-lamp">
        ഫോൺ തിരിച്ചുപിടിക്കൂ
      </p>
      <h2 className="title mt-1 text-5xl">Turn your phone sideways</h2>
      <p className="mt-4 max-w-sm text-lg text-dust">
        {self
          ? "The village is played sideways, on the whole screen."
          : "The village is played sideways. If the picture doesn't turn with your phone, switch off the rotation lock in your phone's quick settings."}
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        {self && (
          <button type="button" className="btn btn-main" onClick={() => void goSideways().then(setSelf)}>
            Turn it for me
          </button>
        )}
        <button type="button" className="btn btn-line" onClick={onLeave}>
          Leave the village
        </button>
      </div>
    </div>
  );
}
