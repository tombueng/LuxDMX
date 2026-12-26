// (its own module: the app's "light this song" needs it at the start, the demos don't need to come with it, R37-7)
// What a part of a song is, for its lights: from its name (Intro, Verse, Pre-chorus, Chorus, Solo,
// Break, Bridge, Instrumental, Outro, Drop, Build), else from how hard it hits.
export type PartKind = 'intro' | 'verse' | 'build' | 'chorus' | 'solo' | 'break' | 'inst' | 'outro';
export function partKind(name: string, energy = 0.7): PartKind {
  const n = name.toLowerCase();
  if (n.startsWith('intro')) return 'intro';
  if (n.startsWith('outro')) return 'outro';
  if (/pre-?chorus|build/.test(n)) return 'build';
  if (/chorus|drop|hook/.test(n)) return 'chorus';
  if (n.startsWith('solo')) return 'solo';
  if (/break|bridge/.test(n)) return 'break';
  if (n.startsWith('verse')) return 'verse';
  if (n.startsWith('instrumental')) return 'inst';
  return energy >= 0.9 ? 'chorus' : energy < 0.5 ? 'break' : 'verse';
}
