// The Fight Arena's own address (arena/index.html; Ed, 2026-12-04: "I'd like to be able to open edsaperia.github.io/witch/arena and it
// opens the arena with a random battle"): its hand-over script run against made-up addresses, and the build's list of pages.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "../../vite.config";
import { fightArenaLink } from "../platform/storageScope";

const html = readFileSync(new URL("../../arena/index.html", import.meta.url), "utf8");
const script = /<script>([\s\S]*?)<\/script>/.exec(html)![1];

/** Where the page sends a browser that opened `href`. */
function lands(href: string): URL {
  const u = new URL(href);
  let to = "";
  const loc = { pathname: u.pathname, search: u.search, hash: u.hash, replace: (s: string) => { to = s; } };
  new Function("location", script)(loc);
  return new URL(to, u);
}

describe("the arena page", () => {
  it("is one of the build's pages", () => {
    const input = (config as { build?: { rollupOptions?: { input?: Record<string, string> } } }).build?.rollupOptions?.input ?? {};
    expect(Object.values(input)).toContain("arena/index.html");
  });

  it.each([
    ["https://edsaperia.github.io/witch/arena/", "/witch/"],
    ["https://edsaperia.github.io/witch/arena", "/witch/"],
    ["https://edsaperia.github.io/witch/arena/index.html", "/witch/"],
    ["https://edsaperia.github.io/witch/pr-2127/arena/", "/witch/pr-2127/"],
    ["http://127.0.0.1:5173/arena/", "/"],
  ])("%s hands over to the game's page with a new fight", (href, game) => {
    const to = lands(href);
    expect(to.pathname).toBe(game);
    expect(Number(to.searchParams.get("fight"))).toBeGreaterThan(0);
    expect(to.searchParams.get("creator")).toBe("0");
    expect(fightArenaLink(to.search)).toBe(true);
  });

  it("makes a new seed each time", () => {
    const seeds = new Set(Array.from({ length: 20 }, () => lands("https://edsaperia.github.io/witch/arena/").searchParams.get("fight")));
    expect(seeds.size).toBeGreaterThan(1);
  });

  it("keeps what the address gave it", () => {
    const to = lands("https://edsaperia.github.io/witch/arena/?fight=42&pack=wolf*4@2&arena=x#here");
    expect(to.searchParams.get("fight")).toBe("42");
    expect(to.searchParams.get("pack")).toBe("wolf*4@2");
    expect(to.searchParams.has("arena")).toBe(false);
    expect(to.hash).toBe("#here");
  });
});
