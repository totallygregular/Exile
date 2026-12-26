import { activeSetup, pobSections, keywords, type Trial } from "./architect";
import { cleanBuild } from "./changes";
import { archiveFor, inspectPlan } from "./build-view";
import { character, gearName, type Plan, type Snap, type Gear } from "./domain";
import { normal } from "./stash-model";
import { plain, type Atlas } from "./tree-model";

export type Evidence = { kind: string; label: string; text: string };
export function evidence(t: Trial, atlas?: Atlas | null): Evidence[] {
  const result: Evidence[] = [];
  function add(kind: string, label: string, text = label) {
    if (label) result.push({ kind, label, text });
  }
  add("Class", t.baseClass);
  add("Ascendancy", t.ascendancy);
  for (const group of t.skills)
    group.forEach((g, i) => add(i ? "Support" : "Skill", g));
  for (const g of t.gear) add("Item", g);
  for (const item of t.modifiers ?? []) add("Modifier", item.name, item.text);
  if (atlas && t.tree === atlas.version) {
    const taken = new Set(t.nodes);
    for (const n of atlas.nodes)
      if (taken.has(n.id)) {
        const node = n.variants?.[t.baseClass] ?? n;
        add(
          "Passive",
          node.name,
          [node.name, ...(node.stats ?? [])].map(plain).join(" · "),
        );
      }
  }
  return result;
}
export function matchesBrief(
  evidence: Evidence[],
  required: string,
  excluded: string,
) {
  const rows = evidence.map((e) => ({ e, n: normal(e.text) }));
  const matches = (term: string) =>
    rows.find((r) => r.n.includes(normal(term)))?.e;
  if (keywords(excluded).some(matches)) return null;
  const found = keywords(required).map(matches);
  if (found.some((v) => !v)) return null;
  return [...new Set(found)] as Evidence[];
}
export type Watch = { label: string; source: string; kind: string };
export function watchList(
  snap: Snap,
  plans: Plan[],
  trials: Trial[],
  atlas?: Atlas | null,
) {
  const c = character(snap);
  const entries: Watch[] = [];
  const skipped: string[] = [];
  const nodes = new Map(atlas?.nodes.map((n) => [n.id, n]));
  let count = 0;
  function add(source: string, kind: string, label?: string) {
    if (label && label !== "None" && label !== "Empty" && label.length <= 350)
      entries.push({ source, kind, label: plain(label) });
  }
  function addGear(source: string, equipment: Gear[], skills: Gear[]) {
    for (const g of equipment) {
      if (g.name || g.rarity === "Unique") add(source, "Item", gearName(g));
    }
    for (const s of skills) {
      add(source, "Skill", gearName(s));
      for (const g of s.socketedItems ?? [])
        add(source, "Support", gearName(g));
    }
  }
  function passive(source: string, id: number, override?: string) {
    const n = nodes.get(id);
    if (
      override ||
      n?.kind === "notable" ||
      n?.kind === "keystone" ||
      n?.kind === "motif"
    )
      add(source, "Passive", override || n?.name);
  }
  const source = "Equipped · " + c.name;
  add(source, "Ascendancy", snap.data.ascendancy);
  addGear(source, [...c.equipment, ...c.jewels], c.skills);
  for (const n of [
    ...c.passives.hashes,
    ...Object.values(c.passives.specialisations ?? {}).flat(),
  ])
    passive(
      source,
      n,
      c.passives.skill_overrides?.[n]?.name || snap.data.nodes[n],
    );
  for (const p of plans) {
    if (p.league !== c.league) continue;
    const title = "Plan · " + p.name + (p.character ? " · " + p.character : "");
    for (const item of p.shopping) add(title, "Shopping", item.name);
    for (const line of p.interactions.split("\n")) {
      const group = line.split(/[→+]/).map((n) => n.trim());
      if (group.length > 1)
        group.forEach((name, i) => add(title, i ? "Support" : "Skill", name));
    }
    const archive = archiveFor(p.attachment);
    const variants = archive?.rows ?? [undefined];
    for (const v of variants) {
      if (count++ >= 512) {
        skipped.push(p.name + " (inspection limit)");
        break;
      }
      const view = inspectPlan(p, v);
      if (view.error) {
        skipped.push(p.name);
        break;
      }
      add(title, "Ascendancy", view.ascendancy);
      addGear(title, view.equipment, view.skills);
      for (const n of view.passives) {
        if (n.hash != null && (!view.version || view.version === "1.0"))
          passive(title, n.hash, n.name);
        else add(title, "Passive", n.name);
      }
    }
  }
  for (const t of trials) {
    const key = "Simulation · " + t.name;
    for (const group of t.skills)
      group.forEach((gem, i) => add(key, i ? "Support" : "Skill", gem));
    for (const item of t.gear) add(key, "Item", item);
    add(key, "Ascendancy", t.ascendancy);
    if (t.tree === atlas?.version) for (const n of t.nodes) passive(key, n);
  }
  return { entries, skipped };
}

