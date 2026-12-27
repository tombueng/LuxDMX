package main

// LuxDMX Link 1.6.1, the second pyro review (PZ-1, PZ-5, PZ-6): an OpenFireworks node gets nothing
// but its claimed universe from the holder; letting go sends zero frames first; a refused window
// asks again with a claim alone, and one connection's routes don't replace another's.

import (
	"net"
	"testing"
	"time"
)

// a node on 127.0.0.1 (its Art-Net port), and what reached it
func pyroSink(t *testing.T) (*Link, chan []byte) {
	t.Helper()
	c, err := net.ListenUDP("udp4", &net.UDPAddr{IP: net.IPv4(127, 0, 0, 1)})
	if err != nil {
		t.Fatal(err)
	}
	ch := make(chan []byte, 256)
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
	l, err := newLink(0, nil)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { l.art.Close() })
	l.nodePort = c.LocalAddr().(*net.UDPAddr).Port
	return l, ch
}

// everything that came within 150 ms of the last one
func drain(ch chan []byte) (out [][]byte) {
	for {
		select {
		case p := <-ch:
			out = append(out, p)
		case <-time.After(150 * time.Millisecond):
			return
		}
	}
}

func pyroFrame(s, k, j1 byte) []byte {
	b := make([]byte, 26)
	b[0], b[1], b[2] = s, k, j1
	return b
}

// PZ-1: a universe an OpenFireworks node plays (known by its ArtPollReply name, by RDM, or because a
// page said so) never goes out unless claimed, and then only from the holder; "auto" doesn't reach it
func TestPyroUniverseOnlyClaimed(t *testing.T) {
	for _, how := range []string{"name", "rdm", "page", "claimed once"} {
		t.Run(how, func(t *testing.T) {
			l, ch := pyroSink(t)
			node := Node{IP: "127.0.0.1", Universes: []int{100}, Seen: time.Now().Unix()}
			c := &wsConn{}
			l.clients[c] = client{Page: "light-page"}
			switch how {
			case "name":
				node.Short = "OpenFireworks"
			case "rdm":
				l.markPyroIP("127.0.0.1")
			case "page":
				l.markPyro([]int{100})
			case "claimed once":
				h := &wsConn{}
				l.clients[h] = client{Page: "pyro-page"}
				l.setRoutes(h, []Route{{Uni: 100, Proto: "artnet", To: "nodes"}})
				l.release(h)
			}
			l.mu.Lock()
			l.nodes["127.0.0.1/0"] = node
			l.mu.Unlock()
			drain(ch)
			// a page whose show has lights on universe 100 (route auto), nobody holds it
			l.setRoutes(c, []Route{{Uni: 100, Proto: "artnet", To: "auto"}})
			for i := 0; i < 5; i++ {
				if l.frameFrom(c, 100, 100, pyroFrame(178, 90, 255)) {
					t.Fatal("an unclaimed pyro universe went out")
				}
			}
			l.send(100, 100, pyroFrame(178, 90, 255))
			if got := drain(ch); len(got) != 0 {
				t.Fatalf("%d frames reached the node", len(got))
			}
			// claimed: from the holder only
			if r, _ := l.setRoutes(c, []Route{{Uni: 100, Proto: "artnet", To: "nodes"}}); !r[0].OK {
				t.Fatalf("claim: %+v", r)
			}
			if !l.frameFrom(c, 100, 100, pyroFrame(178, 90, 0)) || len(drain(ch)) != 1 {
				t.Fatal("the holder's frame didn't reach the node")
			}
		})
	}
}

// PZ-1: no other route sends to an OpenFireworks node's address (an address route, auto to a node
// that also lists a light universe); the light universe still goes elsewhere
func TestNothingElseToAPyroNode(t *testing.T) {
	l, ch := pyroSink(t)
	l.markPyroIP("127.0.0.1")
	l.nodes["127.0.0.1/0"] = Node{IP: "127.0.0.1", Universes: []int{3}, Seen: time.Now().Unix()}
	c := &wsConn{}
	l.clients[c] = client{}
	addr := (&net.UDPAddr{IP: net.IPv4(127, 0, 0, 1), Port: l.nodePort}).String()
	l.setRoutes(c, []Route{{Uni: 1, Proto: "artnet", To: addr}, {Uni: 2, Proto: "sacn", To: "127.0.0.1"}})
	for _, u := range []int{1, 2} {
		l.frameFrom(c, u, 100, pyroFrame(178, 90, 255))
	}
	// universe 3 (the node lists it; a pyro node's universe then): not unless claimed
	l.frameFrom(c, 3, 100, pyroFrame(178, 90, 255))
	if got := drain(ch); len(got) != 0 {
		t.Fatalf("%d frames reached the pyro node", len(got))
	}
}

