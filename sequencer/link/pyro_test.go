package main

// LuxDMX Link 1.5.0 for the OpenFireworks pyro node: all 28 of its sensors (16 before), the sensor
// numbers and the status messages with their text for the page, a manufacturer GET (PYRO_STATUS),
// a NACK said with its reason (write protect while the node is armed), and the "nodes" route: a
// node's universe only unicast to the nodes that play it, never broadcast or multicast.

import (
	"encoding/binary"
	"encoding/hex"
	"net"
	"sync"
	"testing"
	"time"
)

type pyroLight struct {
	uid   UID
	addr  int
	label string
	armed bool
	msgs  [][]byte // queued status messages, 9 bytes each (taken by a GET)
}
type pyroFake struct {
	conn   *net.UDPConn
	mu     sync.Mutex
	pa     int
	lights []*pyroLight
}

func (n *pyroFake) serve() {
	buf := make([]byte, 1500)
	for {
		k, from, err := n.conn.ReadFromUDP(buf)
		if err != nil {
			return
		}
		b := buf[:k]
		if k < 24 || string(b[:8]) != string(artID) {
			continue
		}
		switch binary.LittleEndian.Uint16(b[8:]) {
		case opTodRequest:
			p := artHead(opTodData, 28+6*len(n.lights))
			p[21], p[23] = byte(n.pa>>8), byte(n.pa)
			binary.BigEndian.PutUint16(p[24:], uint16(len(n.lights)))
			p[27] = byte(len(n.lights))
			for i, l := range n.lights {
				copy(p[28+i*6:], l.uid[:])
			}
			n.conn.WriteToUDP(p, from)
		case opRdm:
			req, ok := parseRdm(b[24:])
			if !ok {
				continue
			}
			var dest UID
			copy(dest[:], b[26:32])
			n.mu.Lock()
			var l *pyroLight
			for _, x := range n.lights {
				if x.uid == dest {
					l = x
				}
			}
			if l == nil {
				n.mu.Unlock()
				continue
			}
			pd, nack := n.answer(l, req)
			n.mu.Unlock()
			resp := rdmPacket(req.src, l.uid, req.tn, req.cc+1, req.pid, pd)
			if nack >= 0 {
				resp = rdmPacket(req.src, l.uid, req.tn, req.cc+1, req.pid, []byte{byte(nack >> 8), byte(nack)})
				resp[16] = 0x02 // NACK
			} else {
				resp[16] = respAck
			}
			m := int(resp[2])
			var sum uint16
			for _, x := range resp[:m] {
				sum += uint16(x)
			}
			binary.BigEndian.PutUint16(resp[m:], sum)
			n.conn.WriteToUDP(artRdm(n.pa, resp), from)
		}
	}
}

// the node's answer: data, or a NACK reason (>= 0)
func (n *pyroFake) answer(l *pyroLight, r rdmResp) ([]byte, int) {
	if r.cc == ccSet {
		switch r.pid {
		case pidStartAddress:
			if l.armed {
				return nil, 0x0004
			}
			l.addr = int(binary.BigEndian.Uint16(r.pd))
		case pidDeviceLabel:
			if l.armed {
				return nil, 0x0004
			}
			l.label = string(r.pd)
		}
		return nil, -1
	}
	switch r.pid {
	case pidDeviceInfo:
		b := make([]byte, 19)
		b[0] = 1
		binary.BigEndian.PutUint16(b[2:], 0x0001)
		binary.BigEndian.PutUint16(b[4:], 0x0402)
		binary.BigEndian.PutUint16(b[10:], 26)
		b[12], b[13] = 1, 1
		binary.BigEndian.PutUint16(b[14:], uint16(l.addr))
		b[18] = 28
		return b, -1
	case pidMfgLabel:
		return []byte("OpenFireworks"), -1
	case pidModelDesc:
		return []byte("OpenFireworks node v2, 24 ch"), -1
	case pidDeviceLabel:
		return []byte(l.label), -1
	case pidSensorDef:
		i := r.pd[0]
		name := []string{"VSYS", "VFIRE", "Chip temp", "State"}
		nm := "J"
		if int(i) < len(name) {
			nm = name[i]
		}
		// (the voltages in V with the milli prefix, as the node's interface doc has them; the chip in °C)
		unit, prefix := byte(0), byte(0)
		if i < 2 {
			unit, prefix = 2, 0x03
		} else if i == 2 {
			unit = 1
		}
		return append([]byte{i, 0, unit, prefix, 0, 0, 0, 0, 0, 0, 0, 0, 0}, []byte(nm)...), -1
	case pidSensorValue:
		v := int(r.pd[0]) * 10
		return []byte{r.pd[0], byte(v >> 8), byte(v), 0, 0, 0, 0, 0, 0}, -1
	case pidStatusMessages:
		out := []byte{}
		for _, m := range l.msgs {
			out = append(out, m...)
		}
		l.msgs = nil
		return out, -1
	case pidStatusIDDesc:
		return []byte("Frame gap over 2 s"), -1
	case 0x8001:
		b := make([]byte, 32)
		if l.armed {
			b[0] = 1
		}
		b[30], b[31] = 1, 7
		return b, -1
	}
	return nil, 0x0000 // NR_UNKNOWN_PID
}

