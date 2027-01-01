<div align="center">

# openui-blood

**Parse generative UI up to 170× faster.**

The [OpenUI Lang](https://github.com/thesysdev/openui) parser, rebuilt in [Blood](https://github.com/anomalyco/blood) for servers, native apps and very long streams.

<img src="assets/speed.gif" width="860" alt="The same 59 kB page parsed chunk by chunk: 2.11 s in JavaScript, 12.3 ms in Blood">

| **21×** | **170×** | **0** | **0** |
|:-:|:-:|:-:|:-:|
| faster streaming, typical pages | faster on a 59 kB stream | allocations once warm | dependencies |

</div>

A model writes UI a few characters at a time. After every chunk, you get a complete component tree:

```text
model  root = Card([title, rev
you    Card
model  enue])\ntitle = Title("This mo
you    Card | Title "This mo"
model  nth")\nrevenue = Metric("Revenue", 128400)
you    Card | Title "This month" | Metric "Revenue" 128400
```

- **Finished lines are never parsed twice.** The longer the stream, the bigger the lead.
- **Never throws on bad output.** Broken parts are left out, the rest stays, and you learn which line to fix.
- **Locked down.** `caps: []`: the compiler guarantees it cannot touch your files or network.

## Start in a minute

```sh
blood pkg add github:Aditya-thesys/openui-blood@v1.4.3 --name=openui
```

```blood
let ui = openui.Parser.new(openui.Library.from_json(spec)?)   // library.toSpec() as JSON

ui.push(chunk)                                                // after every chunk
if ui.root() is .Some(root) { draw(ui, root) }
ui.finish()                                                   // when the stream ends
```

Already have the whole program? `ui.parse(source)`. Read the tree with `ui.component(v)`, `ui.get(v, "title")`, `ui.item(v, i)` and `ui.to_str(v)`; values last until the parser gets more text. See it run: `blood run chat.main` ([source](examples/chat/main.blood)).

## The numbers

| | [lang-core](https://github.com/thesysdev/openui/tree/main/packages/lang-core) (JavaScript) | openui-blood | |
|---|--:|--:|--:|
| Dashboard, finished | 115 µs | 19 µs | **6.0×** |
| Dashboard, streamed | 8.0 ms | 0.22 ms | **37×** |
| 15 kB page, streamed | 132 ms | 1.4 ms | **95×** |
| 59 kB page, streamed | 2,149 ms | 12.5 ms | **172×** |

Across all seven [benchmark pages](https://github.com/thesysdev/openui/tree/main/benchmarks): 21× streamed, 6× finished.

**Building for the browser? Stay with lang-core.** It already averages under 1 ms per chunk, and drawing takes most of the time, so your page would not feel faster.

## Good to know

The version is that of the lang-core it matches. A few rare cases differ on purpose: an error in a `$state` default names that statement, `@Sort` orders non-Latin text by code point, and extreme input is cut off.

It only parses: apart from state defaults, expressions, queries and actions stay in the tree for your app. Blood is pre-alpha and changes often; this is built with 0.0.28.

MIT licensed. A port of lang-core by [Thesys](https://github.com/thesysdev/openui).
