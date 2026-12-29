// LuxDMX Link: lets the LuxDMX Sequencer (a web page, which can't send UDP) play any Art-Net or
// sACN node on the network. It listens on this computer only (127.0.0.1:47920), takes the page's
// DMX frames over a WebSocket, and sends them as Art-Net (unicast to the nodes that play that
// universe, else broadcast) or sACN (multicast); it finds the nodes with ArtPoll and tells the page.
// Only pages from allowed origins may use it (a site you happen to visit can't flash your rig).
package main

import (
	"crypto/rand"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"log"
	"net"
	"net/http"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"
)

// (a var, so a test build can say another version: -ldflags "-X main.version=1.4.0", e2e/pyro-first-shot.spec.ts)
var version = "1.6.3"

type Route struct {
	Uni   int    `json:"uni"`
	Proto string `json:"proto"` // artnet, sacn, both
	To    string `json:"to"`    // auto, broadcast, multicast, nodes (1.5.0), or an address (ip or ip:port)
}

// A pyro universe (route "nodes", 1.6.0): one page connection sends it at a time. The node treats
// every Art-Net or sACN source address as one sender and Link sends everything from one socket, so
// two pages (or a page and its output thread) on one Link would be ONE sender at the node, their
// frames interleaved: a 255 from one and a 0 from the other is a new rising edge every frame, and a
// second console at safety 0 wouldn't keep the node shut ("lowest wins" needs two senders). So the
// first connection to ask for a universe with "nodes" (or a "claim" message, 1.6.1) holds it until
// its routes leave it out or it goes; anybody else asking is told no (with who holds it), and their
// frames of that universe are dropped, whatever their routes say.
//
// 1.6.1: an OpenFireworks node gets nothing from Link but the frames of a claimed universe from its
// holder. A universe is a pyro universe once anybody asked for it with "nodes" or a claim, a page
// said so ("pyro"), or an OpenFireworks node plays it (its ArtPollReply short name, or RDM:
// manufacturer label "OpenFireworks" and model 1). Nobody holds it: nothing of it goes out at all,
// not as "auto", not broadcast, not to -to. And no other route sends to an OpenFireworks node's
// address. Letting go (routes without it, a claim given back, the connection gone): Link itself
// sends ZERO_FRAMES frames of all zeros to the nodes first (safety 0, key 0, every fire 0).
type claim struct {
	c       *wsConn
	proto   string // artnet or sacn: one protocol for a pyro universe, never both
	n       int    // the length of the holder's last frame (the zeros go out as long)
	closing bool   // being let go: the zeros go out, nothing else does
}

// how many zero frames go to a pyro node when its universe is let go (the node takes the safety
// down with the first; the others in case one is lost)
const zeroFrames = 3

// how an OpenFireworks node names itself (ArtPollReply short name, RDM manufacturer label) and its
// RDM model id
const pyroName = "OpenFireworks"
const pyroModel = 1

type Link struct {
	mu      sync.Mutex
	nodes   map[string]Node
	routes  map[int]Route
	art     *net.UDPConn // bound to the Art-Net port: replies to ArtPoll come back to it
	sacnOut *net.UDPConn
	cid     [16]byte
	seqArt  map[int]byte
	seqSacn map[int]byte
	clients map[*wsConn]client
	claims  map[int]claim // the pyro universes and who sends them (1.6.0)
	// the routes each connection sent, and in which order (the last one to name a universe wins;
	// before 1.6.1 one connection's routes replaced everybody's)
	routesBy map[*wsConn]map[int]Route
	routeSeq map[*wsConn]int
	seq      int
	pyroUnis map[int]bool    // universes known to be pyro (asked for, said by a page; never forgotten)
	pyroIPs  map[string]bool // OpenFireworks nodes' addresses (by name or RDM; never forgotten)
	sent    map[int]int   // frames sent per universe since the last stats
	fps     map[int]int   // frames per universe in the last second (the status page shows them)
	allowed []string
	artPort int
	artTo   *net.UDPAddr // everything Art-Net to this one address (-to), instead of finding nodes
	sacnTo  *net.UDPAddr // sACN to this address instead of the multicast groups (-sacn-to)
	// where else ArtPoll goes (-poll: a node on this computer, for tests), and the port nodes take
	// sACN on when it's sent to them one by one (route "nodes", -sacn-node-port)
	pollTo       *net.UDPAddr
	sacnNodePort int
	// RDM over Art-Net (rdm.go): the controller, the port nodes listen on, how long a light has to
	// answer, how long the nodes get to search their lines
	rdm       *rdmCtl
	nodePort  int
	rdmWait   time.Duration
	rdmSearch time.Duration
	// what LuxDMX boxes say about their pixel ports, by address (pixels.go)
	pixels map[string]*pixelInfo
	httpc  *http.Client
}