// Token trie avoids a regular expression per skill per patch line and prevents
// short names (Arc) matching unrelated words (Arcane). Input is plain text.
const tokens = (s: string) => normal(s).match(/[\p{L}\p{N}]+/gu) ?? [];
type Branch = { children: Map<string, Branch>; rows: Map<string, Watch> };
function branch(): Branch {
  return { children: new Map(), rows: new Map() };
}
export function detect(notes: string, entries: Watch[]) {
  const root = branch();
  for (const entry of entries) {
    const words = tokens(entry.label);
    if (!words.length || words.length > 24) continue;
    let node = root;
    const key = JSON.stringify([entry.source, entry.label, entry.kind]);
    for (const [i, word] of words.entries()) {
      if (!node.children.has(word)) node.children.set(word, branch());
      node = node.children.get(word)!;
      if (
        i === words.length - 2 &&
        entry.kind === "Support" &&
        /^(i|ii|iii|iv|v)$/.test(words.at(-1)!)
      )
        node.rows.set(key, entry);
    }
    node.rows.set(key, entry);
  }
  return notes.split(/\r?\n/).flatMap((line, index) => {
    const words = tokens(line),
      hits = new Map<string, Watch>();
    for (let i = 0; i < words.length; i++) {
      let node: Branch | undefined = root;
      for (let j = i; j < words.length; j++) {
        node = node.children.get(words[j]);
        if (!node) break;
        for (const [key, e] of node.rows) {
          const tier = tokens(e.label).at(-1);
          if (
            e.kind === "Support" &&
            /^(i|ii|iii|iv|v)$/.test(tier ?? "") &&
            /^(i|ii|iii|iv|v)$/.test(words[j + 1]) &&
            tier !== words[j + 1]
          )
            continue;
          hits.set(key, e);
        }
      }
    }
    return hits.size
      ? [{ line: line.trim(), number: index + 1, hits: [...hits.values()] }]
      : [];
  });
}

// Generate combinations only from the owner's saved alternatives. The brief is
// evaluated against the candidate XML before PoB computes any new statistics.
export function combinationJob(
  t: Trial,
  required: string,
  excluded: string,
  atlas?: Atlas | null,
) {
  const doc = cleanBuild(t.xml);
  const sets = (selector: string) => {
    const elements = Array.from(doc.querySelectorAll(selector));
    return elements.length ? elements : [null];
  };
  const skills = sets("Skills > SkillSet"),
    trees = sets("Tree > Spec"),
    items = sets("Items > ItemSet");
  const count = skills.length * trees.length * items.length;
  if (count < 2)
    return {
      message:
        "Add another skill set, item set or passive tree to this PoB export first.",
    };
  if (count > 512)
    return {
      message: "Reduce the saved alternatives to 512 combinations or fewer.",
    };
  const rows = [];
  let bytes = 0;
  for (const sk of skills)
    for (const [index, tree] of trees.entries())
      for (const item of items) {
        const skillId = sk?.getAttribute("id"),
          itemId = item?.getAttribute("id");
        if ((sk && !skillId) || (item && !itemId)) continue;
        if (skillId)
          doc.querySelector("Skills")!.setAttribute("activeSkillSet", skillId);
        if (tree)
          doc
            .querySelector("Tree")!
            .setAttribute("activeSpec", String(index + 1));
        if (itemId)
          doc.querySelector("Items")!.setAttribute("activeItemSet", itemId);
        const sections = pobSections(doc);
        let setup;
        try {
          setup = activeSetup(doc, sections);
        } catch {
          continue;
        }
        const candidate = {
          ...t,
          ...setup,
          tree: sections.spec?.getAttribute("treeVersion") || "Unknown",
        };
        if (!matchesBrief(evidence(candidate, atlas), required, excluded))
          continue;
        const name = (
          "Skills " +
          (skillId || 1) +
          " · Tree " +
          (index + 1) +
          " · Gear " +
          (itemId || 1) +
          " · " +
          setup.main
        ).slice(0, 350);
        const xml = new XMLSerializer().serializeToString(doc);
        const row = {
          name,
          scenario: t.scenario,
          buttons: null,
          xml,
          needs: [name],
        };
        bytes += new TextEncoder().encode(JSON.stringify(row)).length;
        if (rows.length >= 128 || bytes > 16000000 || xml.length > 1500000)
          return { message: "Narrow the brief to fit 128 trials and 16 MB." };
        rows.push(row);
      }
  if (!rows.length)
    return {
      message: "No combinations matched the required and excluded terms.",
    };
  return {
    message: rows.length + " of " + count + " combinations ready to measure.",
    data: JSON.stringify({
      format: "exile-search/1",
      rows,
      assumptions: (
        "Confirm the active main group, gear and tree for each combination. Enter total prices and buttons after calculation. " +
        t.assumptions
      ).slice(0, 6000),
    }),
  };
}