func pyroLinkAndNode(t *testing.T) (*Link, *pyroFake) {
	t.Helper()
	nc, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil {
		t.Fatal(err)
	}
	node := &pyroFake{conn: nc, pa: 100, lights: []*pyroLight{
		{uid: UID{0x7f, 0xf0, 0, 0, 0, 1}, addr: 1, label: "Front", msgs: [][]byte{{0, 0, 0x02, 0x80, 0x01, 0, 3, 0, 0}}},
		{uid: UID{0x7f, 0xf0, 0, 0, 0, 2}, addr: 27, label: "Back"},
	}}
	go node.serve()
	t.Cleanup(func() { nc.Close() })
	l, err := newLink(0, nil)
	if err != nil {
		t.Fatal(err)
	}
	l.nodePort = nc.LocalAddr().(*net.UDPAddr).Port
	l.rdmWait, l.rdmSearch = 200*time.Millisecond, 100*time.Millisecond
	l.nodes["127.0.0.1/0"] = Node{IP: "127.0.0.1", Universes: []int{100}, Seen: time.Now().Unix()}
	go l.listen()
	t.Cleanup(func() { l.art.Close() })
	l.rdm.handle(rdmReq{ID: "1", Op: "scan"})
	deadline := time.Now().Add(8 * time.Second)
	for time.Now().Before(deadline) && !l.rdm.list()["scanned"].(bool) {
		time.Sleep(20 * time.Millisecond)
	}
	return l, node
}

func TestPyroNodeOverRdm(t *testing.T) {
	l, node := pyroLinkAndNode(t)
	devs := l.rdm.list()["devices"].([]rdmDev)
	if len(devs) != 2 {
		t.Fatalf("found %d nodes behind one master", len(devs))
	}
	d := devs[0]
	if d.Mfg != "OpenFireworks" || d.Model != 1 || d.Cat != 0x0402 || d.Addr != 1 || devs[1].Addr != 27 {
		t.Fatalf("node: %+v", d)
	}
	// all 28 sensors (16 before 1.5.0), each with its number
	if len(d.Sensors) != 28 || d.Sensors[27].Num != 27 || d.Sensors[27].Value != 270 {
		t.Fatalf("sensors: %d %+v", len(d.Sensors), d.Sensors[len(d.Sensors)-1])
	}
	// the voltages in V with the milli prefix (1.6.2: said as a power of ten), the chip in °C
	if d.Sensors[0].Unit != "V" || d.Sensors[0].Prefix != -3 || d.Sensors[2].Unit != "C" || d.Sensors[2].Prefix != 0 {
		t.Fatalf("units: %+v %+v", d.Sensors[0], d.Sensors[2])
	}
	if sensorPrefix(0x03) != -3 || sensorPrefix(0x13) != 3 || sensorPrefix(0) != 0 || sensorPrefix(0xfd) != 0 {
		t.Fatal("sensorPrefix")
	}
	// its status message, with the text it has for it
	if len(d.Messages) != 1 || d.Messages[0].ID != 0x8001 || d.Messages[0].Type != 2 || d.Messages[0].D1 != 3 || d.Messages[0].Text != "Frame gap over 2 s" || d.Messages[0].N != 1 {
		t.Fatalf("messages: %+v", d.Messages)
	}
	// PYRO_STATUS, a manufacturer GET, as hex
	r := l.rdm.handle(rdmReq{ID: "2", Op: "get", UID: d.UID, PID: 0x8001})
	data, _ := r["data"].(map[string]any)
	if r["ok"] != true || data["hex"] == nil {
		t.Fatalf("get: %v", r)
	}
	b, _ := hex.DecodeString(data["hex"].(string))
	if len(b) != 32 || b[30] != 1 || b[31] != 7 {
		t.Fatalf("PYRO_STATUS: %x", b)
	}
	// only manufacturer PIDs that way: no DMX_START_ADDRESS, no IDENTIFY through "get"
	for _, pid := range []int{0x00F0, 0x1000, 0x7FFF, 0xFFE0} {
		if r := l.rdm.handle(rdmReq{ID: "3", Op: "get", UID: d.UID, PID: pid}); r["ok"] != false || r["status"] != 400 {
			t.Fatalf("pid %#x: %v", pid, r)
		}
	}
	// armed: a new address and a new name refused with write protect, said as that, with its code
	node.mu.Lock()
	node.lights[0].armed = true
	node.mu.Unlock()
	for _, q := range []rdmReq{{Op: "address", UID: d.UID, Addr: 53}, {Op: "label", UID: d.UID, Label: "x"}} {
		q.ID = "4"
		r := l.rdm.handle(q)
		if r["ok"] != false || r["nack"] != 0x0004 || r["error"] != "refused (NACK write protect)" {
			t.Fatalf("%s while armed: %v", q.Op, r)
		}
	}
	if node.lights[0].addr != 1 || node.lights[0].label != "Front" {
		t.Fatalf("the node changed while armed: %+v", node.lights[0])
	}
	node.mu.Lock()
	node.lights[0].armed = false
	node.mu.Unlock()
	if r := l.rdm.handle(rdmReq{ID: "5", Op: "address", UID: d.UID, Addr: 53}); r["ok"] != true || node.lights[0].addr != 53 {
		t.Fatalf("safe: %v %d", r, node.lights[0].addr)
	}
}