func newLink(artPort int, allowed []string) (*Link, error) {
	l := &Link{nodes: map[string]Node{}, routes: map[int]Route{}, seqArt: map[int]byte{}, seqSacn: map[int]byte{}, clients: map[*wsConn]client{}, claims: map[int]claim{}, routesBy: map[*wsConn]map[int]Route{}, routeSeq: map[*wsConn]int{}, pyroUnis: map[int]bool{}, pyroIPs: map[string]bool{}, sent: map[int]int{}, fps: map[int]int{}, allowed: allowed, artPort: artPort,
		nodePort: 6454, sacnNodePort: 5568, rdmWait: 800 * time.Millisecond, rdmSearch: 2500 * time.Millisecond,
		pixels: map[string]*pixelInfo{}, httpc: &http.Client{Timeout: 1500 * time.Millisecond}}
	l.rdm = newRdm(l)
	rand.Read(l.cid[:])
	var err error
	if l.art, err = net.ListenUDP("udp4", &net.UDPAddr{Port: artPort}); err != nil {
		// another program has the Art-Net port: send from anywhere (finding nodes won't work)
		log.Printf("Art-Net port %d is taken (%v): sending works, finding nodes doesn't", artPort, err)
		if l.art, err = net.ListenUDP("udp4", &net.UDPAddr{}); err != nil {
			return nil, err
		}
	}
	if l.sacnOut, err = net.ListenUDP("udp4", &net.UDPAddr{}); err != nil {
		return nil, err
	}
	return l, nil
}

// ---- finding nodes
// the broadcast addresses, looked up at most every 5 s (asking the system costs more than a frame)
var bcastMu sync.Mutex
var bcastList []*net.UDPAddr
var bcastAt time.Time

func broadcasts() []*net.UDPAddr {
	bcastMu.Lock()
	defer bcastMu.Unlock()
	if bcastList == nil || time.Since(bcastAt) > 5*time.Second {
		bcastList, bcastAt = lookupBroadcasts(), time.Now()
	}
	return bcastList
}

// the broadcast address of every network this computer is on (255.255.255.255 if none)
func lookupBroadcasts() []*net.UDPAddr {
	out := []*net.UDPAddr{}
	ifs, _ := net.Interfaces()
	for _, i := range ifs {
		if i.Flags&net.FlagUp == 0 || i.Flags&net.FlagBroadcast == 0 {
			continue
		}
		addrs, _ := i.Addrs()
		for _, a := range addrs {
			n, ok := a.(*net.IPNet)
			if !ok || n.IP.To4() == nil {
				continue
			}
			ip, m := n.IP.To4(), n.Mask
			b := net.IPv4(ip[0]|^m[0], ip[1]|^m[1], ip[2]|^m[2], ip[3]|^m[3])
			out = append(out, &net.UDPAddr{IP: b, Port: 6454})
		}
	}
	if len(out) == 0 {
		out = append(out, &net.UDPAddr{IP: net.IPv4bcast, Port: 6454})
	}
	return out
}

func (l *Link) poll() {
	if l.pollTo != nil {
		l.art.WriteToUDP(artPoll(), l.pollTo)
	}
	if l.artTo != nil { // pointed at one address: nothing to find, nothing on the networks
		return
	}
	for _, b := range broadcasts() {
		l.art.WriteToUDP(artPoll(), b)
	}
}

