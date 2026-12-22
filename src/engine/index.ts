/**
 * The financial engine: pure functions only. No React, no randomness, no
 * system clock, and no imports from the simulation, game, Excel layer or
 * screens (SPEC section 3).
 *
 * Phase 0 contains no financial calculation. Everything in SPEC section 17
 * is built in Phase 1, golden tests first.
 */
export * from "./calendarDate";