func TestNackSaid(t *testing.T) {
	for _, c := range []struct {
		n    int
		want string
	}{{0x0004, "refused (NACK write protect)"}, {0x0008, "refused (NACK 0x0008)"}, {-1, "refused (NACK)"}} {
		if got := (nackErr{c.n}).Error(); got != c.want {
			t.Fatalf("%d: %q", c.n, got)
		}
	}
}

// a pyro node's universe ("nodes"): unicast to the nodes that play it, Art-Net or sACN (one of them),
// never to the broadcast address or -to, never multicast; no node known: nothing at all
func TestNodesRouteOnlyUnicast(t *testing.T) {
	listen := func() (*net.UDPConn, chan []byte) {
		c, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
		if err != nil {
			t.Fatal(err)
		}
		ch := make(chan []byte, 64)
		go func() {
			b := make([]byte, 1500)
			for {
				n, _, err := c.ReadFromUDP(b)
				if err != nil {
					return
				}
				ch <- append([]byte{}, b[:n]...)
			}
		}()
		t.Cleanup(func() { c.Close() })
		return c, ch
	}
	node, nodeCh := listen()
	nodeSacn, sacnCh := listen()
	other, otherCh := listen() // (stands for -to and everything else)
	l, err := newLink(0, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.art.Close() })
	l.nodePort = node.LocalAddr().(*net.UDPAddr).Port
	l.sacnNodePort = nodeSacn.LocalAddr().(*net.UDPAddr).Port
	l.artTo = other.LocalAddr().(*net.UDPAddr)
	l.sacnTo = other.LocalAddr().(*net.UDPAddr)
	none := func(ch chan []byte, what string) {
		select {
		case p := <-ch:
			t.Fatalf("%s got %d bytes", what, len(p))
		case <-time.After(100 * time.Millisecond):
		}
	}
	got := func(ch chan []byte, what string) []byte {
		select {
		case p := <-ch:
			return p
		case <-time.After(time.Second):
			t.Fatalf("%s got nothing", what)
		}
		return nil
	}
	data := make([]byte, 512)
	data[0], data[1] = 178, 90
	a := &wsConn{}
	l.clients[a] = client{Page: "p"}
	claim := func(proto string) {
		if r, _ := l.setRoutes(a, []Route{{Uni: 100, Proto: proto, To: "nodes"}}); len(r) != 1 || !r[0].OK {
			t.Fatalf("claim: %+v", r)
		}
	}
	// no node known yet: nothing anywhere
	claim("both")
	l.frameFrom(a, 100, 100, data)
	none(nodeCh, "the node port")
	none(otherCh, "-to")
	// the node said it plays 100: to it alone, Art-Net ("both" too: one protocol, 1.6.0) ...
	l.nodes["127.0.0.1/0"] = Node{IP: "127.0.0.1", Universes: []int{100}, Seen: time.Now().Unix()}
	l.frameFrom(a, 100, 100, data)
	p := got(nodeCh, "the node (Art-Net)")
	if binary.LittleEndian.Uint16(p[8:]) != 0x5000 || p[14] != 100 || p[18] != 178 || p[19] != 90 {
		t.Fatalf("ArtDmx: %x", p[:24])
	}
	none(sacnCh, "the node's sACN port (both = Art-Net alone)")
	// ... or sACN, unicast to it (a new claim: the old one let go with its zeros, Art-Net)
	l.setRoutes(a, nil)
	for i := 0; i < zeroFrames; i++ {
		if z := got(nodeCh, "a zero frame"); z[18] != 0 || z[19] != 0 {
			t.Fatalf("zero frame: %x", z[18:22])
		}
	}
	claim("sacn")
	l.frameFrom(a, 100, 100, data)
	none(nodeCh, "the node's Art-Net port (sacn alone)")
	s := got(sacnCh, "the node (sACN)")
	if binary.BigEndian.Uint16(s[113:]) != 101 {
		t.Fatalf("sACN universe %d", binary.BigEndian.Uint16(s[113:]))
	}
	none(otherCh, "-to / multicast")
	// a node playing another universe gets nothing of it
	l.nodes["127.0.0.1/0"] = Node{IP: "127.0.0.1", Universes: []int{0}, Seen: time.Now().Unix()}
	l.frameFrom(a, 100, 100, data)
	none(nodeCh, "a node of another universe")
	// a "nodes" route straight in the table, no claim (never from a page): nothing at all
	l.routes[7] = Route{Uni: 7, Proto: "artnet", To: "nodes"}
	l.send(7, 100, data)
	none(otherCh, "a nodes route without a claim")
	// ("auto" as before: -to when it's set)
	l.routes[0] = Route{Uni: 0, Proto: "artnet", To: "auto"}
	l.send(0, 100, data)
	got(otherCh, "auto with -to")
}