func (l *Link) listen() {
	buf := make([]byte, 1500)
	for {
		n, from, err := l.art.ReadFromUDP(buf)
		if err != nil {
			return
		}
		// RDM from a node: its table of lights, or a light's answer (rdm.go)
		if n >= 10 && string(buf[:8]) == string(artID) {
			switch binary.LittleEndian.Uint16(buf[8:]) {
			case opTodData:
				l.rdm.onTod(from.IP.String(), append([]byte{}, buf[:n]...))
				continue
			case opRdm:
				l.rdm.onRdm(append([]byte{}, buf[:n]...))
				continue
			}
		}
		node, ok := parsePollReply(buf[:n])
		if !ok {
			continue
		}
		node.Seen = time.Now().Unix()
		// one entry per reply (a node with more than four ports sends one per four, told apart by
		// its bind index): a renumbered port replaces what it said before
		key := fmt.Sprintf("%s/%d", node.IP, node.Bind)
		l.mu.Lock()
		old, had := l.nodes[key]
		// (an older node without bind indices sends all its replies as bind 0: keep them together)
		if had && node.Bind == 0 && time.Now().Unix()-old.Seen < 10 {
			node.Universes = union(old.Universes, node.Universes)
		}
		changed := !had || fmt.Sprint(old.Universes) != fmt.Sprint(node.Universes) || old.Short != node.Short
		l.nodes[key] = node
		if strings.HasPrefix(strings.TrimSpace(node.Short), pyroName) {
			l.pyroIPs[node.IP] = true
		}
		l.mu.Unlock()
		if changed {
			go l.tellNodes() // (not holding up the replies behind it)
		}
		// (only a node that answered from the address it names: a reply anyone can send mustn't make
		// Link ask some other machine)
		// (and only a LuxDMX box: nobody else has a pixels.json, see luxBox)
		if from != nil && from.IP.Equal(net.ParseIP(node.IP)) && luxBox(node) {
			l.askPixels(node.IP)
		}
	}
}

// the nodes that answered lately, one per address (its replies' universes together)
func (l *Link) nodeList() []Node {
	l.mu.Lock()
	defer l.mu.Unlock()
	now := time.Now().Unix()
	by := map[string]*Node{}
	for k, n := range l.nodes {
		if now-n.Seen > 20 {
			delete(l.nodes, k)
			continue
		}
	}
	// (what a node said about its pixels goes with it)
	for ip := range l.pixels {
		gone := true
		for _, n := range l.nodes {
			if n.IP == ip {
				gone = false
				break
			}
		}
		if gone && !l.pixels[ip].asking {
			delete(l.pixels, ip)
		}
	}
	for _, n := range l.nodes {
		if m, ok := by[n.IP]; ok {
			m.Universes = append(m.Universes, n.Universes...)
		} else {
			c := n
			c.Universes = append([]int{}, n.Universes...)
			by[n.IP] = &c
		}
	}
	out := []Node{}
	for _, n := range by {
		n.Universes = union(n.Universes, nil)
		if p := l.pixels[n.IP]; p != nil && len(p.ports) > 0 {
			n.PixelPorts = p.ports
		}
		out = append(out, *n)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].IP < out[j].IP })
	return out
}

// ---- sending
func addrOf(s string, port int) *net.UDPAddr {
	if h, p, err := net.SplitHostPort(s); err == nil {
		pn, _ := strconv.Atoi(p)
		return &net.UDPAddr{IP: net.ParseIP(h), Port: pn}
	}
	return &net.UDPAddr{IP: net.ParseIP(s), Port: port}
}

// a and b together, each once, in order
func union(a, b []int) []int {
	seen, out := map[int]bool{}, []int{}
	for _, u := range append(append([]int{}, a...), b...) {
		if !seen[u] {
			seen[u] = true
			out = append(out, u)
		}
	}
	sort.Ints(out)
	return out
}

