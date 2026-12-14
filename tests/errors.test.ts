import test from "node:test";
import assert from "node:assert/strict";

import { AbiError, encodeCalldata, parseAbi } from "../src/abi.ts";

const ABI = JSON.stringify([
  {
    type: "function",
    name: "flag",
    stateMutability: "nonpayable",
    inputs: [{ name: "value", type: "bool" }],
    outputs: [],
  },
  {
    type: "function",
    name: "push",
    stateMutability: "nonpayable",
    inputs: [{ name: "values", type: "uint8[]" }],
    outputs: [],
  },
]);

test("encodes booleans as single words", () => {
  const fn = parseAbi(ABI)[0];
  assert.equal(encodeCalldata(fn, ["true"]).slice(10), "1".padStart(64, "0"));
});

test("encodes dynamic uint arrays", () => {
  const fn = parseAbi(ABI)[1];
  const data = encodeCalldata(fn, ["[1,2]"]);
  assert.equal(data.slice(10, 74), "20".padStart(64, "0"));
});

test("rejects out of range array values", () => {
  const fn = parseAbi(ABI)[1];
  assert.throws(() => encodeCalldata(fn, ["[256]"]), AbiError);
});
