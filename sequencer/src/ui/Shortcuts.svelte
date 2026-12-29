<script lang="ts">
  // Every key in one sheet. Opened with ? (or from the menu).
  import Modal from './Modal.svelte';
  let { onclose }: { onclose: () => void } = $props();
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  const C = mac ? '⌘' : 'Ctrl';
  const GROUPS: [string, [string, string][]][] = [
    ['Everywhere', [[`${C}+K`, 'Find anything: a light, a cue, an effect, a command'], [`${C}+Z`, 'Undo'], [`${C}+Shift+Z`, 'Redo'], [`${C}+Y`, 'Redo'], ['?', 'This sheet'], ['Alt+N', "A designer's note at the cue on stage (Notes has them all)"], ['Alt+M', "The last message's button (Cue only, Undo…), brought back for a minute after it went; Esc goes back where you were"], ['F6 / Shift+F6', 'On to the next part of the page and back (top bar, lists, stage, programmer, cues, cue settings; on Live the GO strip and the buttons; the message box while it has a button)'], ['Arrows in a row of buttons', 'Move along it (group chips, swatches, copy / cut / paste, the cue list tabs): the row is one Tab stop'], ['Esc', 'Close a dialog or menu, cancel a rename, clear a selection (lists, the stage)'], [`${C}+S`, 'Save now (it saves by itself anyway)'], [`${C}+Shift+S`, 'Save the show as a file']]],
    ['Lists (fixtures, effects, cues)', [['Click, Shift+click, Ctrl+click', 'Select one, a range, add or remove one'], ['↑ ↓ (← → for cues)', 'Move the selection'], ['Shift+arrows', 'Extend the selection'], ['Alt+arrows', 'Move the selected items'], [`${C}+C / X / V`, 'Copy, cut, paste (also between shows)'], [`${C}+D`, 'Duplicate'], ['Delete (Backspace on a Mac)', 'Delete'], [`${C}+A`, 'Select all'], ['Enter', 'Open (fixtures, effects) or go to (cues)'], ['F2', 'Rename (cues, groups)'], ['P', 'Start or stop the selected effects'], ['Right-click, long press, Menu key or Shift+F10', 'Everything else']]],
    ['Stage', [['Drag on the floor', 'Select with a box (Shift adds)'], ['Drag a light', 'Move it (and the other selected ones); it snaps to the rows and columns of the others, Alt drags freely'], ['Arrows (stage focused)', 'Move the selected lights (Shift: bigger steps)'], [`${C}+A / Esc / Delete (stage focused)`, 'Select every light, none, remove the selected'], ['Mouse wheel / pinch', 'Zoom'], ['Middle button / two fingers', 'Pan']]],
    ['Playing', [['Backspace (Live)', 'A wrong press: the stage as it was before it; again, back to the one after (the last two in turn, never back to the dark the night started with)'], ['Shift+Backspace (Live)', 'Further back, a step at a time'], ['Space', 'GO on the current cue list (Live: the list picked for GO, else the play, else the first list). On Live always GO, wherever the focus is; elsewhere, on a button you got to with Tab, presses it'], ['Enter (Live)', 'Press the focused button or tile (Space stays GO there); held on a tile, holds it'], ['Enter on a cue', 'Go straight to it'], ['Enter held on a row (a play on Live)', 'Jump to that cue, like holding it with a finger; a short Enter or a tap does nothing'], ['N on a row (a play on Live)', 'GO plays that cue next; the stage stays as it is (N again: back to the one after)'], ['Keys on live buttons', 'Press them; hold for flash and fog (one on another page plays from there when this page has none)'], ['PageUp / PageDown (Live)', 'The page before or after'], ['B (Live)', 'Blackout on / off; held (longer than a moment), dark only while held'], ['1 to 0, Shift+1 to Shift+0 (Live)', 'The looks on the page, the 1st to the 10th, then the 11th to the 20th (the tile shows ⇧1 for Shift+1)'], ['` held with 1 to 0, with Shift too (Live)', 'The 21st to the 30th look, then the 31st to the 40th (` is the key left of 1; the tile shows `1 and `⇧1)'], ['P (Live)', 'Autopilot on / off (the looks change by themselves)'], ['M (Live)', 'Follow the music (♪) on / off'], ['K (Live)', "Keep what's on stage now as a new look, at the end of the list (Undo takes it back)"], ['J (Live)', 'Strobe in the lights\' own colours, while held'], ['Q to O, A to L (Live, By hand)', "The first row's colours (Q W E R T Y U I O) and positions (A S D F G L); a page without them reaches them on By hand"], ['W (Live)', 'Say what\'s on stage, in words (by group, level and colour)'], ['H (Live)', 'Hold: the running fades stand still where they are; H again and they go on (GO goes to the next cue from there)'], ['Hold the padlock', 'Unlock a page locked for the show (or hold Enter or Space on it)'], ['Alt+arrows (Live Edit)', 'Move the focused control']]],
    ['Tempo (Live)', [['N', 'Tap the tempo: a few taps on the beat set it (Ctrl+K "tempo" types it in)']]],
    ['Set list (Live)', [[',', 'Play or pause the song that is up'], ['.', 'Next song: up and ready, its first look on'], ['-', 'Next part of the song, on the next bar line'], ['=', 'Hold the part the song is in (a vamp), again to go on']]],
    ['Timeline', [['Space', 'Play or pause the song'], ['Home / End', 'The start or the end of the song'], ['L', 'Loop the part the playhead is in (again: stop looping)'], ['← →', 'A bar back or on'], ['← → on a cue on the tracks', 'Moves it a beat (Shift: a bar)'], ['P', 'A new part of the song at the bar line nearest the playhead'], ['R', 'Record presses: looks, flashes, Blackout, faders and the tempo pressed while the song plays go onto it (again: off). One Ctrl+Z takes the take back, Delete one press'], ['Delete', 'Remove what is selected on the tracks'], [`${C}+wheel`, 'Zoom']]],
    ['Programmer', [['1 … 9, 0, F', 'Intensity of the selected lights: 10 … 90 %, off, full (also with a fader in focus; not while typing in a field)'], ['R', 'Record a cue (also with a fader in focus)'], ['C', 'Clear the programmer (its toast has Undo)'], ['U', 'Update with what you changed: where the Update button goes (the picked card, the cue on stage, or the look you edit off stage)'], ['H', 'Highlight the selected lights'], ['Arrows on the position pad', 'Nudge the heads (Shift: bigger steps)'], ['Arrows on the colour wheel', 'Change the colour']]],
    ['Cells (pixel lights)', [['Alt+click a pixel on the plan', 'Pick that cell (Alt again takes it out)'], ['Arrows, Space (the cell picture)', 'Move the blue ring, pick the cell under it'], ['Alt+drag a box (the cell picture)', 'Take the cells in it out']]],
    ['Console', [['Typing anywhere on it', 'Goes to the command line: 1 thru 4 @ 50, group 2 @ full, 1.3, goto cue 5, goto scene 4, record cue 5, next, cue 5 follow 2, next 14, hold'], ['↑ in the command line', 'The last command again'], ['@ 5 / @ 05 / @ 5%', '50 % (one digit is tens) / 5 % / 5 %'], ['1 - 4', 'Light 1 without 4 (a run is 1 thru 4, or 1>4)'], ['Space', 'GO on the list Live plays'], ['Arrows, Page Up/Down, Home, End (a fader)', 'Move it; Home is 0, End is full'], ['Arrows, Enter (an encoder)', 'Turn it (Shift: fine), type a value']]],
    ['Tools', [['← → / Home End (Check the patch)', 'The previous or next light / the first or last'], ['Arrows, Enter (DMX output)', 'Move between channels, select the fixture'], ['↑ ↓ Enter (fixture library)', 'Pick a result, load it, use it'], ['Arrows, Delete (Lights in this cue)', 'Pick a light of the cue, take it out of the cue']]],
  ];
</script>

<Modal title="Keyboard and mouse" {onclose} wide>
  <div class="cols">
    {#each GROUPS as [title, rows] (title)}
      <section>
        <h2>{title}</h2>
        <dl>{#each rows as [k, v] (k)}<dt><span class="kbd">{k}</span></dt><dd>{v}</dd>{/each}</dl>
      </section>
    {/each}
  </div>
</Modal>

<style>
  .cols { columns: 2 320px; column-gap: 1.6rem; }
  section { break-inside: avoid; margin-bottom: 1rem; }
  h2 { margin-bottom: .4rem; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: .35rem .8rem; margin: 0; align-items: baseline; }
  dt { white-space: nowrap; } dd { margin: 0; color: var(--muted); font-size: .9rem; }
  /* a narrow window (a phone, 400 % zoom): one column, each key over what it does */
  @media (max-width: 420px) { .cols { columns: 1; } dl { grid-template-columns: minmax(0, 1fr); } dt { white-space: normal; } }
</style>
