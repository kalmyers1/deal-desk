/**
 * The map in a real browser, on the production build.
 *
 * The real tile service cannot be reached from the test machine, so a small
 * stand-in style is served in its place. Its one shape can only be drawn by
 * MapLibre's web worker, which is the part that failed silently in the first
 * Phase 2 build (the map stayed blank). The test fails if the worker does not load.
 */
import { chromium } from "@playwright/test";
import type { Browser } from "@playwright/test";
import { preview } from "vite";
import type { PreviewServer } from "vite";
import { afterAll, beforeAll, expect, it } from "vitest";

const STAND_IN_STYLE = {
  version: 8,
  sources: {
    area: {
      type: "geojson",
      data: { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[[-111.95, 40.7], [-111.85, 40.7], [-111.85, 40.78], [-111.95, 40.78], [-111.95, 40.7]]] } },
    },
  },
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#ccffee" } },
    { id: "area", type: "fill", source: "area", paint: { "fill-color": "#ee3333" } },
  ],
};

let server: PreviewServer;
let browser: Browser;

beforeAll(async () => {
  server = await preview({ preview: { port: 4318, strictPort: false }, logLevel: "silent" });
  browser = await chromium.launch({ executablePath: "/usr/bin/google-chrome", args: ["--no-sandbox", "--use-gl=swiftshader", "--enable-unsafe-swiftshader"] });
});

afterAll(async () => {
  await browser?.close();
  await new Promise<void>((resolve) => server.httpServer.close(() => resolve()));
});

it("the map loads its worker, draws, and shows the pin", async () => {
  const context = await browser.newContext();
  await context.route(/openfreemap\.org/, (route) => route.fulfill({ json: STAND_IN_STYLE, headers: { "access-control-allow-origin": "*" } }));
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.locator('input[name="seed"]').fill("map");
  await page.getByRole("button", { name: "Start a new game", exact: true }).click();
  await expect.poll(() => page.locator(".map-layout [role=status]").innerText(), { timeout: 15_000 }).toMatch(/^Map tiles/);
  expect(await page.locator(".maplibregl-marker").count()).toBe(1);
  // The worker has drawn the shape when the map reports the source's features as rendered.
  await expect.poll(() => page.locator(".map").getAttribute("data-drawn"), { timeout: 15_000 }).toBe("yes");
  expect(errors.filter((e) => /worker/i.test(e))).toEqual([]);
  await context.close();
});

it("when the tile service cannot be reached, the page says so and the list still opens the deal", async () => {
  const context = await browser.newContext();
  await context.route(/openfreemap\.org/, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.locator('input[name="seed"]').fill("map");
  await page.getByRole("button", { name: "Start a new game", exact: true }).click();
  await expect.poll(() => page.locator(".map-layout [role=status]").innerText(), { timeout: 15_000 }).toMatch(/could not be loaded/);
  await page.locator(".map-layout button.link").click();
  await expect.poll(() => page.getByRole("button", { name: "Tasks", exact: true }).count()).toBe(1);
  await context.close();
});
