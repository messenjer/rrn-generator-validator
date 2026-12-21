// Run with: node test.mjs
// Extracts the pure logic block from index.html and tests it. No dependencies.
import { readFileSync } from "node:fs";
import vm from "node:vm";
import assert from "node:assert/strict";

const html = readFileSync(new URL("./index.html", import.meta.url), "utf8");
const match = html.match(
  /\/\/ --- rrn-logic:start ---([\s\S]*?)\/\/ --- rrn-logic:end ---/,
);
if (!match) throw new Error("rrn-logic block not found in index.html");

const {
  computeCheck,
  validateRRN,
  generateRRN,
  randomParams,
  randomBatch,
  formatBirthDate,
  formatWithSeparators,
  batchToCSV,
} = vm.runInNewContext(
  `${match[1]}\n;({ computeCheck, validateRRN, generateRRN, randomParams, randomBatch, formatBirthDate, formatWithSeparators, batchToCSV })`,
);

// Reference check digits from the official rule, independent of the code
// under test: 97 - (base mod 97), with a "2" in front of the base from 2000.
function officialCheck(base, fullYear) {
  const n = BigInt(fullYear >= 2000 ? "2" + base : base);
  return String(97n - (n % 97n)).padStart(2, "0");
}
const withCheck = (base, year) => base + officialCheck(base, year);

