// What one card of the cue deck shows (R51-5), as signals of its own: the deck works the values out
// for every cue at once and sets only the ones that changed, so an Update at cue 60 of a 120-cue play
// touches the cards whose picture, colour or chips changed, a GO the two cards it moves between.
// (one derived array per value made every card check every value after each edit: 120 cards, about
// 3000 reactions, 0.2 s of a frozen page)
export type CardMark = { text: string; lights: string[] } | null | undefined;
export class CardInfo {
  num = $state('');
  cur = $state(false);
  sel = $state(false);
  next = $state(false);
  n = $state(0);
  risk = $state('');
  thumb = $state('');
  colour = $state('');
  mark = $state.raw<CardMark>(undefined);
  setMark(m: CardMark) {
    const a = this.mark;
    if (a === m || (a && m && a.text === m.text && a.lights.join() === m.lights.join())) return;
    this.mark = m;
  }
}