// What a pyro universe goes out as: Art-Net, or sACN when that's all the page sends; never both (a
// node sees an Art-Net and an sACN stream as two senders, and each would fire the jack).
func nodesProto(p string) string {
	if p == "sacn" {
		return "sacn"
	}
	return "artnet"
}

// The routes a connection sends (it replaces the ones before, as it always did); its "nodes" routes
// are claims: granted when nobody else holds that universe, refused (said) when somebody does, let go
// when its routes leave them out. What to tell it, and which universes it let go.
type claimReply struct {
	Type   string `json:"type"` // "claim"
	Uni    int    `json:"uni"`
	OK     bool   `json:"ok"`
	Page   string `json:"page,omitempty"`   // refused: the page id of the connection that holds it
	Origin string `json:"origin,omitempty"` // ... and where it's from
}

func (l *Link) setRoutes(c *wsConn, routes []Route) (replies []claimReply, freed []int) {
	want := map[int]string{}
	mine := map[int]Route{}
	for _, r := range routes {
		if r.To == "nodes" {
			want[r.Uni] = nodesProto(r.Proto)
			continue
		}
		mine[r.Uni] = r
	}
	l.mu.Lock()
	l.seq++
	l.routesBy[c], l.routeSeq[c] = mine, l.seq
	l.mergeRoutes()
	for uni := range want {
		l.pyroUnis[uni] = true
	}
	gone := []int{}
	for uni, h := range l.claims {
		if _, ok := want[uni]; h.c == c && !ok {
			gone = append(gone, uni)
		}
	}
	l.mu.Unlock()
	freed = l.letGo(c, gone)
	unis := make([]int, 0, len(want))
	for u := range want {
		unis = append(unis, u)
	}
	sort.Ints(unis)
	for _, uni := range unis {
		replies = append(replies, l.claimOne(c, uni, want[uni]))
	}
	return
}

// the routes in force: for each universe, the last connection's that named it (under l.mu)
func (l *Link) mergeRoutes() {
	l.routes = map[int]Route{}
	at := map[int]int{}
	for c, rs := range l.routesBy {
		for uni, r := range rs {
			if s, ok := at[uni]; !ok || l.routeSeq[c] > s {
				l.routes[uni], at[uni] = r, l.routeSeq[c]
			}
		}
	}
}

// one pyro universe asked for ("nodes" route, or a "claim" message: 1.6.1, a refused window asks
// again with that alone, not with all its routes)
func (l *Link) claimOne(c *wsConn, uni int, proto string) claimReply {
	l.mu.Lock()
	defer l.mu.Unlock()
	l.pyroUnis[uni] = true
	if h, ok := l.claims[uni]; ok && (h.c != c || h.closing) {
		hc := l.clients[h.c]
		return claimReply{Type: "claim", Uni: uni, OK: false, Page: hc.Page, Origin: hc.Origin}
	}
	n := 512
	if h, ok := l.claims[uni]; ok {
		n = h.n
	}
	l.claims[uni] = claim{c: c, proto: nodesProto(proto), n: n}
	return claimReply{Type: "claim", Uni: uni, OK: true}
}

// Let go of these universes c holds: ZERO_FRAMES zero frames to their nodes first (nothing else of
// them goes out meanwhile), then they're free. What was let go.
func (l *Link) letGo(c *wsConn, unis []int) (freed []int) {
	type z struct {
		uni, n int
		proto  string
	}
	zs := []z{}
	l.mu.Lock()
	for _, uni := range unis {
		if h, ok := l.claims[uni]; ok && h.c == c && !h.closing {
			h.closing = true
			l.claims[uni] = h
			zs = append(zs, z{uni, h.n, h.proto})
		}
	}
	l.mu.Unlock()
	for _, x := range zs {
		for i := 0; i < zeroFrames; i++ {
			l.sendNodes(x.uni, x.proto, 100, make([]byte, x.n))
		}
	}
	l.mu.Lock()
	for _, x := range zs {
		if h, ok := l.claims[x.uni]; ok && h.c == c && h.closing {
			delete(l.claims, x.uni)
			freed = append(freed, x.uni)
		}
	}
	l.mu.Unlock()
	sort.Ints(freed)
	return
}

