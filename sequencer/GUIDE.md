# LuxDMX Sequencer: the guide

A lighting console that runs in the browser and plays on your LuxDMX. Patch your lights, set them,
record cues, throw effects on them, and play the show from big buttons. No install, no account,
nothing leaves your computer except the DMX going to your box.

It's made for people running a small show: a band, a DJ night, a school play, a church, a bar.
Pro fixtures work too (GDTF, the Open Fixture Library, QLC+ fixture files, 16-bit, colour and gobo
wheels), you just don't have to learn a pro console to use them.

## Getting started

**Browsers:** Chrome or Edge 111, Safari 16.2 (iPadOS / iOS 16.2), Firefox 113, or newer. An older
one says *This browser is too old for the LuxDMX Sequencer* with the versions it needs (on an iPad:
Settings, General, Software Update; an iPad Air 2 or mini 4 stays on iPadOS 15 and can't run it)
instead of a blank page. A computer with Chrome or Edge has everything (Web MIDI, the box page as a
small window); on an iPad, see *Connect your LuxDMX* for the box page as a second tab, and keep in
mind no browser there has MIDI.

**When the app opens** (a visit, not a reload) it opens your show. Until you have one it plays the
big demo show on the 3D stage, and the first time a short intro runs over it like subtitles, under 20 seconds: that it's a demo show
rendered live from the DMX it sends, so a show can be built and polished without the rig, and
where your own lights, your box and the show-night buttons are. It never covers anything and goes
by itself (× ends it sooner). **Start my own show** in it opens an empty stage with **These are my lights**
(**Add** in a demo you haven't changed asks first, then opens the same). Once the intro has gone, a **Start my own
show** chip stays in the top bar while the demo is open and unchanged. **Add** in a show with no lights yet opens These are
my lights too, not the library; the library is one click from there (**One by one from the library instead**). Beside it, and in **Shows**, **When the app
opens** picks **my show** (the default: yours, the demo until there is one), **always the demo**, **an
empty show**, or **what was open last**. A reload always opens what was open, a show
locked for the night or kept on stage never gets another one, and a demo you didn't change is
replaced by the next visit's rather than piling up (one you changed stays in your shows).
The demo starts at once, without waiting for its song (7 MB): it opens with the half minute before
the song (the house lights, the crowd waiting) and the song comes in where the show is as soon as
it's down (the Timeline says *♪ "Ready To Go" coming down…* meanwhile). Once it's in this browser
the demo starts with it straight away. Offline, with data saver on or on a 2G line it plays on the
demo beat instead (made here, nothing to download). Whatever you do while the song comes (your own
show, an edit, a box connected, going on stage) is never touched by it: it only goes on the demo as
it came, and the demo never replaces a show. **Play the demo with its intro** in Shows shows it
again (on stage it asks first, as opening any other show does). With **less motion** asked for on the
device (the system's *reduce motion* setting) nothing plays by itself: the first visit opens the
welcome instead, which says the demos have strobes, blinders and music and start when you press
**Play the show**; and a strobe on the 2D plan is a steady glow with a dashed ring, not a flash.

**New to lighting? First steps** (How it works, *New to this?*; the ⋯ menu, *First steps*; Ctrl+K
"glossary", "wiring", "find my box", "nothing lights up", "wrong channels", "moving head spins"). Five pages:
- **Find the box**: where its address is shown (the box's display, the router's list of devices
  under *dmx-gateway*), that a brand new box first opens its own Wi-Fi, **LuxDMX-setup** (no
  password: join it, pick your network, and the box is `dmx-gateway.local` from then on), and that
  a box set up as its own Wi-Fi is `192.168.4.1` on the Wi-Fi named after it. **Try
  dmx-gateway.local** and **Try dmx-gateway** (Windows often can't find `.local` names) each try that
  one name, from your click; with LuxDMX Link running, the Art-Net nodes it already sees are listed
  with **Use this one**. Nothing searches your network. Then a checklist for when it's not found
  (same network, no VPN, 2.4 GHz Wi-Fi, pop-ups allowed, firmware v1.0.293 or newer, BOOT held at
  power-up brings the setup Wi-Fi back). The box's Add (**Can't find your box?**), the box step of the
  channel wizard and the *no box connected* bar lead here too.
- **Box to light**: a small drawing of the chain and the steps: power, one DMX cable (XLR) from the
  box's DMX out to the first light's in and on from light to light (up to 32, no Y-splits), a
  terminator (120 ohm) in the last light's out, each light's address and mode as the patch says,
  then connect and Go on stage; **Check them one by one** from there. Below it, *Someone's DMX desk
  on the same line*: one controller per DMX line (a desk and the box on one chain flicker, the
  lights jump between the two, and the box can't hear the desk, so the app can't see it). To try a
  light on the desk, take the box's cable out (or Hand over) and plug the desk in; both at once
  needs a DMX merger or a splitter/merger, not a Y-cable; for a desk with 16-channel fixture buttons
  patch the lights at 1, 17, 33... (*Patch the N selected…*, *Gap between them* 16 minus the light's
  channels) so desk button N is light N. Ctrl+K finds it ("desk", "two controllers", "flicker").
- **Nothing lights up**: what the app can see for itself, each with a tick or a cross and a button
  that fixes it (lights in the patch, the box connected, on stage or blind or handed over, the
  master and Blackout, whether a box plays the universes the lights are on), then what only the
  room can tell (address and mode, the light's own DMX mode and not Auto or Sound, the cable out to
  in, the terminator, the box's output). The connection bar (*Nothing lights up?* next to Reconnect)
  and Check the patch (after *Nothing*) link to it.
- **Does the wrong thing**: the light reacts, but not as it should (it moves when you touch the
  colour, spins, flashes, shows a pattern). The three usual reasons: another mode on the light than
  in the show, a channel list that doesn't match this light (from a library or a manual for another
  version), or a manual's table one channel off. **Check the patch, part by part** from there, and
  **The channels of …** for the light picked on the stage (its Channels tab: a slider per channel
  that sends to the real light). Ctrl+K finds it by the symptom ("wrong channels", "light does the
  wrong thing", "moving head spins", "manual is wrong"); with one light picked, Ctrl+K also has
  **Find out the channels of …**. Nothing lights up and Check the patch link to it.
- **Words**: DMX, address, universe, channel, mode, fixture, PAR, cue, preset, group, effect, fade,
  GO, blind, on stage, patch, Record, Release, terminator and more, one or two lines each, with a
  search. The same words have a dotted line where they're labels (the Address, Universe, Mode and
  Channels of a light, These are my lights' table and From address): their meaning shows on hover.

**The quick way: These are my lights** (the empty stage's **Tell it what I have**, the welcome, or
Ctrl+K). Say how many dimmer channels (lamps on a dimmer pack: they come first, at 1 to 12 for twelve), LED PARs, moving heads, LED bars, strobes and fog machines you have (up to 512 of each, 16 fog machines; past one universe they go on to the next), how many
channels each has (the PARs' list has the usual cheap layouts by count, dimmer first and colour first:
*RGB + Dimmer*, *RGBW + Dimmer*, *RGBW + Dimmer + Strobe*, *RGBWA-UV*, the 7 channel *RGB + Dimmer + Strobe + Mode + Speed*
and *RGBW + Dimmer + Strobe + Mode*; the manual's table says something else, like "CH1 Red, CH2 Green, CH3 Blue, CH4 UV,
CH5 Dimmer"? **My manual's list is different** opens one row per channel, CH1, CH2..., each picked from a short list in plain
words (Dimmer, Red, ... Strobe, Mode, Speed of the programs, Something else), − and + for how many, big enough for a finger;
**Use this list** gives all of that row's PARs these channels (a list that's one of the built-in ones just picks that one,
two channels the same is said, and **change the list** opens it again);
or **Find my model** in the libraries; **Not sure** if you can't tell: once the show
is made, **Find out the channels** has the first one show its channels one by one at its address,
and what you find goes to all of that kind; it starts from a usual layout and **No more channels**
ends it where the light stops doing anything new. No box connected yet? Its address and **Add
LuxDMX** are right there in the wizard, or **Type them in from the manual instead** goes to the
channel table), where they are, and how big the stage is.
**Make my show** puts them in their places (more than fit on one row of a truss go in rows, one
truss behind the other from the back and the front, up to four; still too many and the stage
grows, wider and deeper, which the dialog says before you make it, and the picture shows the rows), gives them addresses one after another (or from the
**From address** you type; lights that would share a channel or not fit are said), and makes a group and two
effects per kind and ten looks. Strobes stay out of the looks, they get a button of their own on
Live. **What is it for**: *Looks for a band* (or a party: washes, splits, a party look), *Looks for a
DJ* or *A play*. For a DJ the ten looks are calm, medium and big ones (each says which, for Auto GO
by the energy), the heads move in every one of them, there are chases and colour runs, the fades go
in beats (a calm look fades in over 8, a big one hits in 1 or none), the strobe limit starts at
3 flashes a second, and the 3D stage has a DJ at a booth in the middle instead of the band. *A play* also makes an
empty list "The play" that runs as a play and is what GO plays on Live (Record puts each cue in with
the next number), leaves the rock band and the crowd off the 3D stage and Blinder and Drop off the
Live page; the ten looks are there to start your cues from. At the end it lists the address to set on each light (**Print** has the little switches too),
**Check them one by one** lights each in turn so you see whether it's the right one, and it goes on to
**Try the looks** on Live or **Set up the heads**. With no box yet, **Connect your box** is there too.
What was open stays under Shows, and everything can be changed
later. It remembers your answers. Made again it's a new show (the cues stay in the old one, under
Shows; opened on a show with cues it says so): for one PAR more in a show you've programmed, use
**Add it to this show** there (Add fixtures) instead.
It opens the stage in 3D, or in 2D on a computer that draws 3D in software (an old laptop with no
graphics driver, a VM: it drew one frame a second and GO came late) or on a graphics chip known to
be slow at it (a Raspberry Pi's, a cheap tablet's Mali or older Adreno, Intel HD Graphics up to
4000, and the usual school Chromebooks' UHD Graphics 600/605, UHD Graphics (JSL), Mali-G72/G76 and
PowerVR GX6250); the 3D button is above the stage. The demo does the same (R52-1). It's only where a new show
starts: the 3D stage measures its own first frames, and a computer where they came under 10 a
second starts the next show in 2D, one where they were quick in 3D. Once you switch 3D on yourself
(the 3D button), the demo opens in 3D for you in this browser, whatever the computer; 2D takes that
back.

1. **Connect your LuxDMX.** Top right, `+`, type the box's address (what you'd type to open its
   web page: the number on its display, or `dmx-gateway.local` out of the box; **Can't find your box?**
   right there opens *Find the box*, see below), **Add LuxDMX** (it connects at once: **Connect** on its pill does it again later) and **Allow** on the box page. The box page has to stay open: it's the
   box's own page, and it's what carries the DMX (a browser page can't send Art-Net itself). On a
   computer it's a small window; once the box is connected the boxes' list closes by itself, so
   **Go on stage** and Blind are free for the next tap.
   **On a tablet or phone** (an iPad, an Android tablet) the box page opens as a **second tab**: tap
   Allow there, then come back to the app's tab (the add form says so before you add). A tablet
   only keeps a page running while it's on screen, so with the box page in a tab behind the app the
   lights stop or hold within a few seconds. For the show put the two **side by side**: on an iPad,
   the three dots at the top of the screen, Split View (or drag the box page's tab to the edge of
   the screen); on Android the box page is a tab in the same Chrome window, so give it a window of its
   own first (in that tab, Chrome's ⋮ menu, Move to other window; or drag the tab to the edge of the
   screen on Android 12L and newer), then Recent apps, the Chrome icon on its card, Split screen,
   and the other Chrome window in the other half. When the box
   page has gone to sleep the red bar says so (*the box page is asleep*), with **Open the box page**
   and **How?** for the steps; it doesn't say "trying again by itself" there, because it can't.
   When the app's own tab was off screen while it sent to the stage, coming back says how long, and
   that the lights may have held their last look meanwhile. Nothing in a web page can keep a hidden
   tab running for good (silent audio and Web Locks tricks are unreliable, and the app doesn't use
   them). While you're on the box page to tap Allow, the app's tab is in the background, and Chrome
   on a tablet short of memory may throw it out (discard it) meanwhile. Nothing is lost: as the
   app's tab goes out of sight it keeps what a reload needs (your last edits, what's playing), and
   when you come back Chrome loads it again like a reload: the show, the playing lists and the song
   come back as they were, and the box page is taken back by itself (if it doesn't answer, the red
   bar's **Open the box page** brings it back; the box remembers the Allow). LuxDMX Link is for computers: a tablet can't run it. For a show without that worry, run
   the sequencer on a computer and use the tablet as its remote (the box's phone page).
   The pill next to the box says how it's going; "no answer" means the address is wrong or the
   box's firmware is too old for the sequencer (it needs v1.0.293 or newer: update it from its
   web page). When it doesn't connect, a card under the top bar says what went wrong and what to do
   next, in words (not only in the pill's tooltip, which a touch screen never shows): **No answer**
   (the same Wi-Fi as the box? the address, with *Open its page* to try it; a box page with an
   error in it can be closed; the box's firmware), **the browser stopped the box page from opening**
   (where the pop-up switch is: in Chrome on a computer the icon at the right end of the address bar;
   on an iPad or iPhone Settings, Apps, Safari, Block Pop-ups, for every browser there; on Android
   the "Pop-up blocked" bar at the bottom, Always show; then **Try again**), or **Deny** pressed in it
   (**Try again** and choose Allow). **Try again**, **Can't find your box?** and × (put away until
   that box has trouble again) are big enough for a finger. An address with leading zeros, as some
   routers list it (`192.168.010.020`), is read as the decimal it means (`192.168.10.20`): the
   browser would have opened another box. One like that kept in a show from before says *address
   can't be opened* on its pill: remove it and add it again.
   **Any other Art-Net or sACN node** (or a LuxDMX without the popup): pick "Art-Net / sACN from
   this computer" under `+`. That needs **LuxDMX Link**, a small helper on this computer (a browser
   can't send Art-Net itself). If it isn't running, **Get Link** on the pill offers the download
   for your system (Windows, macOS, Linux). Open it once: it installs itself just for you (no admin
   rights), starts when you log in, and the app finds it by itself. It's not signed yet, so the
   first time Windows says "unknown app" (More info, Run anyway) and macOS wants a right-click,
   Open (macOS 15 and newer: System Settings, Privacy & Security, Open Anyway); on Linux, make it
   executable first. Then it finds the nodes on the network (ArtPoll) and sends Art-Net, sACN or
   both (the pill's menu). A node that only takes sACN next to ones on Art-Net: **per universe…**
   in that menu gives each universe of the show its own (or *like the rest*); the pill then says
   *2 on their own*. A pyro node's universe always goes as one protocol, like the rest. Its own page, http://127.0.0.1:47920, shows what it's doing and has a
   Remove button. On Windows, the first run also brings up **Windows Firewall**: tick **Private
   networks** and Allow, and check your network is set to Private (Settings, Network & internet,
   the Wi-Fi or Ethernet, Network profile), not Public: on a Public network the nodes' answers are
   blocked and Link finds none. **0 nodes found** is said on the pill, not only in its tooltip (on a
   computer "0 nodes: why?" with what to check, in the folded list the note itself): Link then sends
   to everyone on the network, which may well work, and when no light reacts it's nearly always the
   firewall or another network. The app from the internet (GitHub Pages) in Chrome: the browser asks once
   whether the site may use **apps on this device** (Chrome 145 on; older Chrome said "devices on
   your local network"). Choose Allow, or Link can't be
   found; the pill then says "blocked by the browser" and the site settings (the icon left of
   the address) let you allow it later. See `link/README.md`.
2. **Add your lights** (Fixtures, Add). The dialog opens in its search box (on a tablet or phone a
   tap on it brings the keyboard up, see below): type a maker, a model
   or what it is ("cameo flat", "robin spot", "moving head", "gobo") and the tiles follow as you
   type (ADJ finds American DJ, and with nothing found a word a letter off counts, "Stairvile"; an
   uplight is a battery PAR or a wash, a bar a batten or a strip, so "shehds battery uplight" finds
   the Shehds PAR Light Battery; colour letters count in any order, "rgbwa+uv" finds an RGBAW+UV
   one; and when nothing has every word, it shows the ones with most of them and says which word it
   left out: "Nothing has all 3 words. These have 2 of them, without "battery"". A light sold under
   another name is found by the name on its box too: "Lixada Mini Moving Head RGBW" is a tile that
   says *same light as Stage Right Stage Wash 7x10W LED Moving Head* and picks that one, and an
   Open Fixture Library file that only points to another light, opened with *Open a file*, picks
   the light it points to, offline from this browser when it was kept), the built-in types first (nothing to download), then the 2400+ of the Open Fixture
   Library and QLC+ (the big button says **Pick one of them first** until you pick one of the lights
   found, so it never adds what was picked before the search). Every tile plays its light on the 3D stage's own models: a spot sweeps, runs
   its gobos turning and puts its prism in, a wash breathes its zoom through the colours, a PAR runs
   the colours, a bar chases along its pixels (**What the 3D stage draws** shows them all, big,
   machines included: the ⋯ menu at the top, the 3D stage's ⋯, or Ctrl+K "gallery"). A library tile plays a built-in one of its kind
   ("like this") until it's picked; then it has come down and plays the real thing, in the mode that
   can do the most. A few lights are drawn as what they really are, from their manuals: the
   Stairville LED Matrix Blinder 5x5 (a 45 cm plate, 25 warm white lenses, 55° each) and the Showtec
   Phantom Matrix FX (a moving head with a 5 x 5 RGBW face, each cell its own 45° beam); more to
   come, the rest keep their kind's look. The one picked
   is big on the right with its modes and channels (to hold next to the manual's DMX table), how
   many, where, and Add. Most cheap PARs are one of the generic types: the channel table in the
   manual ("CH1 dimmer, CH2 red...") says which. Anything
   else: open a GDTF / QLC+ / OFL file, or make your own type, even by trying
   the channels on the real fixture with the channel wizard (closed early, Escape by habit say, it
   keeps the channels found so far; **Keep these 4, done** stops on purpose; right after a dimmer,
   pan or tilt it offers **The fine one of Pan**, for a channel that barely moves the light; the type editor asks
   before Escape or a click beside it throws away changes). **Make my own…** has the usual layouts
   under **Start from…** (dimmer, RGB, RGBW, 7 and 8 channel PARs dimmer first and colour first, moving heads, a wash, a gobo
   spot): take the one with the same number of channels, then **Check them on the fixture…**. The table's headings are plain
   (*What it does*, *Rests at* for the default value, *Named values*, *LED no.* for a pixel light's cell), with a line under
   it saying what Fine, Rests at, Named values and LED no. mean; on an iPad held upright the names keep their room. The
   wizard asks for the start address; the universe only when the show uses another one (**On another output of the box?**
   shows it). It goes
   through them one by one with the light on (dimmer up, shutter open, white, a colour on its own)
   and says what should happen (gently at first: what makes light at 40 % and a strobe slow, so an
   unknown light doesn't blind anybody; tick **Full brightness** for the slider's value as it is, it's
   kept for next time): **That's right**, or pick what it is instead; **The rest is right,
   done** stops early. A gobo wheel, a colour wheel and a shutter open into their values: move the
   slider, press **A new one starts at…** each time something else comes, and say what it is (a
   gobo by its picture, a colour, open, closed or strobe), or fill in so many slots of so many
   values. A dimmer gets one walk too (cheap lights often flash in the top part of their dimmer,
   the Lixada's is 0-7 off, 8-134 dimmer, 135-239 strobe, 240-255 full): that channel then sends the
   slider's real value (the colours stay gentle), you move it slowly to the top and press
   **Flashing starts at…** where it starts to flash, or **Full and steady from…** where it jumps to
   full; nothing on the way is **It never flashes**, which only works once the slider has been at
   the top. Stopped early with **The rest is right, done**, a dimmer that wasn't walked is said.
   When you **Save type** and **Add**, the Add dialog takes the start address (and universe) the
   wizard tried it on, and one light, so the light you just set up is the one patched.
   Machines, smoke and winches get nothing from it. Under the table: how far it pans and
   tilts and its beam angle, from the data sheet. Named ranges do more than label: a dimmer channel
   with "Dimmer 0-127" and "Strobe 128-255" uses its dimmer part only (full is 127, not a fast
   strobe; the same from a GDTF file), its strobe part is what a strobe on that light uses when it
   has no strobe channel of its own (under the strobe limit, and only while it's lit; dark it sits
   at its Closed range), and when you change the ranges later the part it uses follows them (the
   ranges editor says it: "Uses 8 to 127 of the channel (full sends 127)"), and a colour wheel's slots named for a colour (Red, Dark blue,
   CTO, UV, Open) get that colour, so a red look turns the wheel to red. On a wheel **+ Range** adds a
   slot. Editing a type your cues already use is safe:
   a mode you rename keeps its lights, channels you add, move or delete take what the cues set by
   number along with them, and deleting a mode lights are in says so first (they go to the mode most
   like it). A light switched to another mode (Patch or Channels tab) keeps those values on the
   channel of the same name. A pixel head or bar (a bee eye, a
   37-LED wash, a 4-lite blinder) is a few head channels and then the same few channels for every
   LED: in your own type **+ Cells…** adds them in one go (red, green, blue, white per LED, or rows
   of your table as the first LED, times 61), with the shape when it has one (rings of 1, 6, 12, 18
   in the order the data runs, or a grid), and the long run shows as one line ("Cells 1 to 61:
   Red, Green, Blue, White each"; RGB cells and white ones next to them are two lines). Its bin
   takes those cells out: the looks already recorded stay on the LEDs that are left (cell 6 that
   becomes cell 2 keeps its colour), and cells the light no longer has go from cues, presets,
   groups and effects. The wizard does the same: find one LED's channels, then "The
   rest are more of the same". A channel you give a job takes its name from it (Red, Pan) unless
   you named it. Effect machines from a file (a flame
   projector, CO2 jet, confetti cannon, spark machine or fogger) are known by their type and their
   own words, so they wait for Arm (fog is fog, never a dimmer) like the built-in ones; in your own
   type pick Confetti, Flame, Sparks or CO2 jet under Machines. A WS2812 or SK6812 pixel strip is one
   light ("Pixel strip, 50 RGB pixels", up to 170 RGB or 128 RGBW: a universe; rings and matrices are
   further down, see "LED rings and matrices"), so a rainbow or a
   chase runs along it.
   Or skip all that: start from a template (the show's name, top left, **New show…**: the same tiles
   as the welcome; on an empty stage, **or start from a template**). The templates
   (Band, DJ / Party, Theatre, Church, Cinema, Bar, Wedding; and Ring and matrix, for pixel rings, discs and
   matrices) are well stocked on purpose: 35 to 89 lights
   each (PARs, spot and wash heads, pixel bars, strobes, blinders, haze, fog and
   the effect machines that suit the place), groups, 9 to 39 effects (pixel shows among them) and
   15 to 23 looks, so there's something to try at once; delete what you don't own. Most sit on
   universe 0; the bigger ones put pixel bars and rings on universes of their own (1, 10 and up) and
   the curtains on 15, so a one-output box lights the main rig and the rest waits for more outputs. Types you make or
   import are kept in the browser under **My fixtures**, so the next show has them too. A show file
   opened here (a colleague's, a client's, one made on another laptop) keeps its own types in that
   show only: a warning says how many it brought, with **Keep in My fixtures** if you want them for
   every show (My fixtures doesn't fill up with forty "Par (2)"s from files you only looked at).
   **My fixtures…** (the menu ⋯, Ctrl+K "my fixtures", or **Manage…** beside My fixtures in Add)
   lists them with a search, which shows in this browser use each one (and how many lights), and per
   type **Rename**, **Save as a file** and **Forget** (said first when shows use it: they keep their
   own copy and play as before, only Add stops offering it). Tick several to save them in one file
   or forget them together; **Save all as a file** is My fixtures alone (the backup has the shows
   too). **Bring in a file…** takes such a file (`.luxdmx-types.json`, FORMAT.md) or any fixture file
   (GDTF, QLC+, Open Fixture Library); a type with the id of one here takes its place. Each one is checked as it's read:
   one that's broken (a damaged backup, a hand-edited file) is left out of the list, and Add says
   so with **Forget it**, instead of not opening at all. A fixture file that can't be read says why
   in words ("this Open Fixture Library file has something in it that isn't where a fixture file
   has it"), and a mode of more than 512 channels is only taken from a pixel light (whole pixels on
   each universe, at most 16384 channels); any other is left out, said. Lights
   added to a show that already has looks can **play along like one that's there** ("In the
   looks: like PAR 3" in the Add dialog, suggested for a light of the same type or kind): they get
   its part in every look, its groups and its effects. Otherwise they stay dark until you set them.
   A light duplicated or pasted gets the same offer in the toast (**Do what PAR 1 does**). A light
   from the library starts in a mode with a dimmer: set the real light to the same mode in its menu.
   **Show it off** on Live (R45-7) doesn't load a song or make a sound: it's the room, maybe with a
   band playing. It makes looks when Live has fewer than two (the DJ's on heads or bars with no band
   about), and switches the Autopilot on through them, following the music when ♪ can listen. Your
   keys still play (P stops the Autopilot, the looks, Backspace) and Undo takes the looks back.
   **Show it off** (in the stage's header while nothing is placed on the song yet, or Ctrl+K; never on a locked page): a
   little show on whatever is patched, right now. It makes looks if there are none, places them on
   the demo beat's parts (your own song if one is loaded), switches to 3D (on the small pub stage when it's a few lights and no room was picked) and plays. Undo takes the
   looks off the song again, Pause stops it. It's busy on purpose: a new look every 2 bars on the
   big parts and every 4 on the others, the heads moving on every part but the intro and the outro,
   and on the demo beat it starts two bars before the first drop. With moving heads or a pixel bar
   and no band about (no band name, no band on the 3D stage) the looks it makes are the DJ's (heads
   moving, chases along the bars), not the band's starter looks. Same lights, same show every time.
3. **Select lights and set them** (on the stage Shift or Ctrl adds to the selection, lights on one spot of the plan (shelves above each other) come one after the other as you click again, in the fixture list Shift picks a range and Ctrl adds one; on a touch screen, **+ Add** on the stage adds) in the programmer on the right: intensity, colour (presets or
   the wheel), position for moving heads, and every other channel under "All channels". The
   number next to a slider takes a typed value too (click it: 37 %). Under "All channels" every
   channel has its DMX value in a number field beside the slider, always shown: type 178, Enter, and
   exactly 178 goes out (above 255 is 255). A pyro node's channels are shown there but can't be set:
   the app writes them itself (Safety 178 and Key 90 from 1.5 s before a pyro cue, a fire channel
   only when its cue fires), see Pyro. A channel
   set by hand under "All channels" shows on the stage plan and in 3D as what its value does (a
   pan byte turns the head, a gobo or colour wheel slot shows that slot, the shutter closes it),
   read back from the DMX the way a visualizer reads it; its × lets go of it again. With
   nothing selected it offers your groups (one click selects one) and shows what's playing, each
   with a way to stop it.
4. **Record** a cue. It's named after what's in it (all dark is *Off*, whatever position is still set); **Name it** in the message (or F2) gives it one
   of your own, with Intro, Verse, Chorus and the like to pick from. Set the next look, Record again. **GO** (or Space) steps through them with
   a fade. The fade is in seconds, or in **beats** (the little *s / beats* beside Fade in the cue's
   settings): 4 beats is one bar whatever the tempo, 1.9 s at 128 and 2.5 s at 96, and the card says
   *4 b*. A 1-bar Auto GO with 4-beat fades lands every look fully before the next one. Or let it start you off: an empty cue list offers **starter looks for my rig** (warm
   and cool washes, sunset and ocean gradients across the stage, two-colour splits, a party look
   with a rainbow), made from what your lights can do; one Undo takes them away again. With moving
   heads they aim too: fanned out in Sunset and Party, crossed in Red and blue, up over the crowd in
   Purple haze, and moving in some (a slow drift, a sweep, a circle; Party has the rainbow and the
   circle). The same rig makes the same looks every time. Live with no looks at all has **Make
   starter looks** on its GO bar.
   A look in a list of moods sets the lights it has and leaves the rest as they are, so it can look
   different after different ones. Record says when that's the case (**Dark in it** switches the
   others off in this look, at once when it's on stage), its button on Live says "4 of 12 lights", and a right-click on the cue
   has **The 8 lights it leaves as they are: dark** for later. The other way round as well: a look that
   brings new lights offers to have them **dark in those** recorded before.
5. **Effects**: select lights, Effects, Add, pick one. It runs right away; Record puts it into the
   cue (not one switched on from a Live button: that's thrown over whatever look is on, and stays
   out of the next look recorded). Its speed changed while it runs: the heads go on from where they
   are, faster or slower, no jump. Select some lights and the effects running on them light up green in the list ("on 2
   selected"), so you see what's moving them.
6. **Live** (top bar) is for playing: a page of buttons built from your show. Edit it to make it
   your own. More pages with +; right-click a page's tab to rename it, duplicate it or move it left
   or right. Got a MIDI controller (pads, faders)? Press **MIDI** on the
   bar, then **Learn this page**: it goes through the page button by button and you touch the pad or
   move the fader for each (Skip, Back, one Undo for all of it). **Light the pads** shows on the
   controller what's on: dark for a pad with nothing behind it (its look gone), dim for one that has
   something to play, full while it's on, blinking while it's armed for the next beat. An APC mini
   gets its own colours (yellow, green, green blinking), an APC mini mk2 or a Launchpad its palette,
   other pads a brightness by velocity (a pad that only knows on and off shows dim as on). A pad
   learned as a program change gets nothing back. A single one: Edit, select the button, Learn, touch the pad. (Chrome and
   Edge on a computer, Chrome on Android; Firefox and Safari have no Web MIDI. **An iPad or iPhone
   has none in any browser**: Chrome and Edge there are Safari underneath. There the bar has a
   **MIDI?** button that says so, with the way round it: run the show on a computer for the
   controller, the tablet as its remote.) A fader on the page picks up like a desk's: it moves
   only once the hardware reaches where it is on screen (the fader says "MIDI at 2%: move it to 100%"),
   so touching a fader that sits at the bottom doesn't black out the stage.
   A pad remembers the device it was learned from, so a keyboard or stage piano on the same
   computer and channel doesn't play the page. A very soft note (velocity under 10: crosstalk, a key
   brushed) is no press. Foot switches that send a program change learn too (a press each time). A
   pad that isn't on a button yet is said once, never for a device nothing was learned from, with
   a **Learn…** button. **Learn a small controller (8 pads, 8 knobs)** (R45-5, in the MIDI menu) asks
   what goes on the pads: GO, Blackout, Autopilot, Drop and the first four looks (or eight looks), and
   puts the Master, effect speed and size, the tempo and the lists' levels on the knobs; whatever the
   page doesn't have yet is added to it. A knob has to be turned a good bit to be learned (one
   brushed reaching for a pad isn't), and a knob is never taken for a pad.
   **Follow the MIDI clock** (in the MIDI menu): a DAW, a drum machine or the band's sequencer sends
   clock, and its tempo is the show's while it runs (the Tap button says *clock*; a tap doesn't
   change the tempo then). Start puts the chases on its beat one. DJ software often sends the clock
   with no Start at all: the tempo is right, but nobody said where the beat is, so the app counts
   every 24th tick from the first one as a beat, which can be a fraction of a beat off the music.
   Press **The 1** on a 1 (or Tap on a beat, here or on the phone): the clock's tick nearest your
   press becomes the beat (with The 1 also the 1 of the bar), and the beat stays on the clock's
   ticks from then on, so it doesn't drift. A clock with a Start (a DAW) already says where the beat
   is; there a press changes nothing and says so. While it runs it alone moves the beat (♪ hearing
   the PA a few ms later doesn't tug it). The tempo is read from the last 8 beats of ticks, so the
   millisecond or two that USB and a busy DJ laptop put on each tick doesn't make it jump (it shows
   128.0 like the decks do, and moves when the decks really move: a tempo change is followed within
   about two beats), and two ticks that arrive in one packet are still two ticks: the beat stays
   put. **One input's clock is followed**: a DJ mixer and the DJ app both sending clock are two
   clocks, not one at double speed. The first that sends is followed; the other is said once
   (*Two MIDI clocks: following "...", leaving out "..."*). Under **MIDI clock from** in the same menu
   pick the one to follow, or *The first input that sends clock* (kept in this browser). When the
   followed one goes quiet for a second another one that sends takes over. **Lights earlier**
   (same menu, ♪'s right-click menu, or Ctrl+K "lights earlier"): the sound takes a moment to get
   from the decks through the PA to the dance floor, and the light takes its own (the box, the DMX
   line, the lamp), and a strobe 50 ms after the kick looks late. Set how many ms the lights should
   run ahead (0 to 300, 0 to start with): the beat heard by ♪, a MIDI clock's beat and MIDI
   timecode's song all move that far ahead, chases and the beat shown alike. To measure it, put a
   look on that flashes on the beat, film a speaker and a light together with a phone from the
   dance floor (slow motion helps: 240 frames a second is 4 ms a frame) and count the frames from
   the kick to the flash; 40 is a fair guess for a club. It's kept in this browser (the room's sound
   chain, not the show's). Taps and the show's own tempo aren't moved: you tap to what you hear. A
   song followed from a clock or timecode plays its own sound here that much ahead too. When the clock stops for a second the show's own tempo
   is back; the show's saved tempo is never changed by it. Its transport drives the song on the
   Timeline too (when the song has something on it): **Start** plays the song from its first
   downbeat (the DAW's bar 1 is the song's), **Stop** pauses it, **Song Position** goes to that
   beat (with the song's tempo changes counted) and **Continue** plays on from there. So the
   music can come from the DAW or another player and the lights keep to its place. In between, the
   song's place is the clock's, tick by tick (24 a beat, counted from the last Start or Song
   Position): when the DAW's tempo isn't the song's (a track sped up 3 BPM for the night), when it
   loops a vamp, stalls or skips, the lights go with it. A small jump is followed smoothly; one of
   more than a few frames (a loop brace in the DAW that sends no Song Position) is a jump like a
   click on the ruler, the stage as it is there and nothing in between fired. A chip on Live says
   **Following the clock**, **Re-synced to the clock** for a moment after such a jump, and **Clock
   lost: waiting** when the clock went quiet mid-song (the song waits where it left off and goes on
   with it). With Sound here on the song's own sound is kept within a few frames of the clock. Until
   the first tick after a Start or Continue the song runs on its own clock (a DAW that sends only
   Start and Stop still plays the song, as before), and Start plays from the downbeat exactly, no
   count-in (the DAW counts).
   **One arrangement with the whole set** (the usual Ableton way): the DAW's bar 1 is the first
   downbeat of the song that was up at its Start (or the one picked since, by hand or by MIDI), and
   the songs after it follow one after the other in tonight's order, each as long as it is from its
   first downbeat to its end, rounded up to a whole bar of 4 (songs set as not tonight take no room).
   So a Song Position at bar 33, past a 30-bar first song, is the second song's bar 3, and when the
   DAW plays on past a song's end the next one comes up and plays from where the DAW is. Past the
   last song the lights stay on its end (said); a Continue never starts song 1 again. Your songs
   in the DAW must be in the same order and back to back on bar lines for this to line up; with one
   DAW set per song, Start (or Song Select) puts each one on bar 1 anyway.
   **Which song**: a **Song Select** from the DAW or a player picks song n of the set (Song Select 0,
   shown as 1 by most DAWs, is the first, in the order of the set list as it is, not-tonight songs
   counted), says so, and the DAW's Start then plays that song's lights. It works with the clock
   followed or not. **Program Change picks the song** (the MIDI menu, off by default, kept in this
   browser) does the same with a Program Change on any channel (Program 1 the first song), for a
   pedal or a DAW scene that sends one; a program learned on a button stays that button's. Set
   order changed tonight? The number is the place in the set list, so reorder it here too.
   **Follow MIDI timecode** (the MIDI menu, off by default, kept in this browser): a playback rig
   that sends MTC (Ableton with a timecode plugin, QLab, Reaper, a video server) says where it is in
   hours, minutes, seconds and frames, and the song goes there, the same way it follows a clock:
   running timecode plays the song from where it says (no count-in, the rig counts), and every
   quarter frame keeps it there, so a rig that jumps, loops or is late a frame is followed. Which
   song: the set starts at **Timecode start of the set** (the MIDI menu, 00:00:00:00 unless set),
   the first song there and each next one right after the one before (its whole length, from the
   file's start); **Timecode start of this song** puts the song that's up at a time of its own (the
   songs after it follow on from it), for a rig with a song per hour (01:00:00:00, 02:00:00:00, ...).
   A not-tonight song takes no room unless it has its own start. A timecode in another song puts
   that one up. The rate (24, 25, 29.97 drop frame, 30) comes with the timecode; the starts you type
   are in the rig's frames. A **full frame** (the rig located while it stands) puts the stage where
   it says without playing; the browser asks for SysEx for those (a second question), and without it
   only the running timecode is seen. A gap in the timecode: the song runs on by itself for a second
   (**freewheel**), then it stops where it is (the look stays) and says so, and goes on when the
   timecode comes back. Before the set's start, between two songs and after the last one the song
   stands. A chip on Live shows the timecode (**TC 01:02:03:04**, and *freewheel*, *stopped* or
   *before the set*). While the timecode is heard it owns the song's place; a MIDI clock followed
   at the same time only gives the tempo. Pyro never fires on a freewheel: a quarter of a second
   without timecode and the song's safety goes down. **LTC** (timecode as audio, from a sound
   input) isn't read: send MTC (most rigs and interfaces can turn LTC into MTC).
   **Hold to fire** (in a button's settings): it goes only when held a moment (400 ms, tile, key or
   pad), so a foot brushing the pedal or a stray tap on the tablet doesn't put the blinders on. A tap
   says to hold it. A foot switch's program change fires at once anyway.
   A pad learned on one page still plays it while another page is on screen, unless that page
   has its own job for the same pad (a pedal for Next song doesn't go dead on a second page).

Press `?` for every keyboard shortcut and `Ctrl+K` to find anything. The first Tab stop is a *Skip to the…* link past the
top bar, and the cue and fixture lists tell a screen reader which one the arrows picked. A dialog that goes on to its next
step (These are my lights becoming **Your show is ready**) puts the focus on the new step's main button and its title is read out.
A dialog whose text runs past its foot (the `?` sheet at 200 % zoom, the address table under Your show is ready) has its text as
a Tab stop of its own: the arrows, PageUp/PageDown, Space, Home and End scroll it, also while the focus is still on Close (Space
there scrolls, it doesn't close; Escape or Enter on Close does). A dialog with only text to read opens on the text.
Clicking Program, Live, Timeline or Console with the mouse (or a finger) puts the focus into that view, so the next arrow key
goes to the show and doesn't switch views; from the keyboard the focus stays on the tabs and the arrows move between them.
Buttons that work as a choice of one (the stage's size and what it's for in These are my lights, the console's Faders for,
the effect editor's direction, Rent or buy, the shapes and pictures of a pixel light, how a beam is measured) are one Tab stop:
the arrow keys move to the next one and pick it, round the end, Home and End the first and the last.
**F6** (and **Shift+F6** back) hops from one part of the page to the next: the top bar, the lights' lists, the stage, the
programmer, the cues and the cue's settings in Program; the page bar, the GO strip and the buttons on Live; the console's
sections. It lands on what you were on last in that part (else its first control), so going from the cue settings back to the
fixture list is two or three presses, not a hundred Tabs. Rows of like buttons are one Tab stop too, with the arrows inside:
the cue lists over the deck (a tablist), copy / cut / paste, the stage's group chips, All / None / Invert / Odd / Even, the
plan's names and numbers, the programmer's parts, its Off / 25 / 50 / 75 / Full and the colour swatches. **Lights in this cue**
(in the cue's settings) is one list: the arrows pick a light, Delete takes it out of the cue (Undo in the message); each says
its level and colour. A tour of the Program view with a play's cue picked went from 164 Tabs to 52.

Colours are said in words, not only shown: the swatch picked says so (pressed), a preset not named after its colour says it too
("Night (deep blue)"), the colour wheel reads "Amber (red 100 %, green 65 %, blue 10 %)", the programmer writes the selection's
colours beside Colour ("amber", "blue and red"), each light in *Lights in this cue* says its level and colour, and the printed
cue sheet has them beside the levels ("Cyc 1–8 @ full, deep blue"). The names are the swatches' own (red, orange, amber,
yellow, green, cyan, blue, deep blue, purple, magenta, pink, warm white, white, cool white), *pale* ones for washed-out
colours; brightness is the intensity's, so a dim red is still red.

A cue card reads as a sentence to a screen reader: number and name, the scene it starts, the fade, what follows (waits for GO,
next after 2 s...), how many lights and their colours ("colour mostly deep blue"), the effects it runs, a machine or winch it
fires, the standby note, and on stage or next. Its picture has the colours as its text. The cue list tabs over the deck say
which list is open, how many cues it has, and *playing* in words (not only the green dot).

**Live with a screen reader** (R36): Space is GO wherever the focus is, Enter presses the focused
button (see the live page below). Each GO says, once: the cue that's up, the next one with its
standby note, and whether it follows by itself ("Now 2. Curtain up. Next 3. Scene 1, standby:
House lights out. It follows by itself in 5 s."); a cue that comes by itself only says its number
and name. The play's rows read what the eyes get: number, name, on stage / next / done, the fade
and what follows ("fade 3 s, the next follows 2 s after its fade"), and the standby note. The GO
strip (*Playback*) and the play's list are headings, so the heading keys jump there; the scene
headings are a level under the list's. A screen reader in browse mode sends Enter as a click and
can't hold it: on an unlocked page that jumps to the row, as before; on a page locked for the show
the first press asks ("Jump to 5. Storm? Press it again to jump") and a second press on the same
row within 4 s jumps, which is what the lock allows a finger with the hold. Done rows stay
readable (4.5:1 and more in every mode, a tick before the number) and lists scroll without the
glide when the system asks for less motion. In the cue deck Home and End go to the first and the
last card (Shift takes the ones on the way). The seconds/beats choice beside a cue's Fade is
called *Fade unit*.

**What's on stage, in words** (R36-7): under the stage (Program, Live, Console, the timeline) a
section *What's on stage* says the look as text: one line for the whole stage ("12 of 40 lights on,
amber and deep blue", "The stage is dark", in a blackout what's there without it), then a line per
group with something lit ("Front: all 6 on, at about 70 %, amber"; "Back: 2 of 4 on, 30 % to 50 %,
deep blue"), the lit lights in no group by number and name, what's off, and the effects running.
Each light counts in its first group (your own groups before the ones the app made from the
patch), levels go in round tens, colours by name (what the light looks like: a white light asked
for purple says white). A screen reader always has it (the heading keys get there); **In words** beside
2D and 3D puts it on screen too (saved per browser). It isn't read out by itself, it
changes with every fade; **W** on Live says it once. On Live (and on the timeline) the plan is one
picture, *The stage plan, 40 lights: in words under What's on stage*, with no tab stop and no
button per light, so Tab goes from the GO bar straight to the page's buttons; Program's plan is
still the one you select and move lights on. The 3D stage's picture points to the same words.
When the stage is hidden on Live the words are still there for a screen reader.

**High Contrast** (Windows' contrast themes, forced colours): everything that was only a fill or a glow gets a frame in the
theme's highlight colour and a mark that isn't colour. Buttons that are on, picked tabs and options are framed and underlined;
the cue on stage on Live has a thick frame and a ▶ before its number, next a dashed frame; holding a row fills a bar along its
bottom; picked cue cards are framed dashed, the live one solid; Blackout on is the theme's mark colour with a thick frame,
and round the whole screen an 8 px frame and a big BLACKOUT. The colour swatches, the wheel, the list dots and the colours
of the cue pictures keep their real colours (they *are* colour), each with a ring that shows on any ground.

The printed sheets (cue sheet, patch, handover, parts list) say they're English, so a screen reader reads them in the right voice.
On a touch screen the help says what a finger does: *tap*, *double tap* and *hold* instead of click, double-click and
right-click, **+ Add** instead of Shift (it follows the hand in use: a laptop's touch screen gets them while you touch it).
A double tap does what a double-click does everywhere (a cue card goes to its cue, a tab or a name is renamed); under the
cue cards a line says *Tap a card to pick it, double tap to go to it, hold it for more*, and Live's Edit says hold for
more too. A finger held on something that has no menu of its own shows its help (what a mouse sees on hover) in a bubble
above it, in those words; a tap puts it away. Inside These are my lights and the type editor everything a finger hits is
44 px: the links, the Not sure box, the steppers, the Fine boxes, the arrows and the bins.
On a phone the On stage switch says **Blind** in a word too (it was a grey dot), and from 385 px wide the show's name has
its saved tick.
**On an iPad (or any narrow window)** the top bar measures itself and folds what doesn't fit, a step at a time: first the
tabs' words (their icons stay), then undo, redo and the note button (into ⋯), then the master slider and the open tab's
word, then the tempo and ♪, then the show's name and the words of On stage, then the show's button (*Shows* is in ⋯
then), last the Timeline's tab (in ⋯ as well). **Blind / On stage, Safe / ARMED, Blackout, ⋯ and the boxes never fold**,
in any view, on an iPad on its side (1024 to 1180 px) and in Split View down to a third (320 px). The Console has its
own **GO** (for the list GO plays) and **Blackout** by the master, always in sight; on a narrow screen they're a bar
along the bottom. In Split View the Timeline has Blackout next to Play, and Live's moon and sun are in the page's ⋯.
Held, a button, a Live tile, a cue card or a list row never selects its words or opens the picture's Save / Copy menu
(those cancel the touch: a HOLD tile let go early); fields stay selectable. Fields are at least 16 px on a touch screen,
so iOS doesn't zoom the page in when you tap one, and a double tap never zooms (a pinch still does). Holding **Arm**
shows no help bubble half way through. In **All channels** a swipe up or down scrolls the list, only a drag sideways
moves a value (from where it was, it never jumps), a value you're typing stays as you type it even while that channel
moves, and **×** (let go) is a finger's size. On an iPad held upright the cue cards have the whole row (the touch hint
is under them) and Live's GO bar has *Now* and *Next* on a row of their own. On a Face ID iPad's Home Screen app nothing
sits under the status bar or the home bar, and a popup (the boxes' address) stays above the on-screen keyboard.
On a phone (Live, 700 px wide and narrower) the hits stay at the bottom of the screen in a bar of their own: the
**Autopilot** (when the page has one), **Blinder**, **Drop**, the fog or **Haze** button and **Blackout**, each at least
44 px, above the phone's home bar. They're the page's own buttons (holding works, keys and Tab reach them), the page
scrolls so its last row is clear of the bar, and the bar steps aside while you edit the page.
In a play (GO plays a play) the bar holds **GO** and **Back** instead: a hand holding a tablet rests
there, so nothing in it fogs or blacks out in one tap. Blackout is then only in the GO strip at the
top, once, and wants holding on a page locked for the show, as everywhere on Live.
On a tablet or phone a dialog doesn't open with the focus in a field to type in, so the on-screen keyboard doesn't cover its
buttons: a tap on the field brings it up (a question that's only there to be typed into, a name or a PIN, still opens in its
field). With the keyboard up the dialog fits in what's left of the screen, its row of buttons at the foot stays in sight, and
the field you're typing in is kept in view. No lights connected yet?
With **what was open last** picked under When the app opens, the app opens with a **welcome** in front of everything (the plan
and the 3D stage alike) while the show has nothing in it. It's two rows of cards, each with a picture of the show on its 3D
stage, its name and what's in it (how many lights and cues). The demos always come first, the **Festival stage** on top across
the whole row (it's the biggest show there is):
- **Demo shows**: the festival, a small band, a DJ in a club, a house party and a test truss, finished shows on
  the 3D stage. Each tile has its music (its own song, or any song from the list, or the demo beat)
  and **Play the show**. **Hide the demos** folds the big tiles away for good in this browser
  (handy when you start shows every day): the demos stay as a row of buttons, one click plays one
  with the song picked for it; **Show the 5 demos** brings the tiles back, and Ctrl+K "demo" (The big demo
  show…) shows them anyway.
- **Start a show**: an **empty stage**, one of the templates (band, DJ, theatre, church, cinema,
  bar, wedding, rings and matrices), or **a show file** from another computer. The templates play as shows
  too: each has its own song (any other, or the demo beat, picked on its tile) and **Play the
  show** runs its looks cued to that song's parts on the 3D stage, the machines on the drops (as
  many as the room takes: no CO2 in the church), and the audience on the crowd track: chatting
  for the eight seconds before the song, then as the room has it (a concert cheers the band on and
  every chorus, a party its drops, a theatre, church or cinema is quiet until the end, a bar chats
  all along), cheering at the end (the club and party demos have that party crowd too). **Start** gives the template to work on, its
  lights and looks, no music. The DJ / Party template is in the club, with the DJ at the decks.

Every demo and template also has **Lights only**: its lights in their places (in its room, for a
demo), with the groups and palettes, and nothing programmed: no cues, effects, live pages or song.
A rig to program from scratch. The welcome comes up once per show; closed, an empty stage has one
way in, **Add lights**, and next to it **or start from a template** brings the welcome back (the
fixture list and the programmer only say what goes there). **New show…** in Shows is this same
dialog, the one place a show starts from: its **Empty stage** is then a new empty show. The big demo is a festival stage with 233 lights on 22 universes, 114 of them
moving heads (washes and beam heads on three trusses, beams standing on the deck, heads on the
truss towers and in the pit, spots on the side trusses, washes at the deck's front edge; plus a
wall of pixel strips, a pixel line along the deck edge, LED bars, blinders, strobes, confetti,
flames, sparks, CO2, bubbles, haze) on the 3D stage, playing a real song: by default a hard rock
song ("Ready To Go" by Endtape, CC BY-SA), and you can pick any song from the list under
music menu on its tile (or the demo beat, ten minutes made in the app with nothing to download). Two lists
play it: **Show** (the looks: a new one every four bars where the music is busy) and **Moves**
(where the heads point, above the looks: pairs of shapes taking turns on the beat, every two beats
in a chorus, every bar in a verse). The demo song's hardest hits were measured beat by beat (the
band slamming in, its two dead stops, the dips before the choruses, the drums dropping out): on a
slam the look changes at once, the heads snap and flash on every beat of the first bar, CO2 and
the blinders go off; on a stop it goes dark but for a few spots on the band, then the heads flash
in eighths into the slam. Other songs get the same from their parts (a slam where a chorus
starts, a drum fill at the end of a build-up). Flames on every chorus, confetti on the first and
the last, sparks through the solo, a blackout as the song ends. Before the song there's half a
minute of show: the house lights on and people chatting, then dark and a cheer, searchlights
sweeping the crowd, the backdrop coming up slowly as the cheering grows, strobes and the blinders
as the band walks on, the band in its spots for a breath, then the first chord. After it the
blinders hit the crowd and the house lights come up. The crowd (real recordings, see the
Timeline's crowd) cheers only at the beginning: louder as the show gets going, loudest on the
first chord, then it dies away under the song; after it people talk as the lights come up. The
song comes down first (a few MB; the progress is on the button);
when it can't, the demo plays on the demo beat and says so. Every pixel show plays in it, and the
Formula and Picture effects too. Full screen on the 3D stage for a presentation.

**Band on a small rig** plays on the same big stage, lit with what a small band actually owns:
four wash heads on the front truss on the band, four beam heads standing at the back of the deck,
two small heads on each side, ten LED columns as the backdrop (2.4 m tall, 40 cm wide: four times
as wide as an LED bar comes), a row of eight PARs on the mid truss, two strobes, two blinders, a
hazer and a fog machine. 36 lights on two universes, so a box with two outputs plays all of it.
Cued to a rock song ("Whiskey en el Hotel" by Whiskey Therapy). It's meant as a start for your own
rig: delete what you don't have and it still works. Every look lights the PARs and the columns
*and* the heads, so with only PARs and columns every part still has its colours, and with only
heads too; the heads aim by where they stand in their row, the effects run on groups, so two
back heads instead of four still fan out left and right. (A head you add later isn't in the looks
yet: record it into the ones you want.)

Three more demos come with their own room on the 3D stage:
- **DJ in a club**: a DJ at the decks on a 12 m stage (nodding along, a hand on the mixer, the
  other one up when the track drops), 20 moving heads (spots and washes on the trusses and on the
  deck), LEDs all round the stage (a wall of pixel strips behind the booth, strips up the truss
  towers and along the front truss, a pixel line along the deck edge, LED bars), fog machines
  behind the booth blowing past the DJ, CO2, sparks and confetti, a crowd of a couple of hundred.
  Cued to a techno track ("In Peace" by phasenwandler feat. Snowflake): the drops get CO2, a
  strobe hit and the blinders, the breaks get fog.
- **House party**: no stage. A square of truss over the crowd on four legs, moving heads all
  round it, pixel strips facing down into the crowd, LED bars up the legs, a speaker stack in
  each corner, the DJ's table on the floor at one end. A smaller crowd that dances like the big
  one (no flags). Cued to a house track ("On My Way" by Tomas PhUsIoN feat. Donnie Ozone).
- **Test truss**: an empty room with one truss holding two of every kind of light (spots,
  washes, PARs, strobes, blinders, fresnels, LED bars, pixel strips) and two of every machine on
  the floor in front. Its list has a cue for each thing to check ("Spots: pan and tilt",
  "Washes: colour", "Confetti: one shot"...), a chase goes round them all, Live has a button per
  machine, and a little show on the demo beat walks through it all. The machines stay safe as in
  any show: Blind by default, and pyro only fires once you hold Arm.

## Things that help at a gig

- **Safe by default.** What you do only goes out to the lights when the top bar says **On stage**
  (red); in **Blind** you see it on the stage here (and on the Live page and a phone remote it says
  so), and the lights keep the look they had, without fog, haze and the machines. **Blackout**
  always reaches the stage. A new tab starts blind (one opened from this one or duplicated too); a reload keeps what it was, and so does a
  tablet switched off and on in the middle of a show (it carries on where it was), or a show locked
  for the service. Going on stage asks once, going blind is one click. Opened again later (a new
  tab, the browser restarted, the tablet switched on), a show that was on stage goes back on stage
  only on the box it was on stage with: the same box by its id (newer firmware), or with older
  firmware the same address, name and universes (the box's window closing a moment before the
  page, as a browser closing does, doesn't make it forget which box that was). Another box (the friend's box on the same address
  at their party, another box somewhere else) stays blind and gets nothing: the message says so,
  *Another box answers at … now, not the one "Home" was on stage with*, and **Carry on on stage**
  goes on stage with the usual *Send to the stage?* first. A box whose id changed at an address the
  show knew is said at any time, not only after a cold start.
- **A crashed laptop comes back on the right cue.** Every GO, Back, jump and Release (and a cue that
  follows on by itself) is written where the browser keeps it for sure (IndexedDB, waited for until
  it's on the disk), next to the quicker copies a reload uses. The browser's own quick storage
  reaches the disk up to a minute late, so a browser killed in act 2 used to come back a few cues
  behind, or with nothing and the Preset as the next GO. Now a start takes the newest place it knows.
  When it can't be sure that's where the show was (nothing written for sure, the two copies
  disagree and the sure one is the older, or a cue it names isn't in the show any more), it comes
  back **blind** on the last cue it has and says so: *Back blind: the last cue kept is 83. Door slam
  (at 21:14), but this browser can't be sure that's where the show was. Check the stage before you
  GO*, with **Carry on at cue 83**, which asks *Send to the stage?* as ever. A reload of the tab is
  as before (*Back on as it was…*), and at once: the page comes up already where it was (the grand
  master halfway down a Fade out, the cues playing), it doesn't wait for the sure copy, which can't
  be newer than what the page wrote as it went. A start that does wait for the sure copy (a crashed
  tab reloaded, the browser started again) shows *Picking up where it was…* until it has it, then the
  page comes up with the show as it was: there's no empty Live to press GO on meanwhile (half a
  second or so on a busy laptop). The wait has a limit: a copy that doesn't answer in 2.5 s counts
  as one that couldn't be read, so a reload still goes back where the tab was and a cold start comes
  back blind and asks. Which show was open is still the quick kind: a show opened only
  seconds before the crash can come back as the one before it.
- **Live says when the lights get nothing.** Blind, or no box connected: an orange bar at the top
  of Live says which, with the one button that fixes it (**Connect and go on stage**, **Go on
  stage**, **Connect the box**, **Connect the boxes** for two or more). A box that was on stage and is
  trying again by itself is left to the red bar below: this one has no Connect then (a tap couldn't
  do anything), only **Go on stage** if you're blind as well. A look pressed meanwhile makes it call again, and the first time a
  message says it only shows on this screen. A show you last left on Live opens on Live next time
  (this browser), so whoever comes once a month finds the buttons, not the patch.
- **The machines wait for a person.** Confetti, flames, sparks and CO2 send nothing until someone
  **holds Arm** for a moment, and only while on stage (a red ARMED shows while they can fire, Safe
  while they can't; one click makes them safe again; going blind, another show, a reload or a fresh
  start make them safe too, and another show or a reload says so). One that was already on when they were armed waits until it has been off: arming never
  fires anything by itself. An armed one stops on its own after 5 s (sparks 30 s) until it's let go
  of and pressed again, so a cue left on a flame can't keep it burning. Nothing gets round this: not
  a light patched over a machine's address, not a number typed in "All channels", not the channel
  wizard. A machine's own Safety / Enable channel (MagicFX and the like) follows Arm: its "LIVE" or
  "enabled" value while armed, 0 while safe, so Arm opens both locks and one click shuts both. A
  machine's own programs (a flame projector's "Auto 1", a colour program on a spark machine) wait
  for Arm the same way, are cut off after the machine's longest time, never start from a jump, and
  go to their off with the rest when the output goes blind, the page closes or a frame fails. A cue that
  fires one by its channel number ("All channels") is marked like any other. A pyro device found
  over RDM that no library knows comes in with every channel waiting for Arm, until you tell its
  channels apart. On the box, set the output these machines are on to blackout on signal loss: a
  laptop that crashes mid-shot then can't leave one on. The
  2D and 3D stage still show what they'd do. Fixture rows say what each machine is, short so the
  name keeps its room (the whole of it on hover): "fog" for fog, haze or bubbles (repeatable, fog
  can set off smoke detectors), "1×" for what fires once (confetti), "⚠" for the dangerous ones (flames, sparks, CO2),
  filled red while the machines are armed. Cues, live buttons, phone buttons and timeline
  items that fire one carry a mark (⚠, or 1× for confetti).
- **Pyro (OpenFireworks nodes).** Real pyro, fired by cues and the timeline only, with its own
  safety protocol and a report after the show. It has a section of its own: [Pyro](#pyro-openfireworks-nodes).
- **Dark means dark.** Blackout, the grand master at 0, a group's master at 0 and going blind put
  every light that runs a program of its own (a derby's "Sound active", a moving head's "Auto",
  a colour macro, a laser's mode) to its off or manual range, at once: the masters only dim light,
  so a light on its own program used to keep dancing through Blackout. Its off is the range its
  channel calls off, none, blackout, closed or stop (else manual or DMX); 0 when nothing says. A
  channel set by number (a raw value) that is a program jumps from one look to the next and never
  fades through the programs between, so Release all goes straight from Sound to off, never through
  Auto.
  It's dark whatever mode the light is really in, too: every colour and white at 0 (red, green,
  blue, white, amber, UV), a strobe at its no-strobe value, a shutter closed, and a combined
  "dimmer / strobe" channel at its Closed range (the Lixada's 0-7, not 8, the bottom of its dimmer
  part). So a battery uplight left in 6CH while the show has its 10CH mode goes dark with Blackout
  as well: what the light reads as amber gets 0 like everything else. A light that's being tried in
  the channel wizard goes dark with it (all its channels at 0) and comes back after. The fog
  machines, the machines' arming and pyro keep their own rules (Blackout never touched fog, and it
  still doesn't).
- **Lasers.** A laser (an Open Fixture Library or QLC+ file filed as a laser, the built-in *DJ
  laser*, or *It's a laser* ticked in the fixture editor) is treated like a machine: it shines only
  while the machines are armed, waits for an off after arming like a flame, and one click on ARMED,
  Blackout, the grand master at 0 or Blind put its mode to off and its colours and shutter to dark.
  It's ⚠ in the fixture list, never part of a look the app makes, and *These are my lights* has a row
  for lasers that gives them a *Laser* list of their own (its mode on Sound active) for Live. Unlike a
  flame it isn't cut off after a few seconds. What the app can't do: make a laser eye-safe (that's
  the laser, its power and where it points), know an off range a fixture file doesn't name (then it
  sends 0, which on some lasers is a program: check the manual), or stop a laser running on its own
  sound mode with no DMX connected. Use the laser's key switch and interlock, keep beams above the
  audience, follow the local rules for show lasers. The 3D stage draws a laser as a box, no beams.
  A GDTF laser comes in as an ordinary light: tick *It's a laser* in the editor.
- **Winches (kinetics).** A winch's height (how far down its load is) moves only while the machines
  are armed, like a flame. Made safe (one click on ARMED, Blind, another show, closing the page, a
  reload) it stays where it was last sent, never 0: 0 is its top, and a winch sent there would run
  all the way up. The page keeps where each winch was, so a reload holds it there too (with more
  than one tab open, the newest height wins). Armed with nothing setting its height (the cue
  released, only the confetti meant to be armed), it stays where it is too. Its motion enable
  channel (if it has one) follows Arm like a machine's Safety channel, except while nobody knows
  where the winch is (never sent armed here, nothing kept): then the enable stays shut, armed or
  not, until a cue or a fader gives it a height. Each winch has soft
  limits in its Mounting (Its travel: the highest and the lowest it may go, in % of its travel):
  whatever a cue, an effect, a fader, a number in All channels or the channel wizard says, it's
  sent within them, so set the lowest above the heads of the people under it. Cues that move a
  winch carry the ⚠ mark. A number typed on its height channel in All channels becomes its height;
  raw numbers on that channel (from an old file, say) are never sent, since they'd fade in from 0.
  **Stage machinery** runs on a winch channel too, with the same safety: a **Curtain track** (a
  house curtain or a screen curtain: its two halves part from the middle, 0 closed, 1 open), a **Fly
  curtain** (a house curtain its winch flies out, up into the tower behind the proscenium: 0 down, 1
  out; its type's travel is how high it rises, a type of your own is one when its model says "fly
  curtain") and a **Fly bar** with a painted drop (0 flown out above the opening, 1 in, standing on
  the deck). The 3D stage draws them as what they are (a house curtain in folded velvet with a
  valance and gold fringes) and moves them at their motors' speed; live and safe they hold, like any
  winch (Blind shows what the show does). A winch on a universe no connected box plays sends nothing
  to a motor, so the 3D stage moves it with the show, live too. LuxDMX Link counts as playing a
  universe when one of its nodes does (Art-Net), or always when it sends sACN, since a receiver it
  can't see may be listening. The Theatre's house curtain flies out on "Curtain up", and its four drops
  (a forest, a castle at sunset, a starry sky, a city by night) hang upstage behind the acting area,
  the first one set behind the closed curtain before the doors open, the others flown in and out
  for the scenes; the Cinema's screen curtain opens for the feature. The templates put their machinery on
  universe 15, which no box plays until you give it one. A cloth's size and a drop's picture are
  the light's own (`cloth` in the show file); a fly bar travels as far as takes its drop from where
  it hangs down to the deck.
  A controller with several winches as cells: each is its own, pick them in the cell picker like a
  bar's heads, each held on its own (two height channels without cells are one height, a truss
  lifted at both ends). A jump or a scrub on the timeline never moves a winch: it waits until the
  list is played on. Its own programs and control channels (a wave program, homing) stay at their
  off while safe. Nothing patched over it and no number from the channel wizard gets past its
  limits. Taken out of the patch, moved to another address or left behind by another show, its old
  channels keep what they had, its enable safe, until something else is patched there (a reload
  forgets that). Limits set while it hangs outside them don't move it: it goes within them the next
  time the show gives it a height. A winch type without a motion enable channel gets a warning in
  its Mounting: until it has been sent a height armed here, nobody knows where it hangs. The 3D
  stage moves the ball at the winch's real speed (its type's travel and speed): on stage and not
  armed it shows where the winch really hangs (where it's held), armed or blind the show's height. The library has a winch with an LED ball. On the box,
  blackout on signal loss sends its height to 0 as well: fine while its motion enable is on that
  output too (that goes to 0 and the winch stops), but a winch without one needs its own
  controller's hold on DMX loss.
- **No machine fires by itself.** Jumping about or scrubbing the timeline, Next part and Next song never fire one: confetti,
  flames, sparks, CO2, bubbles and fog show in the pictures only (a strobe or a blinder does come on when the playhead is put into it). On
  stage the real lights and heads follow a drag of the playhead; the first drag says so, and
  Blind is the way to look around without them. Play
  right after a jump starts just after where it landed (from the very start, what's on 0:00
  happens); a list the timeline jumped onto keeps its machines quiet through its own follow-ons
  until GO. A list the timetable plays never fires machines (nobody may be there). GO and Auto GO
  never step through the machine shots. An effect that can't run (a formula, a picture) is left
  out and named; anything else that goes wrong in a frame keeps the look that went out, with fog
  and the machines off.
- **The DMX output comes first.** The output runs on a thread of its own: it works out every frame
  and sends it, 40 a second, whatever the page is drawing or doing (the page keeps a copy of the
  engine for the screen, and tells the thread every GO, jump and change the moment it happens). To
  LuxDMX Link it sends through a connection of its own; to a LuxDMX box through a channel straight
  to the box's bridge page (firmware from 28.10.2026 on; an older box's page gets its frames from
  the page as before). A page that closes stops the thread first and sends its safe look last
  (fog and machines off), so nothing from the thread can come after it. Should the thread ever hit
  a problem, the page takes over the sending and says so, the show goes on. In a browser without
  workers the page sends itself, the frame going out before anything is drawn. With the thread the
  page being slow can't make the output late (unless the whole computer is overloaded: the thread
  and the box's little window need some of it too), so the 3D stage keeps the quality you chose, and while
  the page is busy only the panels and the plan give way (updated every second or third frame, the
  plan without its blur and moving bits);
  the 3D stage reads every frame's values itself, so moving heads move as smoothly as it draws.
  Without the thread, when drawing would slow the page (a slow laptop, a busy machine), the stage
  pictures give way at once: they update every other frame, then draw simpler (the 3D stage with
  fewer frames a second and no glow, never fewer pixels than the screen has; the plan without its
  blur and moving bits), and come back up after a few calm seconds. The chip in the stage's header says in a word how the page
  is doing: **Smooth**, **Busy: 84%** once the page works 80 % of its time or more, the drawing has given way, or the
  page was blocked a quarter of the time by long tasks (50 ms and more without a chance to answer a press: the
  browser's own drawing counts too, not only the app's work; open, it shows both), and
  **⚠ Late frames** when some DMX frames went out late because the computer was busy (its dot green, orange, red; the
  numbers are in its title; not in the few seconds after you add or remove lights while nothing is lit: that's
  the output taking the new patch in, not late output), and **Slow to react: 180 ms** when presses take 100 ms or more to show
  on the screen (measured from each press or key to the next frame drawn, the typical one of the
  last minute). With a slow graphics card the page can be stuck in drawing the 3D stage while its
  own work looks small, so "Busy" alone didn't say it. Open, it says plainly what helps: the stage
  in 2D or hidden, a smaller 3D window, a lower drawing quality, and hardware acceleration in the
  browser's settings. **Late frames while the 3D stage is drawn** and the page is busy (a computer
  that draws 3D in software, a Pi, a cheap tablet: the 3D takes the time the box's page and the
  output need) gets the same plain advice in the chip with a **Switch to 2D** button, presses or not,
  and once a visit a message with the same button. Nothing is switched by itself: the 3D stays
  until you press it. The 3D's frame rate is never lowered for it by itself; the first time it's
  clearly slow (150 ms) a message says so once, at a moment when no other message is showing (it never wipes one that says what just went wrong). Open, it also shows the output's frames a second and its longest gap, the graphics card's time
  per 3D frame (where the browser says), and the **drawing quality** slider (Low, Medium, High:
  the most it may draw; High until you pick another, kept in this browser).
- **Follow the music** (the ♪ in the top bar): the microphone listens for the kick drum and sets
  the tempo, and tempo effects land on the beat. Nothing is recorded or sent anywhere. Works best
  with music that has a clear beat; the BPM field keeps your own tempo for when it's off.
  It reads the tempo to a tenth (the BPM field shows 124.0, like the decks) a few seconds after the
  first kicks, and keeps following when you pitch or mix into another track. The kicks are found on
  the audio thread, so a busy page (the 3D stage open on a laptop without much graphics) doesn't
  make it wander. Once it has a tempo it **holds it**: in a breakdown with only an off-beat bass the
  beat runs on where the kicks were (it never moves onto the off-beat), and the ♪'s number goes
  dim while no beat is heard; it never drops back to the show's own tempo in the middle of a set.
  A track cut in at another phase is picked up after a few beats (one exactly half a beat off looks
  just like an off-beat bass: tap once). **Wrong?** Tap along (the Tap button, N on Live, a Tap
  tile or pad): two taps put the beat on your taps, four the tempo too, and the music goes on from
  there (the ♪ says *tap* for a moment, the show's saved tempo is left alone). Right-click ♪ for
  **half** or **twice** the tempo it hears (87 heard as 174): that sticks while the music plays.
  **Silence** (the booth out turned down, between two tracks, a muted channel) for about 2.5 s: the
  ♪ says *silent*, the tempo and the beat carry on where they were, and the sound effects (Sound
  pulse, VU meter) fade up to full, as when ♪ is off, so a look built on them doesn't go dark; with
  sound again they follow it, and the next track's beat is taken wherever it falls.
  **Right-click ♪** picks which input it listens to (the mixer's booth out on a USB interface rather
  than the laptop's mic), kept on this computer; one that isn't plugged in falls back to the browser's
  own. When the browser says no to the microphone it says how to allow it again, the way that
  browser does it (on a computer the icon left of the address; on an iPad aA, Website Settings,
  Microphone; on Android the icon left of the address, Permissions). The same menu sets
  how easily it **hears a beat**: *Easily* for a quiet input (a laptop mic across the room), *Normally*,
  or *Only the kick* (a loud club, the mic next to the PA, where every hi-hat was a beat). Kept too.
  **The 1** (the 1-2-3-4 next to Tap (on a screen under 900 px wide only while ♪ or a MIDI clock sets the tempo), on the GO bar, and a *The 1* tile on Live, key **/**): press
  it on the first beat of a bar and the bars count from there: Auto GO's every 4, 8, 16 or 32 bars
  start on that 1, and the four dots show which beat of the bar it is now. Nobody pressed it? While
  ♪ listens it guesses: a drop after a breakdown is a 1 (that's the strongest clue), so is the kick
  coming back after a breakdown, and a bass note that's always on the same beat of four. The dots
  are dashed while it's a guess, solid once it's sure, and the title says what it went by. Your press
  always wins over a guess; a later drop that agrees moves the phrase along, one that disagrees only
  after 16 bars. A MIDI clock that's followed knows: its Start is bar one, and after a Stop the DAW's
  Song Position and Continue go on from where it says (bar 5 beat 2 is the 2 of a bar), so the 1
  pressed by hand then just says so.
  **Sections** while it listens: *groove*, *breakdown* (the kick gone for two bars), *build* (no
  kick, getting louder) and *drop* (the kick back hard after one of those). Said on the Autopilot's
  Energy pick and button. The input unplugged while listening: ♪ goes off and says so (with **Listen again**), the tempo
  goes back to the show's, and the sound effects play at full again.
- **Sound effects**: "Sound pulse" makes lights pulse with the bass, "VU meter" fills a pixel bar
  (or a row of PARs) with the loudness. Both listen through ♪ (without it they just sit at full).
  The DJ / Party template has both, and a "Bass" look that uses them.
- **Big moments**: the generated live page has a **Blinder** (every light full white while held; **All white** where a group of your lights is called Blinder)
  and a **Drop** (white, strobes going and a fog burst of at most 10 s while held; no strobes in
  the rig: every light strobes; untick **With a fog burst** in its settings for a hit without smoke).
  Next to Tempo it has **FX speed** and **FX size**: every running effect faster or slower and
  smaller or bigger (up to twice), the middle as the effects were made. FX speed moves in
  doublings, **quarter**, **half**, **x1**, **x2**, **x4** (the fader says which), so the chases
  stay on the music: the heads go on from where they are, no jump, and the tempo effects are back
  on the beat by the next bar line (2x for a build and back used to leave every chase 88 ms ahead
  of the kick for the rest of the night). While they find it the fader says *back on the beat at the
  bar*. Want any speed? Tick **Any speed (off the beat)** in the fader's settings: then it's a
  number (x1.4) and says *off the beat* while the chases fall between the kicks; back on x1 they
  find the beat at the next bar. The effects themselves aren't changed, and a reload
  keeps where the faders were. Any fader can be one of them (its settings, Controls). Put either on a MIDI pad. A group flash can be white too (its
  button settings). A light without a strobe channel (a pixel strip, a cheap PAR) still strobes
  for "strobe while held" and Drop: its level blinks. Flashes, Blinder and Drop let
  go by themselves after 30 s, held or not (so does any flash button), so a pad stuck under a laptop
  lid can't keep them on.
- **Effect machines on the live page**: a cue list that only fires machines (confetti, CO2,
  sparks, flames, bubbles) is a button under "Effect machines" on the generated page. A tap
  fires it, a tap while it runs stops it. The templates and the demo have one such list per
  machine: one cue that runs the machines for a moment (a confetti shot, 1.5 s of CO2, 3 s of
  sparks, a short 0.4 s shot of flame, 20 s of bubbles) and then the list lets go by itself, so nothing is left
  running. Change the cue's wait to make a shot longer or shorter. A look can fire them too (a cue
  action "start Confetti", like the templates' finales). Flames, sparks, CO2 and confetti only
  reach the real machines once they're armed; until then the stage shows them and the wire stays at 0.
- **From the top**: on a list that stays on its last cue, GO there does nothing and the GO bar shows
  *From the top*: cue 1 with its fade, no Release blackout first. Only when Record put it there (two
  Records into a fresh list, nobody pressed GO since) the first GO starts it from cue 1 itself.
  It's also there when Record put a list that wasn't playing on its new cue (the missed 12.5 put in
  before the dress rehearsal). Other lists that are still playing stay on, and the message names them
  (*Still on: House lights, Bubbles*) with **Stop them**, which lets them go with their release time.
- **Ready for the next performance**: between two performances (the GO bar's *Next performance…* at the
  end of the list, or Ctrl+K "next performance"; not on a page locked for the show) everything goes
  off at once: every list, the play too, effects, held buttons, fog stopped from Live, the programmer;
  blackout off, the grand master, the lists' levels and the group masters full, FX speed and size at x1,
  Auto GO off, Rec presses off (a take in progress kept), a song back at its start. The stage is dark and the play waits before its cue 1 (*Next: 1. Preset*), so GO
  starts the show, the same every time. It asks first and says what it stops; Backspace on Live brings
  back what was on. When the app opens (a reload, or the laptop the next evening) on a play that sat
  on its last cue, it doesn't just carry on lit with the other lists running: it asks, *The show ended
  here*, with **Ready for the next performance** or **Leave it as it is**. A reload in the middle of
  the show (or while the last cue is still fading in) still picks up where it was, as before.
- **Something on over the play**: in a play, when another list is on as well (a look tapped on Live
  during the show), the GO bar says *Also on over the play: Looks (Warm wash)* with **Let go**: its levels
  would hold every cue after it brighter. House lights over the play are meant, they aren't said.
- **A list's settings** (the cog next to GO): its name; **At the end** (stay on the last cue,
  start over, or fade out); **Priority**: normally the list started last wins where two lists set
  the same light, a list set to *high* wins over newer ones (a house-lights list that mustn't be
  taken over), *low* gives way to everything; **Release time** (how long Release fades it out);
  **Tempo** (picking the list in Live sets the show to it); **Run as a play**, and for a play **Move in black**
  (below); its **Colour** on
  the tabs and the timeline. The loop button next to GO is At the end's "start over", one tap.
- **Tracking or cue only**: a list that runs as a play *tracks*, as on a desk: each cue builds on the
  one before, a light a cue doesn't touch keeps what it had. A list of looks isn't tracked: each look
  sets the lights it names and leaves the others as they are (Dark in it switches the others off). "Run as a play (tracking)" in a list's settings switches it.
- **What Record keeps** sits right next to Edit off stage in Program, for a play (and any list where
  it's on): *Keeps only changes* records just what you changed, so the cues track (the PAR made warmer
  in cue 1 stays warm until a cue sets its colour again); *whole looks* records every light you
  touched with everything it shows, so the cue looks the same whatever played before it, but it also
  stops what earlier cues set from tracking through (a hidden block). It's each list's own choice
  (the Console's **Only changes** and Ctrl+K switch the list you record into). A new play starts on
  *only changes*: the Theatre template's, the one "These are my lights" makes for a play, and an empty
  list ticked "Run as a play". Lists from before, and lists of looks, record whole looks as they
  always did (or as the show's old Only changes switch says), so nothing you saved plays or records
  differently until you pick.
- **Move in black** (a play's settings, off until you tick it): a head that comes up in cue 12 at a new
  place, colour or gobo would swing there while it fades up, and the audience sees it travel in. With
  Move in black on, it gets there while it's dark: in every cue before 12 where it's out, it already
  takes the position, colour and beam it has in 12, so GO into 12 only brings its level up. A head
  that's dark when the cue starts moves right away; one that's still fading out in the cue waits until
  it's out, and then a second more (**after** _1_ s next to the tick, 0 to 60), and stays where it is
  until then. The move takes the cue's fade (or its own colour / position / beam times), so the motors
  go quietly. The cards say it: an **M** with a number on each cue that moves lights in the dark, its
  tooltip says which and for which cue (*Moves 3 lights (Spot 1–3) in black for cue 12*); the cue sheet
  says *moves Spot 1–3 in black for 12* under the cue's lights. It never moves a light that's lit: not
  one with any level of its own or of a cell in that cue, not one an effect of the cue runs on, not one
  another list or an effect lights when the cue starts (the M on the cue on stage turns dashed and says
  *lit by House lights*: it stays where it is, the next GO looks again), never a level, fog, haze, a
  machine or a winch, and never raw channels. A light that never comes up again stays put. It's worked
  out from the list, never stored in the cues: GO, Back, a jump, a GO in the middle of a fade and a
  reload all land on the same look, and Record and Update keep where a head is in its own cue, never
  where it's waiting for a later one. Shows from before have it off and play exactly as they did.
- **How far an edit reaches** in a play is said right then. An Update at cue 12 that changes cues 13
  to 17 too says *It tracks on into cues 13 to 17* with **Cue only**: one tap and the cues after it look
  as they did (what they had is written into cue 13, as a desk's cue only). The same for a cue recorded
  in between and a paste. Deleting a cue says what changes in the next one (*it loses what the deleted
  cue tracked into it*), and Cue only keeps the next cue's look. Moving cues says which ones look
  different now, with **Keep their looks**. Each is one Undo, and once something else changed the button
  does nothing (it says so). On the command line: `update cue only`, `update cue 12 cue only`, `record
  cue only`, `delete cue 31 cue only`, `copy cue 5 at cue 9 cue only`; without it the reply says how far it
  tracked. A copy brings only the cue's own values, so in a play it may look different where it goes:
  a paste says how many lights differ, with **As it played** (the look the cue had where it was copied,
  every light, like a desk's copy with status); typed, `copy cue 5 at cue 100.5 status`.
- **Block cues: tracking stops at the top of a scene.** Tick **Block: tracking stops here** in a cue's
  settings (or type `cue 20 block`, `cue 20 block off`) and an edit before it tracks up to it and no
  further: an Update in Act 1 that would have run on into Act 2 says *It tracks on into cues 13 to 19,
  up to the block at cue 20*, and cue 20 and everything after it keep their look. What would have
  tracked in is written into the block (so its card may say it sets more lights afterwards), and a
  light the edit brought up that had no level before goes out again at the block. Deleting, moving or
  putting in a cue stops there the same way. Naming a scene (*Starts a scene* in the cue settings, or
  `cue 20 scene "Act 2"`) makes that cue a block; untick it if you want the scene to track. The cards
  and Live's rows show a **B**, the cue sheet says *block* and its CSV has a Block column. Playing a
  block changes nothing: it's about edits, the look on stage is the same. The Theatre template's play
  tracks like this: its cues keep only what they change, each scene starts on a block, and it looks on
  stage exactly as it always did.
- **Part cues: two times in one cue.** A cue has one fade (and its colour, position and beam times)
  for every light in it. For "the sunset over 4 s, the side light 1 s later and quicker", split it: a
  cue that goes on to the next one at once (*Next cue: wait 0 s* in its settings), and that next cue
  with the side light, its own fade and its own delay. One GO runs both; the first keeps fading
  while the second starts. Worked example, cue 14 *Sunset* (4 s, the wash and the side light):
  select the side light, right-click cue 14, **Make a part cue…**, type `1 1` (fade 1 s, delay 1 s),
  *Make it*. Cue 14 now has the wash and *wait 0*, the new cue 14.5 *Sunset (part)* has the side
  light, fade 1, delay 1, and whatever cue 14 did after it (a GO, a follow). GO into 14: the wash
  comes up over 4 s, the side light starts at 1 s and is up at 2 s, and the play waits on 14.5 for
  the next GO. It asks for lights the cue sets, and not all of them; one Ctrl+Z takes it back; made
  on the cue on stage, the stage stays as it is. The part is a cue of its own: it shows on Live's
  list and the cue sheet, and a jump (or Back) onto 14 lands there and holds (the part waits for GO,
  as any follow does in a rehearsal jump).
- **A play** (the Theatre template, or "Run as a play" in a list's settings, which also makes it the
  list GO and Space play on Live; with no list picked for GO a play comes before a list of looks): a GO from any button,
  key, pad or phone is protected against a nervous double press (a second one within 0.3 s on the
  same list is ignored; the 0.3 s go by when you pressed, not when the computer got to it, so two
  GOs pressed a second apart while the page was stuck for a moment are still two cues, R52-9), "back to cue 9" shows cue 9 exactly as it plays from the top, and a
  GO during a fade never leaves a light stuck halfway. Record while a list is playing puts the new
  cue right after the one on stage (a cue between 20 and 21 at the tech), and GO carries on with
  what was next. A cue can play a cue of another list ("play cue House full of House lights"), so
  the house comes up at the interval whatever it was on (Back onto that cue does it again, without any machines). A cue can
  also **play a song** of the set (its actions: *play the song*, which one, and from its start or from
  one of its parts): for the two musical numbers, GO into cue 80 "Opening number" puts that song up
  and plays it, and its timed cues and effects run over the play (the GO bar doesn't count the song's
  lists as *also on over the play*). The play goes on with GO as ever; when the song ends its last
  look stays (or the set's look between songs comes up). Only a GO or a follow-on starts it: a jump by
  hand onto the cue, Back, or the song's own cues never do (a rehearsal jump doesn't start the music). Reorder the set and the cue still plays its song; take the song out and the action goes with it. For a play (cues
  with standby notes or follow-ons, or the list says so) the generated live page shows the whole cue list the way a play is run: number,
  name, fade, what follows and the standby note, the cue on stage lit and kept in view with the next two under it, the next one
  marked; holding a row jumps there (a tap doesn't, and it leaves no row in focus for a later Enter); from the keyboard (Tab to the list, arrows to the row) it's Enter held the same moment, a short Enter only says so, on a page locked for the kids too: the cue's look and what it switches (the house
  lights), but no confetti, sparks, flames, CO2 or fog burst from it, armed or not, also not from the
  lists it starts or follows on into, and no winch moves; the next GO plays on as usual (a follow
  or wait cue landed on this way holds, see Looks and plays). No number or letter keys (an a or a q brushed
  mid-scene started an effect), no Blinder, Drop or Tempo; Release all and Fade out want holding, and
  so does Release on the GO bar (a tap says so), and on Program's deck too (it sat right next to GO
  and was one click: the play went dark and the next GO was the Preset with its house lights). The
  keyboard and a screen reader release at once, as before. After a Release the message says what the
  next GO plays (*Once it's out, the next GO plays 1. Preset, from the top: it starts House lights*)
  and that GO says it again (*GO after Release: …*). No Auto GO or Tap there. The
  house lights get GO and Back. Any page can have one (Edit, Add, "A whole cue list").
- **Hold a running fade** ("stop, that's the level"): **Hold** on the GO bar of a play (or **H** on
  Live, unless a button of the page has H, or `hold` on the command line) freezes every running fade where it is: the cue fading in,
  a list fading out, a wait or a follow counting down. The button turns orange and says it's held
  (*aria-pressed*), and it's said: *Hold: the fades stop where they are. Hold again and they go on; GO
  goes to the next cue from here*. **Hold again** and every fade carries on from exactly where it
  stopped, as if the pause hadn't been (a 10 s fade held at 4 s takes its other 6 s). **GO** while
  held goes to the next cue from the look on stage (that cue's fade starts from there) and lets the
  other lists go on; Back, a jump and As it was do the same. Effects keep running while held (they
  aren't fades), and so do the master's fades. The page and the box hold at the same moment, so the
  wire shows exactly what the picture shows. Handy in plotting: hold where it looks right, then
  Record or Update stores the levels you see (while a fade runs they store where it's going).
- **The next cue, loaded** (tonight 15 to 17 are cut): pick which cue the next GO plays without
  touching the stage. On Live, **Pick next…** under Next on the GO bar lists the cues; on the play's
  list, **N** on a row (or its menu: right-click, the Menu key, Shift+F10: *GO plays 18. Storm next*);
  on the command line `next 18`.
  The GO bar's Next says *18. Storm* with **loaded**, the row says *next, loaded*, the cues it skips
  are crossed out (a screen reader hears *skipped*), and it's said: *Next: 18. Storm, loaded, it skips
  cues 15 to 17. The stage stays as it is; GO plays it*. That GO plays 18 as programmed (its fade, its
  actions, a follow after it), and from there the play goes on as usual; a follow cue on stage that
  goes on by itself goes to 18 too. Picking the loaded cue again (or the one that's next anyway) puts it back to the cue
  after the one on stage. Back, a jump and the list stopping forget it. It
  works on the last cue too (GO then plays the loaded cue instead of saying it's the end). Not kept
  over a reload: a reload lands on the cue on stage with the next one after it.
- **Go to cue 47 from the keyboard**: on Live, on a page that plays a play, type the number (a
  point for 47.5) and a field on the GO bar shows it (*Go to cue 47*); **Enter** or **G** goes
  there, Backspace takes a digit back, Escape (or 8 s with no key) lets it go. It's a jump like
  any other: quiet, nothing fires, no confetti, sparks or flames, and it's said: *Jumped to 47.
  Door slam. GO plays 48. Lights up* (with *(quiet: nothing fires on a jump)* when the cue has
  machines). A number the play hasn't is said too (*Show has no cue 99*). A cue picked with Ctrl+K
  goes the same way, said the same.
- **Cue numbers like the script's**: a cue recorded or pasted between 20 and 21 is 20.5. In a play, Record goes after the card you
  picked when that isn't the cue on stage (card 12 picked: 12.5; the play stays where it is), else
  after the cue on stage; the
  numbers stay with their cues from then on (on the cards, the GO bar, the cue sheet, the phone).
  Type a number into a cue's settings to set it: the cue moves to where that number says (0.5 goes
  before 1), and a number another cue has is said. Deleting, cutting or moving cues on the deck
  (Delete, Ctrl+X, Alt+arrows, a drag) keeps every other cue's number, like `delete cue 30` on the
  command line: after a cut at the tech cue 47 is still 47 (only taking cues off the end of a list
  numbered 1, 2, 3 leaves it that way). Once the numbers aren't 1, 2, 3 any more the
  list's menu has "Renumber the cues 1, 2, 3…", the only thing that renumbers.
  A moved cue keeps its number too, so after a rehearsal reorder the list can read 1, 3, 2. Then the
  move says so (*It keeps its number 3, so the list reads 1, 3, 2, 4* with **Number it to fit**), and a bar
  over the cards stays until it's sorted: *Cue numbers out of order* with **Number to fit** (only the
  cues out of place get a number in between, 3 put before 2 becomes 1.5, every other cue keeps its
  own, so the script stays right; one Undo) and **Renumber this list** (1, 2, 3 by place). In a play,
  the message about cues that look different after a move names them when their numbers run
  backwards (*Cue 3 "Scene 4 top" and cue 2 "Curtain up" look different now*), never "cues 3 to 2".
- **Scenes and acts**: a cue's settings have **Starts a scene** (*Scene 4: The forest*, *Act 2*). The
  name is a heading over that cue on its card, on Live's whole-list panel and on the printed cue sheet
  (the CSV gets a Scene column then). `goto scene 4` on the command line goes to the scene called
  Scene 4 (or "4. …"; with no number in the names, the fourth one), `goto scene forest` by a word of
  its name, `goto act 2` too; Ctrl+K finds the scenes by name, and the cues by their standby note as
  well. Going to a scene is a jump like any other: quiet, nothing fires, it holds there until GO.
  A phone remote says the scene too: the cue on stage with the scene it's in (*Act 1 · 2. Curtain up*),
  the next one with the scene it starts (*Scene 2 · 5. Night*).
- **Notes from the house** (the designer's, during a run): the note button at the top (next to the
  show's name; on a phone or a tablet held upright it's first in the ⋯ menu) or **Alt+N**, from any
  view, Live too. A small box opens in the corner with the cue
  that's on stage at that moment filled in (*at 14 Sunrise*) and the run (*Dress 2*); type
  *warmer, 3 s slower, add SL side*, Enter. Nothing on stage stops or changes, GO goes on. Untick
  the cue for a note about nothing in particular. **Notes** (the menu, or Ctrl+K "notes") has the
  list: time, run, cue, text. Name the run there (**This run**), tick a note off when it's done,
  show **Open ones only** or one run, double-click a note to change it, and the cue is a button that
  picks that cue in its list (it doesn't play it; Enter on the card does). **Print** makes a page per
  run with a tick box each, **Save as text** and **CSV** download them. They're kept in the show and
  in its file, apart from a cue's own Note: that's the operator's standby text on Live and the phone,
  the designer's notes are never shown there. A cue that's renumbered shows its new number in the
  list; one that's gone shows what it was (*15 Calm (gone now)*). Each note is one Undo.
  Deleting five cues or more at once (Ctrl+A, Delete), or every cue of a list that's playing, asks
  first (*Delete 15 cues?*, *Delete all 15 cues of Service?*); one or a few go at once, as always, and
  Ctrl+Z brings any of them back.
- **Fog and haze** run only in the cue that sets them (haze one cue started doesn't drift on into the
  next ones). For haze all night, put it in a list of its own: across lists fog and haze go by the
  highest, like intensity, so the moods' "no fog" doesn't stop it (and that list's fader turns
  the haze down). Haze recorded (or updated with U) into a cue of a play says so right then: "the
  next GO stops it", with **Keep it running**, which takes the haze (and the hazer's fan) out of
  that cue into a list "Haze" (a second hazy cue joins the one that's there) and starts it at that
  level, so it runs through the whole play until its Release. One Undo puts it back in the cue.
  Off on a fog or haze machine stops its fog too; a cue recorded while haze runs from
  an earlier cue doesn't take the haze with it; and Live shows "Fog on · Stop" while a cue keeps a
  machine running (it stops until the next cue).
- **A hazer is not a fog machine.** A fog machine makes thick fog in bursts, a hazer (a light with a
  haze channel and no fog channel) is made to run low for hours. So a show with a hazer gets
  **Haze** on its Live page (and on the phone remote): a tap switches it on at the show's level
  for the night, it runs until you switch it off, and **Haze level** next to it sets that level
  (25 % to begin with, kept with the show, no undo step for each move). The hazer's fan runs at half
  while it does. Its limit is how thick, not how long: a live button never hazes past **60 %**
  (the Haze level's top, and a hazer held up on a Fog button), changed with Ctrl+K "haze limit";
  the fog limit's seconds don't count it. Blackout pauses it (it comes back with the lights), going
  blind sends nothing, Release all and Ready for the next performance switch it off, closing the
  page puts it to 0 with the machines, and a reload carries it on (a cold start, the laptop
  switched on again, leaves it off and says so: nothing starts by itself on open). A show whose
  own list already hazes the hazer (the templates' "Haze") keeps that list's button instead. The
  Drop's burst fogs the fog machines only.
  **In a small room** (a living room fills in minutes, and the flat's smoke detector is close) the
  Haze button hazes a while and waits: 30 s every 5 min, over and over while it's on, the tile says
  "hazing, 12 s" or "next in 3:20". A show made with *These are my lights* and a **Small** stage
  starts like that; Ctrl+K "haze small room" changes it ("20 / 10": 20 s every 10 min) or, with 0,
  hazes all night as before (a hall). In *These are my lights* the fog row asks **Fog machine** or
  **Hazer** first; a hazer is then named Hazer and gets the Haze button.
- **Looks and plays.** In a list of looks (moods, a bar's or a church's buttons: picked by hand)
  a look sets the lights it names and leaves the rest as they are: "Hall" lights the hall, the
  church stays as it was (an effect on the church's lights keeps going too), and its card shows
  the hall lit and the church as outlines ("not in this look", where a dark light means "off").
  Fog and haze still stop with the next look. **Back** is one step back in either kind of list:
  the cue before, as the list builds it from the top, so what only the cue after it switched on
  goes out again (tapping an earlier look still just sets what it names). Back puts what the cue
  switches where it has it (the Preset brings the house lights up again), and fires no machines (nor does what it starts; winches stay put). In a play ("Run as a play"; a list with standby notes or follow-ons when it was opened) a
  cue is what the list adds up to at that point, so Back or a jump to cue 9 shows cue 9 whatever
  came before. A jump by hand in a play (a card double-clicked, Enter on a card, a row held on Live, `goto cue 9`
  on the command line, From the top) and Back land and stay: a cue that follows on or waits holds
  there until GO, so a rehearsal can sit on it and fix it. The GO bar says "held here, GO plays on",
  and GO plays the next cue as the follow would have. GO into such a cue runs on as programmed, and
  a chase or a list of looks keeps stepping by itself after a jump. The rule goes with the quiet
  jump (nothing fires, winches stay): a jump puts you on a cue, only GO plays the show on. A reload
  keeps a held cue held. A chase or sequence that steps by itself is built from the top like a
  play too, so going round comes back to step
  1's look.
- **A timetable** (the More menu, Timetable; Ctrl+K "schedule"; on a phone Live's ⋯): looks by the
  clock, the opening look at 17:00, the evening one at 21:00, everything off at closing, DJ night
  on Fridays and Saturdays (tap a day to pick just that one). It runs while the page is open (keep
  the tablet or laptop on, the tab open), and the Live header says what comes next ("Choir practice
  · tomorrow at 19:00"). It plays what came since it last looked: a tablet that slept through 21:00
  catches up when it wakes (at once, no fade from black), a look played by hand stays until the
  next time comes, and changing a time never switches anything by itself. "Everything off" fades
  the lists out; a blackout entry stays on until a "blackout off" (and any look tapped or played
  by the clock ends a blackout anyway). A new time takes the days of the one above it (another
  Sunday row for the church, not a daily one); right-click or hold a row to duplicate it or make
  it every day again, Del removes the row you're in. A club night past midnight: Fr and Sa at
  22:00, then a row at 04:00 with the same days closes those nights, Saturday and Sunday at 04:00
  (a row after midnight with days says **night**; tap it for **morning** if you really mean the
  early hours of the days ticked, the way it went before). The next-up chip on Sunday at 03:55 then
  says "in 5 min". A time can go by the sun too: "sunset, 30
  min after" moves with the seasons (a shop window or the church's floodlights at dusk all year).
  It's worked out in the app for the show's place: guessed from the time zone until you tap "Use
  this device's location" or type it in. A party tonight in the room the window show lights?
  Right-click the next-up chip (or Pause in the timetable): skip tonight (until 06:00), pause for
  3 hours, or switch the timetable off; what comes meanwhile is skipped, not played late.
  **Midnight** (a countdown party): tap **count down** on a row. Its time then takes seconds too
  (00:00:00, or 23:59:50 for a toast), the last minute counts down big over the screen (the last
  ten seconds bigger) and on the phones (the **Count down now** tile and the line under Next), and
  the moment comes on its second: a second and a half before, it's handed to the part of the app
  that sends the DMX (it runs on its own, so a busy page doesn't make it late), and the look or the
  list is played as of that second, so a fade or a list's waits start exactly then. It
  needs this laptop's clock to be right (its own time sync; a laptop that's a minute off is a minute
  off). When you or the clock are late, **Count down now** (the phone's tile, Ctrl+K, or right-click
  the next-up chip) counts ten seconds and fires it; its own time doesn't fire it again for ten
  minutes. A look the timetable puts on while the Autopilot runs holds it like one you tapped (GO
  goes on); a list it starts gets the stage to itself (the Autopilot's look fades out, nothing
  would show under its full levels) and the Autopilot goes on once the list ends or fades out.
  A laptop asleep over the moment (lid shut, charger out): a row counted down to more than 10 s
  late is skipped, and the app says it was missed; a list started more than 30 s late plays where
  it would be by now (the Burst, not the 50 s wait before it), or is skipped when it would have
  ended. A look still goes on at once, as before.
- **By hand**: the + next to the pages, **Colours and positions by group**, makes a page with a row
  for each group: its level, its colours, its positions, its effects. Tap one and it stays over
  whatever look you play, until you tap it again; another colour for the same lights takes its
  place. A bar says how many lights keep what you tapped, **Clear** (or Release all) lets go of
  them all. Single ones go on any page: **Edit, Add, Colour or position of a group**, with a key or
  a MIDI pad like every button.
- **For staff**: a page with just the looks in one go (the + next to the pages, Ctrl+K
  "staff", or the padlock's menu). It has no GO, no Next and no Auto GO: what's on, big, and
  Blackout. Lock it with the padlock (a tap asks: with a PIN or without; the digits show while you
  set a PIN, so a typo can't lock you out). Locked, only that page shows (also after a restart), the master
  slider, Release, Fade out, Release all, tempo, Tap and every level fader (lists, effects, groups) are out of reach (shown greyed,
  except a fader whose settings say **Works while locked**: the house lights for the video, or a
  master, as whoever set up the lock chose; the staff page's *Which looks* dialog offers the groups,
  a house lights list and the Grand master for it, a group or list called House ticked to begin with,
  on phones too), on stage there's no Blind button and the machines can't be armed (an ARMED one can
  still be made safe), so arm them before you lock, the staff page of looks has no GO to step into "All off", Blackout takes holding a
  moment (off is a tap; held Enter works too, Space stays GO), and the phone dialog only shows how many
  phones are on. Holding the padlock asks for the PIN (a wrong one asks again). Forgot it? Open the app's address with
  `#unlock` on the end and confirm: the show unlocks and the PIN is gone. A locked show sent to
  another device opens unlocked there.
  With more than four looks it asks which go on it (the church's own three, not the starters and
  Party): tick them, and the keys 1, 2, 3… go on those; the others stay in the show. In a play it's
  *Just GO for the play*: a page named after the play with its GO and its list. A laptop keyboard
  in reach of kids: the padlock's *Locked, keys do nothing (touch only)* makes the button keys do nothing
  while locked, only taps play (Space is still GO, Blackout still wants holding). With the phone
  remote on, the padlock's first item is **Lock for a party (PIN, keys do nothing)**: both in one.
  Locked, a key never switches on something that stays on: an effect, the Haze, the Autopilot or
  its energy are a tap on their button. And somebody leaning on the keyboard (eight different keys
  within two seconds, locked or not) gets **Lots of keys at once**: the keys wait until it stops, and
  **Put back what the keys did** undoes the looks kept meanwhile and puts Blackout, the haze,
  effects, the Autopilot and the grand master back as they were before the first of those keys.
- **When the lights stop getting anything** (the box's Wi-Fi drops, someone closes the box page,
  or it stops answering) a red bar says so at the top, with Reconnect when a tap can fix it. On a
  tablet or phone a box page that stopped answering is asleep (a tab off screen): the bar says so,
  with **Open the box page** and the Split View steps (see *Connect your LuxDMX*), and an orange note
  comes while it's still connected but in the background, when its reports come slow (or its page
  says it's hidden, a box firmware that reports that).
  While the box's window is trying again by itself there's no button; after 10 seconds the bar
  counts the time it's been trying ("trying again by itself (0:13)": a party Wi-Fi's drop often
  comes back within a minute, so waiting is usually the fix) with a quiet **Reconnect now** next to
  it. After a minute it says trying by itself hasn't helped, with **Reconnect** and **Nothing lights
  up?** (a window that hung or shows an error page never gets there alone, Reconnect opens it
  afresh; nor a box gone from the network while its window stays open and keeps reporting, a
  router restarting or a new address after a power cut).
  The same box added again at a new address (another venue's router gave it another one) is no
  alarm: a blue note says where it is now, and **Forget the old address** takes the old entry out of
  the show. Only a box added after the old address went quiet counts as that: two boxes that were
  connected together, or were both in the show already, are two boxes, even with the same name and
  universes (two stages with boxes straight out of the box). One of them going quiet gets its red bar
  and the top bar says **Box lost**, never "it's at the other address now". With newer box firmware
  each box says its own id (its factory MAC), and then that decides it: the same box at a new address
  is said as moved even with another name or other universes, and another box never is, however
  alike. Older firmware gets the rules above. A box that gets nothing
  is never covered by another box playing the same universes either: the red bar comes.
  Two boxes with the same name are said once when the second connects (*Two boxes here are called
  …*: give one another name in its settings, the Art-Net short name), and two boxes playing the same
  universes too (*both get the same lights. Two stages? Set the second box to other universes*). The
  boxes' list keeps saying it (**Same name**, **Same universes**) until it's fixed.
  Reloaded (F5 in it), the little window is taken back by itself within a few seconds. With two boxes it says
  which universes get nothing, and which box (by its address too when both have the same name).
  Once the box is back the bar turns green for 15 seconds, so a link that keeps dropping doesn't
  push the page up and down each time. Connected but **slow** (venue Wi-Fi: the lights get a look
  every second or so, a chase looks frozen) is said too, in orange, with how much gets through: a
  cable, or the box nearer the router, helps. When nothing gets through at all (a switch lost power,
  the Wi-Fi went without closing anything, the box doesn't answer) it says **Nothing reaches the box
  right now** with since when, and the top bar **Box lost**. Meanwhile the box is sent only the look it
  had (fog and the machines off), so when the network is back the first thing through is that look
  and then the newest one, not the looks of the last seconds one after the other. (The box's own
  page still sends one stale frame every 2 seconds while it waits; a firmware update stops that, see
  the open points in DESIGN.md. With that newer firmware the box page says the stall itself, after 3
  seconds without an answer, and since when: the bar comes sooner and stays one bar while the box
  page opens a new connection every few seconds.) When it's this computer that can't keep up (a 3D stage
  on a laptop without much of a graphics card takes everything, the box's little window with it), it
  says **This computer is too busy** instead, with **Show the stage in 2D** and **Draw it simpler**.
  With a thousand or more pixels in short bars the plan, one shape per pixel, is the heavy view:
  it says hiding the stage helps most, offers **Show the stage in 3D** instead of 2D when the computer
  has a graphics card, and never 2D. (Long strips, rings and matrices don't count: the plan draws each
  as one little picture, so a wall of them is light in 2D.)
  A box that can't take every frame (busy computer, slow Wi-Fi, 32 pixel universes through one box)
  doesn't slow everything down evenly any more: its pixel-only universes (strips and matrices with
  nothing else on them) go out every 2nd, 4th, 8th frame (down to once a second when it has to), while the dimmers, PARs, heads and the
  house lights keep every frame. An orange note says so (**can't take every frame**: how many looks
  a second the pixels get, and the others). It steps back up by itself once the box keeps up for a
  few seconds. The pixels play the same show, just fewer frames of it: a chase is where it should be,
  only less smooth. A pixel light on a universe with other lights keeps their pace.
  The DMX output strip under the stage says it in words: **Sending** (a green dot) only while a
  connected box plays it, **Not sent: Blind** or **Not sent: no box** (orange) when there's a look but nothing goes out,
  **Nothing lit** when it's all at zero, **Blackout: nothing lit** while Blackout is on (colours and positions may still go out, every light is dark); the universe's number (U0, U1) only when the show uses more than one, its detail
  in the title. After a restart, the
  same bar asks for the one tap that connects the box again while the show is locked or picked
  up. A tablet switched off and on again (within 3 hours, and only if no other tab is playing the
  show) puts back what was playing, at once, so the box gets the same look it has been holding and
  nothing dips. A song that was playing on the Timeline comes back too: the song that was up,
  playing on where it would be by now (a browser that restarted 20 s into the second chorus picks
  up 20 s further on, the cue for that moment on stage before the tap that connects the box, so the
  box never gets the look from before the restart), and Play pauses it rather than starting it over.
  A song that would have ended meanwhile stands at its end (and the look between songs, if the set
  has one). After a crash and Reload the same: the first frame is the song's cue for now, and the song runs on from that moment even while the speaker is still waking (its sound comes in where the song is). With nothing to put back
  it sends nothing until something plays. A reload keeps a waiting cue's countdown where it was.
  Left alone for weeks (a shop or Halloween window): a browser restart needs that one tap before
  the timetable reaches the box again (browsers only open the box's window from a tap). Until
  then the box holds the last look it had (its signal-loss setting, "hold" by default), so the
  window stays lit; closing the page sends the fog machines to 0 first, so a fog burst can't get
  stuck on. The same when the browser freezes the tab (the lid closed, the laptop going to sleep):
  fog and the machines go to 0, and when it wakes they come back where the show has them. A power cut can't do that: keep fog off unattended shows, or set that output to
  blackout on signal loss in the box's settings.
- **Living room** (the ⋯ menu at the top, or Ctrl+K "living room"): for trying lights out at home,
  every light goes to half at most and strobes only flicker slowly, whatever a look or effect asks.
  An orange badge next to the master says so while it's on; a click on it lifts it. This browser
  remembers it.
- **Limits that hold** (kept in the show, one Undo each): a group's menu has **Never brighter
  than…**: its lights stay at or under that percentage whatever a look, a flash or a blinder asks
  (blinders at 60 % in a small pub; the group's row says "max 60 %"). **Programmer fade…** (Ctrl+K
  "programmer fade") sets how long what you change by hand takes to get there: a colour, a palette,
  Full or Clear glide over up to 10 s instead of jumping (empty or 0: at once, the default).
  **Strobe limit…** (Ctrl+K
  "strobe") is how many flashes a second any light may do, for a photosensitive audience. It's a
  promise on what goes out: no light starts a flash sooner than 1 / limit seconds after its last one,
  whatever made it (a Strobe effect, a fast chase, a flash button tapped quickly, Blackout tapped on
  and off, a tempo that moved under an effect that has run all night). A flash here is a light's
  level jumping up by a quarter or more after it went down; one that comes too soon stays down
  until its time. The effects that flash the level (Strobe, Lightning, Block strobe) run at the limit
  when they'd be faster (an even beat of flashes, no longer on the music), and at 0 not at all. A
  light's own strobe channel is held to the part of its range that flashes that fast, assuming 1
  flash a second at its slow end and 25 at its fast end (most do 20 to 30; one that goes faster
  than that flashes faster in proportion, so check yours); a strobe channel set by number in All
  channels too (a shutter's number there is ignored while a limit is set). **About 3 a second is
  what photosensitivity guidance asks for**, and **every show has it unless it says otherwise**
  (since 1.20.0): a new show, the starter looks, a show file that has no limit in it. Live says it
  in a chip next to the others (*Strobe ≤ 3/s*, a tap changes it) whenever the page has a Drop, a
  Strobe or a strobing flash (not on a phone's narrow bar: Ctrl+K "strobe" there). Anything faster asks once more and says why: only when you know
  the room. 0 is no strobe at all (the other flashes then still keep 3 a second). Empty (or 20)
  takes the limit away, and the show keeps that (*no limit* is written into it, so it opens the
  same anywhere; the chip turns orange). A show file that sets its own limit keeps it. The limit
  holds every flash, so a look pressed twice within a third of a second, or Blackout tapped off and
  on, comes up on the third. A quiet room starts at 2 a second:
  a new show from the **Church** or the **Theatre** template, or *These are my lights* for a play.
  Those shows are quiet in another way too: the Live page the app makes for them puts **Blinder**
  (or All white), **Drop** and the group flashes that strobe on no key (the `'` for Drop sat right next
  to Enter), and Blinder and Drop want holding a moment, so a brushed key or a stray tap mid-prayer
  doesn't white out the room. Shows you already have stay exactly as they were.
  Lights with no strobe channel (LED bars, most cheap PARs) strobe by blinking their level, locked to
  the 40 frames a second that go out: always as many frames on as off (2 and 2 at a Drop's strobe),
  from 10 flashes a second at full down to 2, so the flashes are even instead of 2-1-2-2-1 (under a
  strobe limit each half is long enough for it: 7 and 7 at 3 a second).
- **Fade out** (on the generated live page, next to the masters): the end of a song, everything to
  black over 5 seconds; press again and it comes back, and so does the next look you play. Moving
  the grand master by hand takes over. A second press within 0.3 s is a double tap, not "back
  in" (Blackout the same, from any button or B). A reload in the middle carries the fade on from
  where it would be by now (or lands at the end if that time has passed), and the next press still
  brings the master back to where it was.
  Any button can do it (Edit, a "Blackout, tap…" button, Does: Fade out, and its time).
- **A phone as a remote** (Live, **Phone**; or the ⋯ menu): switch it on and scan the code with a
  phone. It gets the live page's buttons, faders, GO and Blackout, playing the show on this
  computer, so you can walk into the room with it. The page comes from your LuxDMX (no app on the
  phone, works without internet; the phone has to be on the box's network). It can only play, not
  edit. The Autopilot, its Energy and Haze (with its level) are buttons there like any other. The Blinder, Drop and fog buttons sit right above GO on the phone, Blackout takes holding
  it a moment, and the phone keeps its screen on while it plays. The laptop says when a phone
  joins, lists them, and can take one off (a guest who scanned the code). A phone that locks or
  loses the Wi-Fi lets go of whatever it held within a second and a half, and says which link is
  down. For a phone that comes back every week (the pastor's), tick "Keep it on with this code":
  the remote is on again after a restart, same code, so the bookmark on the phone keeps working.
  While the show is locked, phones get only the locked page, and its masters are greyed there too
  (a tempo tapped on the phone waits too, like Tap on the laptop).
  **What the phones get** (in the same dialog, without locking anything): pick the page they get
  (a "For the DJ" page of your own), and tick **A guest phone** when it's the DJ's phone and not
  yours: then it has the looks and flashes, but no Grand master, no Blackout, no Fade out or
  Release all, and none of the party's feel: Tempo and Tap, FX speed and size, Haze and its
  level, the Autopilot's energy (what a guest changes there stays changed after they've gone home,
  so it's **Tempo, FX and haze**, off unless you tick it; tick the ones you do want it to have).
  Ticked, the list of phones gets **Put back what phones changed**: the tempo, FX, haze and energy
  as they were when you switched the remote on, one tap. Never a machine:
  confetti, flames, sparks, CO2, a laser or a winch aren't on it armed or not, and its GO doesn't
  step onto a cue that fires one. The phone's own Blackout button is still drawn (that page is the
  box's) but does nothing on a guest phone unless Blackout is ticked. It's the show's setting, so
  it's there next week too; nothing ticked is your own phone, everything on it, as before.
  **Your own phone at a party with guest phones**: tick **This is mine** next to it in the list of
  phones. It gets everything (Blackout, the masters, the FX), the guest rules hold for the others.
  It lasts until that phone reloads its page (the box's remote page makes a new id each time; a
  reload of the laptop keeps it). A phone that isn't a guest's also gets the **Count down now**
  tile when a timetable row counts down (see *A timetable*): its line says when, the last minute
  in seconds.
  **Someone trying codes**: the box passes every phone's message to the laptop, wrong codes too, so
  the laptop counts them. A phone that tries five different wrong codes is ignored from then on (even
  with the right one); twelve different wrong codes from any phones in ten minutes and no new phone
  gets in for a minute (twice as long each time it happens again; the phones already in stay). A
  warning says so, with **New code**, which shuts them out for good. A phone still on an old code, or
  on another laptop's remote at the same box, isn't counted as guessing. The code stays four digits:
  the phone page on the box takes only four, a longer one needs a firmware update.
- **A set list**: one cue list per song. In Live, a cue list button set to "Make GO play it" (or
  the list menu on the GO bar) picks the song Space plays. Give a list a tempo (list settings,
  Tempo) and picking the song sets the show to it, so the chases are right from the first beat.
- **A light broke**: right-click it, *Broken? Another light in its place…* Pick the new one (or find its
  model), and the app says which address and mode to set on it. It keeps the name (unless it's
  another kind of light: a PAR replaced by a flame projector becomes Flame 1), the place and its
  part in every look, and no other light changes its address. Then try whether it lights up, and for a
  moving head line it up on marks.
- **A light whose type isn't in the file** (a file written by hand or by another program, or the type
  left out on the way): the show says it when it opens (*A light has a type "Club" doesn't carry: Mystery
  head (ofl:acme/mystery-head)*), with **Pick a type…**. The light stays dark, keeps its address and
  its part in the looks, and Fixtures marks it **type missing**; its channels still count for clashes
  (as many as its mode's name says, *12 ch*, else one). The chip opens *Another light for …* with the
  library's finder already looking for that model.
- **Many lights for another model at once** (the design was made with generic profiles, the venue has
  four of a real one): select them, right-click, *Replace the 4 selected with…* One pick for all; each
  keeps its address where the new one fits, or put them in a row from one address, and **Universe** puts
  them all on another one in the same step (empty: each stays on its own). Lights *not here tonight*
  are never in the way: their addresses are free. A table shows now and new before anything changes,
  names, places and looks stay, one Undo.
- **What a swap to another model keeps** (the rental company brought other heads): a gobo goes over by
  its name, not by its place on the wheel (Ring stays Ring on a wheel where it's the 7th slot; the same
  for a second gobo wheel and a light's colour and effect programs), a shared preset's gobo too. A
  channel set by number (a lamp or fan macro on *Control*) goes to the channel of the same name on the
  new light, else to the one channel that does the same job. Positions go by their angle, also in a
  position preset only a Live page button uses. The done screen of Replace (one light or several) says
  **What to check in the looks**: gobos the new light hasn't (and which one plays instead), wheel
  colours with no slot of that name (*Magenta: no slot on Other Spot 630, now UV*), channels set by
  number with no match, positions past the new head's reach, and effects that move by a part of the
  head's range on a head with another range (*17 % bigger*): **Move by the stage** there turns on
  *Effects move every head the same way* (Set up lights), so a circle is as many degrees as before. Each
  line says in how many cues, and one about cues has **Show them**: the dialog closes and the cue list
  shows only those cards, with a bar on top that says which they are (and how many in each list when
  they're in several). The arrows, Home and End go over those cards. **Show all** brings every cue back.
  A swap from the light's own Patch tab or a venue says the same in its message, and when a line is
  about some cues the message has **What to check**: it opens those lines with Show them. A CSV of the
  patch that swaps lights stays open on them after Apply.
- **A corrected fixture file** (the maker fixed a wrong channel order): bring it in under My fixtures,
  or open it in Add with *From a file*. When the show uses a type with the same id and other channels,
  or the file has another id (a QLC+ file for a type that came from a .json) and the show's lights use
  exactly one type of the same maker and model, it says *Acme Par 18 in this show is older* with
  **Use the new one here**: every light of it gets the
  new channels in place, modes by name, the values set by number go with their channel, one Undo. In
  Add the other choice, **Add it next to it**, adds it as "Par 18 (2)" as before. An Open Fixture
  Library .json doesn't say its maker, so the maker comes from the file's name as the library's site
  saves it (*american-dj_dotz-par.json*) or from the library's list when only one maker has a light of
  that name; neither: it comes in under *Imported* and isn't matched by maker.
- **Not here tonight** (the own PARs stay in the van, the venue has house PARs on their addresses):
  right-click the lights, *Not here tonight*. They stay in every look and effect, nothing goes out to
  them, their addresses are free (no clash with the house PARs), and they show dark and faded on the
  plan with a *not here* tag. *Here again* brings them back, one Undo either way. Effects run over
  the lights that are there: a chase over 8 bars with 2 in the van runs over the 6, no dark gap
  each round, and a wave or a fan spaces itself over them (so do the programmer's *Fan* and colour
  spreads). The looks themselves don't change; with everybody back it runs over all 8 again.
- **Venues** (three gigs a weekend, one show): the **Venue** button above the light list. *Save the
  patch as a venue…* keeps every light's universe, address and model (the house's 16-bit heads at the hall,
  your own 8-channel ones at the club) and which ones aren't there. Change the
  patch for the next place, save that too. Before the gig, pick the venue there and the lights go on its
  addresses and models (one Undo; overlapping lights are said). Switching is reversible: a light that's
  another model at the next venue keeps its looks from here with this venue (colours a white-only house
  light can't show, pixel looks, raw channels, its name), and they come back exactly as they were when
  you pick this venue again. Each venue keeps its own version of those looks: a change you make at the
  hall for its house PAR stays with the hall. That works for *Replace* too, before the new venue is
  saved: going back home without saving gives home's looks back untouched. A head swapped for one
  with another pan and tilt range (both types say their range; the built-in generic heads say a typical 540 and 270) gets its positions over by angle, so the
  beams land where they did; one past the new range is said, and a range nobody knows keeps the
  numbers as they are. Picking a venue while the show is on stage asks first: **Pick it blind** keeps
  the look on stage while you check the new patch (go on stage when it's safe), **On stage now** moves
  every light to its new address straight away. A venue that names a fixture type this show doesn't
  have (a hand edit, a type deleted) puts that light *not here tonight* there and says so, instead of
  sending a channel layout it doesn't have. The button shows the one picked last, with *(changed)* when the patch moved on
  since it was saved; going to another venue then asks whether to save it first. A light added after a
  venue was saved wasn't there, so at that venue it's not here tonight (the toast says how many):
  *Here again* and *Save the patch as … again* take it in. The printed patch and Check the patch leave
  out the lights that aren't here; the plan tags them *not here*.
  A venue also keeps **how the rig hangs there**: where each light is on the plan and on the 3D stage,
  how it's turned, *Invert pan/tilt*, *Swap pan and tilt*, the offsets and what it was lined up on, plus
  the 3D room, your trusses and the marks (camera views stay with the show). The house heads hang on the
  truss at the hall and on the floor at the club: pick the venue and they hang where they hung there.
  Changing any of that makes the button say *(changed)* like a new address does. A venue saved with an
  older version doesn't know the hang yet: picking it leaves the lights hanging as they are, until you
  save it again.
- **Focus at a venue** (45 minutes for patch and focus): position presets are the focus. The looks
  These are my lights makes and the templates point the heads by presets (*Stage*, *Audience*, or a
  *Chorus focus* the template made for a spot several looks share), so touching up 6 to 10 position
  presets refocuses every look. Each venue keeps its own: aim the heads at the hall, right-click *Singer*,
  *Update*, save the venue, and the club still has its own *Singer* when you pick it. A show of your own
  with plain numbers in its looks: Presets, Positions, the wand button (or Ctrl+K *Make positions into
  presets*). Every spot two looks or more share becomes a position preset named after the first look
  that has it (one that already gives the head exactly that spot is used instead), and the looks
  refer to it. Nothing moves on stage; Ctrl+Z takes it back. A spot only one look has stays a number.
- **Next to a house desk** (the house keeps the house lights, you bring the band's): Venue, *Next to a
  house desk…* (or Ctrl+K). Per universe:
  - **Priority** (1 to 200, 100 when not set) goes with every frame to the box and, through LuxDMX
    Link, out as the sACN priority. Where the box (or another node) merges by priority, the higher
    source gets the universe and the lower one waits; a house desk usually sends 100. Art-Net has no
    priority, so a desk on Art-Net doesn't see it.
  - **The house desk has the channels from …** sends only the channels below that one. A box set to
    HTP leaves the channels above to the house desk (each source counts only for the channels it
    sends). In LTP the newest frame takes the whole universe, so the two would take turns: set that
    output to HTP.
  - **The house desk has all of it** sends nothing on that universe; the box lets go of you after 4
    seconds and the desk has it to itself.
  Your lights on channels you gave away don't go out, and the dialog says which. What the box can't do
  (yet): give a house desk a range of channels in the middle of a universe you send to, or pick per
  channel which source wins (that needs per-channel LTP in the box's firmware). HTP between two
  sources mixes every channel by the higher value, pan and colour too, so never share a universe with
  moving heads. The honest best: one universe (one output) for the house desk, one for you, nothing
  shared. The settings are saved with the show, so check them at the next venue (the boxes' list
  says *Next to a house desk… priority, shared* while something is set).
- **Hand the box over** (a guest's laptop takes the stage): the boxes at the top (**Hand over**, or
  in the boxes' list on a smaller screen), or Ctrl+K "hand over". This laptop stops sending to every
  box at once, so the box lets go of it after about 4 seconds without a frame and the other computer
  has the lights alone. Blind isn't that: it keeps sending the look it froze, so the house laptop
  still holds the box. Handed over, the top bar says **Handed over** and a blue bar says so too;
  what you do shows on the stage here only (Blackout as well), nothing goes on stage by itself (a
  timetable, a restart), and a reload of the tab stays handed over. **Take it back** (the top bar's
  button, the bar, the boxes, Ctrl+K) asks first, then goes on stage with the master faded up from
  dark over 3 seconds, never a snap from the guest's look to yours. Ask the guest to stop first: if
  their laptop still sends, the box gets both.
- **A device's own page** (its settings, firmware, RDM): each box's pill at the top has a small
  arrow-out-of-a-box link, *Open <box>'s page*, that opens `http://<its address>/` in a new tab.
  With two boxes or more, or nodes LuxDMX Link found on the network, the arrow button next to the
  boxes (**Their own pages**; in the boxes' list on a smaller screen) lists them all with address and
  state. An OpenFireworks fleet master Link found is there as *OpenFireworks fleet master: arm the pyro
  nodes there*, its page is where the nodes are armed. The ⋯ menu has the same list (a phone's bar has
  no room), and Ctrl+K finds *Open <name>'s page*. They're real links: a middle-click or a long press
  works as anywhere. Not shown on a page locked for the show, in play only, or to a guest who may not
  touch the boxes (a box's page has its settings), and never on the phones' remote page. A node
  without a web page just doesn't answer. An RDM light has no address of its own, so it has no link.
- **Two stages, one laptop: one box only.** With two or more boxes in the show, **Hand over** asks
  *Every box* or *Only <box>*, and each box's ⋯ in the boxes' list has the box on its own: **Hand
  over this box** (the guest band on stage B gets it, stage A goes on), **Blind for this box** (it
  keeps the look it had, the other stage follows what you do), **Blackout this box** (its lights dark,
  the grand master and the other stage untouched). Its pill says *handed over*, *blind* or *blackout*,
  and the top bar **Partly on stage** (hover it for which box and why). Back (**Take this box back…**,
  asked first, or **On stage again**) fades its lights in from dark over 3 seconds. The plain Hand
  over, Blind and Blackout still mean every box. A blackout darkens the box's universes: a second
  box playing the same universes goes dark too, and the message says so (set the boxes to their own
  universes, as the *Same universes* note asks). One box's blackout doesn't touch pyro: that goes
  through Link and stops with the show's Blackout. A reload of the tab keeps what each box was.
- **Two computers, one box**: two laptops sending to the same box fight. The box merges them (HTP:
  your look stays mixed under theirs and your Blackout does nothing; LTP: the newest frame wins and the
  lights flicker between the two shows). What the app sees is only this browser: two windows or tabs
  of the app here sending to the same box get a red bar (*Another window sends to … too*) with **Hand
  it over** and **Take it** (that window hands it over and says so), and the *Send to the stage?*
  question names the other window. **Another laptop** (R63-2): the box counts the computers that
  sent it a frame in the last 5 seconds and says so ten times a second. With a box page that passes
  that count on, both laptops get a red bar, *Another laptop is also sending to <box>: the box gets
  both, the lights flicker between the two* (or *it mixes them* when the box merges), with **Hand it
  over** (this laptop stops sending, you keep working on the stage here; with two boxes or more, that
  box only). To keep the lights, ask the other laptop to press Hand it over: it says the same there.
  Blind isn't enough, it still sends the look it froze. A laptop that connects while another sends
  is told in the *Send to the stage?* question (*Another computer sends to <box> right now*), and
  Take it back says it too. The bar goes once the box has had nothing from the other one for 5
  seconds. A fresh page that hasn't played anything yet sends nothing, so it isn't counted. What's
  still open: the box page that passes the count on isn't in the firmware yet (the app is ready for
  it; until the box has it, nothing is said and it works as before), and the box counts by address,
  so two browsers on one laptop count as one. Until then: agree who sends, and use **Hand the box
  over** at the changeover.
- **Guest mode** (a festival stage: a band's own lighting person at the house laptop): between full
  access and the locked staff page. The padlock on Live (*A guest at this laptop*, **Guest mode…**),
  the ⋯ menu or Ctrl+K "guest"; in the dialog, *A guest lighting person*. You tick what the guest may do: busking is always in (looks, colours,
  effects, the Live page); **Record their own cues and lists** (on by default; Record goes into a list
  *Guest* made for them, never into yours); **Change and delete the house's lists**, **Patch** (lights
  added or removed, their type, mode, universe, address), **The boxes and their outputs** (sACN
  priority, the house desk) and **Safety settings** (strobe and fog limits, the lock's PIN, the
  timetable) are off by default. The show as it is now is kept as the **house version**: named
  (*House Fri 26 Dec*), pinned in Versions, so it never goes for the limits however many guests edit
  the show (a pinned one already there is offered again: *Come back to "House Fri 26 Dec"*). A **PIN
  to end it** (3 to 8 digits, only its hash is kept) keeps a guest from ending it. A guest's undo
  starts there, it doesn't reach your work. While it's on, the top bar has an orange **Guest** chip
  (its tooltip says what the guest can do). What the guest may not change is put back as the house
  had it right after the change, and said (*Guest mode: the patch stays as the house has it*); moving
  lights on the plan, naming them and the guest's own lists are theirs. Adding or removing a box,
  deleting a house list and locking with a PIN are refused where they're tried, and a guest's file
  that names other boxes plays on the house's without asking. A guest's own show (their file) is
  theirs; only the boxes stay the house's. **End guest mode** (the Guest chip, the padlock, the menu;
  with the PIN when there is one) opens the house show again if the guest opened their own, puts the
  house version back as one step and keeps the guest's show in Versions (*Before going back to …*);
  on stage stays as it was. **Undo** on its message brings the guest's show and guest mode back. A
  reload or a power cut comes back in guest mode. Versions has **Pin** and **Unpin** for any version;
  the one guest mode comes back to can't be unpinned while it's on. The house show is protected
  everywhere while a guest is on: its card in Shows has no Delete and no Rename (an orange *house
  show* chip instead), deleting another show never takes the house version with it, a backup or a
  show file of it only offers **Keep both** (never Replace it), and **Go back to this** in Versions
  is refused for it. If the browser cleared the house version (Chrome short of disk, a private window
  reloaded), guest mode says so at the start and guards the show as it is from then on; **End guest
  mode** with the PIN always ends it, says nothing could be put back, and leaves the show as it is.
  In a private window, starting guest mode warns that the house version lasts only while the page is
  open.
- **Sunday volunteer: play only** (a church with a rota, a school play run by a parent): one
  switch, nothing to tick. The person in charge opens it from the padlock on Live (**Sunday
  volunteer: play only…**), the ⋯ menu or Ctrl+K "volunteer"; it's also the first choice in the guest
  dialog (*A volunteer who plays the service*). **Who to ask for changes** (optional, *Tom*) and a **PIN to end it**.
  From then on: Live only (no Program, Timeline or Console tab, no Edit, no Record, no Ctrl+K, no
  designer's notes), bigger buttons (at least 180 px, whatever the size slider says), and a line at
  the top of Live: *Play only. GO (or Space) plays the next look, the buttons play the looks. Nothing
  in the show can be changed here. Ask Tom for changes.* The top bar has an orange **Play only**
  chip. Shows still opens another show (the Christmas one) and saves files and backups, but has no
  New show, Open a show file, Open a backup, Versions, Rename, Duplicate or Delete, and nothing
  dropped on the window opens. It doesn't record: anything that would change the patch, the cue
  lists, the boxes or the safety settings goes back as it was, on any show, with *Play only: the
  patch stays as it is. Ask Tom for changes.* It comes back after a restart. The person in charge
  ends it with the **Play only** chip, the padlock or the ⋯ menu (**End play only…**) and the PIN; a
  wrong PIN changes nothing. Nothing is kept or put back when it ends, because nothing could change.
  Versions and the *changes since "Normal Sunday"* line are for the person in charge: they don't
  show while it's on.
- **A class handout** (a lighting class, every student on a laptop of their own): the teacher opens
  the show they built, then the ⋯ menu (or Ctrl+K "handout"): **Save as a class handout (no box,
  limits locked)…** asks for a **teacher's PIN** (3 to 8 digits) and downloads
  *<show> <date> handout.luxdmx.json*. Your own show stays as it is. In the file: no box, and the
  strobe and fog limits the show has now (never looser than the defaults, 3 flashes a second and 30 s
  of fog in 5 min). On a student's laptop it opens like any show, with an orange **Class handout**
  chip at the top. It plays on the 3D stage only: **Add LuxDMX** and **On stage** say *This is a class
  handout: it plays on the 3D stage. The teacher's laptop plays the real lights.* and do nothing, and
  nothing goes to any box, whatever plays. The strobe limit and the fog limit can be made stricter
  but not looser (*the teacher's strobe limit (3 a second) stays*), and a student's saved copy keeps
  all that. The **Class handout** chip and the teacher's PIN end it on that laptop (a wrong PIN changes
  nothing), then it's a normal show. Their files come back into yours with **Bring in from another
  show**. It keeps honest people honest: someone who edits the file by hand can take the lock out.
  An older app refuses the file instead of opening it without the lock.
- **Lock, guest mode or play only: which one?**
  - **Lock** (the padlock, *For staff*): for someone who should only press a few looks. One page of
    big buttons, no GO, Blackout takes holding. A bar or a shop's staff, a kids' room.
  - **Play only**: for the volunteer who runs the whole service from the order of service. GO and
    every look on Live, nothing they can break. The pastor's "no surprises" setting.
  - **Guest mode**: for another lighting person who wants to do their own thing (a visiting band at
    a festival). They can record their own cues and lists, the house's stay safe, and ending it puts
    the house show back as it was.
- **A guest's show on the house rig**: their file has their lights at their addresses, the house has
  its own. Open their file (Shows, **Open a show file…**): when it has other lights than the show that
  was open, the *Opened* message asks *play it on that rig?* with **Fit it to the rig here…**. Also in
  Shows (**Play it on another show's rig…**, while another show here has lights) and Ctrl+K "fit".
  A table: each of their lights and the house light it plays on, proposed by name first, then by kind
  (a PAR on a PAR, a head on a head; a near kind when the house has none: a bar or a dimmer for a PAR)
  and place, left to right row by row, spread evenly (2 PARs on 4: the outer ones). Each row can be
  changed, or set to *(left out)*; one house light plays one of theirs. Beside each row, what that house
  light can't do of their looks (*colour (in 6 looks)* for a PAR on a dimmer, position, beam, strobe,
  pixels, fog). **Fit it**: their lights take the house light's type, mode, universe, address and how
  it hangs (place, turn, inversion), their looks go with them as a type change carries them (colours
  refitted, a colour temperature as a colour and back, positions by their angle, so a 360° head's
  90° right is 90° right on a 540° one too). The ones left out stay in the show as *not here tonight*,
  with their address and their part of the looks, and get nothing; the tick **Take the … left out out
  of the show** removes them instead, after asking. The house's other lights come in too (dark in their
  looks, untick it to leave them out), so the patch is the house's, and the house's 3D room comes along.
  Before any of it the show's own patch is kept as a venue (*Home*, or the venue it was on), and the
  house's patch is saved as a venue with the house show's name: the message says what was carried,
  left out and lost, and **Back to Home** (or Fixtures, *Venue*) puts every light back as it was at
  home, looks included. One Undo takes it all back. It's the guest's show that changes; the house show
  stays as it is.
- **Edit off stage** (Program, next to Update, or right-click a cue): change a look while another one
  plays. Program shows the look you're changing, the lights go on with what's on stage, also when you
  go to Live and press GO. *Save it* stores it (U does the same while you edit off stage, never the
  cue on stage), *Leave* keeps it as it was. Record waits until you're done. A reload of the page keeps what you
  were changing, and so does starting on another look (the message has *Go on editing*). Colours
  you set by hand on stage and didn't record come back after a reload too.
  **Saving never changes the stage** (the blind rule, as on a desk's blind). When what you saved
  reaches the cue on stage (you changed that very cue, or in a play it tracks on into it: notes on
  cue 1 while cue 3 runs and cue 2 and 3 don't set that light), the lights you touched keep what
  they show until that list's next GO, Back or jump, which play the cue as it is now. The bar warns
  before you save (*This tracks on into "Window", the cue on stage...*) and then has **Save cue
  only** too: the change stays in the cue you edit, the cues after it look as they did. The message
  after Save says how far it tracks (*It tracks on into cues 2 to 3*) with **Cue only**, and what the
  stage did (*"Window" is on stage and keeps its look until the next GO*, or *The stage didn't
  change*). When it was the cue on stage itself the message has **Fade it in (3 s)** to show it now
  without a snap. Something else that changes the cue on stage meanwhile (an Update on stage of the
  same lights) shows those lights as the cue has them then; a reload of the page plays the cue as it
  is.
- **New off stage** (Program, next to Edit off stage, or Ctrl+K "New look off stage"): build a new
  look without the room seeing it, the band still on the look that plays. Program starts from dark
  (always, whatever is on stage), the same bar says *New look off stage*, and you set lights and try
  effects as usual. *Save as a new look*, or Record, puts it in the open list as a new cue (in a play
  that's running right after the cue on stage, so GO plays it next; otherwise at the end), named
  from what's in it. Nothing is fired: the stage, and colours you set by hand on it, stay as they
  were. The message has *Show it now* to put it on stage, or fire it later from Live. *Leave* drops
  it (*Get it back* in the message), Update stays off while you build it, a reload keeps it, and one
  Ctrl+Z takes the new cue out again.
- **Another show while this one lights the stage**: it asks. *Open it blind* keeps the lights as they
  are until you send the new show to the stage, *On stage* goes dark until you play something.
- **Autopilot** (Live, on the GO bar; the first button on a DJ's Live page; on a phone also in the
  bar at the bottom and on the phone remote): one tap and the looks change by themselves on the
  beat. It plays the first look if nothing is on, changes every 4 bars, and listens to the music
  (♪) when the browser lets it, or runs on the show's own tempo when it can't (no microphone, or
  pressed on the phone before the laptop's microphone was ever allowed); a MIDI clock or a song
  that's playing keeps the tempo as always. It says in one line what it does. Tap again and it
  stops, the look stays. It never starts by itself: a DJ show opens dark with it off, and a reload
  only carries on an autopilot that was already running. Next to it while it runs: how often
  (**Auto GO**, every 1 to 32 bars), its **Energy** and which looks (*all*). Energy: *by the music*
  (with ♪: calm looks in a breakdown, big ones on the drop, below), *every look in turn*, *calm*
  (only the calm looks, twice as many bars between changes: dinner) or *party* (the big looks, half
  as many bars). The **Energy** button on the page and the phone goes round by the music, calm,
  party.
- **Auto GO** (Live, next to GO, in the Autopilot's group): steps through the list on its own every 1 to 32 bars, on the
  beat, and starts over at the end. The bars count from **the 1** (see Follow the music: your press,
  the MIDI clock's Start, or the music's own guess; a song on the timeline knows its first
  downbeat). The Autopilot is Auto GO with the music's energy and a first look in one tap.
  **By the music** (the Energy pick beside it, with ♪ on): it goes by what the music does. In a breakdown a
  calm look on the next bar, and twice the bars between changes (a slow calm wash); in a build and
  after a drop half of them; on the drop itself a big look on its first kick, not a bar later, and
  the drop is taken as bar one. Which looks are calm, medium or big: the *all* list, per look (a
  DJ's show from These are my lights has them set; untagged looks go by how bright and busy they
  are). Ticked there too: *On a drop, the Drop's hit too for a bar*. The music only decides what
  is picked when a change is due, the same music plays the same looks. Until ♪ hears something,
  every look in turn.
  A GO by hand in between doesn't get stepped over half a second later: the next automatic one
  waits for the bar after. A look picked by hand (the first dance) stays: Auto GO *waits* on it
  (said next to it) until the next GO. The screen stays on while Live shows and while anything runs by
  itself (Auto GO, the song, the music, a fog timer), in Program too, and on stage while any list
  runs, whatever the view.
  The small *all* beside it opens the looks it goes through: tick them, or take *The calm ones* for
  dinner and *The big ones* for the party. GO by hand still plays every look.
  **Release** switches it off too, and the message offers the way back to the look that was on.
  The tempo can also be typed in: Ctrl+K "tempo" (or "tap"); on Live the key for Tap is **N**.
  Every Tap does the same thing from wherever it's pressed, the phone remote's too: it sets the
  show's tempo, or, while ♪ listens, it corrects the music (see Follow the music) without touching
  the show's saved tempo; while a song plays or a MIDI clock with a Start runs it says so on the
  laptop and changes nothing (a clock with no Start: it puts the beat on the clock's nearest tick,
  see Follow the MIDI clock). A tapped tempo is saved with the show but makes no Undo step and no
  version: a night of taps doesn't bury your edits.
  On a phone **Tap** is right beside it, with the tempo on it: tap along with the song. Every Tap
  (the GO bar's, the top bar's, a Live button, its key, a MIDI pad) counts the moment your finger
  comes down, timed by the press itself, not when a busy page got round to it. (The phone remote
  still counts its taps on the lift, until the box's next firmware.) Tap goes by
  the middle gap of your last taps, so one tap the page was slow to take (or one you missed) doesn't
  throw the tempo; a pause of two seconds starts a new count. The beat moves onto your tap over
  about the next beat, so running tempo effects don't stutter while you tap along.
  Who sets the tempo, first come first: a MIDI clock that's followed, then the music (♪, once it
  found a tempo), then a song playing on the timeline, then the show's own. Only that one moves the
  beat: the microphone hearing the PA while the DAW's clock runs moves nothing.
- **Highlight** (the sun in the programmer): the selected lights go full white so you can see which
  one is which in the room (with cells picked: just those cells, the rest of their light dark). Not
  recorded.
- **Program from the keyboard** (not while typing in a field): 1 to 9, 0 and F set the selected
  lights' level, **R** records, **C** clears the programmer, **U** updates with what you changed,
  **H** highlights. U goes exactly where the **Update** button goes (its label names the cue): the
  look you're changing off stage (that's its Save); else the card you picked, with *Cue 3 "Window" is on
  stage* in the message when that's another cue; else the cue on stage of the open list. While you
  build a new look off stage it does nothing and says why. After a GO or a look tapped on Live the
  picked card follows the stage, so Update goes into the look that's playing. The Console's Update
  and the command line's `update` stay with the cue on stage of the list Live plays. U (or Record) pressed while a cue is
  still fading stores where the fade is going, not the level it happens to be at: "warmer" 3 s
  into a 10 s sunrise changes the colour, and the cue still comes up to full. The button and the
  messages name the cue by its number too (*Update 30.5 "Song 20"*, *Cue 30.5 "Song 20" updated
  with your changes*): copies share their names, the number says which one it went into.
- **Fog** buttons only fog while held, and switch off after their maximum even if you keep holding.
  A **fog timer** (Live, Edit, Add; or right-click the fog machine) fogs a few seconds every few
  minutes, with its own button. A burst is at most 60 s, the pause at least 15 s and as long as
  the burst, and a new timer waits for you to switch it on.
  **Fog limit** (Ctrl+K "fog limit", kept in the show): the machines fog at most **30 s in any 5
  minutes** unless you set another (type "60 / 5", or 0 for no limit). Every press counts, the Fog
  button held, the Drop's burst, a MIDI pad, pressed again and again: over the limit a press is cut
  short (*Fog for 3.0 s only*) or held back (*Fog holds back ... Again in 2 min*), and the button says
  *rests N s* until it can again. The limit holds on what goes out, whatever asks for the fog: a look
  with fog in it left up, a fog timer, a Timeline song, an effect, the programmer, the buttons all
  count in the same seconds per machine. Once a machine has had its share its fog channel gets 0
  until a few seconds are free again (as the oldest fog leaves the window), Live's header says
  **Fog held: at its limit** and a toast says it once (*Fog held back: 30 s in 5 min is its limit,
  whatever asks for it*). A clock skipped while it fogs counts in full. Hazers
  aren't counted: they have the haze limit (above, A hazer is not a fog machine).
- **Blackout** puts a pink frame round the whole screen while it's on, so it's never missed. In
  Live it's the button on the GO bar (and B on the keyboard); elsewhere the top bar's. Whichever
  you pressed (also Ctrl+K "Blackout on", the console's `blackout`, the phone remote, or Enter held
  on a locked page), Put back (below) takes it back. **GO (or Back) in a play while Blackout is on
  ends it**: the master comes up from dark with the cue's own fade (a cue with no fade: over 1 s),
  never a snap of the whole look, and it's said: *Blackout ended: 2. Curtain up comes up over 8 s*.
  While it's on, Live's GO bar says *Blackout on: GO ends it, … comes up over its fade*. A list of
  looks (busking) is as before: the look you press shows. A light without a dimmer (a small
  moving head in its short mode) goes dark by closing its shutter. It can't fade, so if it has a
  mode with a dimmer, take that one.
- **Warnings stay put.** A message that something went wrong (the DMX output hit a problem, a MIDI
  controller unplugged, an effect that can't run, the sound or the music input gone) sits in its
  own orange row above the ordinary messages, read out at once by a screen reader, and the next
  "Recorded" or "Saved" doesn't push it away. It goes after its time, or with its ×.
- **Messages with a button** (Cue only, Undo, Keep it running): the pointer over the message or the
  keyboard in it keeps it there until you leave it. **Alt+M** puts the focus on the last message's
  button, and brings that message back for a minute after it went; F6 reaches the message box too
  while it has a button, and Escape (or pressing the button) puts the focus back where it was. On
  Live, Enter presses it (Space stays GO). A screen reader hears every message: the box and its
  two live regions (warnings read at once, the rest politely) are always on the page, empty and out
  of sight when there's nothing to say.
- **A wrong press** on Live: **Backspace**, or the curved arrow next to Back, brings the stage back
  to how it was before it, over the back time (below, 1 s unless set): the looks, the effects, what you tapped by hand, the
  master, Auto GO and Blackout. If you only moved the master since, just the
  master goes back. Press it again and you're back on the one after: Backspace goes between the
  last two, like a TV remote's last channel (R45-9). **Shift+Backspace** goes further back, a step
  at a time (the last twelve). Neither goes back to the dark the night started with: there it
  says so (B blacks out). It never
  changes the show (that's Ctrl+Z), and flames, confetti and sparks never fire from it. Fog you
  held, the tempo and the list levels stay as they are, and while a song plays it's off: the song's
  clock has the lights. A staff page of looks (no GO) has it too, locked or not: **As it was** next to
  Blackout, and Backspace, with *Before: Welcome* under Now saying what comes back; locked, Ctrl+Z
  says that's the way back (the show itself can't change). With *touch only* the key does nothing,
  the button still works. A look pressed by hand while a song plays goes up, and a message says
  when the song's next look on that list takes it back (in so many seconds), with **Pause the song**
  to keep it: the song looks the same at every moment however often you play it.
  Ctrl+Z on Live doesn't take cues out of the show (three of them took the finale out of a play
  mid-show): it says to do that in Program. Other steps, a button added to the page say, undo as usual.
  The top bar's Undo arrow, the phone menu's Undo and Ctrl+K "undo" do the same (R45-1). In Program
  an Undo that would take the look on stage (or the whole list it's in) out of the show asks first
  (*Undo takes "Warm" off the stage*); Cancel leaves everything as it is. Said yes, its lights go
  out, and a Redo right after puts it back in the show **and back on stage**. An Undo that takes back
  a Record in Program doesn't ask: the look goes back into the programmer, the stage stays.
- **Keep what's on stage as a look** (R45-3): **K** on Live (or Ctrl+K "keep"). The look on
  stage with everything pressed over it (a colour on By hand, a running effect) goes at the end of
  the list Live plays as a new look, named after what's in it, on the page with the next key. The
  stage doesn't change; Undo takes it back. A play's list doesn't take it (record those in Program).
- **Looks on the beat** (R45-8): the GO bar's **Now** button goes round *On the bar* and *On the
  beat* (on a phone, Ctrl+K "looks"). Then a look pressed waits for the next bar line (the 1 the bars are counted from: BarOne,
  the music or a MIDI clock set it) or the next beat, its tile saying *NEXT BAR*; pressed again
  while it waits, it doesn't go. The same press at the same moment of the beat clock always lands
  on the same beat. This browser keeps it.
- **Back after a wrong GO** (the Back arrow, `back`, a Back button, the phone's Back) goes to the
  cue before in the show's **back time**: 1 s unless you set it (Ctrl+K "Back time", or type
  `back time 2`), so GO into the blackout by mistake and Back has the scene up again in a second,
  not creeping up for the earlier cue's ten seconds. *As it was* (Backspace) takes the same time.
  Set it to `cue` and Back takes the earlier cue's own fade, as it did before 1.12.0; *As it was*
  then takes 1 s (it can put several lists back at once, so no single cue's fade fits).
- **Somebody else takes over**: **Hand over to somebody else…** (the padlock's menu on Live, or
  Ctrl+K) says which list Space and GO play, what plays, what comes next, every other list that's
  on too (GO doesn't step through those), the songs of the set and the keys that work on that
  page. From there you lock the page, dim the screen for a dark booth, print it as a sheet with all
  the looks, or save the show (with its songs, when it has any) for their laptop.
- **An installation handed over to the client** (a bar, a shop, a church; R34-7): the same dialog
  has **Print the sheet for the client** (also Ctrl+K "install"), written for people who know
  nothing about lighting: their buttons page by page with what each does (or the looks, when no page
  has buttons), the timetable as a table (times, sunset ones with today's time, the days, what
  happens) and how to skip tonight or pause it, what to do after a power cut or a restart (open the
  app, tap Connect; the timetable then puts on what should be on), the app's address with a QR code
  and the boxes' addresses, the lock, and who to call. It's honest about the power cut: today the
  lights need the page open and one tap; after a power cut the box starts with nothing to send. A
  look the box plays by itself at power-on is a job for the box's firmware, not there yet; until
  then LuxDMX Link on a small always-on computer is the way for an install that must come back with
  nobody there (it connects without a tap). It also says plainly that the padlock (with or without a
  PIN) is a child lock, not security: anybody who knows the `#unlock` link from this guide opens it.
  **Who to call** is a text field above the button, kept in the show (`settings.contact`, FORMAT.md),
  so the next print and the show file have it too.
- **Lock it for the service** (the padlock on a live page: a tap asks with a PIN or without): only playing is left, no Program, no
  editing, no tempo, no page menu, no rig (RDM). Unlocking takes holding the padlock for a second, so a stray tap
  can't do it. The show keeps only a hash of the PIN, so the show file doesn't give it away (it
  can't be shown again either: **Lock with the PIN…** with nothing typed keeps the one it has,
  **Lock without a PIN** drops it). Locking and unlocking aren't undo steps: Ctrl+Z after unlocking takes back what was
  done, it doesn't lock again. Changes made in Program that weren't recorded show as a banner on Live, with Clear.
- **The live page** works with a touch screen, the keyboard (letters on the buttons, Space for GO, B for blackout; on the generated page `;` is Blinder, `'` Drop and J a Strobe that keeps the lights' own colours, every group flash gets a letter)
  and MIDI pads and faders. **PageUp / PageDown** go to the page before or after (round at the
  ends; a fader in focus keeps them for itself, and a page locked for the service stays put). A
  key or a pad nothing on the page on screen has plays it on the first other page that has it,
  like a desk's fixed buttons: 1 to 0 for the looks still work on a Ballads page with none of its
  own. B stays Blackout unless the page on screen took B itself; **held** (longer than a moment) it's
  dark only while you hold it, a quick tap still switches. **The busker's keys** (R45-3, R45-4), on
  every Live page, the help sheet (?) has them all: **1 to 0** the first ten looks, **Shift+1 to
  Shift+0** the 11th to the 20th (their tiles say ⇧1 to ⇧0), **` held with 1 to 0** (` is the key
  left of 1) the 21st to the 30th and **` with Shift and 1 to 0** the 31st to the 40th (tiles `1 and
  `⇧1), **P** the Autopilot, **M** follow the
  music (♪), **K** keep what's on stage as a look, **J** the Strobe in their own colours (held). The
  generated page never puts a list or an effect on those, and has an Autopilot button (on P) on any
  page of two looks or more, except in a quiet room. On **By hand** the first row of groups has its
  colours on **Q W E R T Y U I O** and its positions on **A S D F G L**; the main page doesn't use
  those letters for much, so they reach By hand from there too. **Previous and next page** (Edit,
  Add) puts the same as two buttons on a page, for a pedal or a pad to learn.
  **A big page of looks on a laptop** (24 looks or more on the page, wider than a phone): Blinder,
  Drop, Strobe, Blackout and the grand master move into a bar along the bottom right, so they're in
  reach without scrolling past all the looks. They're in the bar instead of on the page, not twice;
  Edit puts them back where they were on the page.
  More than 48 looks in the main list: the generated page shows the first 48 and says how many
  more there are; the rest are on further pages, **Looks 2**, **Looks 3**..., without keys (the
  number keys still play the first page's). The staff page (*Just the looks*) does the same, and
  its message says where the rest went. The GO bar shows what's on, what's next, and the next cue's note (a
  theatre standby: "when the lamp goes off"). While it's open the screen doesn't dim or lock (tablets and laptops
  that allow it), and phones give a little tick under the finger. Where the browser can't or won't
  (no screen wake lock: iPadOS before 16.4, a Home Screen app before iPadOS 18.4; refused: battery
  saver, Low Power Mode) a quiet chip says **Screen may lock** (on a computer *Screen may sleep*, on a phone just the warning sign): a
  tap says what to do, on a tablet **turn off auto-lock in Settings** for the show (iPad: Display &
  Brightness, Auto-Lock, Never; Android: Display, Screen timeout) and keep it plugged in. On a tablet
  that matters more than on a laptop: a locked screen stops the app and the box page with it.
  **Full screen** is in the bar where the browser can do it; an iPhone or an older iPad can't put a
  page into full screen at all, so the button isn't there and the ⋯ menu's Full screen says the way
  that works: put the app on the Home Screen, opened from there it has the whole screen. A page you made your own keeps
  your layout, keys and MIDI; a new look goes on it next to the others, and a list, an effect or a
  group made later shows as "2 new in the show" at the top: one tap puts them on the page (Undo
  takes them off). In Edit a finger moves a control by its grip, the keyboard with Alt+arrows.
  **Space on Live is GO, and only GO**, wherever the focus is: also on Blackout, Release, an effect
  or a message's button you got to with Tab (a screen reader moves the focus all the time; Space
  there blacked out the stage mid-scene). **Enter presses the focused button** (held on a tile it
  holds it, Enter ticks a tick box); the padlock, a menu and a dialog keep their own Space. In
  Program, the Timeline and the Console a button you tabbed to still takes Space as usual.
  Space is GO also right after touching the GO bar's list picker or a number field (they let go of
  the focus). In Program, while a play is on stage, Space goes on with the play whatever list the
  deck shows (said once); the deck's own GO button plays the deck's list.
- **Console** (the Console tab, a row of faders as its icon on a laptop; on a tablet or a phone in
  the ⋯ menu, near the top; or Ctrl+K): the app laid out like a compact lighting desk, for a mouse,
  a keyboard or a touch screen. The ? next to Enter has examples, and so does typing "help". The
  stage sits beside it (on a narrow screen under the command line): the plan or 3D, as on Program,
  and a click on a light there selects it, as a desk's visualiser does. The eye next to Enter hides
  or shows it (remembered in the browser).

  | Type | It does |
  |---|---|
  | `5 @ full`, `5 full` | light 5 at full |
  | `1 thru 4 @ 50`, `1>4 @ 50` | four lights at half (`@ 5` is 50 %, `@ 05` and `@ 5%` are 5 %) |
  | `1 thru 10 - 5 @ out` | nine lights out (`-` takes out, as on MA and Eos: `1-4` is light 1 without 4; when 4 wasn't selected it says so, and that a run is `1 thru 4`) |
  | `1 thru 12 odd @ 50`, `group 2 even`, `1 thru 12 / 3` | every other one, or every third, of what's said (in that order) |
  | `+ 7`, `@ +10` | add to what's selected; up 10 from where each light is |
  | `warmer 10`, `group 2 cooler 20`, `brighter 10`, `dimmer 20` | from where each light is: 10 % warmer or cooler (a CTO / CTB filter on lights that mix colour, RGB, RGBW, a 6-in-1, which also hands some white to amber; the colour temperature on a white one; a dimmer or a colour wheel is left), or a share of its level brighter or dimmer (`dimmer 20` takes 50 % to 40 %; `@ -10` takes it to 40 % too, but 20 % to 10 %). 10 when no number is said |
  | `group 2 @ full`, `all @ out` | a group by its number (shown in the Groups list; it keeps it when you drag the groups into another order), every light |
  | `1.3 thru 1.16 @ full` | cells 3 to 16 of light 1 (a desk's sub-fixtures) |
  | `5 thru 8 pan 90 tilt -45`, `pan 30` | heads aimed in degrees from the middle, each by its own range (its setup's, its type's, or 540° / 270°); before a level: `5 pan 90 @ full` |
  | `record`, `record cue 5 time 3`, `record cue 5 "Verse"` | a new cue in the list Live plays; cue 5 where it belongs, its fade 3 s; named Verse |
  | `cue 5 "Chorus"`, `cue 5 label Chorus`, `cue 5 name Chorus` | cue 5's name |
  | `update`, `update cue 5` | the cue on stage; cue 5 (`cue only` after it: the cues after it stay as they were) |
  | `goto cue 5`, `cue 5 time 3`, `delete cue 5` | by the cue's number, in the list Live plays or in `list 2` |
  | `cue 5 delay 2`, `cue 5 time 3 delay 0.5` | seconds the cue waits before its fade starts (`wait` works too); `delay 0` starts it at once again |
  | `copy cue 1 at cue 10`, `move cue 3 to 9.5` | a copy of cue 1 as cue 10; cue 3 renumbered (it moves to where 9.5 goes); a number that's taken is said |
  | `cue 10 thru 25 time 3 delay 1`, `cue 1 > 60 fade 3`, `cue 10 thru 25 follow 0`, `delete cue 3 thru 5` | a run of cues by their numbers (12.5 too), each the same, one Undo for all of them: *Cues 10 to 25 (16) fades in 3 s, waits 1 s first* |
  | `copy cue 1 thru 2 at cue 10` | copies in their order, numbered on from 10 (10, 11), the same presets; a number that's taken is said and nothing is copied |
  | `cue 1 delay 0 thru 2` | the delay fanned over the cue's lights: the first at once, the last after 2 s, the others evenly between (see More timing) |
  | `renumber`, `renumber list 2` | every cue numbered 1, 2, 3 by its place, as the deck's Renumber; Undo puts the numbers back |
  | `1 thru 12 record group 6 "Spots"`, `store group 6` | group 6 from the lights said (or the selected ones); a group 6 that's there gets these lights (Undo puts its old ones back) |
  | `group 1 record preset "Teal"`, `record preset position "Audience"` | a preset from what the lights show, its kind from what you set (colour, position, beam; say it when you set more than one); its number is said |
  | `group 1 update preset 22`, `update preset deep blue` | Update from the selected lights for a preset by its number or name, said as the menu says it |
  | `group 1 @ 80 preset 6`, `group 1 @ 80 pal 6` | a level and a preset by its number in one go |
  | `go`, `back`, `release`, `go 2` | the list Live plays, or list 2 (GO on the last cue and Back on the first say so) |
  | `back time 2`, `back time cue` | how long Back and "As it was" take to put the stage back after a wrong GO (1 s unless set; `cue`: Back takes the earlier cue's own fade; `back time` alone: 1 s again) |
  | `release all`, `off` | everything lets go |
  | `next`, `prev`, `clear`, `undo`, `blackout`, `highlight`, `lowlight` | as the buttons (`clear` with nothing set lets go of the selection, as on MA; `undo` says what it undid: the last change to the show) |

  - **The command line.** Lights go by their number (the grey one in front of each light in the
    fixture list, on the plan with its # button). It stays when other lights come and go; the patch
    dialog's "Fixture number" changes it, and "Number the 3 from…" in the list's menu numbers a
    selection in one go (101, 102, 103). A run skips numbers without a light and says so. Cells and
    whole lights in one command are refused ("1.3 + 2.5" picks cell 3 on light 1 and cell 5 on
    light 2). "record cue 5" is refused when 5 is there; in a play that's running elsewhere the cue
    is stored and the programmer keeps your changes until Clear. Typed go and goto say when a list's
    machines are safe. Short forms: clr, rec, upd, bo, hl, ll (lowlight), q (cue), del, oops (undo),
    ff (full), t and > (thru). More than full (`@ 150`) is full and says so. On the keypad **Full**
    ends the command, as on a desk (1 Thru 3 Full, no Enter). Desk words work too: `store` (record), `fade` (time), `go to cue 5`,
    `fixture 5` or `chan 5` (just 5); `all` while stepping is the stepped selection again. A preset goes by its name, for the lights said or the ones selected: `1 thru 4 red`,
    `group 2 @ 50 warm white`, `blue`; or by its number, as palettes on a desk (it's small in the corner of each preset's
    tile): `1 thru 4 @ preset 3`, `group 2 pal 3`, `preset 3`. A level with three decimals (`1 at 1.201`) is said as a typo, not
    taken as 1 %. What didn't work stays to be read, and the next thing typed replaces it. Typing anywhere on the console goes to the command line, ↑ brings back the last
    one; the keypad keeps a phone's own keyboard down (⌫ rubs out the last digit or word, Esc empties
    the line).
  - **Cue words for a play** (as a theatre designer types them): `cue 5 note "standby fly 3"` (the
    standby; `cue 5 note off` takes it away), `cue 5 follow 2` (goes on by itself 2 s after its fade;
    `cue 5 follow` right when it's done, `cue 5 follow off` waits for GO again), `cue 5 scene "Act 2"`
    (starts a scene and becomes a block; `cue 5 act 2` is *Act 2*, `cue 5 scene off`), `cue 5 block` /
    `cue 5 block off` (tracking stops there, see Block cues), `cue 5 page 34` (the script page),
    `cue 5 time 3/5` (up in 3 s, down in 5; `cue 5 up 3` and `cue 5 down 5` one at a time),
    `record cue 12.5 empty` (a cue that sets nothing: a GO point for a sound cue or a part to fill
    later with `update cue 12.5`; a name in quotes works too), `next 14` (GO plays 14 next, the stage
    stays; `next 14` again or `next off` back to the one after, see The next cue, loaded), `hold`
    (holds the running fades, again goes on), and `note warmer please` (a designer's note at the cue
    on stage, into Notes, never shown on Live). Each answers in words and is one Undo; `help` lists
    them. `next` on its own still steps through the selection.
  - **Next / Prev** step through the selection one light at a time; with Highlight on each one
    lights up in turn while the rest of the selection stays faintly on (**Lowlight**, 15 %), **All**
    brings the whole selection back; with one light selected they go to the next light by number.
  - **Faders.** A fader, a select and a Flash button for every light in number order (20 at a time,
    ◀ ▶ for the next; Shift-click or **+ Add to selection** adds to it; the same switch as the stage's + Add on a touch screen). A light's fader sets its level
    in the programmer (Record keeps it, Clear lets go). Machines (fog, flames, sparks, CO2, confetti)
    have no strip. Or a **master for every group**: it scales everything its lights do (cues, the
    programmer, flashes; a group of cells just those cells), like the grand master for just them, so
    a GO still changes them and Record doesn't store it. A master below full shows in the top bar
    wherever you are (a tap opens the console), the reply to "5 @ full" says so, and it stays after
    a reload. Faders move from where they are, by how far you drag (a finger landing on the track
    doesn't make it jump), with the wheel or the keyboard (arrows, Page Up/Down, Home is 0, End is
    full; a mouse's double-click: full and back, not on a cue list's fader).
  - **Cue sheet** under the cue lists, as a desk's cue list window: the list GO plays (or the one
    picked in it), each cue with its number, name, fade, delay and what comes after it (GO, follow,
    on after so many seconds, beats), and whether the list tracks or is cue only. Name, fade, **Down**
    (the fade out for lights getting darker; grey while it's the same as the fade) and delay
    edit in place (one Undo each); **Track sheet** over it opens the track sheet of the selected
    lights (see Shows and files); **Go** on a row goes to that cue, and the cue on stage is marked green.
  - **Encoders** for what the selection has, a page each: Intensity (and strobe), Position (pan,
    tilt, move speed), Colour (hue and saturation, a white light turned in hue gets full colour;
    white, amber, UV, colour temperature), Beam (zoom, focus, iris, frost, prism, rotations, and the
    gobo wheels, which click from one gobo to the next and show its name; on the Colour page **Warmer /
    cooler**, turned up warmer, down cooler, each light from where it is, as `warmer 10` does), Built-in (the light's own
    programs: a built-in effect and a colour program that click by name, effect speed, the animation
    wheel) and Fog. Drag up or right, the mouse wheel, or the arrow keys (Shift: fine, Page Up/Down:
    big steps; a tap on the value, a double-click or Enter types one, a hue in degrees). Each light
    turns from where it is, so a fan stays a fan, and lights at different values show it
    ("20–80%"). The page's **palettes** sit under the encoders, and **+ Palette** records a new one
    from what the selected lights show now.
  - **Cue lists.** A fader for every cue list (10 at a time) with GO (the next cue shows under it),
    Flash, ◀ Back and ■ Release; its name lists its cues, numbered, the one on stage marked, and a
    tap on one goes there. Up from 0 starts the list, down to 0 lets it go, and a list let go that
    way plays at full when anything starts it again. A list that fires machines is marked, and while
    they aren't armed GO, Flash and the fader say so. Space is GO on the list Live plays, also after
    a click on a button. Leaving the console lets go of anything held.
  - **Recording.** The grand master and Blackout on the right; Record into (the list), Update,
    Clear (a toast can take it back), Highlight and Undo under the keypad. **Only changes** (also in
    Ctrl+K, and as *Keeps* next to Record in Program) makes Record and Update keep just what the
    programmer holds in the list Record goes into, as desks do: in a play the
    cues then track (light 2 recorded at half in cue 5 keeps the colour cue 1 gave it, and a change
    to cue 1 shows in cue 5 too), and Update merges your changes into the cue. Off: each light you
    touched goes in with its whole look, so the cue looks the same whatever played before it. Each
    list keeps its own choice; a new play starts with it on, everything else off (see What Record
    keeps).
  - **MIDI.** With the MIDI button on, every fader gets a small Learn button: press it, move a fader
    or knob on your controller, and from then on that control moves it (it shows "CC7"; pressed
    again it lets go). Lights, group masters, cue lists and the grand master; they work in every
    view (not on a page locked for the service), and the show keeps them. A fader or knob takes over
    only once it reaches where the fader is (plugging in a controller or changing its bank never
    jumps a level or starts a list); a pad is a flash: full while held, back when let go. A control
    a live page's button had goes to the console (learning it says so). Moved since on screen or
    on the phone, or the controller unplugged and back: it takes over again first. Unplugging one
    says so, and lets go only of what that one held (a flash on the pads stays when the foot
    pedal's cable comes out).
- **Background tabs** don't slow the output down (the clock runs in a Worker).
- **A light's size** (its setup, Mounting: Width m): how wide the 3D stage draws it. A strip's or a
  bar's length (144 LEDs over the whole back bar), a matrix's or a ring's width, any other light that
  much bigger or smaller. A bar or a strip also has **Face m** (how wide its lit face is across, as it
  comes 0.1 m; a wide LED column 0.4) and **Depth m** (its body front to back, 0.08 m). So do PARs
  (as they come 0.28 across, 0.28 the other way, 0.3 deep), fresnels (0.22, 0.22, 0.34), blinders
  (0.62, 0.3, 0.12) and strobes (0.6, 0.24, 0.1): a flat LED PAR, a 4-lite blinder. Width alone
  draws the whole light bigger; Face or Depth stretch it just that way. A moving head, or a light
  with its own model, only has Width. Empty: as its type has it (the field shows that), each one
  on its own. Kept with the show (`dims`: w, h for the face, d).
- **No internet at the venue?** Open the app once at home: it keeps all of itself and works
  offline after that (shows live in the browser anyway). A Wi-Fi without internet doesn't hold it
  up: after 4 seconds without an answer it starts from its own copy. Chrome and Edge can also
  install it as an app (the install icon in the address bar), so it opens in its own window
  without browser bars.
- **Fixtures offline: get ready at home.** A light from the Open Fixture Library or QLC+ comes down
  from the internet the first time it's picked, and this browser keeps it from then on (updates
  don't clear it). So pick your fixtures once while online, at home, and they're there at a venue
  without internet. Offline, the Add dialog says so up front ("Offline: only lights picked before
  and the generic ones"); the library tiles that were never picked are greyed out with *needs
  internet*, and above them it says how many of the ones found need the internet once. The built-in generic types, your own, and the ones in your shows always work.
  Quicker: search for your lights at home (a maker, "cameo flat") and press **Keep these for
  offline** above the results. All of them come down into the browser at once, so the first pick
  of any of them at the venue works without internet. A venue Wi-Fi without internet often says
  it's online: a library that doesn't answer within 8 seconds counts as offline, the dialog says
  so and greys the tiles, and *Try the internet again* asks it once more.
- **Songs offline**: a song of the catalog played once while online stays in this browser and plays
  offline later. The demos' and templates' songs all together (eleven songs, about 100 MB) only
  come down when you ask: **Shows**, **Keep the demo songs (… MB)** under *In this browser* (it says
  how many are missing and their size, and counts them down as they come), or **Keep them** on the
  note that offers them once after a demo has played with its song. That note never comes on a
  mobile or data-saving connection (Shows says so beside its button: better on Wi-Fi at home).
  Then every demo plays at the venue.
- **Updates come by themselves.** The app looks for a new version when it starts, every half hour
  and when you come back to it. A new one comes down in the background and goes in at a quiet
  moment (nothing playing, nothing held in the programmer, the show saved, nobody at the keys for a
  minute and a half): the page reloads once and says it was updated. Never in the middle of a show:
  then it waits, and the next start is on the new version anyway. A second tab waits too while
  another one plays (the update would pull the files out from under the playing tab).
  **Which version runs** is at the bottom of the ⋯ menu (*This version:* its date and commit).
  **A show file from a newer version** (a guest's laptop is up to date) doesn't open here when that
  version changed what fields mean, or when the file needs a feature this one hasn't got (*"x.luxdmx.json"
  uses a feature this LuxDMX Sequencer doesn't have (…)*): it says which file and what to do (update
  this one, best after the show, or open it on the laptop it was made on) with the button that does
  it, **Update now**, or **Stop staying, update now** while this laptop stays on its version (it
  switches that off first). Nothing here changes. A newer file that only adds things opens: what this
  version can't play of it (a 3D room it doesn't have, a list priority or restart it doesn't know, a
  song button that does something new, a Link protocol) stays in the file as it is, plays as this
  version can, and the message says it once, field by field (*from a newer app (format 1.31.0): the
  3D room "stadium" shows as the big stage here; …*). Saved here, the file keeps its newer version
  number and says that this older version saved it (FORMAT.md).
  **Stay on this version** (⋯ menu) is for a tour on one version you've tested: nothing goes in by
  itself until you switch it off, not after a restart either, and the menu says when a newer one is
  out. **Update now** (or *Look for an update now*) fetches it and puts it in right then, also while
  staying on a version, but never while something plays or is held: then it says so and waits for
  you to try again after the show. It's kept in this browser, not in the show. One catch: a version
  the browser already fetched before you switched it on goes in when every window of the app is
  closed (browsers can't turn it away); the message says so when that's the case.
- **Colours from a picture**: the picture button in Presets, Colours (or drop an image on the
  panel) turns the main colours of a poster, an album cover or a photo of the room into colour
  presets, and with lights selected offers a slow colour fade through them. Ctrl+K finds it too ("poster", "photo").
- **White lights** (warm white + cool white LEDs) take the white colour presets as a colour
  temperature: "Warm white" makes them warm. A real colour they can't make leaves them white, and
  the stage draws what they really show; the programmer says which lights can't do colour.
- **Gobos, built-in effects and colour programs by name** (programmer, for lights that have
  them): Gobo, Gobo 2, Built-in effect and Colour program show the names from the light's own
  profile ("Star", "Auto show", "Rainbow fade"); picking one gives every selected light the slot of
  that name, wherever it sits on its wheel or channel (a head without one by that name is left as
  it is; one light alone takes the one at that place). Gobo 2 rotation, Prism rotation, the Animation wheel and its
  rotation, and Effect speed are sliders. Files from GDTF, the Open Fixture Library and QLC+ bring
  them in: a second gobo wheel is Gobo 2 (its rotation goes with it), effect and colour programs
  are what they are. Effect machines are still found by their own words, so a flame projector's
  fire channel filed as an "effect" still waits for Arm. A **channel's default** never turns on
  anything dangerous: a fog, haze or bubbles channel, a machine's fire, confetti or safety channel
  sits at 0 when nothing asks for it, a strobe only at a default its ranges call off or open, a
  machine's own program at its off, whatever the type says (a colleague's show file, an OFL
  `defaultValue`, a GDTF `Default`, a type you typed in yourself). Such a default is taken back when
  the type comes in, and the message says so (*its strobe and fog channels had a default that would
  fog the room with nothing asking; they sit at off now*); the output does the same for any type
  that slipped past that, so the strobe limit and the fog limit hold for defaults too. A look, a
  button or an effect still fogs and strobes as always. A matrix panel from GDTF (its pixels'
  places in the file) or the Open Fixture Library (its pixel grid) comes in laid out as a grid, wired
  the way the file says, so the cell picker's Top and Bottom, pixel effects and the pictures see a
  panel and not one long row.
- **Fan and colour spread** (programmer): one slider fans moving heads out; Rainbow or a two-colour
  gradient spreads colours along the selection (picked cells count one by one: a rainbow round a
  ring's rim). Both go left to right on the stage, whatever order the lights were patched in.
- **Warmer and Cooler** (programmer, under the colour wheel): 10 % warmer or cooler for the selected
  lights, each from where it is ("cue 47, 10 % warmer, take it again": go to the cue, select, Warmer,
  Update). A light that mixes colour (RGB, RGBW, a 6-in-1) gets a warm or cool filter on its mix, as
  bright as it was (a deep blue stays blue: there's no red to bring up; whites and pastels turn); a
  6-in-1 hands some of its white to its amber; a white light with a colour temperature turns that. A
  dimmer or a head with only a colour wheel is left as it is. The console has the same as an encoder
  and as `warmer 10` / `cooler 20` on its command line, and `brighter 10` / `dimmer 20` for a share
  of each light's level.
- **Amber and UV in a colour.** A colour goes out the way each light can make it: on an RGBW light
  the white part of it on the white LED, and on a light with an amber LED (a 6-in-1 RGBWA+UV) the
  warm part of an orange or a warm white on the amber, as you'd do by hand; the RGB(W) light next
  to it makes the same colour from red and green. Amber set by hand (the programmer's Amber slider,
  a look that says amber 0) is left as it says. UV on a light that has no UV shows as a deep violet
  instead of nothing, so a UV look doesn't leave the RGBW lights dark. White and amber work the same
  way: a warm white look on a plain RGB PAR comes out of red, green and blue (it used to stay dark),
  amber out of red and green. A light that has the LED gets exactly what it got before. Swapping a
  light's type, a venue, *Play it on another show's rig*, *Bring in* and My looks say it when it
  happens (*white made from RGB on 3 lights*). Not there yet: a trim per
  type for "this cheap PAR's white is blue next to that one", and violet shared onto a UV LED.
- **Odd and Even** (next to Invert above the stage, with two or more lights selected) keep every
  other one of the selection, in the order you picked them: odd red, even blue. The stage's
  right-click menu has **Every 3rd**. In the console: `1 thru 12 odd`, `group 2 even`, `1 thru 12 / 3`.
- **Single cells** (Cells, at the top of the programmer, for pixel bars, rings, matrices and pixel
  heads): pick cells on the little picture of the light, and the brightness and colour below go to
  just them, like a desk's sub-fixtures. Click a cell, drag across cells, drag a box from outside
  them (Alt, or **Take out** on a touch screen, takes them out), type them ("1 thru 16, 20",
  "30-40/2": a range, single cells, every second one; "16-1" backwards, the way a rainbow then
  runs; a number past the light's last cell is said), step through them one at a time with ◀ ▶
  like a desk's Next, or use the keyboard (arrows move the blue ring, Space picks). Picked cells
  are outlined orange. A big matrix gets **Zoom** (2×, 4×): the picture scrolls and a tap picks a
  cell. On the stage plan, Alt-click one of a selected light's pixels to pick that cell (Alt-drag
  still moves the light without snapping); picked cells are outlined there too. Quick picks:
  Whole light, Each cell, Odd, Even, Every 3rd, Invert, the halves, a ring (Rim to Centre), a
  matrix's Border and Checker. Cells the programmer holds something for are outlined; **Let go of these cells**
  frees the picked ones. Record (and Update) keep them in the cue: the rim red and the middle blue
  stays that way, cue after cue, until a cue sets the whole light again. With several lights of the
  same shape selected (same type, mode and wiring), the same cells are picked on each; lights of
  another shape are left alone while cells are picked (it says which). Another selection drops the
  picks. A colour preset made or updated with cells picked takes the first picked cell's colour.
  Effects run on top of the cells a cue set, a whole-light effect on every cell. An effect added
  while cells are picked runs on just those cells, in their order ("Chase on Disc (16 cells)": a
  chase round the rim, the middle keeps its colour). A group made while cells are picked is a group
  of those cells ("Rim"): selecting it picks them again, an effect on it runs on them, its flash
  (a live button, the console) lights just them, and its master on the console scales just them.
  To QLC+ it goes as a group of its whole lights (the export says so).
- **Effects in stage order**: an effect normally runs along the group's order; "Order" in the
  effect editor makes it run left to right on the stage, back to front, or from the centre out,
  however the lights were patched.
- **Effects that run on their own**: an effect started on Live or by the timeline isn't part of a
  cue list, so releasing a list leaves it running (on a pixel bar it lights the cells even when the
  bar's own intensity is 0). A Release says which ones keep running, with a button to stop them, and
  the programmer's "out" reading shows what a selected light really gives (a pixel bar: its
  brightest cell). An effect's button on Live stops it even when the cue on stage runs it (a second
  tap, or the next cue that runs it, brings it back).
- **Contrast** (in an effect's settings, for pixel shows and brightness effects): how hard the light
  falls between dark and bright. Up, what's dim gets dimmer and what's bright gets brighter; down,
  it's softer and more of it glows. Dark stays dark and full stays full; Dim to and Bright to are
  still the ends.
- **Pixel shows** (Effects, Add, Pixels): the classics from LED strip firmware like WLED, colour
  and brightness together, on a pixel strip, a few bars or a plain row of PARs. Theatre chase,
  Flames (rising from the start of each light), Twinkles, Juggle, Sinelon, Colour waves (Pride),
  Bouncing balls, Ripples, Fireworks (a rocket up, then a burst), Matrix rain, Aurora, Plasma,
  Rainbow with glitter, Heartbeat, Dual scanner, Meteor rain, Lightning along the strip, Rain drips,
  Popcorn and Gradient chase. Each brings colours that suit it (any palette works; Aurora, Heat,
  Lava, Matrix, Candy and Neon are new), and Size is its one extra knob (the blurb says what it
  does: how many balls, how high the flames...). On a wall of strips the ones that rise or fall
  run up every strip on its own; "Back" in Direction turns them round when your strips hang the
  other way up.
- **LED rings, matrices and strips**: a WS2812 ring, a disc of rings (the usual 241 LEDs on 9 rings,
  144, 93, 61, 37), a matrix (8 x 8, 16 x 16, 32 x 8) or a strip is one light with a shape. Pick it
  in Add fixtures, or "Ring, matrix or strip..." for your own: how many LEDs on each ring, columns
  and rows, or a strip's LEDs and its length in metres; where the data starts and which way it runs,
  and the **colour order** each LED wants (WS2812 strips: GRB; RGBW chips: RGBW). A picture walks the
  LEDs in data order, to compare with the real one. Once it's patched, its **LEDs** tab (double-click it in the list) has a test picture for the
  real one, turns and mirrors it, and finds the wiring from three LEDs you click. Over 170 RGB pixels (128 RGBW) a light runs on over the next universes, whole pixels on
  each, the way a LuxDMX box's pixel port reads it: patch it on the universe the port starts at.
  A controller that takes fewer a universe (168, 150, a matrix one row each): **Pixels a universe**
  in Add fixtures or the light's patch, "as many as fit" (170 RGB, 128 RGBW) until you change it;
  the output and the patch check go by it.
  **Several strips at once** (Add fixtures, a strip and How many over 1): they're called "Strip 1",
  "Strip 2"..., and **Put them up** hangs them standing side by side as a wall (the default), one
  above the other lying across, or on the plan as usual; **Apart** is the gap between them (30 cm).
  With "Make them a group", **one surface for the effects** (on until you untick it) makes the group
  one picture: text, pictures, video and the pixel shows run across all of them instead of each
  playing them alone. Any group can be one: its menu in Groups, **Make it one surface (pixel map)...**
  (then **Surface (pixel map)...**): it's laid out from where the lights hang, the preview shows the
  picture, and each light's column, row, turn and mirror can be set by hand ("Lay out from the stage
  again" goes back). An effect added to exactly a surface's lights goes on that group.
  A box tells the app what its ports listen on and only gets those universes. If a line under the
  top bar says "No box plays universe ...", the lights it names (any light, pixel or not) get
  nothing: set a pixel port or a DMX output to that universe, or move them; the patch check says it
  too. **Move them to 0 and 1 (what the box plays)** on that line does the moving: each universe no box
  plays goes onto the lowest one the box plays that has no lights yet, every address kept, one Undo
  (the designer's show made on universes 5 and 6, opened at a rented box that plays 0 to 3). Not enough
  free universes there: no button. A box on v1.0.293 or older doesn't say what its pixel ports listen on, and only gets its DMX
  universes: update it.
  Add fixtures puts a new pixel light on the first free universes of the box's pixel port, and a
  DMX light on a DMX output. Pixel data on a universe a DMX output plays is said in red in the
  dialog (with **Use universe N** for the pixel port), Add asks first, and the line under the top
  bar says it until you tap **Move it to universe N, the pixel port**: every DMX light on that line
  would get LED colours as its channels (a fog machine or a strobe too). A box with no pixel port set
  up only gets a quiet note (a strip on a DMX pixel decoder is fine there). A DMX light on a pixel
  port's universe is said the same way: no DMX line plays it. On the 2D and
  3D stage they're drawn as what they are.
  - **Their effects** (Effects, Add, Rings and matrices) know where every LED is, so wiring order
    doesn't matter: Eye (wakes up, looks round, gets angry, falls asleep), Reactor, Supernova and
    Radar (short stories that start and end dark; Speed is their length in seconds), Black hole,
    Warp, Galaxy, Hypno, Mandala, Tunnel, Plasma clouds, Lava lamp, Campfire, Code rain, Raindrops,
    Sky rockets, Kick rings, Big heart and Equaliser (on the beat, or the bass with the microphone
    on), Scrolling text (your words). Ten more with your words (their **Words** field): Letter
    zoom (a letter at a time grows out of the middle and flies past), Typewriter (with a blinking
    cursor, a line at a time), Wavy text, Falling letters (they drop in and bounce), Word flip,
    Glitch text, Word flash (a word on every beat, for a chant), Sparkle text, Spinning sign and
    Neon sign; a word a little too wide goes without the gaps between its letters ("LUXDMX" whole on
    a 32 wide banner). And ten more pictures: Snake, Double helix, Confetti fall, Snowfall,
    Lightning storm, Rising hearts, Vortex, Beat wipes, Block strobe and Rotozoom. Spread shifts
    several lights against each other. Wiring test
    checks the shape: a colour per ring or row, each one's first LED white, a dot walking in data
    order. If the picture is scrambled, that's the shape (or the LED count), not the effect.
  - **The Ring and matrix template** (Shows, or Ctrl+K) has a disc, a matrix, a ring and a banner
    from universe 10, with lists of these effects ready on the live page.
- **Add-ons** (Effects, Add, Add-ons): fifty effects for rings, discs and matrices in ten themes:
  radioactive, fire, rain, clouds, sun, love, darkness, water, the sea and nature (a trefoil
  sign, a Geiger counter, a meltdown, embers, a bonfire, a thunderstorm, a sunrise, an eclipse, a
  beating heart, watching eyes, ripples, a jellyfish, northern lights, fireflies...). Pick a theme
  to see its five. They come as packages from our add-on repository (next to the app, kept for
  offline use) and run in a sandbox: a little language of our own that sees the light it draws
  on and nothing else (ADDONS.md). Some have knobs of their own (Trefoil's colour and how fast it
  turns, the Geiger counter's activity, how much drizzle, the heartbeat's pulse, the fireflies'
  colour); the settings show those and only the standard knobs that change it.
  - **Share as a file** (an effect's settings, More): any effect, an add-on, a built-in as you set
    it, a formula or a picture, saved as a `.luxfx` file with your name, what it is, a licence and
    a little animation. **Import an effect file…** (the add-ons' line in the library) reads one
    strictly, shows it under Imported (kept in this browser; × forgets it) and refuses one that
    isn't right, saying why.
  - **More sources…** (at the end of the add-ons): someone else's repository by its address
    (https). Only add sources you trust: anyone can put one up, and what it says about its effects
    isn't checked by anyone (the effects run in the same sandbox as ours). Adding one needs a tick
    that you trust it, and it's kept only once it loads; its effects show under "From ..." in this
    browser, × removes it again. An imported effect or one from another source shows its own
    little animation; one that has none plays only when you point at its card, so nobody's code
    runs just because the library is open. One that takes too long (over 30 ms a frame) stops
    and rests a few seconds, a message says which one; the rest of the show goes on.
- **Every knob does something.** An effect's settings show only what changes that effect (a ring's
  Eye has no palette, a random colour no Size): engine/knobs.ts lists them, and a test runs every
  effect with every knob moved to check. On a ring or a matrix **Size** makes the picture smaller
  and **Back** mirrors it, so what turns turns the other way. Next to each slider (Size, Spread,
  Strength, Contrast, Dim to, Bright to) is its number in per cent to type: spread 100 is every
  light a step further on, the same in every cue you type it into.
- **An effect two cues share.** Cues refer to an effect, so a change in its settings is a change in
  every cue that runs it. The settings say it at the top: *Used in 2 cues: 20, 30.5. A change here
  changes all of them*, with **Make one for cue 30.5 only** for the card you picked (or the cue on
  stage): a copy, named *Circle on Spots (cue 30.5)*, goes into that cue in its place and the other
  cues keep the original. One undo step. Another way: start a copy by hand, stop the cue's own
  (its play button) and Update: the cue then runs only the copy, and the message says *Circle on
  Spots taken out of cue 30.5 (you stopped it)*. Update only takes out what you stopped while that
  very cue is on stage.
- **Your own effects** (Effects, Add, under Pixels):
  - **Formula**: one line that says how bright, or which colour, each pixel is, like
    `hsv(x - c, 1, 1)` (a rainbow rolling along). `x` is where the pixel is (0 to 1), `t` the
    seconds, `c` where the effect is in its round (Speed sets that), `beat`, `bass`, `rnd` and a
    few more; `wave()`, `noise()`, `hsv()`, `rgb()`, `pal()` (your palette) and friends. A number
    is a brightness in the palette's colour. Start from an example (Rainbow wave, Comet, Sparkle,
    Breathing, Police, Fire, Plasma...); "What can I write?" under the field lists it all. A typo
    is shown right under the field, where it is, and the lights keep the last formula that
    worked. A formula can only light pixels: it's read by the app itself, never run as code, so a
    show from someone else is safe to open.
  - **Picture**: load a PNG, JPG, WebP, an animated GIF or a video (MP4, WebM, whatever the
    browser decodes). A video is read away from the page (the output keeps running) at the size of
    the lights it plays on (a surface, a matrix, a wall of strips; 160 × 120 at most), at 25 frames
    a second, or 40 (the output's rate) when its frames are small, for up to a minute: a 32 × 16
    wall keeps a whole minute at 40, the biggest picture about 19 seconds at 25 (32 MB of frames at
    most, so the page and the output stay light; a show keeps about 2 MB of it). The editor says
    what it kept ("1600 frames · 40 s ... 40 a second", and "the first 19 s of 48 s" when it's cut).
    The same moment is always the same frame. On a ring, a disc
    or a matrix the picture lies where the LEDs really are, its middle filling the shape (a wide
    one loses its sides). On a strip or a row of PARs the picture
    scrolls through the lights, one row of it at a time (a pass per round), and a GIF plays its
    frames at its own pace (Speed stretches or squeezes it). On several pixel bars it shows as a
    wall, one row of the picture per bar. "On the lights" picks line or wall yourself. Pictures
    and GIFs are scaled down to at most 160 × 120 and 64 frames and kept in the show (so it travels with
    the file); the editor says how big.
- **Setting up at the venue**: **Check the patch** (under the fixture list) lights one fixture at
  a time at full white, the others dark, with its name, address and DIP switches on screen. Arrows
  step, Home and End jump to the first and last, a light clicked on the stage or in the list is the one checked,
  Auto walks the rig by itself; if a different light comes on, fix the address right there
  (type it, or click the switches the way they're set on the fixture).
  Say what came on: **This one** ticks it off and goes on (a colour light first walks its colours,
  below), **Another one** lets the two change
  addresses in the show (so nobody climbs up to set them again), **Nothing** says where to look
  first and keeps the light on the list of those still dark. Close it and go on later.
  **The colours**: full white comes on in nearly every mode of a cheap PAR, so a light left in its 3
  or 4 channel mode passed and the first red look came out dark or yellow. After **This one** a light
  with red, green and blue shows each on its own, then its white, amber and UV if it has them, then
  white with its dimmer at a quarter, and asks *does it look like this?* each time (**Yes** goes on;
  after the last it's ticked off). **No, that's not what it did**: it's most likely in another mode; it names
  the mode the show has (its channels in order) and what the light's display usually shows for it
  (7CH, d007), offers the type's other modes (the light stays as it's set, the show follows) and its
  Channels tab, or **Note it, go on**, which lists it under *Did something else (mode or channels?)*.
  **Not only the colours**: then, one part at a time, what else the light does: a light without red,
  green and blue its dimmer at a quarter, a moving head's colour wheel on a colour, a gobo in the
  beam, pan a quarter turn to one side, tilt a quarter up or down (*Step 5 of 6: does it do this?*). A plain dimmer with one channel has nothing more to ask: coming on was it.
  A head that spins when it should change colour is caught here. With the mode right and still
  wrong, the channel list is: **Fix channel N in the channel list…** opens that light's Channels
  tab already editing, that channel's row marked and its *Does* in focus, with a note on what it
  should have done (move its slider under Try to see what it really does, check the ones next to it
  for a list that's one off). Saved, the lights get a copy of the type with it; the library's own
  stays as it was. **A light does the wrong thing** opens that page of First steps.
  A light on a universe no connected box sends says so at the top (it can't come on), and the
  fixture list marks that universe's chip "no box" in pink. An address outside 1 to 512 is said
  and the old one kept. The Channels tab names a light's addresses as "addresses 8 to 14 (universe 0)".
- **The rig with RDM** (**Rig** next to the boxes at the top, or Ctrl+K "rdm"): lights that speak
  RDM say who they are, where they listen and how they're doing. **Scan the rig** asks every
  connected box (each LuxDMX box with its own RDM controller, through its bridge page; any Art-Net
  node with RDM through LuxDMX Link 1.3.0 or later, which is then the RDM controller) and lists
  every light it finds: maker, model, its own label and id, its address and mode, its sensors (a
  head's temperature, with a little line of how it went) and any status message it reports. A
  strip per universe shows the show's patch above the real rig below, so a light in the wrong place
  or two lights sharing channels stand out. For each light that's off there's a fix either way:
  **set the light** to the patch's address or mode over RDM, or **move the patch** to where the light
  is; **Make the rig match the show** does every fix towards the lights in one go (with the list of
  what changes). Lights the show doesn't know are patched where they are with **Patch the new
  lights**: first with a type of your own that has their RDM maker and model ids (one used in this
  show, then your fixtures; a GDTF file brings them, a type you fixed for this light alone doesn't
  count), in the mode of the light's personality; then with their own profile when the fixture
  library knows them (by their RDM maker and model ids, else by their names); else a plain one with
  their number of channels (a pyro device's channels all wait for Arm). **Identify**
  makes the real light flash and selects its fixture (in the list, the plan and the 3D stage);
  **Name it** writes the fixture's name into the light. A fixture patched from the rig, or told to
  **Remember it**, knows its light (its RDM id is kept in the show) and is followed wherever its
  address goes. **Watch the rig** reads the boxes every few seconds while the show runs: a light that
  stops answering, a status message or a head running hot show up in the log and as a count on the
  Rig button. sACN carries no RDM of its own: lights on an sACN node are reached through the node's
  own RDM (a LuxDMX box does it itself) or over Art-Net. Through a LuxDMX box, setting a light's
  mode or label needs a firmware that has them (an older one says so); through Link it all works.
- **"Why is that PAR dark?"**: the menu (⋯) has **DMX output**, every channel of a universe as it
  leaves, live. Hover a channel to see whose it is and what it does, click to select that fixture.
  Blue marks where a fixture starts, red a channel two fixtures share.
- **Reloaded by accident?** No "leave this page?" question first: a reload picks up where the show was: the same cues, effects, masters
  (a list's level pulled down while it isn't playing too, a Fade out on its way carries on, and so
  does a cue still fading in: F5 3 s into a 10 s sunrise goes on rising from where it would be by
  now, over the 7 s left, and its follow-on comes on time)
  and blackout (not flashes someone was holding), the page you were on, the song GO plays, Auto GO
  and ♪, and the box popups reconnect by themselves, no click. A phone remote carries on too. Only
  a reload of that tab within ten minutes (a tab that crashed and was reloaded a little later
  included: the song carries on where it would be by now); a copy of the tab starts dark, and opening the app fresh
  puts back what was playing (the song too, where it would be by now) only within 3 hours (see "When the lights stop getting anything").
- **Undo says what it undid** ("Undone: light “Par 3” removed"). A tempo or haze level set live
  goes into the step it came in and is named there, with the phone's name when a phone set it
  ("Undone: what the phones get; tempo 200 BPM from a guest's iPhone"). It goes back up to 1000 steps (a
  step keeps only what changed, so a big play gets them all), and the last 300 or so survive a
  reload of the tab. The boxes aren't part of it: undo never takes one away.
  In Program, Ctrl+Z after changing lights in the programmer takes that back first (the
  programmer as it was at the last change to the show, with Redo in its message), the next one the
  last change to the show, a look recorded, say.
  Ctrl+Z works in a number field, a slider or a checkbox too (a light's
  height, a fade time): the change is undone, the light goes back. Only while you're still typing
  a number does Ctrl+Z undo your typing.
- **Timeline** (top, next to Program and Live): a song and what happens on it. Load an mp3/wav/ogg
  (it stays in this browser, the show file only names it) or pick one under **Demo songs…**: real
  songs with vocals (39: rock'n'roll, techno, house, pop, hip-hop, rock/punk, metal, hard rock,
  alternative, drum & bass, electro, funk, reggae and latin; credits and licences in [SONGS.md](SONGS.md)), free to use under their Creative Commons licences, listed by genre with their
  tempo, length and credit, or the demo beat (ten minutes at 126 BPM, made in the app). Listen
  plays 15 seconds of one first. Picking a song downloads it (with a progress bar; if its own site
  is down or blocked it tries our copy, then the one on the public site, and says so in plain words
  when none works) and keeps
  it in this browser like a loaded file. It brings its tempo, its first downbeat and its parts
  (intro, verse, chorus, drop...): they show as a strip on the ruler, a click on one goes there,
  and cues snap to them. A song file of your own gets the same, found from its sound when it's
  loaded (a second or so, in the background): its tempo, its first downbeat and its parts (intro,
  verse, chorus, break, outro, named by how loud they are), with a note saying what was found
  ("128 BPM, first beat at 0:00.4, 9 parts found: check them on the ruler"). The last song's tempo
  and parts never stay on a new file. When it isn't sure (no steady beat, a band playing without a
  click, maybe twice as fast) it says so and leaves the parts to you; Undo takes off what was found.
  On the demo songs it gets the tempo of 37 of 39 (200 BPM punk comes out at half, and says it's
  unsure), the first downbeat of most and about two thirds of the parts to within a bar. A slow
  song with fast hi-hats can come out twice as fast: **½** beside BPM halves it in one tap (**×2**
  doubles it), the first downbeat stays. **P** (or
  **Part** in the transport, or a right-click on the ruler) starts a part at the bar line nearest
  the playhead, named after the one before it ("Chorus 2"); double-click a part on the ruler to
  rename it, right-click it to move it to the playhead or remove it. **Tempo from here…** in that
  menu gives the part a tempo of its own (a ballet's adagio, a medley's next song): from its start
  the grid, Snap, the arrows, fades in counts, Next part's bar line and the effects go at it, the bar
  numbers carry on, and the ruler shows it next to the part's name ("Adagio 60 BPM"). Empty: the
  tempo before it goes on. The first part's tempo is the song's own (the BPM field); ½ and ×2
  change the parts' tempos with it. **Loop this part** (in that
  menu, or **L** for the part the playhead is in) plays it over and over while you work on its
  looks: at its end it jumps back to its start (a jump, so no moment fires on the way back). A
  cyan band on the ruler and a "Looping" chip in the transport show it; the chip's × or L again
  stops it. The loop isn't kept with the show. The song's credit (title, artist, licence) shows under the tracks while
  it's the song, and stays with the show; another browser offers to download it again. A song
  still coming down when another show is opened stays off that show (it says so). While the song
  plays, the effects and Auto GO run at its tempo and on its beats, counted from its first
  downbeat (following the microphone still wins). Coming up to a machine moment that won't fire
  because the machines are safe, the Live page says so ("Confetti at 2:41 · safe").
  Drag a cue, an effect or a moment (confetti, flames, sparks, CO2, bubbles,
  fog, a strobe or blinder hit, blackout; the machines only those your rig has) onto the tracks, or tap it to put it at the playhead (tap several in a row: they go a bar apart).
  **Snap** (in the transport) says what a drag lands on: the beat, the bar, a tenth of a second, or
  nothing. It's kept per song in this browser. A song in which no steady beat was found has no
  beat grid: the ruler shows seconds, BPM is empty, Snap goes by time (to 0.1 s) and a *No beat:
  by time* chip says so (type its tempo if it has one). Besides the
  machines the moments have **Blackout**, **Blackout off** and **Everything off**.
  **Light this song for me** (under the song) places your own looks on the song's parts: quiet ones
  on the intro, the breaks and the end, middle ones on the verses, the same big one on every chorus
  and the biggest on the last, with the heads moving on the choruses. No looks yet: it makes the
  starter looks first. **Light it another way** tries another mix. Looks with smoke, flames or other
  machines are left out, and what you placed on the other tracks (fog, blackouts, the crowd) stays.
  Choruses and drops come on at once, quiet parts fade; looks with only a few of the lights are
  left out while there are enough whole ones. In a set the song ends on a quiet look, a single song
  in the dark. Everything it places is an ordinary cue to drag, change or delete, and it asks before
  it replaces anything you changed.
  Right-click a cue on the song: **Fades in** sets its fade for this spot only, **Fades in counts**
  the same in beats at the song's tempo there (1, 2, 4, 8, 16, 32: "8 counts (5.2 s)"; the same cue
  in a slower part fades for longer), **Change this look**
  (or a double-click) opens it in Program with the song standing there: change the lights, Update.
  A cue whose look fades in beats says its counts and the seconds they are at that spot.
  **Exactly on a hit**: zoom in (up to 2000 px a second) and the waveform gets finer with it, down
  to a millisecond. The menu's **At 1:23.45…** takes a typed time: minutes and seconds
  (*1:23.45*), seconds (*83.45s*) or bar and beat (*17.3*, bar 17 beat 3). **Nudge 10 ms**,
  **Nudge a frame** (1/40 s) and **Nudge a beat** step it with − and + and stay open, for a finger.
  On the keyboard **,** and **.** nudge 10 ms, with Shift a frame. Nudges are never snapped.
  The line behind the cues shows how long each look stays.
  What's placed drags along the beat grid and onto the song's parts (Alt: free), or moves with the
  arrow keys once it has the focus (a beat, Shift a bar); an effect bar's end (or Alt+arrows) makes it longer,
  right-click or Del removes. The **wheel zooms** round the pointer (Shift+wheel scrolls sideways).
  The **Effects** track opens (its ▸): a row for each knob its effects have (speed, size, spread...)
  with a line over every bar at that knob's value. Drag the line up or down to change the effect's
  own value; double-click it (or Alt+click) for a point there, and the knob follows a **curve**
  along that bar: drag the points, double-click one to take it away. A Speed curve plays the same
  whether you play up to a moment, jump there or render from there. A cue
  list's track opens too, into its **level** over the song: a dashed line at full until you click in
  the row, which puts a point there (one point: that level all song long; more: straight lines
  between them, snapped to the beat, Alt: free). Drag the points, double-click one to take it away.
  From the keyboard: Enter on the row puts a point at the playhead; on a point the up and down arrows
  change its level (5 %, Shift 1 %), left and right move it a beat (Shift a bar), Delete removes it.
  It scales the list's fader (the fader still pulls it down), playing or stopped at a place in the song, until you move the
  list by hand. The **Moments** track opens into **how long** each moment lasts, a bar from it on: drag its
  end, or the arrow keys on it (half a second, Shift a tenth; 30 s at most). Play runs
  the show on the song's clock, in Live and on the 3D stage
  too (Live has a play/pause chip with the time at the top). Going through the song is safe: grab
  the green playhead anywhere along its height (or drag on the ruler, click a part, Home, End, the
  arrows) and the stage is the show at that point. It's the same whichever way you come from: a cue
  is as far into its fade as it would be, an effect is at its step, a strobe or a blinder that's going
  on there is on. The stage holds still only as far as the song does: standing there, effects and a
  chase run on, and a strobe goes on (30 s at most); move the playhead and it's exact again.
  Machines don't fire from it: a flame or the fog the playhead stands in shows in the 2D and 3D
  pictures, not on the real stage. They only fire while playing forward; confetti, flames, sparks and CO2 only with the machines
  armed (the chip in the transport says which; a strobe, blinder, fog or bubble hit fires on Safe
  too); flames, CO2 and sparks carry a hazard mark on the tracks, confetti a 1×.
  Let go while it was playing and it plays on from there. Space plays and pauses; the volume stays with this browser.
  **Sync** (next to the volume) is for a speaker that plays late: a Bluetooth box or the hall's
  mixer puts the music 150 to 300 ms behind, and every hit comes early on stage. *Lights later*
  in ms (−10 / +10, or typed; below 0 the lights come earlier) moves only the sound: it runs that
  far ahead of the song's clock, the lights keep to the clock, so the same moment of the song is
  always the same stage. **Find it by ear**: Start the clicks, tap the big button on each click as
  you hear it, and *Use* what it found. It's this device's (kept in this browser), and changing it
  while the song plays doesn't make the lights jump.
  **On a phone**: Fit never squeezes a song under 6 px a second (it scrolls instead), two fingers
  pinch to zoom round them and pan along the song, one finger on an empty track scrolls it, and
  the parts on the ruler are 44 px high. Hold a cue for its menu: the nudges and At… are there.
  **Rec presses** (in the transport, or **R** on the Timeline) records what you press while the song
  plays: go to Live and press your looks (tiles, their keys, MIDI pads, GO, Space, Back, Ctrl+K and
  the command line, a list switched on or off), hold Blinder, Drop, Strobe, a group's or a list's
  flash, switch effects on and off (one a look runs too), hit Blackout (B, the GO strip, the phone),
  Release all or Stop effects, Tap or set The 1, and move any fader (the grand master and its Fade
  out, a list's or a group's master, FX speed and size, the haze level, from the screen, a MIDI
  controller or the phone). Each lands on the song where you did it (by the press's own time, so a
  busy page doesn't shift it, and never later than the song has played, so arming it never changes
  a fade). A look goes on its list's track, a held flash or Blinder as a moment as long as you held
  it, an effect as a bar until you switch it off (or Release all, Stop effects or the end of the take
  end it), faders on a *Faders* track (thinned to five values a second, plus where it settled), the
  tempo on a *Tempo* track. What's not recorded, and said once when you press it: a colour or
  position tapped over the looks, Haze on or off, the Autopilot and Energy switched (the looks the
  Autopilot plays are recorded). The take also writes where the faders stood when it began, so its
  replay starts from there. While it's armed Live shows a red *Recording presses 1:23 · 40 presses*
  chip (tap it to stop). **One Ctrl+Z takes the whole take back**; on the Timeline, pick one press
  and **Del** removes just that one. A take ends when the song stops or ends, when you stop Rec
  presses, press Ctrl+Z, open another show (Rec presses goes off there) or pick Ready for the next
  performance. A reload in the middle of a take keeps what was recorded: it's on the song afterwards,
  said in a message, and Rec presses is off until you press it again.
  **Record a set with no song of the show's own** (a DJ, Spotify, a band): on Live press **Record**
  (the small red dot in the bar at the top; on a phone or a touch screen it's in the page's ⋯, and Ctrl+K has *Record
  the set* everywhere). The timeline then runs on the app's own clock from that
  moment (after whatever is on it already), grows as long as you keep going (no stop at 4:00) and
  the chip says it's recording and for how long. Tap the chip to stop: the timeline is as long as
  the take, one Ctrl+Z takes it back. It's a normal timeline: play it from the Timeline and the same
  looks, flashes and faders come at the same times, on a busy laptop too: what the song passes
  between two of the page's frames is done as of its own moment (up to 2 s back), so a chase is in
  the same place on every replay, and FX speed moved on the take speeds the effects up from where
  they were at that moment, not from the frame that got to it (a drag of the fader too: every step
  of it at its own moment, however many fall between two frames). The DMX output plays the take's
  presses itself the moment it gets to them, so a flash, the strobe, the grand master or a group
  master comes and goes at the same time on the wire however late the page is (it waited for the
  page before, up to most of a second on a loaded laptop). Strobe on what's lit takes the lights
  the cues have lit at that moment. The same goes for a programmed song: a Blinder, Strobe, fog or
  flame moment starts on time, the haze fader moves the hazers at its moment, and an effect bar's
  curves, a list's level line and the song's beat are worked out for the very moment each frame
  goes out, so a song played twice sends the same DMX at the same song time, and so does a song
  following a MIDI clock or timecode for the same clock. A take's *Tempo* track keeps its tempo
  while it plays (the tempo shown is the take's there, and a Tap meanwhile is overruled by it; it
  was put back to the show's own at the next frame before). Drop a song on it later and the song starts at
  its start; whatever was recorded past the song's end stays on, after it. Rec presses armed on the
  Timeline of a timeline with no song works the same way: played, it doesn't stop at its end while
  it's armed (it's as long as it was again if nothing got recorded).
  **Played from the very start** (Play at the top, or after Ready for the next performance) a song
  starts from a known state, whatever the last take left behind: every list's and group's master
  at full, FX speed and size at x1, the grand master at full when the song moves it itself (it's
  yours otherwise), then the faders and tempo the song has at its start. A message says what was put
  back. A reload
  carries on from where the song would be by now (silently until you touch the page, if the
  browser wants a click before it plays sound). **When the sound goes away** the lights never
  stop: they follow the song's clock, and the sound is brought back to where that clock is. A
  speaker slow to wake (Bluetooth, a phone): the song starts, and the sound comes in where the song
  is as soon as the device runs; if nothing comes within a second and a half it says *No sound yet*
  with a **Sound on** button (and it goes when the song stops or another show opens: it stayed over
  My lights after the demo). **iPad and iPhone, Silent Mode**: there the browser's sound follows
  the silent setting unless the page says it plays media; the app says so where Safari lets it
  (Safari 16.4 / 17 on, `navigator.audioSession`), and the songs then play in Silent Mode too.
  Where it can't (older iPads), nothing in the page can tell the sound is muted, so the first song
  on an iPad or iPhone says once: *No sound? Silent Mode mutes the browser* (the bell in Control
  Center, or the switch on the side). A call, the screen locked, another app taking the sound, the USB
  interface pulled: it says *The sound stopped* within a moment, and the sound comes back by itself
  when the device runs again (or when you come back to the page); a tap anywhere, or **Sound on**,
  asks for it again. On Live a *No sound: tap for Sound on* chip stays while it's off. Play wakes
  the sound in the tap itself, before the song is read and decoded (an iPhone only lets a page
  start sound inside the tap).
- **Before and after the song** (Timeline, under the song: **Before the song** and **After it**, in
  seconds, up to ten minutes each, none by default): time for the show around the song, an intro
  and a walk-on before it, the cheer and the house lights after it. On the ruler they sit left and
  right of the song, hatched and named, and the song's parts and beat grid stay over the song.
  Cues, effects, moments and the crowd go there like anywhere else (times before the song count
  down: -0:12.0). Play from the start (and **Home**) begins at the very start and the song comes in
  at its own 0:00; **End** goes to the end of the time after it, where the show stops. Next part
  from the intro goes to the song's first part. Making the time shorter never cuts off what's
  placed there (it says so). Things placed outside the song snap to half seconds.
- **The crowd** (Timeline, **Crowd** in the list on the left, its own track): the sound of a real
  crowd, from recordings (a hall full of people talking, a crowd cheering, a cheer that swells up
  and dies away; about 1.5 MB, credits in SONGS.md; without them, sounds made in the browser stand
  in). No applause and no clapping: they sounded ugly, so they're gone (an older show's Clapping
  plays as quiet cheering). **Chatter** (people talking while they wait), **Cheering**, **Roar**
  and **Quiet** change how the crowd sounds from there on, over the length of their bar (drag its end); **Cheer!** swells up and dies
  away over its bar. Right-click one for how loud it is. It plays with the song, in Live and with
  the 3D stage closed too, and it's in a video of the 3D stage. **Crowd** next to the song's
  volume switches it off, the slider next to it sets how loud it is against the song (both kept
  in this browser). The sounds come down once when a song with a crowd is first played (then
  they're kept for offline); playing them costs next to nothing. On the 3D stage the band (and the
  DJ) only play while there's music: the song playing on the timeline, or ♪ hearing a beat. Before
  the song, after it and with nothing playing they stand still where the last bar began.
- **A gig in one show** (Timeline, **Set list**): every song of the night in one show, in order,
  each with its own file or demo song, tempo, parts and cues. The lights, cues, effects and live
  pages are shared, so a patch fix is made once. **Add a song** puts a new one at the end; a click
  on a song shows it (and its tempo, when it has one, becomes the show's, with or without a file;
  so does Next song); double-click renames it, right-click (or ⋯) moves it earlier or later or
  removes it (Alt+↑/↓ move the focused one, or drag a song to its new place).
  **Duplicate (danced again later)** in the same menu is for a piece that comes twice (the finale,
  an encore): a copy right after it, *"Waltz (again)"*, with all its cues, moments, parts and tempo
  and the same music (kept once); drag it to where it's danced again. The copy is a song of its
  own: changing its cues leaves the first one alone.
  **On the day**: right-click a song, **Not tonight** (the string broke, the festival set is shorter).
  It stays in the set, struck through, with every cue on it; Next song passes over it (and says
  so), the Live set menu marks it, and **Tonight again** brings it back. *Remove from the set* on a
  song with cues asks first and offers *Not tonight* instead, so a song's programming never goes
  by accident. **Order** keeps set orders: ⋯, *Save this order…* ("Tuesday set", "Festival 45 min")
  keeps tonight's songs in this order; picking it in **Order** later puts those songs first in that
  order and makes the rest *not tonight*. The song that's up stays up. One Undo each. Pick several files at once in **Load a song…** and
  they become the set in the order of their names (number them 01, 02, …): the first goes on the
  song that's up, each other one is a new song with its tempo and parts found, and **Light them all**
  puts looks on every one of them. **Count-in**: none (the drummer counts) or a bar of
  clicks from this device. **Between songs**: a look a song that ends by itself goes to (else its
  last look stays). On Live the generated page starts with the band's buttons (with two or more
  songs, or one that has a file or cues: a band without backing tracks has a set of names too, Next
  song steps through it and Play on a song with nothing to play says so): **Play** (and
  Pause; it says the song and where it is), **Next song** (it names the one after) and **Next
  part**, with the keys `,` `.` and `-`, and MIDI Learn like any button (a foot pedal); Edit, Add,
  "Songs" puts them on a page of your own. The chip at the top (**2/5** and the song's name) opens the
  whole set to pick any song, an earlier one too; so does Ctrl+K, "song". Next song is not another show: the song is stopped at
  its start and its first look comes up, while haze, the other lists, Blind or On stage and Arm
  stay as they are and nothing goes dark (a nervous double tap skips one song, not two). Play
  from the start begins a beat before the song's first downbeat, so pressed on the drummer's
  "four" the song's "one" comes with the band's (with a count-in the clicks come first and the
  song comes in on its first downbeat). **Next part** waits for the next bar line (the 1 of the
  next bar, counted from the song's first downbeat in 4/4) and jumps to the next part of the song, so
  a backing track played from here comes in on a 1 with the band (the tile says "on the bar" while it
  waits; a song without a tempo jumps at once) (a chorus left out, a solo cut short; pause to hold a longer solo, then
  Next part): it's a jump, so a moment in between never fires and a cue it lands on keeps its
  machines quiet. A song without parts uses its cues as parts. **Hold part** (a fourth button, key
  `=` on the page Live makes, MIDI Learn for a pedal, on the phone too): the band vamps, so the part
  the song is in goes round. At its end (its start plus whole bars, so it comes back on a 1) the
  song jumps back to the part's start, lights and backing track together, until you press it again;
  then the song goes on into the next part at the next bar line (pressed in the part's last bar it
  simply plays on into it). A chip at the top says **Holding Verse** (a tap there lets go too), and
  Next part lets go of it as well. Following a DAW's clock or timecode the DAW decides where the
  song is, so the hold there is the lights' own: the look and the effects (on the beat) stay as they
  are and nothing on the song happens while the DAW plays on (the chip says *lights*); let go, on
  the next bar line the stage goes back to where the song is by then (a jump). Loop the DAW's part
  too if the band vamps to the track. Pyro in a held part fires once, the first time through,
  never on a repeat and never from the jump back; held by the lights only, a moment the DAW passes
  meanwhile doesn't fire (the pyro report says *held*). Letting go mid-part jumps to the next part,
  and a jump never fires a moment, not even one right on that part's start: let go in the part's
  last bar to have it. **Sound here** (Live's header, the
  ⋯ menu on a phone, the note next to the volume on the Timeline): off when the band plays live,
  so nothing comes out of this device while the song's clock runs on and the lights follow it (a
  video of the 3D stage still gets the song). Kept in this browser. A phone remote gets the
  buttons too.
  **The laptop slept** (a lid closed, the battery saver) while a song played: the computer's clocks
  stop while it sleeps, so by its own clock the song would carry on where it stopped. When it wakes
  the app sees the wall clock jumped (2 s or more ahead of the song's own clock) and puts the song
  where it would be by now, as if it had played on: round a held part, through a Next part that was
  waiting, at its end if it would have finished by then. It's a jump, so nothing it slept over
  fires (pyro moments are in the report as *slept*), and it says so. Cue lists a GO started stay
  where they were (a fade or a wait goes on from where it stood). A song following a DAW's clock or
  timecode isn't moved by this: the next tick says where it is. The box held the last look meanwhile,
  the machines went to 0 (see below).
- **The stage in 3D** (2D / 3D above the stage): a hall with the stage and the band ("We Are Not
  The Band"), truss, PA, LED walls, backline and gear, the crew at work (monitors at the side of
  the stage, sound and lights at FOH, a camera, two follow spots), an audience of a few hundred
  people, and your lights as they are right now: beams in the haze, pools on the
  deck, moving heads turning, confetti, bubbles, flames, sparks and CO2 from the effect machines
  (confetti lies where it lands for half a minute and fades away, the newest burst taking the place
  of the oldest pieces when there's too much; sparks are hard white-hot points brighter than white that light up a warm glow round their fountain, flames a tight see-through column; fog spreads over the stage and is gone about half a minute after
  the machine stops).
  Drag to look round (camera views: Front, FOH, Side, Top, from the stage, and **Selected**: the
  camera flies to the selected lights, near enough to see them; **Show it in 3D** in a light's
  right-click menu, on the plan or in the fixture list, opens the 3D stage and does the same.
  **Measure** (next to Aim, or in ⋯ when the toolbar is short of room): click two points, the deck, the floor, a wall, the cyc or a light, and a line between
  them says how far apart they are, how far across and how far up or down. One light alone says
  how high it hangs (the same number as its Height field, and above the deck when it's over it),
  and where its beam lands now (the deck, the floor, a wall, the cyc): how far away and how
  wide it is there (for the real rig: which lens, which height). Esc clears it; full screen for a
  presentation; a reload keeps the camera where it was). **Camera moves**: the camera films the
  show by itself, picked from the little arrow next to Tour (the button starts and stops the one
  picked; under the moves, **Your views**: **Save this view…** keeps where the camera is by a name,
  with the show ("Table 12", the bride's view), a click flies back to it, × forgets it).
  **Tour** goes slowly round the room. **Broadcast** is a live TV director: hard cuts on
  the bar lines, mostly between views of the whole stage from out front (from the back of the
  room, front left, front right, high up, over the crowd) and a crane, now and then a close-up from
  the pit or a handheld at the side of the stage, each shot held 2 to 8 bars (shorter when it's
  loud), the wide shot on a drop. **Crane** sweeps over the crowd up to the stage and back, rising
  in between. **Steadicam** walks along the front of the stage and round the band (or the DJ),
  swaying a little with each step. **Drone** flies big arcs high up, dives in towards the stage on
  a drop and pulls back out when it's quiet. **Band cam** cuts between close-ups on the beat: hands
  on the guitars, the drummer, the singer at the mic, the keys; in the club and at the party the
  DJ's hands, the DJ and the crowd; on the test truss the lights, one kind after another. They
  follow the music (the beat, how hard your lights hit, the song's parts when the timeline plays),
  stay inside the room and out of the truss, the deck and the people, and a recording gets exactly
  what you see. Dragging the stage (or the wheel) stops a move, a click on a light doesn't; the
  move running is kept in this tab with the camera. The camera
  exposes like a real one: looking into the lights from the stage it turns down, a dark look it
  lifts a little. A click selects a light (an orange frame round each selected one), the same
  selection as the plan. **Move** and **Turn** put it where it really hangs (let go near a truss and it hangs on it,
  near the deck and it stands on it); Hang, On the deck and In front mount the whole selection:
  under the nearest truss (yours or the room's, within 6 m), on the deck under it (the room's or one
  of your stage decks, else the nearest one within 6 m), on the floor just past the stage's front
  edge. Nothing to hang on or stand on (your own stage with no truss or deck yet, an MVR import):
  they stay where they are and a toast says so.
  **Aim**: click a spot (the deck, the floor, a wall, the theatre's cyc, the cinema's screen) and the selected moving heads point there (it works out pan and tilt from
  how each one hangs and its pan/tilt range, and from what lining them up on marks found out;
  Record keeps it). Heads that were dark come on so you
  see where they point, at half on stage and full while blind, and the note says how many.
  Under the toolbar with Aim: **Aim at mark…** points them at one of the stage's marks (the ones
  from Set up lights, or the stage's corners and centre when the show has none), and right after an
  aim **Save as position preset** keeps it as one (each head its own pan and tilt; on a mark it's
  that mark's preset, which follows when the heads are lined up again; the programmer then holds
  the preset, so Record keeps the preset). A head that can't get there is said by name instead of
  quietly staying put, and gets a red ring in 3D: **can't reach it** is past its pan/tilt range (it
  stays where it was), **truss in the way** means it can point there but its beam would go through
  a truss (the room's where it's shown, and your own; it's pointed there anyway). Another tool or
  another selection clears the rings.
  **Footprints** (under the toolbar in Select, Move, Turn and Aim) lays every lit light's pool on
  the floor (on the deck where it's over the deck), see-through in its colour: where it is, which
  way it points and how wide its beam is now, zoom included. Coverage and gaps at a glance while you
  hang and point the rig. It's worked out four times a second, not every frame, and isn't in videos
  or renders; pools on walls or the cyc aren't drawn, a beam pointing at the horizon is cut off at
  30 m. Off by default, not kept. **Calibrate** (one head selected):
  point the real head at a spot on the stage with the pan/tilt pad, click that spot in 3D, and its
  pan and tilt offsets are set so the 3D stage and Aim agree with the room. A head that points
  the wrong way round: invert pan or tilt in its patch's **Mounting** tab (the offsets, swap and
  its pan/tilt range are there too, with a guided "point it at a mark").
  Several lights at once: the gizmo moves them all, or turns each in its place by the same amount;
  the panel at the bottom sets X, height, Z, turn, tip and roll for the whole selection ("mixed"
  means they differ; − and + move each one a step; a tap on its name folds it away, and it stays
  folded in this browser), Spread puts them evenly between the outer two, **Place…** opens their Mounting tab for all of them (rows, arcs, circles, a truss, fanned out),
  and Aim turns fixed lights (PARs, blinders, strobes) to face the spot too. A light clicked here
  is selected in the fixture list too (it scrolls to it). Moving heads turn at a real head's speed
  (about two seconds for a full pan, speeding up and braking), so a fast effect looks like a real
  head chasing it, with smaller swings when it's too fast to follow; what goes out to the lights is
  the same either way. Heads with more axes: **endless pan and tilt** (a turning channel: off, CW,
  stop, CCW) turn round and round past any position while it turns, and go back to their position
  the short way when it stops; a **third axis (roll)** turns the head round its own beam, to an angle
  or on and on, and its gobos and prism turn with it. The programmer has them under the sliders
  (Pan rotation, Tilt rotation, Roll, Roll rotation, with a button for each range), the console on
  its Position page; fixture files bring them in (OFL PanContinuous / TiltContinuous / Rotation,
  GDTF PanRotate / TiltRotate). The library has an endless head and a beam head with a roll.
  **Moving bars** (heads in a row, each tilting on its own, sometimes panning too) are lights whose
  cells are heads: pick heads in the cell picker (or "1.2 thru 1.3" on the console) and the pan and
  tilt controls point just them, the rest keep the bar's; a cue keeps each head's, and fades them
  on its position time. A move effect on a bar runs along its heads (a tilt sweep with spread is a
  wave from head to head, a fan fans them); on a bar whose heads only tilt, its pan part turns the
  whole bar. Record, Update and position presets keep each head's own position, and an encoder with
  no heads picked turns each head from where it is (a fan stays a fan). Heads that pan each are
  drawn panning each; a bar with its own pan or tilt besides its heads' keeps their motors at the
  middle unless set, so an angle doesn't count twice. In 3D each head is drawn on the bar with its own motor and its own beam in its cell's
  colour, and the bar pans as one. Fixture files bring them in: GDTF heads (a tilt on each head's
  axis, the colour on the beam under it: one cell), OFL pixels with a tilt each. The library has a
  bar of four.
  A beam is as wide as the light's data says: its fixture file's beam angle
  (OFL's lens, a GDTF zoom or beam angle, QLC+'s lens), narrowest to widest over its zoom; the
  library's heads have their data sheets' angles. One whose file doesn't say gets a guess for its
  kind. The patch dialog's Mounting tab shows it under **Its beam**, and takes the real light's own
  angles when they differ (empty: its type's again). **Spill** (next to Ambient) is how much your lights light up the room round
  them: the band, the deck, the walls and the haze's glow (0 only their beams and where they land;
  it starts lower than it used to be). A spot's gobo shows in 3D as the real pattern: fingers of light in the haze
  and its picture where the beam lands: the deck, the floor (on raked seats, the seats), and the room's walls, its ceiling, the
  theatre's cyc and the cinema's screen (a wall washer runs its colour up the wall; with the built-in
  room hidden for your own venue model, only the floor). Which pattern comes from the slot's name in the fixture
  file, in English or German (Stars, Sterne, Flower, Dots, Breakup, Leaves, Water, Spiral, Tunnel,
  Window, Snowflake, Heart, Triangle and so on: 96 of them, symbols and the classic metal ones);
  a slot whose name says nothing ("Gobo 5") gets a pattern of its own, different from the others
  on its wheel, and Open is none; the programmer's gobo buttons show the same pictures. Glass gobos
  (Rainbow glass, Fire glass, Ocean glass, Aurora, Stained glass, Galaxy glass, Sunset) are in
  colour and tint the light. A second wheel lays its pattern over the first. The gobo rotation
  channel turns it as its ranges say (an index range is an angle, CW and CCW ranges turn slow to
  fast; a range called reverse, backward or rückwärts turns the other way too); without ranges 0 is
  still. The library's generic gobo spot turns its gobo and its prism either way (index, CW, stop,
  CCW), as real heads do. Where the wheel has them, **Shake** makes the gobo shake and
  **Wheel ↻ / ↺** runs the whole wheel round through its gobos (buttons under the gobos; a cue keeps
  them). The **prism** splits the beam and the picture: 3, 5 or 8 facets, round or in a line, as the
  prism channel's ranges say (a plain prism channel: three round), turned by its rotation channel.
  The **animation wheel** slides a breakup through the beam as far as it's in, running as its
  rotation says. The **iris** closes the beam down. The **focus** is sharp at one throw: near for 0,
  far for 1, so a head focused for the floor is soft on a closer wall; **frost** softens on top.
  Channels with named ranges (a prism's facets, a rotation's index, CW, stop and CCW) get a button
  for each range above their slider; the slider fine-tunes within it. The library's **Profile spot**
  has all of it: CMY and a colour wheel, a rotating gobo wheel with shake, a fixed wheel with glass
  gobos, an animation wheel, three prisms, iris, zoom, focus and frost. The symbols come from a small
  font that comes with the app (a part of Noto Sans Symbols, SIL Open Font License), so every
  computer draws them the same. The orange frame round the selected lights fades while you work on their
  look (the programmer, effects, presets, the cues, a light's patch), so a colour or an effect shows
  as it is, and comes back as soon as the pointer is on the stage, the fixture list, the groups or
  the cell picker again, or the selection changes. A Live page's stage and the timeline's picture
  never show it: they're for looking. On a busy computer that draws the 3D only a few times a second the heads
  still move at that speed, they don't jump; after the tab was hidden they're straight where the
  show has them. Switching between Program, Timeline and Live keeps the 3D stage as it is
  (it's only built again after 2D, or 3 minutes away from it). The **Haze** slider is
  how much haze is in the air (it acts at once, over its whole range); while the fog machines run
  the room fills up as the fog spreads (the beams show more everywhere) and it clears with the fog. A fog machine blasts a hard jet out of its nozzle
  that brakes after a few metres; then the cloud rolls out over the whole stage and drifts towards
  the audience within 10 to 20 s, getting thinner as it goes, spills off the edge of the stage and
  is gone 30 to 40 s after the machine stops. A hazer's haze rises and spreads further, so it fills
  the room more evenly. Fog is greyish where no light is and in the colour of the beams it's in; placed on the deck
  it faces the band (turn it with Turn to blow somewhere else). **Glow** is the halo round bright
  lenses. **Ambient** is the room's own light besides yours (the sky, the house,
  reflections, how much of the walls and roof you see): on a curve like the eye's, so most of the
  slider is the dark end; low to start with (the walls near black), 0 for a black venue where only
  your lights show anything (the camera then doesn't lift a dark look either), kept in this browser.
  The church's stained glass goes with it too: daylight at the top, only faintly lit from the street
  by night. The band plays along on the beat: the guitarists' left hands round the necks (sliding
  to the next chord at the bar line), strumming across the strings, hands on the keys, the
  drummer's sticks in his fists hitting the drums, his feet on the kick and hi-hat pedals. The
  more your lights do, the more they move: the singer steps back from the mic at the end of a
  phrase to jump or clap, the others bang their heads, stomp and lean back.
  The crowd nods and bobs on the beat, and the more your lights do, the more of them jump (the
  front rows first, friends together, landing on the beat), throw their arms up and bang their
  heads; some film with their phones or sit on someone's shoulders, and ten of them wave flags,
  most with the band's banner from the backdrop on them (it reads the right way round from both
  sides): side to side, a bar there and back, wider when it's loud, the cloth streaming behind the
  pole, swinging round at each turn, drooping when it slows and rippling when it's fast.
  The LED screens beside the stage show the show the way a TV director films it (the **Broadcast**
  camera move, its own cuts, live; in the pub the TVs show it too). Off in the Venue panel (**The
  live camera on the screens**) they show the band's name; at the lowest drawing quality too, held still there
  (painted again only for a new name: the page is busiest then).
  **Venue**: the room, **Big stage** (the hall) or **Small club / pub**: the same band on a smaller
  stage across the end of a room with brick walls and a low ceiling, two little trusses hung from
  it, a PA on poles, TVs on the walls, a bar at the back with its bartender, a few dozen people.
  Your lights move onto its rig (where the plan puts them: a quarter across the plan is a quarter
  across that stage); lights you placed by hand in 3D stay where you put them, and Reset puts them
  on the room's rig. Dragging a light on the plan moves it in 3D too (by as much, at its height).
  **A moved head keeps its aim**: drag moving heads on the plan or with the 3D arrows and every
  look, position preset and the programmer is worked out again for their new place, so the beams
  land on the same spots as before (the floor, or the deck where they hit the deck). The same
  goes for typing a place or a turn in their panel (or − / +), Spread, Hang / On the deck / In
  front, Reset and the Place… dialog. The toast says so; **Move with it** there takes that back, the
  looks and the programmer's pan and tilt both, the heads stay where they went and the beams move
  with them (that's a step of its own: Ctrl+Z after it brings the kept aims back). The move and the
  kept aims are one Undo step, so Ctrl+Z right after a move puts the heads back where they were,
  aims and all, and redo brings both again. The button only works while that's still the last
  change (otherwise it says so, and Ctrl+Z steps back one change at a time). An aim the head can't reach from its new place keeps its
  old values, and a position preset shared by several lights (one pan and tilt for all) is left as
  it was: the toast counts both ("1 aim out of reach", "1 shared preset left as it was").
  Ctrl+K "move" makes moving with the heads the show's way (the toast then offers **Keep on the
  spots**).
  **Fixed lights keep their spots too**: a PAR, a wash, a strobe or a bar has no pan and tilt, so
  when one is moved the same ways (but not turned by hand as well: that turn is what you wanted)
  the light itself turns, the smallest turn that puts its beam back on the spot it lit on the floor
  or the deck ("3 PARs turned to keep their spots"). Only lights that really pointed down at
  something get turned: one aimed shallower than about 24 degrees below level (a blinder at the
  crowd's eyes), up into the roof or at a spot more than 25 m away keeps its turn. **Move with it**
  puts the turn back the same way, and Ctrl+Z takes the move and the turn back together. Fog and effect machines aren't aimed, they stay as
  they are.
  **Your own truss**: **Venue** → **Add truss** puts a 4 m straight truss over the middle of the
  stage (a metre under the room's lowest truss, in any room), **Add tower** a ground support tower
  (under the selected truss's free end, its top at the truss's top). Click a piece to select it
  (it glows orange; that lets go of the lights, and a light clicked lets go of it): the panel at the
  bottom says how long it is and how many lights hang on it, "nothing holds it up" when no tower
  stands under it or the frame it's part of (the costs count chain hoists for it then; "an end on
  nothing" when one end is), **Tower under it**, **Towers under both ends** (a tower under each
  end that has none, its top at the truss's top), **Delete** (or the
  Delete key; Escape lets go of it).
  **By numbers**: every piece's panel has **X m** and **Z m** (a truss's or a deck's middle, a
  tower's place; X across the stage, 0 its middle, Z more towards the audience) and **Turn °** for a
  truss (which way it runs seen from above: 0 across the stage, 90 front to back) or a deck (0 or 90),
  **Height m** for a tower (its top). Type one and it goes there the same way a drag takes it, lights
  on it and all (their beams as for a move), only without snapping onto the next piece. Next to
  them it says how far it is from the stage's front edge ("2.0 m behind the front"). **Length** picks one of the standard F34 lengths (1, 1.5, 2,
  2.5, 3, 4, 5, 6, 8, 10 or 12 m): it keeps its middle, the towers under its ends go to the new ends,
  and the lights on it stay put, unless one would end up past an end, then they're all spread out
  along the new length instead. **Height m** is its bottom chord over the floor: type one and it goes
  up or down with what hangs on it. In Select or Move the arrows move it, and everything on it goes
  along: every light hanging on it (within half a metre of its line, between its ends) moves by as
  much, and so do the towers under its ends. The heads on it then keep their beams on the same spots
  (or take them along, as above: the same toast, the same **Move with it**), and the whole move is
  one Undo step, the kept aims with it. A light let go of near your truss hangs on it as on the room's. It's kept in the
  show (FORMAT.md, `settings.stage3d.rig`). Pieces are named truss1, truss2, tower1...; a deleted
  piece's number isn't given to the next one (the MVR export makes its uuids from them).
  **Turn** with a truss selected gives it one ring: drag it and the truss turns round its middle about
  the vertical, in 15° steps (hold Shift for any angle). The lights on it go round with it and turn as
  much (their own Turn °), the towers under its ends too; the heads' beams as for a move, one Undo
  step. A tower doesn't turn.
  **Corners and frames**: drag a truss so one of its ends comes within 30 cm of another truss's end
  and it snaps onto it: the two are joined and a 0.3 m box corner block shows at the joint. Pull them
  apart again (or delete one) and the corner is gone; nothing to tidy up. Quicker: with a truss
  selected, **Add truss at its end** has **↰ Left**, **↑ Straight** and **↱ Right**: a new piece as
  long as the selected one, from its free end on, a quarter turn left or right (as seen from above,
  going out along it) or straight on, with the corner block between. The new one is selected, so
  the next click goes on from its end: **Add truss**, then Left three times, is a square frame with
  four corners.
  **Moving a whole structure**: double-click a piece (or **Whole structure** in its panel) and
  everything joined to it is selected: the trusses joined at its corners and on round the frame, the
  towers under their ends, decks butted onto each other. Shift+click a truss, tower or deck to put
  it on the selection or take it off again. The arrows then move the lot at once, and **Turn** turns
  it round its middle (15° steps, Shift free; a set with a deck in it turns a quarter at a time):
  every light hanging on any of those trusses or standing on those decks goes along, the heads'
  beams as for a move, one Undo step. **Just this one** goes back to the piece on its own. Moving one
  truss of a frame on its own still works, its corners then open up (pull it back near and they
  snap shut again). Delete only takes single pieces.
  **Stage decks**: **Venue** → **Add deck** puts a 2 x 1 m deck on 0.4 m legs on the floor (in front
  of the room's stage, or in its middle without one); click Add deck again and the next one butts on to
  the right of the last, so a row is a few clicks. Select one to move it with the arrows: let go
  with an edge within 30 cm of another deck's and it snaps against it (butted edge to edge, its front
  in line with the neighbour's). **Turn 90°** in its panel (or the ring in Turn) turns it a quarter.
  **Size** picks 2 x 1, 1 x 1 or 2 x 0.5 m, **Height** its legs (0.2, 0.4, 0.6, 0.8 or 1 m). A deck
  is ground: a light let go on it stands on its top, and lights standing on it go along when it's
  moved, turned or raised. Beams that come down over a deck land on its top, so a head moved with
  its beams kept on their spots aims at the deck, not at the floor under it. Deleting a deck puts
  what stood on it down on the floor.
  **Putting lights on it**: select the lights, then **Hang on truss…** in their panel (it lists your
  trusses by where they are, "Truss 2, 4 m, over the stage front, 5.5 m up", and the one under the
  pointer lights up in 3D) spreads them evenly along the one you pick, in the order they come along it, the outer two
  a quarter metre in from its ends, hung under it as **Hang** does (heads upside down, PARs pointing
  down, a ring by its top, a fog machine on top). **Spread them out** in the truss's panel does the
  same for the lights already on it. Their recorded looks are worked out again so the beams stay on
  their spots (the toast's **Move with it** takes that back; one Undo takes the spread back, aims
  and all). The other
  way round, from the truss: **Pick lights to hang…** in its panel, then click the lights in 3D
  (each click picks one or drops it again, the panel counts them, the truss stays selected) and
  **Done** spreads them on it the same way. Cancel or Escape stops picking.
  **Deleting a truss with lights on it** asks first: **Take them down** deletes those lights too, as
  deleting them yourself would (out of their groups, cues and presets; a group left empty goes), and
  **Leave them there** keeps them where they hung, in the air. Either way one Undo brings it back.
  Not yet: T pieces (a truss ending on the middle of another), lights on a tower.
  The camera views go inside the pub. The demos bring rooms of their own: a club
  (a stage framed by truss on four towers, a truss over the dance floor, a bar at the back, a
  mirror ball), a party room (a square of truss over the crowd, no stage) and an empty room with
  one truss; the camera views go inside them too. The Cinema, Bar, Theatre, Church and Wedding templates bring theirs: a
  **Cinema** (a big screen between red curtains, a stage in front of it for premieres, raked rows of
  red seats with an audience, step lights in the aisles, wall washers, house lights and a starry
  ceiling, the projection booth at the back) and a **Bar** (a long counter, a back bar of bottles on
  lit shelves in front of a mirror, pendant lamps, people on the stools and two bartenders, tables
  along the walls, a little dance floor with a mirror ball), a **Theatre** (a big proscenium stage with
  its gold frame and red house curtain, a cyclorama at the back, lighting bars over the stage,
  booms in the wings, footlights, a fly tower for its drops, raked stalls and a balcony full of
  people, a chandelier) and a
  **Church** (the chancel up its steps with the altar, candles, the cross and the choir benches,
  the lectern, pews down the nave with the congregation, stained glass down both walls and a round
  window over the altar, the roof's beams) and a **Ballroom** for the Wedding template (draped walls
  the uplights colour, round tables with the guests and a candle each, a parquet dance floor with
  couples dancing, the head table with the couple, the cake, the DJ, chandeliers); every light of those templates is
  installed where such a room has it, and the camera moves film them as they are. **Your stage**: your real stage at its size,
  width and depth in metres, on a riser (1.2 m) or on the floor, 0 to 4 trusses across it on
  towers and how high their underside is. The room, its crowd and the camera views and moves are
  built for it, and a band plays on it: all five from about 8 x 5 m, without the keys or the drums on a
  smaller one, a singer and a guitar in a corner of a pub. Your lights hang on its trusses and the plan is that stage (a quarter across the
  plan is a quarter of its width), so **Measure** gives real distances. It's kept with the show.
  The plan (2D) shows the stage's width and depth on its edges, with a tick a metre (a longer one
  every 5): the hall's 14 x 9 m, the pub's, or your own stage's. A big rig (150 lights and more) is
  painted on the plan in one go each frame instead of a shape per light, so 500 heads keep it
  smooth; you click, drag, right-click and Alt-click lights as ever, the names stay, and the lights
  you select are drawn on their own over it (beams are plain there, no blur).
  **Band name**: your band's name on the
  backdrop, the banners, the screens and the kick drum (painted in the style of the band picture
  that's there by default; leave it empty for the picture; in the club and at the party it's on
  the front of the DJ booth). Both are kept with the show (the screens' live camera in this browser).
  A mirror ball (the bar's, the club's) turns on its own motor, music or not; light it with the
  pinspots aimed at it and it throws its dots round the room, walls, ceiling and floor, sweeping
  round as it turns, with thin rays through the haze. It never hangs dead still: on its chain it
  sways and twists a little. Add **Mirror ball with a DMX motor** (generic types) and its one
  channel sets the motor: stopped, turning one way or the other, slow to fast; that ball takes the
  room's place (the Bar template has one, slow all evening and faster for the disco).
  The theatre, church and cinema templates put nobody on stage: no band, a calm audience (on
  your own stage too). Lights keep their places when you change the room; the ones that end up
  outside it (a church's lights 11.85 m up, on a stage with a 9.6 m ceiling) are said: select
  them and press **Reset** in the lights' panel to hang them in this room.
  Load your own venue or stage as a 3D model (.glb, or a .gltf with everything inside),
  fitted onto the floor (a model in millimetres or centimetres is scaled down), then size, place
  and turn it; the built-in room can go (its box says what that is here: in the church the whole
  church, on the big stage the band, the truss and the crowd). The model stays in this browser. Its panel closes with
  its X or Esc. The tools stay on one row: on a smaller 3D view Haze, Glow, Ambient, the video size and
  full screen are under **More** (⋯), on a phone the camera views and Venue too.
- **A video of the 3D stage**: **Record** (the red dot in the 3D toolbar) records what the 3D stage
  shows, with the song or the demo beat (and the crowd) in it when the timeline plays. The easy way: Timeline,
  Play, 3D on its picture, Record. A red REC chip counts the time; **Stop** saves
  "<show name> 3D <date>.mp4" to your downloads. It's an MP4 (H.264 and AAC) where the browser can
  make one, a WebM (VP9 and Opus) where it can't; both play in VLC and in browsers. A browser that
  only makes WebM (Firefox) says "WebM only" next to Record: Instagram and many phones want MP4,
  so record in Chrome, Edge or Safari, or convert the file. Video size
  (next to Record, or under More): **1080p** draws the stage at 1920 x 1080 while it records,
  whatever the window (it shows with bars here and goes back after Stop), **9:16** is 1080 x 1920
  for phones (Reels, Stories) with a lens wide enough to get the band and the lights in from where
  the camera is, **As shown** is the size on the screen. 30 frames a second; the sound is as loud
  as the timeline's volume. If the computer couldn't draw 20 frames a second while it recorded,
  the note at Stop says the video stutters and what to try (As shown, or fewer tabs). The layout
  holds still while it records (a window made narrower doesn't end the take). Closing the 3D
  view saves what's recorded so far; closing the page ends it without a file. A browser that can't
  record says so.
- **Render a video (up to 8K)**: **Render** (next to Record) draws the video frame by frame instead
  of recording it as it plays, so it never stutters, whatever the computer: **1080p**, **9:16**
  (1080 x 1920), **4K** (3840 x 2160) or **8K** (7680 x 4320), at 25, 30, 50 or 60 frames a second.
  With views saved (Your views), **From** picks one: the camera is set there before the first frame.
  It renders **the song from its start**, **the song from the playhead** for as many seconds as you
  say (at most to the song's end: a short clip with its sound), or **the look as it is** for as many
  seconds, with no sound (without a song on the timeline, only that). It starts from the
  look on stage now (the lists playing, the effects on, the masters), then the song's cues come at
  their moments; **With what's in the programmer** takes the programmer along too (when the
  programmer holds something and it's off, the panel says so, and that the video would be dark if
  nothing is recorded; **Put it in** ticks it). It starts on 1080p and 10 s. **Save a picture** next
  to Render saves one PNG of the stage as it is now at the size picked (for a proposal or the client). The sound is the
  song's file (or the demo beat) mixed at full, not the speakers. The panel says how long the video
  is and about how big the file gets. While it renders the 3D stage shows the frames being drawn and
  a chip counts the per cent and the time left (at the video's shape, not stretched to the
  window's); **Stop** ends it and saves nothing, and closing or reloading the page asks first. It runs its own
  copy of the show: nothing goes out to the lights from it, and the show here (the box, the cues,
  the programmer) goes on as it is. Slower than real time at 4K and 8K (each frame is drawn at full
  size with the glow and the haze), but every frame is there. Where the browser asks where to save
  (Chrome, Edge) the file goes straight to disk as it's made (an 8K song is gigabytes); elsewhere
  it's saved to the downloads at the end. It's an MP4: H.264 where the browser encodes that size,
  else HEVC or AV1 (8K usually needs one of those: a graphics card that encodes them, or the
  browser's own slower encoder), VP9 last; the sound AAC, or Opus where AAC isn't there (Chrome on
  Linux). A graphics card that can't draw that big says so before anything starts, one that runs
  out of memory part way stops the render with a note. The crowd is in it as you hear it (its track: chatting while they wait before the song, the cheers where they come, at the **Crowd** volume; switched off, it's left out).
- **Interface size** (the ⋯ menu: − 100 % +, or Ctrl+K "size"): everything bigger or smaller, kept
  in this browser.
- **Dim the screen** for a dark booth: the moon at the top right of Live (also while locked), Ctrl+K
  "dim", or the hand-over card. Grounds go darker, the words dimmer (still easy to read), GO and
  the other bright buttons darker, and the look pictures, the 3D stage and the plan's pixels at
  little more than half, so the laptop doesn't glow into the room during the prayer. Kept in this
  browser (the booth laptop stays dimmed); the moon again brings it back. The same menu has **Hide the hints** (the little blue notes at the top of the
  panels) and brings them back.
- **Bright for the sun** for a laptop in daylight (an open-air stage in the afternoon, where a dark
  screen only shows the sky): the sun next to the moon on Live (also while locked), the ⋯ menu, or
  Ctrl+K "sun". A light ground with black words, thicker lines, the status colours deep enough to
  read on white (white words on GO and the other coloured buttons), and a bigger GO and Blackout.
  The pictures (looks, the 3D stage, the plan) stay as they are. Kept in this browser like Dim; the
  two are never on at once (one switches the other off). Off by default.
- **The live page's own controls** (top right of Live): **Button size**, **Stage** (the 2D/3D stage
  next to the buttons, or not; a phone remembers its own, and starts without it so the buttons come
  first), **Full screen**. A page's tab menu also has **Rebuild all pages from the show…**
  for a generated page that should start over from what's in the show now.
- **Your layout**: drag the gaps between the panels to make the lists, the programmer or the cues
  bigger (double-click a gap for the normal size, or focus it and use the arrows). Remembered in
  the browser. The chips at the top of the programmer (Intensity, Colour, Position, Channels) jump
  to that part and show where you are.
- **Room for the stage**: the top bar stays one row. When the boxes' pills don't fit on it (a laptop
  screen, several boxes) they fold into one button with a status dot, as on a tablet: its list has
  every box, Connect and **The rig (RDM)…**. On a tablet held upright (up to 900 px) Undo and
  Redo are in the ⋯ menu, as on a phone. On the stage plan the names never run into each other
  and stay inside the plan: each goes under its light, above it, or beside it; one with no room
  left is shown on hover (a selected light always shows its name). A curtain or a drop is a line
  across the stage with its name at one end; names of the lights along it may sit on the line. A
  crowded plan writes its names a size smaller when that fits more of them. On a narrow plan the symbols
  get smaller so neighbours keep apart. On a touch screen every light takes a tap within 44 px of
  it (an invisible area round its symbol, under the other lights' own drawings, so a tap on a
  symbol is always that light); the drawing doesn't change. A phone held sideways shows the plan
  in a pane of its own with its tools in one row. Zoom with the wheel or a pinch (on a laptop also +); the
  zoom figure next to it fits the whole stage again. New lights land clear of the ones there: a
  row of their own where the stage has room, else each on the freest spot.
- **A light's patch** (double-click it in the list, or "Name, address, mode…" in its menu): name,
  number (what the console goes by; one no other light has), universe, address (it says when channels are shared and offers the next free spot), the DIP
  switches to click, its type and mode. When it shares channels with the lights after it (a
  bigger mode, say) it offers to move those up just as far as needed. When the fixture knows its
  real light (or one answers RDM at its address), **The real light** shows what that light says:
  its address, mode, label and how it's doing (status, temperature), with the fixes either way
  (**Set the light to 5** over RDM, or move the patch to where the light is), any of the light's
  own modes to pick, Identify, and Name it. Several selected (Enter, or "Patch the 6 selected…" in the
  menu): a universe for all, addresses one after the other from a start (with a gap if you like),
  names numbered, and when they're all one type a **Mode** for all (the 6 PARs into 8ch at the
  rental: the run is worked out with the new mode's channels, the channels set by number go along by
  name, one Undo with the rest); it says where the run ends and what it would sit on. A run that doesn't fit
  before 512 goes on to the next universe, whole lights, after what's patched there ("1 to 480 on
  universe 5, then universes 6 and 7"), like Add does: nothing is left dark past 512. With only a
  universe typed each light keeps its own address there, and the overlap with the lights already
  on it is said just the same (**Start at N, the next free one** puts them after those). On an
  overlap the button says **Patch them anyway**, and the toast after says how many now share
  channels. **Numbered** picks the order addresses and names go in: as they are in the list (the
  default), in the order you picked them, or left to right on the stage (a truss re-patched from
  stage left); the dialog says which light comes first and which last. One Undo takes it back.
  Lights that share a channel with another one are pink in the fixture list and get a dashed red
  ring on the stage plan, so you see which two on the stage are really one light on the wire.
- **A light's channels** (the patch's **Channels** tab): its mode channel by channel, to hold
  next to the DMX table in the manual: number, DMX address, name, what it does, which coarse
  channel a fine (16 bit) one belongs to, the default, the gobo and colour wheel slots. Its other
  modes say what picking one does (how many channels more or fewer, which lights after it would
  move and to where, what comes free): **Use it**, or **Use it, move the lights after it**. The real
  light has to be set to the same mode (its menu, DIP switches, or RDM).
  - **Try every channel**: each one has a slider and a number that send that value to the real
    light (through the programmer, so Blind, Blackout and the machines' arming apply as always), a
    wheel's or a gobo's slots are buttons that send the middle of their range, and **All to
    default**, **All to 0**, **All full** and **Let go of all** do the whole light. A held channel is
    marked; its **×** gives it back to the show.
  - **Change what the channels do**: name, what it does, fine, default and the named ranges, right in
    the table. **Save for all N lights of this type** (a type of your own changes in place; one from
    the library becomes a copy the lights use) or **Only for** this light (a copy for it alone).
    **Done** (or closing the window, or another tab) saves what you changed the first way; **Throw
    the changes away** drops it. A name that only said what the channel does follows it ("Red" made
    green is "Green"). To add or remove channels, use "Change the channel layout" in the fixture
    list's menu (with more lights of that model than you picked, it asks: all of them, or only those).
  - **A ring or a matrix** shows one pixel's channels, standing for every pixel: their sliders set
    all pixels at once, and changing what one does (a GRB panel: the first is green, the second red)
    changes it on every pixel.
- **A ring's or a matrix's LEDs** (the patch's **LEDs** tab): which way it's wired, in words, and a
  picture of it seen from the front. The **Test picture** is an F with its corners in four colours
  on a matrix (top left red, top right green, bottom left blue, bottom right yellow), and an arrow
  pointing up with red at the top of the rim and green on its right on a ring: it looks wrong
  whichever way the real one is off. **Show the picture on the real one too** puts it on the LEDs.
  Mirrored or turned on the real one? **Mirror ↔**, **Mirror ↕**, **Turn ↻** and **↺ Turn** until
  it looks like the picture (a ring also turns by one LED, and **Inside out** when its data starts
  in the middle). **Find the wiring on the real one** lights the first LED red, the second green
  and the last blue; click where you see each of them in the picture, and the wiring follows.
  **Data order** shows the same three and walks a dot along the LEDs. **Wiring by hand**: columns
  and rows, the corner the data starts in, along the rows or the columns, zigzag; or the LEDs per
  ring, the direction and the angle. It's the light's own wiring (two of the same panel can hang
  differently); **Set up: All N of this type** gives them all the same, **Back to the type's
  wiring** drops it. Effects, the stage and the 3D stage follow it: the pictures, and the pixel
  shows that run along a light too (Rainbow, Chase, Meteor rain, Flames, Dual scanner, Theatre
  chase, Plasma and the rest go by where each LED is, so a rainbow goes across a zigzag panel
  column by column and a mirrored strip runs the other way).
  - **Which way it runs** (a pixel bar, a strip from the library: lights with cells but no ring or
    matrix): **It runs the other way** for one hung the other way round, its first cell at the
    right as you look at it. Effects run along it from there and the 2D and 3D stage draw it so;
    the DMX stays the same. With **Set up: All N of this type** it goes for all of them.
  - **How the LEDs light** (also for a pixel strip): WS2812 pixels on a LuxDMX box go through its
    gamma and brightness and are rounded to 8 bits, so the low end of a fade is simply off (at
    brightness 150, everything below DMX 25), and over its power cap everything is dimmed together.
    The 2D and 3D stage draw them that way: what the real LEDs don't show is dark there too. The
    numbers come from the box that plays the light, through its bridge or through LuxDMX Link 1.4 or
    later (same universe and start channel: "From
    dmx-gateway: its pixel port on universe 10, brightness 150, gamma 2.2, a 500 mA cap"), else
    from a port as it comes (gamma 2.2, brightness 255, no cap). **Brightness**, **Gamma**, **Power
    cap**, **mA per colour** and **mA dark** can be set here for a light whose box isn't connected
    or says something else; **As the box has it** goes back. It says from which DMX value on a
    colour lights at all. Only the pictures change: what goes out is the same.
- **Setting up a light** (the patch's **Mounting** tab, or **Mounting…** in a light's menu, for the selection too): how it's mounted, the way it's done at a
  rig. A moving head is **Hung** (under a truss, it goes onto the nearest one), **Standing**, **On
  its side** on the left or right (base against a tower, head towards the middle) or **at the
  back** (head towards the audience), with **its front** (the side with the display: at pan 50 %
  a head tilts that way) facing the audience, a side, the back, up or down. A fixed light points
  **straight down**, **at the stage**, **at the audience**, **straight up** or **up at the back**.
  Exact angles too (turn, tip, roll). Next to it a 3D picture of just that light (the same models
  and beams as the 3D stage, a floor, what it hangs on, a person for scale; drag round it, Front,
  Side, Above). **Try it**: Home (pan and tilt 50 %), pan to each end, tilt to each end, the beam
  on and off, on the picture and, with **On the real lights too**, on the real ones (through the
  programmer, so Blind, Blackout and the machine safety apply as always; machines get nothing;
  switching it off or closing gives the lights back what they had). Watch the real head do what
  the picture does, or let it ask: **Check which way it turns…** swings the pan, then the tilt, a
  little and back, and you say whether the real one does the same, goes the other way (the picture
  is turned round) or tilts instead (its type has pan and tilt mixed up: that's put right for every
  light of the type). Set how it's mounted first. By hand: its type can have the direction the other way round from this light: **Pan turns the
  other way round** (or tilt) puts the picture, Aim and the 3D stage right and changes nothing on
  the wire. **Invert pan** / **Invert tilt** turn what a cue sends round instead (the real head and
  the picture both follow): for heads that should mirror each other. **Pan range** and **Tilt range** for a light whose type
  doesn't say (540 and 270 if nothing does). **Point it at a mark**: pick the centre of the stage
  or a front corner (it says how far from the middle and the edge, to put a bit of tape there), the
  head goes where the model thinks the mark is, nudge it (1°, 5° or 0.2° steps) until the real beam
  is on the mark, then **It's on the mark** works out its pan and tilt offsets: Aim and the 3D stage
  agree with the room from then on.
  **Its beam**: **Measure it…** works the angle out from a tape measure: how far it is from the lens
  to a wall, how wide the circle there is, with a zoom at 0 % and at 100 % (a zoom that closes as it
  goes up is kept that way round). **Match how bright it is…**: pick a light everything is compared
  to, put both on a white wall, dim the brighter one until they look the same, **They look the
  same**; the 3D stage then draws this one as much brighter or darker. **At full** and **At 50 %**
  set it by eye against the picture (a lamp that stays dark for long has less at 50 %). Both are for
  all the lights of the same type in the set, and for the pictures only: the DMX stays.
  **Set up** picks more lights at once (the selected ones, all
  of its type, a group): mount, invert, swap and range go to all of them, each in its own place,
  mirrored for the ones on the other side of the middle (on its side on the left becomes on its
  side on the right); **Make the other 3 like Head 1** copies one light's setup to the rest (its
  offsets only when asked: every head is a little different). One Undo per change.
- **A whole group at once**: **Place and turn the group…** in a group's menu, **Mounting of the 8
  selected…** in a light's, **Place…** on the 3D stage. The box at the top puts them **in a
  row**, **an arc**, **a circle** or **a column**, on a truss of the room, the stage or the floor, or
  at a height, with the width, the middle and the depth in metres, in the order they are in now or
  the fixture list's. Then their direction: all at a mark (fixed lights point there, heads turn
  their front to it), **Fan out** by so many degrees from the middle one to the outer ones (minus:
  inwards), **All parallel**. **Mirrored pairs** makes the heads on the right pan the other way, so
  one pan value opens and closes the pair. How they hang, the angles, the beam and the rest below go
  to all of them too.
- **Set up lights** (the message after Add fixtures, **Set up the 4 lights…** in a light's menu, or
  Ctrl+K "set up"): from "it's patched" to "they all do the same", in six short steps (three for lights that don't move: Light up, How
  they hang, Beam size). Open any of
  them at any time, in any order, and come back later. **On the real lights** lets the real ones do
  what the picture does; cues and effects leave them alone meanwhile, Blind, Blackout and the masters
  still apply (it says so when one of them keeps the lights dark). Closing gives them back. Undo
  in here goes back to where it was opened, not further.
  1. **Light up**: one light blinks, the others are dark. Is it the right one? If not, it says what
     to look at: the address as DIP switches, the mode, the cable.
  2. **How they hang**: all at once, some of them (the first half on one truss, the second on the
     other) or one by one, in a row on a truss, roughly. Tick **measured with
     a tape** when the places are exact: then the marks have less to find out.
  3. **Which way they turn**: the heads nod to one side. Tap the ones that don't do it like the
     picture, a quarter turn a tap (their front faces another way). Then they swing sideways: tap
     the ones that go the other way.
  4. **Point at marks**: put a few crosses of tape on the stage (the stage's corners do as well).
     Push the lit circle onto a cross: drag it on the picture, use the arrows or the arrow keys (5 cm,
     20 cm or 1 m a step, Shift five times that; as seen from the audience or from the stage), or type
     pan and tilt. **It's on Front left**, and the next head comes up. Nothing to press afterwards:
     every mark is used at once. It says how far off each head may still be ("± 10 cm") and which
     mark helps most next. What to expect: one mark finds the
     direction, two bring it to a circle's width, with four it usually hits any spot within 10 cm.
     The ± is on the careful side: it counts what the show can't know yet, and a hand's width on the floor
     for each mark (on a small stage under a low truss that's more than it sounds). Heads on the same truss learn from
     the ones done before, so do the first one well.
     A head that pans the other way or hangs quite differently from what the show says is found
     from three or four marks, and so is one that goes further than its type says (630° instead of
     540°, usual with a generic type): until four marks have settled that it says so in the ±. Something doesn't fit: it names the mark, steer it
     there again or put its place right under **Where the marks are…** (type it, or drag it on the
     picture); every head that was on it is worked out again.
  5. **Beam size**, so the pictures show circles as big as the real ones: push one edge of the circle
     onto a cross, then the other edge (no tape measure), or type how wide the circle is, or move a
     slider until it looks right. With a zoom at both ends. For all lights of the type.
  6. **Try together**: click anywhere on the stage and all of them go there; follow a spot round,
     all parallel, circle, side to side, up and down. One is off? Tap it, and it's back at the marks.
- **The looks follow.** Where the looks aim at the stage or the audience the way the app set it,
  they're aimed again as soon as you change how a head hangs, turns or lines up. A position you set
  by hand in a look stays as it is.
- **Put right later**: what was measured is kept with the show. A head bumped in the afternoon: **Start
  Head 3 again** and two or three marks. Moved a light in the show by hand since? It asks whether the
  real one moved too. **Make position presets of the marks** makes one preset per mark with every
  head's own pan and tilt; cues that use them follow whenever a head is lined up again.
- **Effects move every head the same way** (step 6; on in new shows): left is left and up is up for
  every head, however it hangs, whichever way its front is and however far it turns, so a circle is
  the same circle for all of them. Off (as in shows made before), an effect turns each head by a part
  of its own range. Inverted heads stay mirrored either way.
- **Find pan and tilt** (in the menu of a light whose profile names nothing that moves it, a plain
  profile from RDM with "Channel 1" to "Channel 12"; and on the patch dialog's Channels tab of any
  light that doesn't move, "Does it move?", for a file that got it wrong): every channel with a
  slider that goes to the real light ("Profile says" what it does now); say which one is **Pan**
  and which **Tilt** (the channel after it as its 16-bit fine one when its name says so, or pick
  it), which one is the **Dimmer** and which opens the **Shutter** (left where the light is on and
  steady), so it lights while you steer it onto marks; one channel may reset the light or turn its
  lamp off, put that slider back to 0 then; how far each goes (540° and 270° unless the manual says
  otherwise; lining it up on four marks measures it later), and save it for this light or for all of its type. It's
  a head from then on (Aim, 3D, presets), and **Save and line it up on marks** goes straight on to the
  marks in Set up lights.
- **Several at once** go in even rows, numbered left to right, and become a group with their name
  (**Make them a group** in Add fixtures), so one tap selects them. Up to 512 in one go (How many
  says so past that; add the rest in a second go).
- **Big rigs**: past a dozen lights the fixture list gets a filter (name, type, group, or an
  address: "25" finds whatever sits on channel 25 of any universe; "2.17", "2/17", "u2 17" or
  "U2 · 17" as the list writes it, the light on universe 2 that channel 17 belongs to; "u2" all of
  universe 2; "#17" light number 17, the number in front of its name). Add fixtures works from the keyboard: it opens
  in its search box, Enter takes the first tile you see (the built-in ones come first; "6-in-1" finds
  the 6-in-1 PAR), Enter again goes on to How many, also while a library light is still coming down; Down goes
  into the tiles, the arrows move between them. Lights that would share channels with others get the
  red note and a pink **Add anyway, sharing channels** button: Enter in a field doesn't add them, only
  that button does (a doubled dimmer on purpose is fine). More than fit, with no address typed: it
  says how many fit and puts the rest on the next universe with room (all of them go in, never half
  and a "full"). With an address typed that runs past 512 none go in, and it says where to start. In the fixture list, lights that overlap
  (counted where a big matrix's channels really are) and lights whose last channels run past 512
  get a ⚠ and a note to select them. Two different lights sharing channels also get a red bar at
  the top (*PAR 2 shares channels with PAR 1 (channels 5 to 7)*) with **Move PAR 2 to 12** (the
  next free address; Ctrl+Z takes it back) or **Leave it**. Meanwhile the lights' safety holds on
  those channels: a channel that is one light's strobe, shutter, mode or program channel, a dimmer,
  a fog, haze or machine channel keeps that light's own value, never the other light's bytes (a
  beginner's PAR 2 at 5 used to put full strobe on PAR 1's strobe channel, past the strobe limit).
  So the strobe limit, the fog limit, a laser's Arm, a winch's height and the pyro rules hold for
  what goes out on each channel. Two identical lights at one address (one look for both, on
  purpose) are left as they are and not said. Tab never gets stuck: focus that fell to
  the page goes on in the view you're in.
- **Universe numbers**: counted from 0 as Art-Net does (Add fixtures, a light's patch). sACN counts
  from 1, so next to the field it says the sACN number too: universe 0 here is sACN universe 1.

## Pyro (OpenFireworks nodes)

The app can fire the jacks of an OpenFireworks ignition node (24 jacks, a
fleet of them on one universe) from cues and from the timeline. This is real pyrotechnics, so the
rules are strict and mostly about what *doesn't* fire. The node's side is its interface doc
(draft v0.2a); this is what the app does with it.

**Your first shot.** Do it with a test lamp (a bulb or an igniter tester) on the jack, never a
real match, the first time and after every change to the rig.

1. Patch the node: Library > *OpenFireworks Node (24 ch)*, or Scan the rig. It's named
   *OpenFireworks 1* and marked **pyro** in the patch list, it's not a light.
2. On the node: `dmx on` in its console (DMX is off on a new node), then arm it in its **own
   web page**. The app never arms a node, and you can't from the app.
3. LuxDMX Link 1.6.1 or newer runs (the device pill says *Link 1.4.0: update for pyro* on an
   old one, with **Update**). The app's window holds the nodes (only one does).
4. More > Pyro: **Ask the nodes**. A node patched from the library is found by a rig scan the
   first time (the button scans when a node isn't found yet), then it shows SAFE or ARMED and its
   jacks. The checklist at the top of the panel, *Before the first GO*, says what's missing, line
   by line, with a button where there's one thing to do.
5. **Make a test cue** in the panel: pick the node and a jack. It makes a list *Pyro test* with
   one cue *Fire J1 of OpenFireworks 1*, no lights, delay 2 s (a list's first cue needs a delay
   of 1.5 s or more: the safety goes up with its GO). The deck is put on it. It doesn't arm and
   doesn't fire. (Or Record with only the node selected: that makes a cue for the pyro alone,
   then tick its jacks in the cue's *Pyro* section.)
6. Output on stage (not Blind). Hold **Arm** in the top bar until it says Armed, then **GO**.
   The lamp lights 2 s later for a moment.
7. The panel's run says how it went: "the jack says fired" only when the node said so. Anything
   that didn't go off is said with why (Link too old, the node's DMX off, not armed in its page,
   too early, already fired).

Ctrl+K "fire", "pyro", "ignite" or "jack" finds the Pyro panel and how to fire. A pyro node's
Channels tab says it too, with buttons to the cue's Pyro section and the panel.

**Patching.** Library > *OpenFireworks Node (24 ch)*, 26 channels: 1 safety, 2 key, 3 to 26 fire
J1 to J24. It goes on universe 100 by default (Art-Net 100, sACN 101), not 0, so a light universe
never lands on it. Easier: scan the rig (RDM). The nodes answer behind their fleet master (one IP,
one universe, every node its own UID and start address) and are recognised by their maker's name
*OpenFireworks* plus model 1, not by the prototype maker id alone. *Patch the new lights* puts each
one where it is. The node's own default is 1 + (node number - 1) x 26, so 19 nodes fit one
universe. Two nodes whose 26 channels overlap are both ignored by the node: the app warns about it
in the pyro panel and before a run. DMX is **off** on a new node: type `dmx on` in its console
first, else nothing you send counts.

You need LuxDMX Link 1.6.1 or newer (the box in the browser can't do it). Link sends a pyro
universe only unicast, to the node(s) that said they play it, never broadcast or multicast, even
with `-to` set, and in one protocol: Art-Net, or sACN when the Link device is set to sACN alone.
*Both* still means Art-Net for a pyro universe (Art-Net and sACN would be two senders at the node,
and a jack could fire twice). And it's the **only** thing that reaches a node: a pyro universe goes
out only from the window that holds it. Nobody holding it means nothing of it goes out at all, not
even from another page that happens to have lights patched on universe 100, and no other route
(an address of its own, `-to`) ever sends to a node's address. Link knows a node by its name
(*OpenFireworks*, in its ArtPollReply or over RDM with model 1) and by the app telling it which
universes its nodes are on (absent ones too). When a window lets go of a universe (disarmed a
while, Link removed, the page closed), the node gets three frames of all zeros first, from the app
and from Link itself if the window just vanished. An older Link gets no pyro universe at all:
nothing goes to the nodes, every shot is skipped, and the app says "LuxDMX Link 1.6.1 needed for
pyro" (1.6.0 isn't enough: it could still let a light page's universe 100 through).

**Updating Link.** The device pill says the version Link runs (*Link 1.4.0: update for pyro* when
it's too old, with **Update**; the Pyro panel's checklist says it too). Update downloads the new
file for your system, the same as Get Link; run it, it replaces the old one and starts itself.
The app sees the new version come in and says "LuxDMX Link 1.6.3 is connected: updated". From
1.6.2 on the installer checks which version answers after the start: if the old one comes back
(a service or a startup entry of your own that starts the old file again, say a systemd unit with
`Restart=always`), it says so and stops there, and the app says "came back as 1.4.0, the old one"
rather than updated. Stop that service (or point it at the new file), then run the new file again.

An older Link than the newest one is said with or without pyro in the show: the pill gets an
**Update to 1.6.3** button (the newest is the app's own Link source, or the downloads when they
say newer). A copy of the app without the downloads (a dev copy on localhost) points to the app on
GitHub Pages for them. A Link older than 1.6.2 also drops the sensors' unit prefix: an
OpenFireworks node's voltages are in millivolts (its interface doc), so the app reads them as
that and shows *1.50 V*, not *1499 V*. Other makers' sensors are shown as their Link says them.

**One window at a time.** Only one window sends to the pyro nodes. A second tab (even with another
show) or a second browser on the same Link is refused: it says "another window is sending to the
pyro nodes" and nothing fires from it, its shots are skipped and said. The first window keeps the
nodes until it's disarmed for a few seconds with no pyro going on, or closed. (A window takes them
when you arm with nodes in the show, or when a run with pyro starts.) A refused window asks Link
again now and then (sooner when Link says the nodes are free), without disturbing the routes of
the window that has them. The browser's own lock between tabs needs a secure page (https or
localhost); without it no tab counts as holding the nodes, and Link's one-window rule is the guard:
nothing fires until Link has said the universe is this window's.

**Cues.** In a cue's inspector, *Pyro*: pick a node and toggle the jacks that fire when that cue
is GO'd. Several jacks, several nodes, all in the same frame. On the timeline, the *Pyro* chip
puts a pyro moment on the special lane. One moment that fires jacks on more than 5 nodes gets a
warning: the fleet sends at most 5 nodes per fire command, so the rest may come a bit late.
A cue's *delay* counts for its pyro too: the jacks fire at the GO plus the delay, and the 1.5 s the
safety needs are counted to then (so a first cue with a delay of 1.5 s or more can fire).
A jack fires **once a run**: GO again on its cue (after Back, say), or a second cue or moment on
the same jack, is skipped and said ("already fired this run"). The jack buttons mark a jack that's
on another cue or moment too (a dashed outline and a line under them), and the warnings before a
run list it. A new run (the list stopped and GO'd again, the song stopped and played again) may
fire it again.

**What fires, and when.** Only these: a GO on a cue list (the deck button, a key, MIDI, the phone)
on a cue that has pyro, a cue's own follow or wait that continues a list a GO started, and a
timeline playing through a pyro moment. Never: Auto GO and the autopilot (that's busking), flash
buttons, effects, faders, the programmer, presets, releasing a blackout, loading or reloading a
show, resuming, jumping to a cue, scrubbing or seeking the timeline, rendering, the 3D preview, or
anything in Blind. A cue that can't fire in time is skipped and said so, never fired late: a shot
asked for more than 50 ms after its moment (the page or the output busy over it) is skipped ("came
too late"), and one that's in time goes out with the next output frame, so it's on the wire at most
75 ms after its moment, or not at all. (An ordinary page frame running 30 or 40 ms late doesn't lose
a song's moment.) A shot only counts as fired once the frame with it was handed to Link.
GO on a list that's fading out after its last cue starts it from the top: that first cue's shots
are skipped (too soon), and said.

**The safety protocol.** While a run with pyro ahead is going, the app holds channel 1 at 178 and
channel 2 at 90 (the key) on every node, from at least 1.5 s before the first pyro cue. On the
timeline it goes down again right after the song's last pyro moment (and its 200 ms pulse), not at
the end of the song; a list's goes down after its last pyro cue. A fire is
0 to 255 for 200 ms (at least 3 frames), then 0. Frames go out steadily at 40 a second. The first
cue of a list can't fire on the GO that starts the list (the safety needs its 1.5 s first), and on
the timeline a pyro moment less than 1.5 s after play is skipped. After a short pause (under 10 s),
the node takes the safety back after a few frames, so the app waits 150 ms after resuming before
it fires. Safety and key go to 0 in the same frame on Stop, Pause, the list's end, Release,
Blackout, Blind, disarming the machines, losing Link and closing the page.

A **gap in the stream** counts like a pause. The node keeps its safety over up to 2 s without a
frame, and resets after that (it then needs the safety again, and every fire channel at 0 before a
new edge). So when nothing went out to the nodes for more than 1.8 s (the page or the output thread
stalled, Link gone a moment), the next frame says safety 0, the safety comes up again, and a shot
less than 150 ms after that (1.5 s if the safety was last valid 10 s or more before) is skipped and
said ("the stream to the node had a gap"). Shorter gaps change nothing: a shot right after one
fires, as the node would take it.

**Following a MIDI clock or timecode.** A song that follows a DAW's clock waits where the clock left it when
the ticks stop (a pulled cable, a crashed DAW: no Stop comes). After 0.5 s without a tick the
safety goes down ("the clock the song follows went quiet"), and comes back up when the clock
ticks again, with the short lead before the next shot. A real MIDI Stop pauses the song as before.
Following MIDI timecode the song runs on by itself for a second over a gap (freewheel), but the
safety goes down after 0.25 s without timecode, so nothing fires on a freewheel.

**Holding a part** (Hold part on Live, for a vamp): a moment in the held part fires the first time
the song plays through it and never again while the part goes round (not even an "already fired"
try: the record says *held*), and never from the jump back to the part's start. The safety goes
down over a held part with no moment still to come in it, and up again before the end of a pass
when the next part's first moment is near, so letting go in the last bar fires it. Held by the
lights only (following a DAW), nothing on the song fires until it's let go. **The laptop slept**
mid-song: the song is put where it would be by now, and every moment it slept over is skipped
(*slept*), never fired late.

**A page that hangs.** The frames come from the output thread, which keeps going when the page is
busy. But Stop, Pause, Blackout and Blind are pressed on the page, so the thread doesn't wait for
it: when the page hasn't said anything for 250 ms (a long task, a frozen tab) the thread drops the
safety and the key to 0 by itself, and a pyro moment the song reaches while the page is stalled is
never fired from the thread (it doesn't know if the song would have looped or jumped there): it's
skipped and said ("the page stalled"). A pressed Stop gets to the wire in the next frame when the
page is fine; when it isn't, the safety is down at most about 300 ms after the page went quiet.

The safety is only up while the output is **live** and the machines are **armed** (hold Arm, like
for flames; the Arm button is in the top bar as soon as a node is patched, even with no other machine). Arming the *node* is a different thing and the app never does it: that's in the
node's own web page or over USB, by the person responsible (owner's decision, 2026-12-26). While a
node is armed it also refuses a new address or name over RDM; the app says "the node is armed:
disarm it in its own page to change the address".

**Before a run** the app warns (it doesn't stop you) when a node isn't ARMED, a jack a cue fires
doesn't say *match ok*, a node didn't answer RDM, two nodes share channels, a pyro cue comes too
soon after the start, a moment uses more than 5 nodes, a jack is on more than one cue or moment,
another window has the nodes, or Link is too old. A jack a cue fires that already reads *fired*
gets its own line: "J1 of Front node already fired: unplug and plug it in again, or restart the
node (disarming doesn't reset it)". The node remembers a fired jack until the plug comes out or the
node restarts, and refuses it again until then (an override in the node's own web page lets one
more shot through), so a reloaded rack has to be replugged, not just disarmed and armed. About 1.5 s after the
safety goes up it asks each node whether it sees it (PYRO_STATUS byte 30). If one doesn't: "doesn't
see your safety: DMX off on the node (dmx on in its console), wrong universe or address, or not
reachable".

**Marks.** A pyro node has a red **pyro** chip in the patch list; a cue that fires jacks gets a
red **pyro** mark on its card (and its list on the console's strip, its moment on the timeline,
its tile), above any other mark. A phone guest can't GO a marked cue.

**Live status.** The pyro panel (More > Pyro, there once a node is patched) shows the safety as the app sends it, and per node
its state (SAFE, ARMED, FAULT, SEQ RUNNING), VSYS and VFIRE, temperature, the anomaly count (and how
many came during the run going on), and J1 to J24 in colour: no plug, match ok, open, short,
fired, unknown. *Ask the nodes* reads them again (one PYRO_STATUS per node, sensors as fallback for
anything that doesn't have it); a node of the show that isn't found over RDM yet makes it scan
the rig first (the panel's own poll does that at most once a minute). VSYS and VFIRE read in volts
whatever prefix the node gives them (12000 mV is 12 V); only a temperature reads in °C.

**After the show** (the list stops or the song ends) the app asks the nodes again and checks every
shot: sent and the jack says fired, sent but the jack doesn't, sent and the node wasn't asked
(not found over RDM: then whether it went off isn't known, and it's said that way, never "fired"),
skipped and why (too early, too
late, the page stalled, a gap in the stream, already fired this run, blind, not armed, blackout,
Link gone or too old, another window, jumped over, held, slept over). A shot on a jack that read
*fired* before the run counts as didn't go off with the reason (the node refused it: unplug and
plug in again, or restart the node), not as fired because the jack still says fired. Once a run holds even when the output thread
breaks mid-show and the page takes over sending (or the other way round): what one fired, the
other knows. A moment added to the song while it plays goes into the record too. The panel shows it, a toast names the ones
that didn't go off with the reason per shot (the node not armed, its DMX off so it didn't see
the safety, not found over RDM), and the last 20 runs are kept with the show (`pyroRuns` in the
file). When nothing fired, the warnings from the start of the run stay open under it.

**What the app checks, and what it can't.** It checks its own side: what it sends, when, and what
the nodes report back. It can't see the rack, the wiring, whether a match is the right one, or who
is standing where. It can't arm or disarm a node and won't ever. A node that isn't reachable at
all only shows up as "not found yet" (and its shots as sent, not known whether they went off). The firmware notes say a node only takes part about 1 s after a
master change, and an unreachable node can hold the next fire up to 1 s before it's dropped: the
app can't see either from here. Keep a person with a hand on the node's own disarm.

## The ideas, in one minute

- **Fixtures** are your lights. **Groups** are named sets of them ("Front", "Movers"); effects run
  along a group's order.
- **Presets** are named looks (a colour, a position). A cue remembers the preset, not the value,
  so changing "Warm white" once changes every cue that uses it (right-click one: **Change colour…**
  for its colour on the wheel, or **Update from the selected lights**). Recording or updating a light
  whose colour you didn't touch keeps the preset it shows. A preset keeps a value per light where
  they differ (each head's own position): **Update from the selected lights** with only some of the
  lights that use it selected changes just those (the others stay as they were); with all of them it
  changes the shared value. The message counts it: *"Half" updated: 1 light changed in 1 cue. 1
  other light using it stays as it was*, with Undo. To see where one is used before you change it,
  right-click it: **Select the 12 lights that use it** picks them (in any cue, its pixels too, or
  in the programmer right now), and **Where it's used…** lists its cues, list by list, with how many
  of each cue's lights have it; a click on one goes to that cue.
  **Update from the selected lights** while a cue is still fading takes where the fade is going
  (what you set in the programmer on top), never the frame in between, the same as Record and U: 10 s
  into a 20 s move to Audience the preset stays Audience, and the message says *Spot 1 was still
  fading: took where the cue goes*. A new preset from the selection does the same.
  **Change colour…** says beforehand what it touches: the cues that use it, how many lights have
  their own version of it (*4 lights have their own version of Blue*; **Keep their own versions**,
  on unless you untick it, moves them by the same hue so a deeper blue becomes a deeper teal; untick
  it and they take the new colour too), and the cue on stage that uses it (*On stage now in cue 1
  "Walk-in": the stage changes as you pick*; tick **Change the stage only at Done** to keep the
  stage as it is while you look for the colour). Under the wheel: **Hue** in degrees, **Saturation**
  in per cent and a **Hex** box for a brand sheet's colour (`#00a39b`). The whole dialog is one undo
  step with the name: one Ctrl+Z after a long drag and a rename puts the name, the colour and the
  lights' own versions back. **Cancel** puts it back as it was; Ctrl+Z inside it does the same.
  Desk style, the first Ctrl+Z after a change in the programmer takes that back first; after a
  preset update or recolour it says so: *The programmer is back as it was. Ctrl+Z again takes back
  "Audience" updated (15 cues)*.
- **"All the blue cues to teal"** (right-click a preset): **Swap for another in the cues…** puts
  another preset of the same kind in its place, in every cue, in the picked cards, or in a run of
  cue numbers (*cues 10 to 30*); for a colour, tick **And the plain colours like it** to take the
  wheel colours near it too (within 20° of its hue, saturated ones only). It says beforehand how
  many cues and lights change, and is one undo step. Colours typed into the looks from the wheel
  can go by presets first: the wand next to Colours (or Ctrl+K "Make colours into presets") makes
  each colour a preset gives exactly into a reference to it, and a colour two looks share into a
  new preset named after it (*Blue 2*). Nothing looks different on stage; Ctrl+Z takes it back.
- The **programmer** holds what you're changing right now. It sits on top of everything until you
  Record it into a cue or Clear it. (A pixel you gave a colour of its own keeps it under a colour effect; the
  rest of the light goes round with the effect.)
- A **cue** is a look plus timing. It only contains the lights you changed, so lights it doesn't
  mention keep doing what they were doing. Its timing (on the right when it's selected): a fade,
  and under **More timing** a delay, a fade out for lights getting darker, and times of their own
  for **Colour, Position and Beam** (empty: the fade), so a colour can change at once while the
  heads take 4 s to get to their marks. The **delay** (`wait` on the command line means the
  same) is how long after the GO the fade starts; the cue's then-setting *next, timed from its
  start* is something else (the next cue goes that many seconds after this one started). Rows,
  cards and the cue sheet write a cue's time short: `2 s`, up and down `2/6 s` (up 2, down 6), with a
  delay `1 + 2/6 s` (it's done after 7 s), in beats `4 b`; a screen reader hears it in words
  (*fade up 2 s, down 6 s, after a delay of 1 s*). Ctrl+K "delay" or "wait" says it too.
  **Delay spread** (under More timing, or `cue 1 delay 0 thru 2`) fans the delay over the cue's
  lights for a build-up: the first starts after the delay, the last that many seconds later, the
  others evenly between (16 PARs over 2 s: one every 133 ms). In the patch's order, or a group's
  (**In the order of**: its lights in the cue first, then the rest). A cue with it reads `0>2 + 2 s`
  on its row. A jump to the cue, Back and the Timeline start them all together, as they skip the
  delay; a follow after it waits for the last light.
- A **cue list** plays cues in order: with GO, or on their own (a chase). Several lists can run at
  once: brightness is highest-wins, everything else is latest-wins. House lights on their own
  list, a fog timer on another, the show on a third.
- **Effects** are chases, rainbows, circles, fire, lightning... They follow the tempo (Tap).
  An effect starts counting when its look or its button came on, so the stage on screen and the
  lights on the wire are on the same step. One that follows the tempo starts on the beat: a GO a
  hair before the beat (you aimed for it) waits for that beat.
  Moving heads have 28 moves: Circle, Figure eight, Pan and Tilt sweep, Fan, Cross, Swing and
  Ballyhoo, shapes drawn with the beam (Square, Triangle, Star, Heart, Spiral, Flower, Knot,
  Upright eight, Spirograph), sweeps with a character (Bounce, Zigzag, Searchlight, Wipers, Head
  bang on the beat, Step between four places on the beat, Wander, Shake) and the group together
  (Weave: neighbours against each other, Mirror circles, Focus point: the beams meet and open).
- **Live pages** are grids of buttons and faders: scenes, GO, flash, fog (only while held, with a
  hard maximum), masters. A fader can be the grand master, the tempo, a cue list's level, an
  effect's level or a group's (the dance floor, the shelves). A cue list's fader works as on the
  console: it sits at 0 while the list isn't playing, up from 0 starts it, down to 0 lets it go
  (and GO then plays it at full again). In Edit, a control's key is the key
  you press in its key field (one another button or Space/B uses is said), and Alt+arrows move it
  (up and down a row).

## Shows and files

Shows are saved in the browser as you go (the show manager lists them, with a picture of the
stage). The top bar says **…** for the moment a save is on its way and **saved** once it's
written (on a tablet a green tick by the show's name, the word for a screen reader); the write comes right after the change is drawn, so a Record on a long list shows its card
first (closing or reloading the tab writes what's waiting at once). If the browser won't keep it (its storage full, or blocked), the top bar says **not saved**
in red: save the show as a file then. **saved** only ever means the browser's own store has it. When
that store is full but the small quick copy still fits (the usual case: it's counted separately), the
top bar still says **not saved**, and a warning says the changes are only in a quick copy, with **Back
up all shows** right there: back up, then free some space in Shows (old shows, songs nothing uses).
Opening another show then doesn't lose them: the show is kept aside under its own name (*"Sunday
service" is kept aside*), its card stays in Shows, a backup has it, and opening it again brings it
back as it was. It goes back into the store by itself as soon as there's room (a show deleted, space
freed, the next edit, or a minute later). If there isn't even room to keep it aside, opening another
show asks first: **Save as file, then go on** or **Stay on this show**. To move a show to another computer or keep a backup, save it as a file: that's an open,
documented JSON format, see [FORMAT.md](FORMAT.md). **Send to another device** (Shows, or the More
menu on a tablet or phone) hands the file to the share sheet (Nearby Share, AirDrop, mail) where
there is one, and downloads it where there isn't. **Hand out as a link…** (Shows, or Ctrl+K "link")
puts the show, without your box, into one address, with a QR code for the board when it fits
(about 3 KB packed: a class template with a dozen lights and its looks does; a bigger show says it's
*Too big for a QR code* and gives the link only). **Copy the link**, or let the class scan it: the
link opens the app with that show, as its file would (a show of the same name there is asked about
first), and the address is cleaned so a reload doesn't open it again. The show is in the part after
the #, which no server sees. On the other side, "Open a show file", or just
drop the file on the app's window. It opens on its
looks, and when its box isn't connected yet it says so, with Connect right there. The file's name has
the day and time it was saved (`Tour 2026-12-23 18.40.luxdmx.json`), and every show carries its own id
and when it last changed (not only when it was saved), so one show between the office laptop and
the FOH laptop stays one show: a file of a show that's here already opens that one when they're
the same, and otherwise asks, like a backup does: when each was last changed, which is newer (or
that the file is older than the one here), **Keep both** (the file's as a show of its own),
**Replace it** (the file's in its place; the one here is kept in its Versions) or Cancel (nothing opens). A file from before ids goes by its
name. Lists, cues or effects a file's buttons, timeline moments or look between songs point at but
doesn't have are taken off when it opens, and that's said. A show just opened from a file counts as
saved in that file: no *changes in no file* nudge until you change something. A file that names no
box doesn't take the box of the show before: it opens with the box this tab has connected, or with
none and a note (*"Stage B" names no box*, with **Pick a box…**, which offers the box the show before
played on). Fields a newer app put in the file (anywhere: on a light in a cue, a preset, a list) stay
when you edit the show here and save it, an Update of a cue too.

Copy and paste works between shows too. Cues find their lights by what they are: the same light
(copied from a copy of this show), then the same address and type, then by name in order (two lights
both called *Wash* stay two). The presets the cues use come along: the same preset here is used, one
with the name taken but other values comes as *Red (Band)*; a preset the clip doesn't carry (copied
in an older tab) is left out of the cue, never played as another preset with that id. What didn't fit
is said under the list (*2 lights found only by name*, *its preset came along*, *a preset it uses
isn't here*).

**Bring in from another show** (Shows, or Ctrl+K "bring in"): a band's lists, effects and Live pages
into the open show, the festival's house show. Pick the show, tick what comes; a Live page brings
the lists and effects its buttons play, a list the effects its cues start, and with them the presets
and groups they need (the same ones here are used, others come renamed). Their lights are found as in
a paste. **What comes** and **What clashes** (lights of theirs that aren't here, cue actions to a list
that doesn't come along, buttons for something that isn't here) are listed before anything changes.
**Bring them in** adds it all as one step, **Undo** takes it back, and nothing plays until you start it.
A light of theirs found here as another model gets their looks the way a type change does: a head's
positions by angle (their 630° head's quarter right is a quarter right on the 540° one here), colours
refitted, white made from RGB where the light here has no white LED (the message says on how many).
As in a swap to another model, a channel set by number goes to the channel of the same name here (else
the one that does the same job), and a gobo, a second gobo wheel and a colour or effect program go by
the slot's name, also in a preset that comes along. What has no match there (a gobo the light here
hasn't, a channel with no match) is said in the message after it.
The same goes for cues pasted from another show (positions and colours; there raw channels and gobos
still go as they were).

**Bringing a class's work together** (every group made its scene from the teacher's template): open
each group's file. It's the template's show, so the app asks *"Class template" is here already*, with
the file's name in the question. **Keep both** names the copy after the file (*group-A.luxdmx.json*
comes in as *group-A*; a file the app named itself, the show's name and the time, comes in as
*Class template (2027-01-01 16.22)*). **Replace it** asks once more before it goes over the show here
(*Put the file's in place of "Class template"?*), and says to use Keep both for a group's work. Then
in the template (or your final show), **Bring in from another show**, pick *group-A*:
- **Songs**: a song of theirs comes at the end of the set here with its timeline (its cues, effects,
  moments, parts and tempo), and the lists its cues are on come with it. Its music is found in this
  browser as for any show; a song whose music isn't here is silent until you load it.
- **Only what's new** is ticked by itself when their show is a copy of this one: a cue that's the same
  as here (the same cue of the same list, nothing changed) stays out, and a list with nothing new
  doesn't come at all (*10 cues the same as here already left out*). A song or a button that plays
  one of those cues plays the one here. An effect the same as one here (name and all) is used, not
  copied, as presets are. Untick it to take everything as before.
- **When one of them starts, the other lists let go** (ticked): each list that comes has the list
  setting **When it starts, the others let go** (the gear on the cue deck), so group B's scene starts
  with group A's lights fading out in their release time instead of shining through. Lists started at
  the same moment (a song's first cues) stay. You can set it on any list.

**A seasonal copy that keeps up** (the Christmas or Easter service made from the Sunday one): make
it with **Duplicate** on the Sunday show's card. The copy remembers what it's a copy of (its card says
*copy of "Sunday service"*), and when the Sunday show's patch changes later (an address fixed, a
light replaced or added, a group changed), the copy says so when it opens (*"Sunday service" has 2
patch changes this copy hasn't got*, with **Look…**) and Shows says it on top while it's open, with
**See them and bring them over…**. **Bring the patch over** (also a button in Shows, and Ctrl+K
"variant") lists what would change first, in the words of What changed (*Light 2 D 2: address 0.2 →
0.10*, a new light, one gone), then **Bring 2 changes over** takes the Sunday show's patch: its lights
as they're set up there (address, mode, type, name, number, place, setup; another type or mode
refits their looks like a type change does), the lights it has and the copy hasn't (dark in the
copy's looks), the ones it no longer has (only those the copy got from it) and its groups. The copy's
own lights (the tree) and all its cues, looks, lists and pages stay as they are. One Undo takes it
back. For a copy made before this (or from another show altogether) pick the show in **From**: it
works the same, except that lights only that show has always come in (the copy can't tell a light
it left out on purpose; Undo, or delete it again). Lights are matched by their own ids, which
Duplicate and Keep both keep; a show built separately with the same names isn't matched. Cue changes
aren't brought over (yet): copy and paste cues between the shows for that.

**My looks** (the menu ⋯, Ctrl+K "my looks"): your own looks for every show in this browser, the
"Warm bar", "Shop window night" or "First dance" you'd otherwise build again for each client. A
cue's menu has **Keep in My looks (for other shows)**, and My looks has **Keep the programmer as a
look** (also Ctrl+K while the programmer holds something). A look is kept by what each of its lights
is (a colour light, a head, a bar, a dimmer), the groups it was in and where it stood on the plan,
with what it showed: level, colour (presets looked up), white, amber, UV, colour temperature, where a
head points, zoom, focus, iris, frost, strobe, and a pixel light's single cells. Gobos, prisms, a
light's own programs and raw channels stay behind (the same number is another gobo on another light),
and so do fog, haze and the effect machines: a look from the library never fogs or fires anything.
**Put in** adds it as the last cue of the list picked at the top (Put into; a show with no list gets
a list "My looks"), one Ctrl+Z; the eye button puts it in the programmer instead, to look at it and
Record it where you want. Each row says how it lands here ("on 8 lights here, nothing for 1"). It
lands by group name first (the look's Front onto this show's Front, any case), then by kind the way
**Play it on another show's rig** fits a guest's lights (PARs on PARs, a near kind when there's none:
a PAR's level for a dimmer), spread over all of them left to right in rows: two PARs in the look and
eight here, the left four get the left one. A light only gets what it can show, and a head's
positions go by angle when the look knows its range (looks kept since this was added). White and
amber stay in the look on a light without that LED and come out of its colours, said in the message. Rename, forget,
**Save as a file** (one, the picked ones or all: `.luxdmx-looks.json`, FORMAT.md) and **Bring in a
file…** are there too; a backup of all shows carries My looks as well.

**A file that names other boxes** (a guest's show, made at home with their own box): the boxes this
laptop is using are this room's, and a file never takes them away by itself. When a box is connected
here and the file doesn't name it, it asks: **Keep my boxes** (also what closing the question does)
plays the file's show on the boxes here and leaves the file's out (the *Opened* message says which);
**Use the file's** lets go of the boxes here, and a warning says the lights don't get it until its box
is connected. A show opened from the **Shows** list that names other boxes asks the same (a guest's
show that went in earlier, opened again after the house one). What was put right in a file is said in the same message, never instead of that
warning. The top bar never says *On stage* while no box takes it: then it says **Not sent: no box**
(on a phone *No box*).

**Back up all shows** (Shows, or Ctrl+K "backup") saves every show in this browser in one
`luxdmx-backup-<date>.zip`, with My fixtures and My looks, the pinned versions of each show (the
house version of guest mode, every version kept by hand), the settings that matter on a show day
(**Stay on this version**, **Dim**, **Bright for the sun**, what the app opens on) and which show was
open. The tick beside it, **with the songs and 3D venues (about … MB)**, puts the songs' audio and
your own 3D venues in too (off by default: they're megabytes). Each show is in it as an ordinary show
file, so one can be opened on its own too. A show the backup can't read from this browser isn't
skipped quietly: a warning names it (*Not in the backup: "Bar" couldn't be read*), and its card
doesn't count as backed up. **Open a backup…** brings them back: a show that isn't here comes
in as it is; one that is (the same show, or another of that name) is asked about first: **Keep
both** adds the backup's as "(from the backup)", **Replace it** puts it in place of the one here,
Cancel leaves that one out. A show that's the same as the backup's goes by without a question, and
nothing is ever written over unasked. The pinned versions go back to their shows, the settings are
set as they were (the message says which: *Stay on this version on, Dim on*), the songs and venues
go back into the browser, and when the app was on a blank show (a wiped browser starts with one) the
show that was open opens in its place. An older backup opens as it always did, and the message says
it has no versions or settings in it. A backup dropped on the window or picked in "Open a show
file" is put back the same way.

A browser can clear what it keeps: Safari after seven days without a visit (unless the app is on
the Home Screen, or in the Dock on a Mac), Chrome when the disk is short. The app asks it to keep the
shows for good, and asks again at the moments that change its answer: Chrome and Safari never show a
question for it, they decide by how much the site is used, so a first visit is nearly always a no
and a month of Sundays later can be a yes. It asks at the first start, then every few starts or few
days, when the app is installed, when the browser was found to have cleared things, and when Shows
is opened (at most once an hour); never again once Firefox was told no. Shows says where it stands,
in its storage line: *Kept for good* or *Not kept for good: this browser may clear these one day*,
with **Ask the browser again**, and on Safari the seven-day rule in plain words. When it won't keep
them, Shows also says so next to the backup buttons ("The browser may clear these one day: keep a
backup"), the top bar's tick is orange with that in its title, and a note says it where you'll see
it, on **Your show is ready** and on Live, with **Back up all shows** right there (on an iPad or
iPhone: put the page on the Home Screen, then Safari keeps it). **The Home Screen app starts
empty**: on an iPad or iPhone it keeps its own storage, apart from Safari's, so the shows you made
in Safari aren't in it. The note walks you through carrying them over: 1. **Back up all shows**,
in Safari. 2. Share, Add to Home Screen. 3. Open the LuxDMX icon, Shows, **Open a backup**, and
pick that file. The Home Screen app's first start with none of your shows says the same, once,
with **Open a backup** on the message. **Got it** puts it off for a week; it
comes back when a show has had changes in no file for two weeks (the backup nudge below), so the
next volunteer on the booth laptop sees it too. A show's card says **changed since it was saved as a file** once it has been
saved as a file (or in a backup) and changed after that.

**When the browser cleared it anyway.** Chrome clears a site's store (shows, versions, songs) when
the disk runs short, and the small quick copy of the open show survives it, so the open show comes
back and everything looks fine. The app notices: at the start it compares what the store has with
what it had last time, and when shows are missing that nobody deleted here it says so, plainly and
until you've seen it: *This browser cleared what the app had saved … Gone from here: the show "Bar",
the versions of every show, the pinned version "Normal Sunday" and the songs kept here. The open show
"Sunday service" came back from its quick copy. Open a backup file to bring the rest back*, with
**Open a backup…** on the warning and in Shows (**Got it** there once you've dealt with it; opening a
backup does that too).

Many shows for many clients: each card can say who the show is for or where it plays (the people
button on the card, **Client or venue**: "Hotel Krone, bar"; kept in the show file, `meta.client`,
so it goes along with it). With two shows or more, Shows has a search (names and clients) and
**Sort** by last changed, name or client (clients A to Z, the shows without one last); this browser
keeps the sort. A gentle word about backups, too: when a show with lights or looks has had changes
that are in no file for two weeks (never saved as a file or in a backup and made that long ago, or
saved that long ago and changed since), Shows says which ones above the list, with **Back up all
shows** and **Not now** (a week's quiet). When the app starts it says it once as well, at most once a
day, and only in a quiet moment: never while a list or a song plays, on Live, on a locked page, for a
guest or over a dialog.

A show file only names its songs: their audio stays in the browser that loaded them (Save as file
says so). **Save with its songs** (in Shows, when the show has songs of its own) writes one
`.luxdmx.zip` with the show and every song's audio, and your own 3D venue if there is one. Open
that on the other computer the same way ("Open a show file", or drop it on the window) and the
songs play there straight away, nothing to find again. When that browser's storage is full (an
iPad often is) the show still opens, and a warning says what didn't fit (*2 songs didn't fit in this
browser: the cues and the timeline that play them will be silent*): free some space in Shows and
open the file again before the show. The same for a show's own fixture types that can't go into My
fixtures there: they stay in the show, the warning names them. Saving and opening it never holds the
whole file in memory (a recital with 25 WAVs is a gigabyte or more, too much for a tablet): saving
says how far it is (*Packing the songs: 40% of 980 MB*), opening says *Putting the songs into this
browser: 3 of 25*. One file holds up to 4 GB of songs; past that it says so (save the songs as mp3).
Each song goes in under what it is (a fingerprint of its music), worked out again from the file,
so a file can't replace a song another show plays by naming it: a song whose name says otherwise
goes in as the music it is, and the warning says so. A 3D venue or an old song already here under
the same name with other contents is never written over either; the file's goes in beside it.

**How big a file may be.** A show file, a QLC+ workspace or an MVR scene opens up to 64 MB, a
fixture file up to 8 MB, a GDTF up to 256 MB, an MVR or a backup up to 1 GB (a show with its songs
any size, up to the 4 GB above). Inside a zip each file may unpack to what such a file can be (a
show 64 MB, My fixtures 32 MB, a GDTF's description 16 MB), at most 1 GB together, and nothing
packed more than 200 times smaller than it unpacks (real files pack 5 to 30 times). A file past
that isn't opened, and the message says which part and why: those are damaged files or files made
to crash the app (a 150 KB "show" that unpacks to 150 MB). STORAGE.md has the numbers.

**How much the songs take** is under **In this browser** in Shows: *Songs kept here: 412 MB (25
files)*, and what the browser holds for the whole app of what it allows. Every song file loaded is
kept until nothing uses it: **Free up space…** looks for song files that no show here names, no
version of any show, and not the open show or one of its Undo steps, says how many and how big
(*1 song file (38 MB) …*) and frees them when you say so (or says there's nothing to free). Deleting a show frees its songs that no other show uses. Files you saved with their songs keep
them.

**Songs are kept by what they are, not by their file's name.** Two pieces whose files are both
called `Track 1.mp3` (two CDs, or a teacher who exports everything as `Musik.mp3`) are two
recordings, each song plays its own; the same recording in two songs is kept once. A show from
before this kept its songs by file name: the first time a song of it is played its file moves to
the new key, and if two songs of the set shared one name, the first keeps the file and the others
say so (*load the music for the other one again*): only one of the two files was ever kept. A kept
file that's another length than the song was made on (more than a second off) is never played
under it: the song counts as having no music, and says *another recording (1:30, the song is
1:00)*.

**No music on this device.** A show opened on another computer, a browser that cleared what it
keeps, a file that turned out to be another recording: Live says so at the top, *No music for
"Swan Lake" on this device*, with **Find the music…** and **Play without music**; the song chip
turns orange, the set menu marks every song without music (*· no music here*), and a line names
the set's other songs without it before they're up. Play (on Live, the Timeline, a pedal, a play's
cue) never starts a silent show unasked: it asks *No music for "Swan Lake"*, find the music, or
play the lights on the song's clock without it (kept until the show is opened again). With **Sound
here** off (the band plays) nothing is missing and nothing is asked. **Find the music…** (on Live,
or beside the message on the Timeline, or **Another song…** while it's missing) takes any file as
that song's music, whatever it's called now (`07 Swan Lake.mp3` for `Swan Lake.mp3`): the song
keeps its tempo, first beat, parts and cues. A file of another length is asked about first
(*Another length*: cues after a cut come at the wrong time). Its message has **Find tempo and parts
again** if you'd rather have them found from the sound anew (Undo puts yours back).

**Versions: the show as it was yesterday.** The app keeps older copies of each show by itself,
in this browser: the show as it opened, at the first change of each session; every 15 minutes
while you edit; and before something big (a file or a backup replacing it, **Renumber this list**,
going back to a version). **Keep a version now** keeps one by hand, before the dress say, and
that one is pinned: the limit below never drops it (**Unpin** lets it go like the others). Only real
edits make versions: tapping the tempo all night, the Tempo fader on Live or a song's tempo picked
for GO don't (they're saved with the show, but they're no Undo steps either). Open them
from Shows (**Versions of this show…**), the menu (*Versions of this show (what changed, go
back)…*) or Ctrl+K "versions". Each one says when, why, and how many lights and cues it had.
- **What changed** lists what's different now: cues new, gone or changed, and for a changed one
  which lights (*3 Wash: 50 % → 80 %, amber → deep blue*), the fade and delay, the colour,
  position and beam times, the number (where you gave one), the name, the note; then presets, cue
  lists, the patch (new lights, addresses, types, a light moved), groups, and a line for the rest
  (effects, live pages, the song, settings). A cue that's in the show now is a button: it's picked
  in its list on Program, nothing goes on stage.
- **Make it the normal one** (on any version; a name is asked, *Normal Sunday* for a church or a
  play, *The normal show* otherwise): the version the next person compares with. It's pinned and
  has a green *normal* chip; one per show (making another one normal takes the chip off the old one,
  and **Unpin** takes it off too). Guest mode's house version counts as the normal one when none
  was made. While the show differs from it, the top of the page says so at the start:
  **14 changes since "Normal Sunday"** (*Sun 21 Dec, by Anna*), with **What changed** (Versions
  opens with that comparison), **Back to Normal Sunday** (asked first; the show as it is now is kept
  as a version, one Undo) and **Got it** (away until the next session). Shows and Versions say the
  same line. It's the handover for a rota: five volunteers, one booth laptop, and the one on this
  Sunday sees what last week's person did before the pastor does.
- **Who's on today** (at the top of Versions, or Ctrl+K "who"): an optional name. It goes on the
  versions kept while it's set (*Kept by hand · by Anna*), also on the ones kept earlier in the same
  session, and the *changes since* line says who changed the show (*by Anna and Ben*). It's never
  required: the app asks once a session, in a quiet message with **Say who…**, and only where names
  help (a show with a normal version, or versions that already have names). This browser keeps it
  until 12 hours go by without anybody touching the page.
- **A tab left open all week** (a booth laptop that sleeps with the app open): after 12 hours
  without a click or a key, the next change keeps *As it opened that session* again, as a reload
  would, and the name is asked for again. So each Sunday has its own starting point in the list.
- **Compare with a file…** does the same against a show file (`.json`, or a `.zip` with its songs):
  what did the designer change on the other laptop last night.
- **Go back to this** puts the show back as it was in that version, as one Undo. The show as it
  was a moment ago is kept as a version first (*Before going back to today 14:02*), so going back
  is never a loss. The boxes, the show's name and a lock's PIN stay as they are now. When the
  browser's storage is full and it can't be kept, it asks first (*Couldn't keep the show as it is
  now*): **Save as file, then go back**, **Go back anyway** (Undo is then the only way back, and it
  goes with the tab) or Cancel; the message after it never claims a version that wasn't kept. The
  same for a file or a backup replacing a show: it asks before replacing one it couldn't keep.

They're kept in this browser's IndexedDB, packed small (a 500 KB play is about 30 KB): up to 40 a
show or 10 MB, the oldest go first (pinned ones never, and they don't count); deleting the show deletes its versions. When the
store is full, the oldest automatic versions of every show go first to make room (half of them,
never a pinned one or one kept by hand), and that's said; when even that doesn't help, a warning
says versions can't be kept now, and the dialog counts the ones that couldn't. They aren't in a show
file; a backup has the pinned ones. A browser that doesn't let the app keep them (some private windows) keeps them
only while the page is open, and the dialog says so.

**The same show in two tabs** (a bookmark opened twice): the last tab to save wins. The top bar
says **open in another tab**, and in the tab whose copy is out of date, **changed in another tab**:
a tap there takes the other tab's version (what you changed in this one since is dropped). A change
made there instead saves over the other tab's work. That version isn't lost then: it's kept in
Shows as "(from the other tab)", only the newest one. Better still, close one of the two. The
second tab starts blind and can't go on stage while the first one plays (both would send to the
box): it says to close that one first. Two tabs on two different shows sending to the same box get
the red bar of *Two computers, one box* (Things that help at a gig).

**Coming from QLC+?** Open your `.qxw` in the show manager. Fixtures come over with their QLC+
definitions (dimmer packs become single dimmers), fixture groups become groups, scenes become cues,
chasers and sequences become cue lists (fades, holds, loop / single shot / ping-pong, backward),
EFX become move effects, collections become a cue that starts what they hold. Channel values turn
into colours, intensities and positions where the fixture says what a channel is. RGB matrices,
scripts, shows, audio/video and the virtual console don't come over; the import says what it left
out. **Save for QLC+** writes a workspace back: fixtures (library ones with their definition,
generic ones as QLC+'s generic types), a scene per cue with the exact DMX values, a chaser per cue
list, moves as EFX.

**CAD and the big desks: MVR and DXF.** Setting up a rig is the big job, so it goes both ways.
**Save as MVR** (Shows, the menu ⋯, or Ctrl+K "Export MVR") writes a `.mvr` (My Virtual Rig, the
scene format of GDTF, DIN SPEC 15800) that Vectorworks Spotlight, grandMA3, Capture, Depence,
WYSIWYG and the like open: every light that's here tonight with its name, number, DMX address
(absolute, so our universe 0 is their universe 1), where it hangs and how it's turned, in
millimetres with Z up (a hung light's place is its clamp on the truss, as a GDTF fixture's origin
is, a standing one's its base; a light without a number gets the next free one as its fixture id,
so none goes out without one); and the trusses that carry lights (the room's, and every piece of yours) and
your towers as truss objects with a plain box of their length. A light's type goes as a GDTF file
name ("Maker@Model.gdtf", the generic ones "Generic@...gdtf"); no .gdtf files go along, the other
program maps the names onto its own library or asks. **Plan as DXF** (Shows, ⋯, Ctrl+K "Export DXF
plan") is the plan from above as a drawing in metres any CAD program opens: a circle per light with
a tick the way it faces and a label (number, name, universe.address), each truss as two lines, the
towers and box corners as squares, the stage edge, your stage decks as rectangles with their size
and height, each on its own layer. The MVR has your decks too (a "Staging" layer, each a box of its
size) and the box corners in the rigging layer.

**Import MVR** (Ctrl+K, or open the `.mvr` like any show file, or drop it on the page) makes a new
show from a rig drawn somewhere else: each fixture with its name, number, address, place and turn
(a hung one 0.35 m under its clamp, where it hangs here);
its type the one it was when the file was written here, a `.gdtf` that came in the file, a generic
type of ours by its name, the fixture library by maker and model, or else a generic type guessed
from its name (a spot becomes a spot head, a wash a wash head, a PAR an RGB PAR, anything unknown a
dimmer). The message says how many were guessed; change them in the fixture list. Trusses become
your own truss pieces (standing ones towers), their length from their name or their model's file
("4m", "3000mm"), else 3 m (said). Decks and corners written here come back as they were (the
corners from where the trusses meet). The stage becomes your own, wide enough for every light, with no
deck and no trusses of its own. Scene objects, screens, projectors and supports aren't taken (the
message counts them). Opened from an MVR, a show keeps the file's ids, so the next export matches
the same lights in Vectorworks or MA3.

**Paper and spreadsheets**: a list's tab menu prints that list's cue sheet; the menu (⋯, top right) prints one of every list (cue, fade, the lights at their levels, a winch or curtain at its height, what
happens next, notes, and a blank Changes column to pencil in at tech; Then and Effects only when a cue
uses them; the top line counts the first list's cues, "19 cues in Show (29 in all lists)"; "Save as PDF" in the print dialog) or saves it as CSV (written the way this
browser writes numbers: in a German one with ';' between the columns and 2,5 for the times, so
German Excel opens it as it is). **Print the patch**
gives the setup sheet for the venue: every fixture by universe and address, its mode, and the DIP
switches drawn for fixtures that set their address with little switches (the fixture's edit row
shows them too). Show files can be
checked against `schema/luxdmx-show.schema.json`.

**The theatre paperwork** (R36-9): a light's patch dialog has a **Paperwork** box, all optional,
nothing of it goes on the wire: **Purpose** ("DS wash, area 3"), **Position** ("FOH bar"), **Gel**
("L201"), **Circuit** (the dimmer or circuit it's on) and **Notes**. Each change is one undo step.
The menu then prints the **channel hookup** by light number, by position or by purpose (every light
with its number, purpose, position, gel, circuit, address and type, a note under its name; by
position or purpose a heading per bar or purpose, the ones with none last) and a **magic sheet**
(landscape: the plan from above, upstage at the top, each light a circle with its number and its
purpose beside it, and under it the lights listed by purpose with their gels, for finding channel 23
in a dark rehearsal). Ctrl+K "hookup" or "magic" finds them too. A cue's **Script page** (its
settings, or `cue 5 page 34`) gets a Page column on the cue sheet and in its CSV, and Live shows
it on the GO bar's Now and Next (*p. 34*) and on the cue's row.

**Track sheet** (the cue list's menu, a card's menu, the Console's cue sheet, or Ctrl+K "track"):
for the selected lights (or the ones the list sets most, up to 12, and **Add a light…** for more),
a row per cue with each light's level there. A bold number is set by that cue, a grey one only
tracks through from an earlier cue, ▲ and ▼ mark where it goes up or down, blank is not set yet.
Over the table each light says where its level comes from at the cue on stage and where it changes
next (*Front 7: 60 % now, from cue 12, changes next at cue 31*), the question a tech asks.

**The patch as a spreadsheet** (the menu ⋯, top right, or Ctrl+K "csv"): **Save the patch as CSV**
writes one row per light (No, Name, Maker, Type, Mode, Universe, Address, Groups, Channels, and
Purpose, Position, Gel, Circuit and Notes when any light has them), the
universe as the app numbers it (sACN is one higher, see Universes). **Open a CSV…** reads one back:
the first row says what the columns are (any order, and what spreadsheets call them: Fixture or Label
for the name, Manufacturer, Model, Personality, Univ, DMX or Start for the address, Group, and the
paperwork: Purpose or Focus, Position, Pipe or Bar, Gel, Colour or Filter, Circuit or Dimmer, Notes or
Comments; German headings too; a Position column is where a light hangs now, not a group), a comma, a semicolon or a tab between the cells. A row finds its light by its
name (else by its No); a name that isn't here is a new light, of a type this show, My fixtures or the
built-in ones have (the library online isn't asked: add one light of a new model once, then open the
file again). "1.101" in the address column is universe 1, address 101. Before anything changes the
dialog lists every row with what it does: New, the changes (universe 0 to 1, address 2 to 5, into
Back, out of Front), As it is, or Left out with the reason (a type that isn't here, a number that
isn't one, an address that runs past 512); a mode that isn't there (the first one then) and lights
that would share channels are said on their row. With a Groups column each light ends up in exactly
the groups it lists (new ones are made, the app's own groups aren't touched); without one the groups
stay. A paperwork column fills in that field for every row (an empty cell clears it; "purpose
DS wash to DS wash, area 3", "no gel"); without the column it stays. Lights that aren't in the file stay as they are. **Apply** is one step: Ctrl+Z takes the whole
file back. A row that gives a light another model says what that did to its looks in the message after
Apply (positions past the new head's reach, gobos not on it, and the rest of what a swap says above). Desks' own formats (MA2 XML, ChamSys, Avolites, Onyx) don't come in or go out; MVR and
QLC+ do (above).

**Rig costs and parts list** (Ctrl+K "costs", "bom" or "parts list"; the menu ⋯, top right; or
Shows): what the rig of this show would take and cost, as an estimate. The lights by type, each
priced by what it is (a spot, wash or beam head, a moving bar, an LED PAR, a white light, a blinder,
a conventional light with its dimmer channel, a strobe, a pixel bar, a matrix or ring, fog, haze,
each kind of effect machine, a winch); the truss that carries lights (the room's trusses on a
stage, its towers and chain hoists, and your own truss and towers from the 3D stage) cut into F34
pieces, 3 m ones and one of 0.5, 1, 1.5, 2 or 2.5 m for the rest (each length rounded up to the next
half metre; up to 5 cm over still takes the shorter piece, so 2.5 m is a 2.5 m piece, not a 3), with
their couplers, base plates and top blocks, a box corner wherever two of your pieces meet (the
pieces either side are 0.15 m shorter there, half the corner: a 4.3 m square frame's sides are
4 m pieces; a corner sitting on a tower is that tower's top, its mast 0.3 m shorter), chain hoists
for your own truss with nothing under it (one where each end or joint of it hangs: 2 for a truss
on its own, 4 for a square frame; one for an end on nothing, the list's notes say which), with a
hoist controller for every four; your stage decks by plate size (2 x 1, 1 x 1, 2 x 0.5 m) with a set of four legs
each by height and two connector clamps along every edge where two decks butt; a clamp and a safety for
every hung light; DMX cables daisy-chained per universe in address order from the box at the side
of the stage, power cables in feeds of about 1.5 kW (2 or 3 heads, 8 to 10 LED lights) along one
chain through all the lights by universe, then address (a feed isn't started again for each
universe: 4 PARs on 4 universes are one feed), every piece rounded up to a stock length, with terminators, distros, Art-Net nodes and
the network line to front of house; and the crew's hours: rigging (15 minutes a hung light, 8 one
on the floor, 2 a cable), 12 minutes a metre of truss, 45 a tower, 30 a hoist, 5 a corner, 10 a
deck, focus (10 minutes a
head, 4 a fixed light), load-out at half of that, and an operator for 10 hours every show day. In a
theatre, a church, a cinema, a bar or a ballroom the bars and beams are taken as the venue's own:
only the clamps count. Lights not here tonight are left out.

**Rent** shows a day's rate times the days (1 unless you change it), **Buy** what it costs once
(the operator still every show day). The prices are rough net prices of professional gear in EUR
(a pro LED spot head about 5,000 to buy or 95 a day, F34 truss about 80 a metre or 3 a day, a crew
hour 45). Every price is an input: type your own and it's kept with the show (orange edge), for
that row only (a light type's price is that type's: two kinds of PAR each have their own; a price
an older show set for a whole class still counts for the types without one of their own), the
crew's hour price is the rate for all of them. Every quantity is an input too (two spare cables,
the crew's hours as you'd plan them; orange edge when it's yours, the worked-out number in its
tooltip), except the operator's 10 hours a show day. **Own** on a row is for what you have
already: it stays on the list, marked own (on screen, in the CSV and on the printed sheet), and
costs nothing to rent or to buy. **Back to the estimate** forgets all of it, prices, quantities
and Own.
Days, the rate and Rent or Buy are kept with the show too. **CSV** downloads the list (written the
way this browser writes numbers, like the cue sheet), **Copy** puts it on the clipboard with tabs
to paste into a spreadsheet, **Print** opens it as a page to print or save as PDF.

## Development

```sh
npm install
npm run dev                 # http://localhost:5173
npx vitest run              # unit tests (engine, effects, importers, file format, the whole app in happy-dom: src/app.test.ts)
npx playwright test         # e2e against a fake LuxDMX (test/fake-luxdmx.mjs)
LUXDMX_HOST=192.168.1.50 npx playwright test e2e/hw.spec.ts   # against a real box
```

`VITE_DEFAULT_DEVICE=<host>` in `.env.local` adds your box to every show that has none (handy on
your own machine).

The e2e suite ([e2e/README.md](e2e/README.md) has the full list) drives the real UI and reads back what a box receives: every DMX value in the tests
is measured, fades and effect periods included. A test also fails on any uncaught error or Svelte
warning in the page. `e2e/a11y.spec.ts` runs axe-core over the main screens (names, roles,
landmarks, contrast).

Fixture libraries: the Open Fixture Library (MIT) and the QLC+ fixture definitions (Apache 2.0)
are fetched from their repositories at pinned commits when you pick a fixture; only a small index
ships with the app.

More: [VISION.md](VISION.md) (what this should become and what it shouldn't), [PLAN.md](PLAN.md)
(phases and status), [FORMAT.md](FORMAT.md) (the show file).
