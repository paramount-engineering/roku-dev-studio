// The TypeScript side of the Roku Dev Studio Showcase TS app: a detail pane for the list item the
// BrightScript scene has focused, rendered by SolidJS on the Hermes thread and driven through anchor-node
// input fields (itemsJson = the catalog, focusedIndex = the scene's focus), plus the hooks Roku Dev
// Studio's TypeScript features demonstrate:
//   crashNonce  → each increment throws an uncaught TypeError on the TypeScript thread (TriggerTsCrash): with the TypeScript
//                 Debugger attached it pauses there; otherwise the app exits and Console Monitor shows
//                 the crash with its source_map_sha (decode it with the project's map).
//   allocateMb  → holds that many MB on the JS heap (AllocateHeap) so the heap meter moves.
//   showcase.state() → a global for the debugger's eval prompt.
// The scene places the node at [1200, 164] and narrows its list to make room (demo/components/MainScene.brs).
import { SystemFont } from "@roku-sdk/components";
import { type AnchorNodeImplementation, defineAnchorNode, FieldType } from "@roku-sdk/rsg-ts";
import { createEffect, createMemo, For, onMount, Show } from "@roku-sdk/solid";

interface ShelfItem {
    id: string;
    title: string;
    description: string;
    streamUrl: string;
    streamFormat: string;
}

const ShowcaseShelfDescriptor = {
    componentName: "ShowcaseShelf",
    extends: "Group" as const,
    inputFields: {
        itemsJson: FieldType.String(),
        focusedIndex: FieldType.Number(),
        crashNonce: FieldType.Number(),
        allocateMb: FieldType.Number()
    },
    outputFields: {
        status: FieldType.String()
    }
};

// Pane geometry (1080p). The scene owns the placement; these are the pane's own proportions.
const PANE_W = 660;
const PANE_H = 826;
const BADGE_H = 40;
const HERO_H = 250;
const HERO_Y = 1 + BADGE_H;
const PAD = 36;
const INNER_W = PANE_W - PAD * 2;
const TITLE_Y = HERO_Y + HERO_H + 20;
const DESC_Y = TITLE_Y + 120;
const META_Y = DESC_Y + 176;
const TRACK_Y = META_Y + 4 * 38 + 14;

const COLOR_BORDER = "0x2A2640FF";
const COLOR_PANEL = "0x14121FFF";
const COLOR_HERO = "0x2E1065FF";
const COLOR_ACCENT = "0x8B5CF6FF";
const COLOR_ACCENT_SOFT = "0x8B5CF62E";
const COLOR_ACCENT_TEXT = "0xC4B5FDFF";
const COLOR_TEXT = "0xF1F5F9FF";
const COLOR_TEXT_SOFT = "0xCBD5E1FF";
const COLOR_MUTED = "0x94A3B8FF";
const COLOR_FAINT = "0x64748BFF";
const COLOR_DOT = "0x2A2640FF";

function parseItems(json: string | undefined): ShelfItem[] {
    if (!json) return [];
    try {
        const parsed = JSON.parse(json) as unknown;
        if (!Array.isArray(parsed)) return [];
        return parsed
            .filter((it): it is Record<string, unknown> => !!it && typeof it === "object")
            .map((it) => ({
                id: String(it.id ?? ""),
                title: String(it.title ?? ""),
                description: String(it.description ?? ""),
                streamUrl: String(it.streamUrl ?? it.streamurl ?? ""),
                streamFormat: String(it.streamFormat ?? it.streamformat ?? "")
            }));
    } catch {
        return [];
    }
}