// a connection gone: its routes go, what it held is let go (the zeros first)
func (l *Link) release(c *wsConn) (freed []int) {
	l.mu.Lock()
	delete(l.routesBy, c)
	delete(l.routeSeq, c)
	l.mergeRoutes()
	held := []int{}
	for uni, h := range l.claims {
		if h.c == c {
			held = append(held, uni)
		}
	}
	l.mu.Unlock()
	return l.letGo(c, held)
}

// a page says which universes its pyro nodes are on (1.6.1): never sent by anybody but a holder
func (l *Link) markPyro(unis []int) {
	l.mu.Lock()
	for _, u := range unis {
		if u >= 0 && u < 32768 {
			l.pyroUnis[u] = true
		}
	}
	l.mu.Unlock()
}

// an OpenFireworks node found over RDM (rdm.go): its address gets nothing but claimed frames
func (l *Link) markPyroIP(ip string) {
	l.mu.Lock()
	l.pyroIPs[ip] = true
	l.mu.Unlock()
}

// an OpenFireworks node's address (under l.mu): found over RDM, or a node there names itself so
func (l *Link) pyroAddr(ip string) bool {
	if l.pyroIPs[ip] {
		return true
	}
	for _, n := range l.nodes {
		if n.IP == ip && strings.HasPrefix(strings.TrimSpace(n.Short), pyroName) {
			return true
		}
	}
	return false
}

// a pyro universe (under l.mu): asked for or said to be one, or an OpenFireworks node plays it
func (l *Link) isPyro(uni int) bool {
	if l.pyroUnis[uni] {
		return true
	}
	for _, n := range l.nodes {
		if !l.pyroAddr(n.IP) {
			continue
		}
		for _, u := range n.Universes {
			if u == uni {
				return true
			}
		}
	}
	return false
}

// tell the others a pyro universe is free (they may ask again)
func (l *Link) tellFree(except *wsConn, freed []int) {
	if len(freed) == 0 {
		return
	}
	l.mu.Lock()
	cs := make([]*wsConn, 0, len(l.clients))
	for c := range l.clients {
		if c != except {
			cs = append(cs, c)
		}
	}
	l.mu.Unlock()
	for _, uni := range freed {
		b, _ := json.Marshal(map[string]any{"type": "free", "uni": uni})
		for _, c := range cs {
			l.write(c, b)
		}
	}
}

// A frame from a connection. A pyro universe goes out only from its holder, to its nodes (true: it
// went on); nobody holds it, or somebody else does, or it's being let go: dropped.
func (l *Link) frameFrom(c *wsConn, uni int, prio byte, data []byte) bool {
	l.mu.Lock()
	h, held := l.claims[uni]
	pyro := held || l.isPyro(uni)
	if held && h.c == c && !h.closing {
		h.n = len(data)
		l.claims[uni] = h
	}
	l.mu.Unlock()
	if pyro {
		if !held || h.c != c || h.closing {
			return false
		}
		l.sendNodes(uni, h.proto, prio, data)
		return true
	}
	l.send(uni, prio, data)
	return true
}

// the nodes that play a universe (under l.mu), each address once, in order
func (l *Link) nodesOf(uni int) []string {
	ips := map[string]bool{}
	out := []string{}
	for _, n := range l.nodes {
		for _, u := range n.Universes {
			if u == uni && !ips[n.IP] {
				ips[n.IP] = true
				out = append(out, n.IP)
			}
		}
	}
	sort.Strings(out)
	return out
}