func TestPollAlsoToOneAddress(t *testing.T) {
	c, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	l, err := newLink(0, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer l.art.Close()
	l.artTo = &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1), Port: 9} // (-to: no polling of the networks)
	l.pollTo = c.LocalAddr().(*net.UDPAddr)
	l.poll()
	c.SetReadDeadline(time.Now().Add(time.Second))
	b := make([]byte, 64)
	n, _, err := c.ReadFromUDP(b)
	if err != nil || n < 10 || binary.LittleEndian.Uint16(b[8:]) != 0x2000 {
		t.Fatalf("ArtPoll: %v %x", err, b[:n])
	}
}

// 1.6.0: a pyro universe ("nodes") from one connection at a time. The first to ask holds it until
// its routes leave it out or it goes; another asking is refused with who holds it, and its frames of
// that universe never go out (two pages behind one Link are one sender at the node: interleaved,
// a 255 and a 0 would be a new edge every frame). And one protocol only, never Art-Net and sACN.
func TestPyroUniverseOneSender(t *testing.T) {
	c, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil {
		t.Fatal(err)
	}
	defer c.Close()
	got := make(chan []byte, 256)
	go func() {
		b := make([]byte, 1500)
		for {
			n, _, err := c.ReadFromUDP(b)
			if err != nil {
				return
			}
			got <- append([]byte{}, b[:n]...)
		}
	}()
	count := func() (n int, last []byte) {
		for {
			select {
			case p := <-got:
				n++
				last = p
			case <-time.After(150 * time.Millisecond):
				return
			}
		}
	}
	l, err := newLink(0, nil)
	if err != nil {
		t.Fatal(err)
	}
	defer l.art.Close()
	l.nodePort = c.LocalAddr().(*net.UDPAddr).Port
	l.nodes["127.0.0.1/0"] = Node{IP: "127.0.0.1", Universes: []int{100}, Seen: time.Now().Unix()}
	a, b := &wsConn{}, &wsConn{}
	l.clients[a] = client{Origin: "http://a", Page: "page-a"}
	l.clients[b] = client{Origin: "http://b", Page: "page-b"}
	nodes := []Route{{Uni: 100, Proto: "artnet", To: "nodes"}, {Uni: 0, Proto: "artnet", To: "auto"}}
	r, _ := l.setRoutes(a, nodes)
	if len(r) != 1 || !r[0].OK {
		t.Fatalf("first to ask: %+v", r)
	}
	r, _ = l.setRoutes(b, nodes)
	if len(r) != 1 || r[0].OK || r[0].Page != "page-a" || r[0].Origin != "http://a" {
		t.Fatalf("second to ask: %+v", r)
	}
	on, off := make([]byte, 26), make([]byte, 26)
	on[0], on[1], on[2] = 178, 90, 255
	off[0], off[1] = 178, 90
	// a's frames go; b's of the same universe (its J1 at 0) never do, whatever its routes say
	for i := 0; i < 5; i++ {
		if !l.frameFrom(a, 100, 100, on) {
			t.Fatal("the holder's frame was dropped")
		}
		if l.frameFrom(b, 100, 100, off) {
			t.Fatal("another connection's frame of a held universe went out")
		}
	}
	if n, last := count(); n != 5 || last[20] != 255 {
		t.Fatalf("%d frames at the node, last J1 %d", n, last[20])
	}
	// b without "nodes" for it (an "auto" route): still dropped while a holds it
	l.setRoutes(b, []Route{{Uni: 100, Proto: "artnet", To: "auto"}})
	if l.frameFrom(b, 100, 100, off) {
		t.Fatal("an auto route got round the hold")
	}
	// a lets go (its routes leave it out): free, said; b asks again and has it
	_, freed := l.setRoutes(a, []Route{{Uni: 0, Proto: "artnet", To: "auto"}})
	if len(freed) != 1 || freed[0] != 100 {
		t.Fatalf("freed %v", freed)
	}
	if r, _ = l.setRoutes(b, nodes); !r[0].OK {
		t.Fatalf("after it was let go: %+v", r)
	}
	if l.frameFrom(a, 100, 100, on) {
		t.Fatal("the old holder still sends")
	}
	// b goes: free again
	if f := l.release(b); len(f) != 1 || f[0] != 100 {
		t.Fatalf("released %v", f)
	}
	if r, _ = l.setRoutes(a, nodes); !r[0].OK {
		t.Fatalf("after the holder went: %+v", r)
	}
	count()
}

