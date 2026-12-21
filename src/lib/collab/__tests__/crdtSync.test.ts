import { describe, expect, it } from "vitest";
import * as Y from "yjs";
import {
  applySketchbookDataToYDoc,
  applyUpdateIfHasNewChanges,
  extractSketchbookDataFromYDoc,
  getDocMetaMap,
  getSketchCardsMap,
  getYjsChangedKeys,
  mergeCardsPreservingDirty,
  patchDocMetaInYDoc,
  readDocMetaFromYDoc,
} from "../crdtSchema";
import { createDefaultSketchbookData } from "@/lib/sketchbookHelpers";

describe("Collaborative CRDT sync across Page, Sketchbook, and Workboard", () => {
  it("merges concurrent Page Y.XmlFragment edits from two collaborators cleanly", () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    const fragA = docA.getXmlFragment("prosemirror");
    const p1 = new Y.XmlElement("paragraph");
    p1.insert(0, [new Y.XmlText("Header from Alice")]);
    fragA.insert(0, [p1]);

    // Sync initial state A -> B
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    // Concurrent edit on A and B while temporarily disconnected
    const fragB = docB.getXmlFragment("prosemirror");
    const p2 = new Y.XmlElement("paragraph");
    p2.insert(0, [new Y.XmlText("Notes from Bob")]);
    fragB.insert(1, [p2]);

    const p0 = new Y.XmlElement("paragraph");
    p0.insert(0, [new Y.XmlText("Intro from Alice")]);
    fragA.insert(0, [p0]);

    // Exchange bidirectional deltas
    const deltaB = Y.encodeStateAsUpdate(docB, Y.encodeStateVector(docA));
    const deltaA = Y.encodeStateAsUpdate(docA, Y.encodeStateVector(docB));
    Y.applyUpdate(docA, deltaB);
    Y.applyUpdate(docB, deltaA);

    expect(docA.getXmlFragment("prosemirror").toJSON()).toBe(
      docB.getXmlFragment("prosemirror").toJSON(),
    );
    expect(docA.getXmlFragment("prosemirror").length).toBe(3);
  });

  it("merges concurrent Sketchbook strokes and Workboard cards/edges without losing edits or clobbering local viewports", () => {
    const baseData = createDefaultSketchbookData("workbench");
    baseData.cards = [
      {
        id: "card-1",
        type: "sticky",
        x: 100,
        y: 100,
        width: 220,
        height: 180,
        title: "Sticky 1",
        content: "Initial idea",
      },
    ];

    const docAlice = new Y.Doc();
    const docBob = new Y.Doc();

    applySketchbookDataToYDoc(docAlice, baseData, "bootstrap");
    Y.applyUpdate(docBob, Y.encodeStateAsUpdate(docAlice));

    // Alice adds stroke-1 and moves card-1
    const aliceNext = extractSketchbookDataFromYDoc(
      docAlice,
      { x: 10, y: 20, zoom: 1.5 },
      "workbench",
    );
    aliceNext.strokes = [
      {
        id: "stroke-alice",
        points: [
          { x: 0, y: 0 },
          { x: 40, y: 40 },
        ],
        color: "#2563eb",
        width: 3,
        tool: "pen",
      },
    ];
    aliceNext.cards = [{ ...aliceNext.cards[0], x: 260, y: 140 }];
    applySketchbookDataToYDoc(docAlice, aliceNext, "local");

    // Simultaneously Bob adds card-2 and stroke-bob with his own viewport
    const bobNext = extractSketchbookDataFromYDoc(
      docBob,
      { x: -200, y: 50, zoom: 0.75 },
      "workbench",
    );
    bobNext.strokes = [
      {
        id: "stroke-bob",
        points: [
          { x: 100, y: 20 },
          { x: 150, y: 80 },
        ],
        color: "#059669",
        width: 4,
        tool: "pen",
      },
    ];
    bobNext.cards = [
      ...bobNext.cards,
      {
        id: "card-2",
        type: "sticky",
        x: 420,
        y: 200,
        width: 220,
        height: 180,
        title: "Bob Sticky",
        content: "Feedback",
      },
    ];
    bobNext.edges = [
      { id: "edge-1", fromCardId: "card-1", toCardId: "card-2", label: "relates" },
    ];
    applySketchbookDataToYDoc(docBob, bobNext, "local");

    // Sync deltas both ways
    Y.applyUpdate(docAlice, Y.encodeStateAsUpdate(docBob));
    Y.applyUpdate(docBob, Y.encodeStateAsUpdate(docAlice));

    const finalAlice = extractSketchbookDataFromYDoc(
      docAlice,
      { x: 10, y: 20, zoom: 1.5 },
      "workbench",
    );
    const finalBob = extractSketchbookDataFromYDoc(
      docBob,
      { x: -200, y: 50, zoom: 0.75 },
      "workbench",
    );

    expect(finalAlice.strokes.map((s) => s.id).sort()).toEqual([
      "stroke-alice",
      "stroke-bob",
    ]);
    expect(finalBob.strokes.map((s) => s.id).sort()).toEqual([
      "stroke-alice",
      "stroke-bob",
    ]);
    expect(finalAlice.cards.map((c) => c.id).sort()).toEqual([
      "card-1",
      "card-2",
    ]);
    expect(finalAlice.edges.map((e) => e.id)).toEqual(["edge-1"]);
    // Local viewports remain independent per collaborator
    expect(finalAlice.viewport).toEqual({ x: 10, y: 20, zoom: 1.5 });
    expect(finalBob.viewport).toEqual({ x: -200, y: 50, zoom: 0.75 });
  });

  it("propagates shared title, icon, and cover metadata through doc-meta", () => {
    const docA = new Y.Doc();
    const docB = new Y.Doc();

    patchDocMetaInYDoc(docA, {
      title: "Team Roadmap",
      icon: "🚀",
      cover: "linear-gradient(135deg, #0f172a 0%, #1d4ed8 55%, #38bdf8 100%)",
    });
    Y.applyUpdate(docB, Y.encodeStateAsUpdate(docA));

    const meta = readDocMetaFromYDoc(docB);
    expect(meta.title).toBe("Team Roadmap");
    expect(meta.icon).toBe("🚀");
    expect(meta.cover).toContain("linear-gradient");
  });

  it("ignores redundant server CRDT echoes and preserves active local card edits on remote transactions", () => {
    const doc = new Y.Doc();
    let remoteTransactions = 0;
    doc.on("afterTransaction", (tx) => {
      if (tx.origin === "remote") remoteTransactions += 1;
    });

    const initial = createDefaultSketchbookData("notebook");
    initial.cards = [
      {
        id: "sticky-1",
        type: "note",
        x: 10,
        y: 20,
        width: 220,
        height: 180,
        title: "",
        content: "He",
      },
    ];
    applySketchbookDataToYDoc(doc, initial, "local");
    patchDocMetaInYDoc(doc, { title: "Sk" }, "local");

    // Re-applying the exact state echoed by the server must not trigger a remote transaction
    const serverEcho = Y.encodeStateAsUpdate(doc);
    expect(applyUpdateIfHasNewChanges(doc, serverEcho, "remote")).toBe(false);
    expect(remoteTransactions).toBe(0);

    // Collaborator edits a different card in a remote doc
    const peerDoc = new Y.Doc();
    Y.applyUpdate(peerDoc, serverEcho);
    const peerData = extractSketchbookDataFromYDoc(peerDoc, { x: 0, y: 0, zoom: 1 }, "notebook");
    peerData.cards.push({
      id: "sticky-2",
      type: "note",
      x: 300,
      y: 20,
      width: 220,
      height: 180,
      title: "",
      content: "Peer note",
    });
    applySketchbookDataToYDoc(peerDoc, peerData, "local");

    let changedCards: Set<string | null> | null = null;
    let changedMeta: Set<string | null> | null = null;
    const txListener = (tx: unknown) => {
      if ((tx as { origin?: unknown }).origin !== "remote") return;
      changedCards = getYjsChangedKeys(tx, getSketchCardsMap(doc));
      changedMeta = getYjsChangedKeys(tx, getDocMetaMap(doc));
    };
    doc.on("afterTransaction", txListener);

    const peerUpdate = Y.encodeStateAsUpdate(peerDoc);
    expect(applyUpdateIfHasNewChanges(doc, peerUpdate, "remote")).toBe(true);
    expect(remoteTransactions).toBe(1);
    expect(changedCards).not.toBeNull();
    expect(changedMeta).toBeNull();

    // Local user has typed further ("Hello") in sticky-1 before 250ms flush
    const localInProgressCards = [
      { ...initial.cards[0], content: "Hello" },
    ];
    const remoteExtracted = extractSketchbookDataFromYDoc(
      doc,
      { x: 0, y: 0, zoom: 1 },
      "notebook",
    );
    const merged = mergeCardsPreservingDirty(
      remoteExtracted.cards,
      localInProgressCards,
      new Set(["sticky-1"]),
    );

    expect(merged.find((c) => c.id === "sticky-1")?.content).toBe("Hello");
    expect(merged.find((c) => c.id === "sticky-2")?.content).toBe("Peer note");
  });
});
