// What an edit did (Record, Update, Save of a look changed off stage, Update preset ...), in one object
// every path returns, so one helper (ui/recorded.ts sayEdit) says it the same way each time and no path
// can forget the part that matters: how far it tracks on (with Cue only), whether the stage changed,
// haze that stops at the next GO. (R30-8: the off-stage save said "The stage didn't change" while the
// stage changed, because it built its own message.)
export interface EditResult {
  ok: boolean;
  said: string;                 // what happened, or why nothing did (ok false)
  list?: string;                // the cue it went into
  cue?: string;
  tracks?: string;              // "It tracks on into cues 2 to 3" (the message offers Cue only)
  move?: boolean;               // ...after a move: "Keep their looks" instead
  haze?: boolean;               // haze put into a cue of a play: it stops at the next GO (offers to keep it)
  stage?: string;               // what the stage did, when that's worth a sentence of its own
  action?: { label: string; run: () => unknown };   // the one thing to do next, when there is one
  undo?: boolean;               // the message offers Undo (when it offers nothing else)
}