// A pyro universe's frame (route "nodes", 1.5.0; one protocol and one sender from 1.6.0): only
// unicast to the nodes that said they play it; never broadcast or multicast, not even to -to (a node
// takes its safety only from unicast). No node known: nothing goes out.
func (l *Link) sendNodes(uni int, proto string, prio byte, data []byte) {
	l.mu.Lock()
	ips := l.nodesOf(uni)
	l.seqArt[uni] = l.seqArt[uni]%255 + 1
	sa := l.seqArt[uni]
	l.seqSacn[uni]++
	ss := l.seqSacn[uni]
	l.sent[uni]++
	l.mu.Unlock()
	if nodesProto(proto) == "sacn" {
		if prio > 200 {
			prio = 200
		}
		p := sacn(l.cid, "LuxDMX Link", uni+1, prio, ss, data)
		for _, ip := range ips {
			l.sacnOut.WriteToUDP(p, &net.UDPAddr{IP: net.ParseIP(ip), Port: l.sacnNodePort})
		}
		return
	}
	p := artDmx(uni, sa, data)
	for _, ip := range ips {
		l.art.WriteToUDP(p, &net.UDPAddr{IP: net.ParseIP(ip), Port: l.nodePort})
	}
}

// A light universe's frame, as its route says. Never a pyro universe (frameFrom sends those to their
// nodes, from the holder alone), and never to an OpenFireworks node's address (1.6.1).
func (l *Link) send(uni int, prio byte, data []byte) {
	l.mu.Lock()
	if _, held := l.claims[uni]; held || l.isPyro(uni) {
		l.mu.Unlock()
		return
	}
	r, ok := l.routes[uni]
	if !ok {
		r = Route{Uni: uni, Proto: "artnet", To: "auto"}
	}
	if r.To == "nodes" { // (a "nodes" route goes only through a claim, frameFrom)
		l.mu.Unlock()
		return
	}
	var targets []*net.UDPAddr
	if r.Proto != "sacn" {
		switch {
		case l.artTo != nil:
			targets = []*net.UDPAddr{l.artTo}
		case r.To == "broadcast":
			targets = broadcasts()
		case r.To != "auto" && r.To != "" && r.To != "multicast":
			targets = []*net.UDPAddr{addrOf(r.To, 6454)}
		default:
			// each box once, however many of its outputs play this universe
			for _, ip := range l.nodesOf(uni) {
				if !l.pyroAddr(ip) {
					targets = append(targets, &net.UDPAddr{IP: net.ParseIP(ip), Port: l.nodePort})
				}
			}
			if len(targets) == 0 {
				targets = broadcasts()
			}
		}
	}
	// (an address of its own, or -to: not when it's a pyro node's)
	keep := []*net.UDPAddr{} // (a new slice: broadcasts() is shared)
	for _, t := range targets {
		if !l.pyroAddr(t.IP.String()) {
			keep = append(keep, t)
		}
	}
	targets = keep
	l.seqArt[uni] = l.seqArt[uni]%255 + 1
	sa := l.seqArt[uni]
	l.seqSacn[uni]++
	ss := l.seqSacn[uni]
	l.sent[uni]++
	var sacnTo *net.UDPAddr
	if r.Proto == "sacn" || r.Proto == "both" {
		sacnTo = sacnGroup(uni + 1) // sACN counts universes from 1 (Art-Net 0 = sACN 1, as LuxDMX does)
		if l.sacnTo != nil {
			sacnTo = l.sacnTo
		} else if r.To != "auto" && r.To != "multicast" && r.To != "" && r.To != "broadcast" {
			sacnTo = addrOf(r.To, 5568)
		}
		if l.pyroAddr(sacnTo.IP.String()) {
			sacnTo = nil
		}
	}
	l.mu.Unlock()
	if len(targets) > 0 {
		p := artDmx(uni, sa, data)
		for _, t := range targets {
			l.art.WriteToUDP(p, t)
		}
	}
	if sacnTo != nil {
		if prio > 200 { // (E1.31 allows 0 to 200)
			prio = 200
		}
		l.sacnOut.WriteToUDP(sacn(l.cid, "LuxDMX Link", uni+1, prio, ss, data), sacnTo)
	}
}