let passed = 0;
let failed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL ${name}\n     ${err.message}`);
  }
}

function expectValid(input, expected) {
  const r = validateRRN(input);
  assert.equal(r.valid, true, `${input} should be valid, got: ${r.message}`);
  for (const [key, value] of Object.entries(expected)) {
    assert.equal(r[key], value, `${input}: ${key}`);
  }
  return r;
}

function expectInvalid(input, reason) {
  const r = validateRRN(input);
  assert.equal(r.valid, false, `${input} should be invalid`);
  assert.equal(r.reason, reason, `${input}: reason`);
}

test("check digits match the official formula", () => {
  for (const [base, year] of [
    ["850730033", 1985],
    ["000101001", 2000],
    ["400101001", 1940],
    ["400101001", 2040],
    ["854000001", 1985],
  ]) {
    assert.equal(computeCheck(base, year), officialCheck(base, year));
  }
});

test("85073003328: regular, 30/07/1985, male", () => {
  const r = expectValid("85073003328", { type: "regular", year: 1985, month: 7, day: 30, gender: "M" });
  assert.equal(formatBirthDate(r), "30/07/1985");
});

test("00010100105: regular, 01/01/2000", () => {
  expectValid("00010100105", { type: "regular", year: 2000, month: 1, day: 1 });
});

test("00010100149: invalid (check digits from the old bug)", () => {
  expectInvalid("00010100149", "checksum");
});

test("40010100140: valid, 01/01/1940", () => {
  expectValid("40010100140", { year: 1940, month: 1, day: 1 });
});

test("40010100169: valid, read as 01/01/2040", () => {
  expectValid("40010100169", { year: 2040, month: 1, day: 1 });
});

test("85273003371: bis gender unknown, 30/07/1985", () => {
  expectValid("85273003371", { type: "bis-unknown", year: 1985, month: 7, day: 30, gender: "unknown" });
});

test("85473003416: bis gender known, 30/07/1985, female", () => {
  expectValid("85473003416", { type: "bis-known", year: 1985, month: 7, day: 30, gender: "F" });
});

test("30 February with correct check digits: invalid date", () => {
  expectInvalid(withCheck("850230033", 1985), "date");
});

test("29 February: valid in a leap year only", () => {
  expectValid(withCheck("000229001", 2000), { year: 2000, month: 2, day: 29 });
  expectInvalid(withCheck("010229001", 2001), "date");
  expectInvalid(withCheck("000229001", 1900), "date");
});

test("bis with day 00 and month 00 (month 40): valid, date unknown", () => {
  const r = expectValid(withCheck("854000001", 1985), { type: "bis-known", year: 1985, month: null, day: null });
  assert.equal(formatBirthDate(r), "unknown/unknown/1985");
});

test("bis with month 00 (month 20) and day 00: valid", () => {
  expectValid(withCheck("852000002", 1985), { type: "bis-unknown", month: null, day: null, gender: "unknown" });
});

test("00 day or month is rejected for a regular number", () => {
  expectInvalid(withCheck("850700033", 1985), "date");
  expectInvalid(withCheck("850030033", 1985), "date");
});

test("months outside the 3 ranges are rejected", () => {
  for (const mm of ["13", "19", "33", "39", "53", "99"]) {
    expectInvalid(withCheck(`85${mm}01033`, 1985), "date");
  }
});

test("counter must be between 001 and 998", () => {
  expectInvalid(withCheck("850730000", 1985), "counter");
  expectInvalid(withCheck("850730999", 1985), "counter");
  expectValid(withCheck("850730998", 1985), { counter: 998 });
});

test("format errors", () => {
  expectInvalid("", "format");
  expectInvalid("8507300332", "format");
  expectInvalid("8507300332a", "format");
});

test("separators are removed", () => {
  expectValid("85.07.30-033.28", { rrn: "85073003328" });
  expectValid("85 07 30 033 28", { rrn: "85073003328" });
});

test("generator: post-2000 regular number is valid", () => {
  const rrn = generateRRN({ type: "regular", year: 2000, month: 1, day: 1, counter: 1, gender: "M" });
  assert.equal(rrn, "00010100105");
});

test("generator: counter parity follows gender, stays in 1..998", () => {
  const gen = (counter, gender) =>
    Number(generateRRN({ type: "regular", year: 1985, month: 7, day: 30, counter, gender }).slice(6, 9));
  assert.equal(gen(998, "M"), 997);
  assert.equal(gen(1, "F"), 2);
  assert.equal(gen(33, "M"), 33);
});

test("generator: bis gender unknown does not force parity", () => {
  const rrn = generateRRN({ type: "bis-unknown", year: 1985, month: 7, day: 30, counter: 33, gender: "F" });
  assert.equal(rrn, "85273003371");
});

test("round trip: 1000 random numbers validate and decode to their parameters", () => {
  const types = new Set();
  for (let i = 0; i < 1000; i++) {
    const p = randomParams();
    types.add(p.type);
    const rrn = generateRRN(p);
    const r = validateRRN(rrn);
    const ctx = `${rrn} from ${JSON.stringify(p)}`;
    assert.equal(r.valid, true, `${ctx}: ${r.message}`);
    assert.equal(r.type, p.type, ctx);
    assert.equal(r.year, p.year, ctx);
    assert.equal(r.month, p.unknownMonth ? null : p.month, ctx);
    assert.equal(r.day, p.unknownDay ? null : p.day, ctx);
    assert.equal(r.counter, Number(rrn.slice(6, 9)), ctx);
    assert.equal(r.gender, p.type === "bis-unknown" ? "unknown" : p.gender, ctx);
    assert.ok(p.year >= 1900 && p.year <= new Date().getFullYear(), ctx);
  }
  assert.equal(types.size, 3, "all 3 types should be drawn");
});

// Exact age on `now` from a decoded result whose date was generated in full.
function ageOn(now, { year, month, day }) {
  const m = now.getMonth() + 1;
  const before = m < month || (m === month && now.getDate() < day);
  return now.getFullYear() - year - (before ? 1 : 0);
}

test("filters: type and gender are respected", () => {
  for (let i = 0; i < 200; i++) {
    const p = randomParams(new Date(), { type: "bis-known", gender: "F" });
    assert.equal(p.type, "bis-known");
    const r = validateRRN(generateRRN(p));
    assert.equal(r.type, "bis-known");
    assert.equal(r.gender, "F");
  }
});

test("filters: a gender filter never draws a bis (gender unknown)", () => {
  for (let i = 0; i < 200; i++) {
    assert.notEqual(randomParams(new Date(), { gender: "M" }).type, "bis-unknown");
  }
});

test("filters: age range is exact on the given date", () => {
  const now = new Date(2026, 11, 21);
  for (let i = 0; i < 500; i++) {
    const p = randomParams(now, { minAge: 18, maxAge: 18 });
    const age = ageOn(now, p);
    assert.equal(age, 18, JSON.stringify(p));
  }
});

test("filters: default range has no birth date in the future", () => {
  const now = new Date(2026, 0, 15);
  for (let i = 0; i < 2000; i++) {
    const p = randomParams(now);
    assert.ok(ageOn(now, p) >= 0, JSON.stringify(p));
    assert.ok(p.year >= 1900);
  }
});

test("filters: impossible combinations throw a RangeError", () => {
  const now = new Date(2026, 11, 21);
  const isRangeError = (e) => e.name === "RangeError";
  assert.throws(() => randomParams(now, { type: "bis-unknown", gender: "M" }), isRangeError);
  assert.throws(() => randomParams(now, { minAge: 40, maxAge: 30 }), isRangeError);
  assert.throws(() => randomParams(now, { minAge: 200, maxAge: 300 }), isRangeError);
});

test("randomBatch: count, uniqueness, all valid", () => {
  const results = randomBatch(50, { type: "regular" });
  assert.equal(results.length, 50);
  assert.equal(new Set(results.map((r) => r.rrn)).size, 50);
  for (const r of results) {
    assert.equal(r.valid, true);
    assert.equal(r.type, "regular");
  }
});

test("formatWithSeparators", () => {
  assert.equal(formatWithSeparators("85073003328"), "85.07.30-033.28");
});

test("batchToCSV", () => {
  const csv = batchToCSV([validateRRN("85073003328"), validateRRN(withCheck("854000001", 1985))]);
  assert.equal(
    csv,
    "number,type,birth_date,gender\n85073003328,regular,30/07/1985,M\n85400000127,bis-known,unknown/unknown/1985,M",
  );
});

console.log(`\n${passed} passed, ${failed} failed`);
if (failed > 0) process.exit(1);
