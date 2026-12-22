import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  compareDates,
  dateParts,
  daysBetween,
  daysInMonth,
  endOfMonth,
  firstOfMonth,
  fromDayNumber,
  isCalendarDate,
  isLeapYear,
  makeDate,
  parseDate,
  toDayNumber,
} from "../src/engine/calendarDate";

describe("calendar dates", () => {
  it("anchors day numbers to known dates", () => {
    expect(toDayNumber(parseDate("1970-01-01"))).toBe(0);
    expect(toDayNumber(parseDate("2000-01-01"))).toBe(10957);
    expect(toDayNumber(parseDate("2027-01-01"))).toBe(20819);
  });

  it("round-trips every day from 1990 to 2060", () => {
    const start = toDayNumber(parseDate("1990-01-01"));
    const end = toDayNumber(parseDate("2060-12-31"));
    let previous = "";
    for (let n = start; n <= end; n++) {
      const date = fromDayNumber(n);
      expect(toDayNumber(date)).toBe(n);
      expect(date > previous).toBe(true); // string order is date order
      previous = date;
    }
  });

  it("knows leap years", () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2027)).toBe(false);
    expect(isLeapYear(2100)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2027, 2)).toBe(28);
  });

  it("adds days across month, year and leap-day boundaries", () => {
    expect(addDays(parseDate("2027-12-31"), 1)).toBe("2028-01-01");
    expect(addDays(parseDate("2028-02-28"), 1)).toBe("2028-02-29");
    expect(addDays(parseDate("2028-03-01"), -1)).toBe("2028-02-29");
    expect(addDays(parseDate("2027-01-01"), 365)).toBe("2028-01-01");
  });

  it("adds months, pulling back to the month's last day", () => {
    expect(addMonths(parseDate("2027-01-31"), 1)).toBe("2027-02-28");
    expect(addMonths(parseDate("2028-01-31"), 1)).toBe("2028-02-29");
    expect(addMonths(parseDate("2027-11-15"), 3)).toBe("2028-02-15");
    expect(addMonths(parseDate("2027-03-31"), -1)).toBe("2027-02-28");
    expect(addMonths(parseDate("2027-01-15"), -13)).toBe("2025-12-15");
  });

  it("counts days between dates, including the 1031 deadlines", () => {
    const sale = parseDate("2027-06-15");
    expect(daysBetween(sale, addDays(sale, 45))).toBe(45);
    expect(addDays(sale, 45)).toBe("2027-07-30");
    expect(addDays(sale, 180)).toBe("2027-12-12");
    expect(daysBetween(parseDate("2027-03-01"), parseDate("2027-02-01"))).toBe(-28);
  });

  it("compares and finds month boundaries", () => {
    expect(compareDates(parseDate("2027-01-02"), parseDate("2027-01-10"))).toBe(-1);
    expect(compareDates(parseDate("2027-01-10"), parseDate("2027-01-10"))).toBe(0);
    expect(firstOfMonth(parseDate("2028-02-17"))).toBe("2028-02-01");
    expect(endOfMonth(parseDate("2028-02-17"))).toBe("2028-02-29");
    expect(dateParts(parseDate("2027-09-05"))).toEqual({ year: 2027, month: 9, day: 5 });
  });

  it("rejects dates that do not exist", () => {
    expect(() => makeDate(2027, 2, 29)).toThrow();
    expect(() => makeDate(2027, 13, 1)).toThrow();
    expect(() => parseDate("2027-1-5")).toThrow();
    expect(() => parseDate("01/05/2027")).toThrow();
    expect(isCalendarDate("2027-04-31")).toBe(false);
    expect(isCalendarDate("2027-04-30")).toBe(true);
  });
});
