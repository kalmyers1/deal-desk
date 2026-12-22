/** The engine test page renders, and its self-check shows no mismatch. */
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { goldenCases } from "../src/engine/selfcheck/goldenCases";
import { newCases } from "../src/engine/selfcheck/newCases";
import { TestPage } from "../src/ui/TestPage";

it("renders every calculator and a clean self-check", () => {
  const html = renderToString(createElement(TestPage));
  expect(html).not.toContain("DOES NOT MATCH");
  expect(html).not.toContain('class="error"');
  const checks = [...goldenCases, ...newCases].reduce((n, c) => n + c.checks.length, 0);
  expect(html.split('class="pass"').length - 1).toBe(checks);
  // Spot checks: golden values appear on the page, straight from the engine.
  expect(html).toContain("$59,955.05");
  expect(html).toContain("$10,827,482");
  expect(html).toContain("7.891% (annual timing)");
  expect(html).toContain("$17,774,413");
  expect(html).toContain("12.6825%");
});