// "both" for a pyro universe: Art-Net alone (Art-Net and sACN would be two senders at the node,
// each firing the jack); "sacn": sACN alone, unicast to the node
func TestPyroUniverseOneProtocol(t *testing.T) {
	listen := func() (*net.UDPConn, chan []byte) {
		c, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
		if err != nil {
			t.Fatal(err)
		}
		ch := make(chan []byte, 64)
		go func() {
			b := make([]byte, 1500)
			for {
				n, _, err := c.ReadFromUDP(b)
				if err != nil {
					return
				}
				ch <- append([]byte{}, b[:n]...)
			}
		}()
		t.Cleanup(func() { c.Close() })
		return c, ch
	}
	art, artCh := listen()
	sacnC, sacnCh := listen()
	l, err := newLink(0, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.art.Close() })
	l.nodePort = art.LocalAddr().(*net.UDPAddr).Port
	l.sacnNodePort = sacnC.LocalAddr().(*net.UDPAddr).Port
	l.nodes["127.0.0.1/0"] = Node{IP: "127.0.0.1", Universes: []int{100}, Seen: time.Now().Unix()}
	n := func(ch chan []byte) (k int) {
		for {
			select {
			case <-ch:
				k++
			case <-time.After(150 * time.Millisecond):
				return
			}
		}
	}
	a := &wsConn{}
	l.clients[a] = client{Page: "p"}
	data := make([]byte, 26)
	for _, tc := range []struct {
		proto     string
		art, sacn int
	}{{"both", 3, 0}, {"artnet", 3, 0}, {"sacn", 0, 3}} {
		l.setRoutes(a, []Route{{Uni: 100, Proto: tc.proto, To: "nodes"}})
		for i := 0; i < 3; i++ {
			l.frameFrom(a, 100, 100, data)
		}
		if ga, gs := n(artCh), n(sacnCh); ga != tc.art || gs != tc.sacn {
			t.Fatalf("%s: %d Art-Net, %d sACN frames at the node", tc.proto, ga, gs)
		}
	}
	// let go: the zeros in the protocol it held (sACN), then nothing of it, whatever the table says
	l.setRoutes(a, nil)
	if ga, gs := n(artCh), n(sacnCh); ga != 0 || gs != zeroFrames {
		t.Fatalf("let go: %d Art-Net, %d sACN zero frames", ga, gs)
	}
	l.routes[100] = Route{Uni: 100, Proto: "both", To: "nodes"}
	l.send(100, 100, data)
	l.frameFrom(a, 100, 100, data)
	if ga, gs := n(artCh), n(sacnCh); ga != 0 || gs != 0 {
		t.Fatalf("after it was let go: %d Art-Net, %d sACN", ga, gs)
	}
}
