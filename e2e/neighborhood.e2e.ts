/**
 * The 3D neighborhood in a real browser, on the production build.
 *
 * The test machine has no graphics card, so the scene is drawn in software.
 * That proves it starts, draws frames and opens the deal. It says nothing
 * about speed: the frame rate that matters is measured on the player's PC.
 */
import { chromium } from "@playwright/test";
import type { Browser } from "@playwright/test";
import { preview } from "vite";
import type { PreviewServer } from "vite";
import { afterAll, beforeAll, expect, it } from "vitest";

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

async function start(page: import("@playwright/test").Page) {
  await page.goto(server.resolvedUrls!.local[0]!);
  await page.locator('input[name="seed"]').fill("scene");
  await page.getByRole("button", { name: "Start a new game", exact: true }).click();
}

it("the neighborhood starts, draws frames, and its building opens the deal", async () => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));
  await start(page);
  await expect.poll(() => page.locator(".scene").getAttribute("data-state"), { timeout: 30_000 }).toBe("ready");
  // On the full setting traffic moves, so frames are drawn continuously and a speed is reported.
  await expect.poll(() => page.getByTestId("scene-speed").innerText(), { timeout: 30_000 }).toMatch(/\d+ frames a second/);
  expect(await page.locator(".scene-tag").innerText()).toMatch(/Listed/);

  // The light setting draws only on change: with nothing moving, no speed is reported.
  await page.locator('select[name="sceneQuality"]').selectOption("light");
  await page.waitForTimeout(2500);
  expect(await page.getByTestId("scene-speed").innerText()).toMatch(/move the camera/);

  await page.locator(".scene-tag").click();
  await expect.poll(() => page.getByRole("button", { name: "Tasks", exact: true }).count()).toBe(1);
  // The preview server has no favicon, which the browser reports as a failed download. Anything else is a real error.
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
  await context.close();
});

it("when 3D cannot start, the page says so and the list still opens the deal", async () => {
  const context = await browser.newContext();
  await context.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return kind.startsWith("webgl") ? null : (original as (...a: unknown[]) => unknown).call(this, kind, ...rest);
    } as typeof original;
  });
  const page = await context.newPage();
  await start(page);
  await expect.poll(() => page.locator(".neighborhood [role=status]").innerText(), { timeout: 30_000 }).toMatch(/could not start/);
  await page.locator(".neighborhood button.link").click();
  await expect.poll(() => page.getByRole("button", { name: "Tasks", exact: true }).count()).toBe(1);
  await context.close();
});