// ---- the page
type msg struct {
	Type   string  `json:"type"`
	Routes []Route `json:"routes,omitempty"`
	ID     string  `json:"id,omitempty"` // "page": which page this connection is (1.2.0 on)
	Uni    int     `json:"uni"`          // "claim": a pyro universe asked for alone (1.6.1)
	Proto  string  `json:"proto,omitempty"`
	Unis   []int   `json:"unis,omitempty"` // "pyro": the universes of the page's pyro nodes (1.6.1)
}

func (l *Link) tellNodes() {
	b, _ := json.Marshal(map[string]any{"type": "nodes", "nodes": l.nodeList()})
	l.mu.Lock()
	cs := make([]*wsConn, 0, len(l.clients))
	for c := range l.clients {
		cs = append(cs, c)
	}
	l.mu.Unlock()
	for _, c := range cs {
		l.write(c, b)
	}
}

// a message to one page; a page that doesn't take it (gone, frozen) is let go
func (l *Link) write(c *wsConn, b []byte) {
	if err := c.write(1, b); err != nil {
		l.mu.Lock()
		delete(l.clients, c)
		l.mu.Unlock()
		c.close()
	}
}

func (l *Link) originOK(o string) bool {
	if o == "" {
		return true // not a browser: nothing a website could abuse
	}
	for _, a := range l.allowed {
		if strings.HasSuffix(a, ":*") {
			if strings.HasPrefix(o, strings.TrimSuffix(a, "*")) || o == strings.TrimSuffix(a, ":*") {
				return true
			}
		} else if o == a {
			return true
		}
	}
	return false
}

func (l *Link) serveWS(w http.ResponseWriter, r *http.Request) {
	if !l.originOK(r.Header.Get("Origin")) {
		http.Error(w, "this page may not use LuxDMX Link (start it with -allow "+r.Header.Get("Origin")+")", http.StatusForbidden)
		return
	}
	c, err := wsUpgrade(w, r)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	l.mu.Lock()
	l.clients[c] = client{Origin: r.Header.Get("Origin"), Since: time.Now().Unix()}
	l.mu.Unlock()
	defer func() {
		l.mu.Lock()
		delete(l.clients, c)
		l.mu.Unlock()
		c.close()
		l.tellFree(c, l.release(c))
	}()
	hello, _ := json.Marshal(map[string]any{"type": "hello", "app": "luxdmx-link", "version": version, "nodes": l.nodeList()})
	l.write(c, hello)
	for {
		op, p, err := c.read()
		if err != nil {
			return
		}
		if op == 2 {
			// a frame, as the LuxDMX bridge takes it: 'D', 1, universe lo, hi, priority, 0, then the channels
			if len(p) < 7 || len(p) > 6+512 || p[0] != 'D' || p[1] != 1 {
				continue
			}
			prio := p[4]
			if prio == 0 {
				prio = 100
			}
			l.frameFrom(c, int(binary.LittleEndian.Uint16(p[2:]))&0x7fff, prio, p[6:])
			continue
		}
		// RDM: answered by itself (a scan or a light takes a while), with the request's id
		if strings.HasPrefix(string(p), `{"type":"rdm"`) {
			var q rdmReq
			if json.Unmarshal(p, &q) == nil {
				go func() { b, _ := json.Marshal(l.rdm.handle(q)); l.write(c, b) }()
			}
			continue
		}
		var m msg
		if json.Unmarshal(p, &m) != nil {
			continue
		}
		switch m.Type {
		case "routes":
			replies, freed := l.setRoutes(c, m.Routes)
			for _, r := range replies {
				b, _ := json.Marshal(r)
				l.write(c, b)
			}
			l.tellFree(c, freed)
		case "claim":
			b, _ := json.Marshal(l.claimOne(c, m.Uni, m.Proto))
			l.write(c, b)
		case "pyro":
			l.markPyro(m.Unis)
		case "poll":
			l.poll()
		case "page":
			l.mu.Lock()
			if cl, ok := l.clients[c]; ok && len(m.ID) <= 64 {
				cl.Page = m.ID
				l.clients[c] = cl
			}
			l.mu.Unlock()
		}
	}
}