/** "media.w3.org" from a stream URL (Hermes ships no URL class). */
function hostOf(url: string): string {
    const m = /^[a-z][a-z0-9+.-]*:\/\/([^/?#]+)/i.exec(url);
    return m?.[1] ?? "";
}

/** "BB" for "Big Buck Bunny", "S" for "Sintel" — the hero's stand-in for artwork. */
function initialsOf(title: string): string {
    const words = title.split(/[\s:]+/).filter(Boolean);
    return words.slice(0, 2).map((w) => w[0]!.toUpperCase()).join("");
}

const ShowcaseShelf: AnchorNodeImplementation<typeof ShowcaseShelfDescriptor> = (inputs, outputs) => {
    // --- diagnostics: trace every reactive step so the last line before a native crash (EXIT_SYSTEM_KILL,
    //     no JS exception) is visible on the 8085 console (the [TS] print bridge) and in the TypeScript
    //     Debugger's CDP console. Each line is sequence-numbered + ms-since-boot so ordering and timing are
    //     unambiguous across the two streams. Flip TSLOG to false to silence.
    const TSLOG = false;
    const bootMs = Date.now();
    let logSeq = 0;
    let renderCount = 0;
    const tsLog = (msg: string): void => {
        if (TSLOG) console.log(`[TSDIAG #${(++logSeq).toString().padStart(4, "0")} +${Date.now() - bootMs}ms] ${msg}`);
    };

    const items = createMemo(() => {
        const arr = parseItems(inputs.itemsJson);
        tsLog(`items memo recompute -> ${arr.length} items (json ${String(inputs.itemsJson ?? "").length} chars)`);
        return arr;
    });
    const focused = createMemo(() => {
        const n = items().length;
        const i = Math.floor(Number(inputs.focusedIndex ?? 0) || 0);
        const clamped = n === 0 ? 0 : Math.min(Math.max(i, 0), n - 1);
        tsLog(`focused memo recompute -> raw=${String(inputs.focusedIndex)} clamped=${clamped} (n=${n})`);
        return clamped;
    });
    const current = createMemo<ShelfItem | undefined>(() => items()[focused()]);
    const heapBlobs: number[][] = [];
    let allocatedMb = 0;
    let crashes = 0;
    // The value present at mount is the baseline: only a later increment (TriggerTsCrash) throws.
    let lastCrashNonce = Number(inputs.crashNonce ?? 0) || 0;

    const state = () => ({
        itemCount: items().length,
        focusedIndex: focused(),
        focusedId: current()?.id ?? null,
        allocatedMb,
        crashes,
        engine: "Hermes",
        rsg: "2.0"
    });
    const publish = (): void => {
        const s = JSON.stringify(state());
        tsLog(`publish -> status ${s}`);
        outputs.status(s);
    };

    onMount(() => {
        console.log(
            `ShowcaseShelf (TypeScript) mounted — inputs: crashNonce=${String(inputs.crashNonce)} focusedIndex=${String(inputs.focusedIndex)} allocateMb=${String(inputs.allocateMb)}`
        );
        (globalThis as unknown as { showcase?: unknown }).showcase = { state };
        // 1 Hz heartbeat via self-rescheduling setTimeout (known-present — the crash effect below uses it; the
        // RSG runtime may not expose setInterval). The last heartbeat before EXIT_SYSTEM_KILL dates the native
        // crash within a second and separates a hard crash (heartbeats stop dead) from a freeze (they keep
        // ticking while renders do not).
        const beat = (): void => {
            tsLog(`heartbeat alive — renders=${renderCount} focused=${focused()} items=${items().length}`);
            setTimeout(beat, 1000);
        };
        beat();
        publish();
    });

    // The per-navigation render path: BrightScript sets focusedIndex / itemsJson on the anchor node, this effect
    // re-runs. START/END bracket the body so a native crash mid-render leaves a START with no matching END as the
    // last line before the kill — which localizes the fault to the render vs. the node reconciliation after it.
    createEffect(() => {
        const n = renderCount++;
        const f = focused();
        tsLog(`render effect #${n} START focused=${f}/${items().length} id=${current()?.id ?? "none"}`);
        items();
        publish();
        tsLog(`render effect #${n} END focused=${f}`);
    });

    // AllocateHeap: grow or release a block of plain number arrays — those live on the Hermes GC heap that
    // Runtime.getHeapUsage reports (typed-array backing stores are external memory and would not move it).
    createEffect(() => {
        const wantMb = Math.max(0, Math.floor(Number(inputs.allocateMb ?? 0) || 0));
        if (wantMb === allocatedMb) return;
        tsLog(`allocateMb effect START: ${allocatedMb} -> ${wantMb} MB`);
        if (wantMb === 0) {
            heapBlobs.length = 0;
        } else {
            while (allocatedMb < wantMb) {
                heapBlobs.push(Array.from({ length: (1024 * 1024) / 8 }, (_, i) => i + allocatedMb + 0.5));
                allocatedMb++;
            }
            while (allocatedMb > wantMb) {
                heapBlobs.pop();
                allocatedMb--;
            }
        }
        allocatedMb = wantMb;
        console.log(`ShowcaseShelf holds ${allocatedMb} MB on the JS heap`);
        publish();
    });

    // TriggerTsCrash: throw OUTSIDE Solid's error boundary so it is a real uncaught exception.
    createEffect(() => {
        const nonce = Number(inputs.crashNonce ?? 0) || 0;
        if (nonce <= lastCrashNonce) return;
        lastCrashNonce = nonce;
        crashes++;
        publish();
        console.warn("ShowcaseShelf: throwing a TypeError on the TypeScript thread in 100 ms");
        setTimeout(() => {
            const catalogEntry = null as unknown as { host: string };
            // Decodable to this line through the build's source map.
            console.log(catalogEntry.host);
        }, 100);
    });

    // Recomputes on focus/items change and drives the <For> node reconciliation in the JSX below — the part
    // that runs AFTER the render effect. A crash between "render effect END" and the next heartbeat points here.
    const metaRows = createMemo(() => {
        const it = current();
        tsLog(`metaRows memo recompute (current id=${it?.id ?? "none"})`);
        if (!it) return [] as Array<[string, string]>;
        return [
            ["Format", it.streamFormat ? it.streamFormat.toUpperCase() : "—"],
            ["Source", hostOf(it.streamUrl) || "—"],
            ["Item", `${focused() + 1} of ${items().length}`],
            ["Id", it.id || "—"]
        ] as Array<[string, string]>;
    });

    return (
        <group>
            <rectangle color={COLOR_BORDER} width={PANE_W} height={PANE_H} />
            <rectangle translation={[1, 1]} color={COLOR_PANEL} width={PANE_W - 2} height={PANE_H - 2} />

            {/* Hero: the artwork slot — a deep violet block with a soft glow and the title's initials. */}
            {/* Full-width badge: who renders this card. */}
            <rectangle translation={[1, 1]} color={COLOR_ACCENT_SOFT} width={PANE_W - 2} height={BADGE_H} />
            <label
                translation={[1, 1]}
                font={SystemFont.SmallestBold}
                color={COLOR_ACCENT_TEXT}
                text="RENDERED BY TYPESCRIPT · RSG 2.0 · HERMES"
                width={PANE_W - 2}
                height={BADGE_H}
                horizAlign="center"
                vertAlign="center"
            />

            <rectangle translation={[1, HERO_Y]} color={COLOR_HERO} width={PANE_W - 2} height={HERO_H} />
            <rectangle translation={[1, HERO_Y + HERO_H - 150]} color="0x7C3AED1F" width={PANE_W - 2} height={150} />
            <rectangle translation={[1, HERO_Y + HERO_H - 100]} color="0x7C3AED2E" width={PANE_W - 2} height={100} />
            <rectangle translation={[1, HERO_Y + HERO_H - 50]} color="0x7C3AED3D" width={PANE_W - 2} height={50} />
            <rectangle translation={[1, HERO_Y + HERO_H - 3]} color={COLOR_ACCENT} width={PANE_W - 2} height={4} />
            <label
                translation={[PAD, HERO_Y + HERO_H - 112]}
                font={SystemFont.UltraLargeBold}
                color={COLOR_TEXT}
                text={current() ? initialsOf(current()!.title) : "TS"}
                width={300}
                height={96}
            />
            <Show
                when={current()}
                fallback={
                    <label
                        translation={[PAD, TITLE_Y]}
                        font={SystemFont.LargeBold}
                        color={COLOR_TEXT}
                        text="Loading catalog…"
                        width={INNER_W}
                        height={60}
                    />
                }
            >
                <label
                    translation={[PAD, TITLE_Y]}
                    font={SystemFont.LargeBold}
                    color={COLOR_TEXT}
                    text={current()!.title}
                    width={INNER_W}
                    height={110}
                    wrap={true}
                    maxLines={2}
                />
                <label
                    translation={[PAD, DESC_Y]}
                    font={SystemFont.Medium}
                    color={COLOR_TEXT_SOFT}
                    text={current()!.description}
                    width={INNER_W}
                    height={140}
                    wrap={true}
                    maxLines={3}
                />
                <For each={metaRows()}>
                    {(row, index) => (
                        <group translation={[PAD, META_Y + index() * 38]}>
                            <label font={SystemFont.Small} color={COLOR_MUTED} text={row[0]} width={150} height={32} />
                            <label translation={[150, 0]} font={SystemFont.Small} color={COLOR_TEXT} text={row[1]} width={INNER_W - 150} height={32} />
                        </group>
                    )}
                </For>
            </Show>

            {/* Position track: one mark per catalog item, the focused one stretched in the accent color. */}
            <group translation={[PAD, TRACK_Y]}>
                <For each={items()}>
                    {(_, index) => (
                        <rectangle
                            translation={[index() * 20 + (index() > focused() ? 16 : 0), 0]}
                            color={index() === focused() ? COLOR_ACCENT : COLOR_DOT}
                            width={index() === focused() ? 28 : 12}
                            height={12}
                        />
                    )}
                </For>
            </group>
            {/* The key hint sits on the track row, flush right. */}
            <label
                translation={[PAD, TRACK_Y - 8]}
                font={SystemFont.Smallest}
                color={COLOR_FAINT}
                text="Click OK to play"
                width={INNER_W}
                height={28}
                horizAlign="right"
                vertAlign="center"
            />
        </group>
    );
};

export default defineAnchorNode(ShowcaseShelfDescriptor, ShowcaseShelf);
