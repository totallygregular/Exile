import names from "./gem-names.json";

function lookup(table: Record<string, string>, id: string) {
  const key = id.slice(id.lastIndexOf("/") + 1);
  return Object.hasOwn(table, key) ? table[key] : undefined;
}

// Keep future or user-defined gems readable until the next catalogue update.
function fallback(id: string) {
  return id
    .slice(id.lastIndexOf("/") + 1)
    .replace(/^(SkillGem|SupportGem)/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(
      / (One|Two|Three)$/,
      (s) => ({ " One": " I", " Two": " II", " Three": " III" })[s] || s,
    );
}

// A native .build uses gameId. The same ID can mean a different gem in PoB XML.
export function skillName(id: string) {
  return lookup(names.game, id) ?? fallback(id);
}

export function pobGemName(gem: Element) {
  const id = gem.getAttribute("gemId") || "";
  return (
    gem.getAttribute("nameSpec") ||
    lookup(names.pob, id) ||
    gem.getAttribute("skillId") ||
    fallback(id)
  );
}
