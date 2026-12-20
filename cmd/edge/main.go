//go:build js && wasm

package main

import (
	"encoding/json"
	"github.com/AOF-Tracker/aof-honeypot-cloudflare/internal/site"
	"syscall/js"
)

type result struct {
	Reply   *site.Reply
	State   *site.State
	Expires int64
}

func run(_ js.Value, args []js.Value) any {
	var req site.Request
	if err := json.Unmarshal([]byte(args[0].String()), &req); err != nil {
		return nil
	}
	var res result
	if len(args) == 1 {
		res.Reply = site.Asset(req.Path, req.Method)
		if res.Reply == nil {
			return nil
		}
	} else {
		app, err := site.New(args[1].String(), args[2].String(), args[3].String(), args[4].String())
		if err != nil {
			return nil
		}
		var s site.State
		if err := json.Unmarshal([]byte(args[5].String()), &s); err != nil {
			return nil
		}
		req.Time = site.Now()
		req.Agent = args[6].String()
		reply := app.Handle(req, &s)
		site.Attribute(reply.Event, args[6].String())
		res = result{&reply, &s, (s.Started + site.Window) * 1000}
	}
	b, err := json.Marshal(res)
	if err != nil {
		return nil
	}
	return string(b)
}
func main() {
	js.Global().Set("serveSite", js.FuncOf(run))
	select {}
}