// PZ-5: the holder goes (or lets go by its routes, or its claim): zeroFrames frames of zeros, as
// long as its last frame, reach the node before anybody else can have the universe
func TestLetGoSendsZeros(t *testing.T) {
	for _, how := range []string{"gone", "routes"} {
		t.Run(how, func(t *testing.T) {
			l, ch := pyroSink(t)
			l.nodes["127.0.0.1/0"] = Node{IP: "127.0.0.1", Universes: []int{100}, Seen: time.Now().Unix()}
			a, b := &wsConn{}, &wsConn{}
			l.clients[a] = client{Page: "a"}
			l.clients[b] = client{Page: "b"}
			l.setRoutes(a, []Route{{Uni: 100, Proto: "artnet", To: "nodes"}})
			l.frameFrom(a, 100, 100, pyroFrame(178, 90, 255))
			drain(ch)
			var freed []int
			if how == "gone" {
				freed = l.release(a)
			} else {
				_, freed = l.setRoutes(a, nil)
			}
			if len(freed) != 1 || freed[0] != 100 {
				t.Fatalf("freed %v", freed)
			}
			got := drain(ch)
			if len(got) != zeroFrames {
				t.Fatalf("%d frames after letting go, want %d", len(got), zeroFrames)
			}
			for _, p := range got {
				if len(p) != 18+26 {
					t.Fatalf("zero frame %d bytes", len(p))
				}
				for _, v := range p[18:] {
					if v != 0 {
						t.Fatalf("not zero: %x", p[18:22])
					}
				}
			}
			// free for b now; a's frames dropped
			if r := l.claimOne(b, 100, "artnet"); !r.OK {
				t.Fatalf("b after a let go: %+v", r)
			}
			if l.frameFrom(a, 100, 100, pyroFrame(178, 90, 255)) {
				t.Fatal("the old holder still sends")
			}
		})
	}
}

// PZ-6: a refused window asks again with a claim alone; its routes (sent once) don't replace the
// holder's light routes, and the light routes of a connection that goes go with it
func TestClaimAloneAndRoutesPerConnection(t *testing.T) {
	l, _ := pyroSink(t)
	a, b := &wsConn{}, &wsConn{}
	l.clients[a] = client{Page: "a"}
	l.clients[b] = client{Page: "b"}
	l.setRoutes(a, []Route{{Uni: 100, Proto: "artnet", To: "nodes"}, {Uni: 1, Proto: "sacn", To: "multicast"}})
	r, _ := l.setRoutes(b, []Route{{Uni: 100, Proto: "artnet", To: "nodes"}, {Uni: 2, Proto: "artnet", To: "broadcast"}})
	if len(r) != 1 || r[0].OK || r[0].Page != "a" {
		t.Fatalf("b's claim: %+v", r)
	}
	for i := 0; i < 5; i++ {
		if c := l.claimOne(b, 100, "artnet"); c.OK || c.Page != "a" {
			t.Fatalf("b asking again: %+v", c)
		}
	}
	if l.routes[1].Proto != "sacn" || l.routes[2].To != "broadcast" {
		t.Fatalf("routes after b: %+v", l.routes)
	}
	// both name universe 1: the last one wins; b goes: a's is back, b's universe 2 is gone
	l.setRoutes(b, []Route{{Uni: 100, Proto: "artnet", To: "nodes"}, {Uni: 1, Proto: "artnet", To: "broadcast"}})
	if l.routes[1].To != "broadcast" {
		t.Fatalf("last one wins: %+v", l.routes[1])
	}
	l.release(b)
	if l.routes[1].Proto != "sacn" || len(l.routes) != 1 {
		t.Fatalf("after b went: %+v", l.routes)
	}
	// a lets go; b's claim alone now has it
	l.setRoutes(a, nil)
	if c := l.claimOne(b, 100, "sacn"); !c.OK || l.claims[100].proto != "sacn" {
		t.Fatalf("b after a let go: %+v", c)
	}
}
