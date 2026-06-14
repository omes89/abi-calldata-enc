import test from "node:test";
import assert from "node:assert/strict";

import {
  AbiError,
  encodeCalldata,
  findFunction,
  keccak256,
  parseAbi,
  selectorOf,
  signatureOf,
  toHex,
} from "../src/abi.ts";

const ERC20_ABI = JSON.stringify([
  {
    type: "function",
    name: "transfer",
    stateMutability: "nonpayable",
    inputs: [
      { name: "to", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [{ name: "", type: "bool" }],
  },
  {
    type: "function",
    name: "setName",
    stateMutability: "nonpayable",
    inputs: [{ name: "value", type: "string" }],
    outputs: [],
  },
]);

function word(hex: string): string {
  return hex.padStart(64, "0");
}

test("keccak256 matches the empty input vector", () => {
  assert.equal(
    toHex(keccak256(new Uint8Array())),
    "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470",
  );
});

test("selector matches the known transfer selector", () => {
  assert.equal(selectorOf("transfer(address,uint256)"), "0xa9059cbb");
});

test("parses function entries and builds signatures", () => {
  const functions = parseAbi(ERC20_ABI);
  assert.equal(functions.length, 2);
  assert.equal(signatureOf(findFunction(functions, "transfer")), "transfer(address,uint256)");
});

test("encodes transfer calldata", () => {
  const fn = findFunction(parseAbi(ERC20_ABI), "transfer");
  const data = encodeCalldata(fn, ["0x000000000000000000000000000000000000dEaD", "100"]);
  const expected = "0xa9059cbb" + word("000000000000000000000000000000000000dead") + word("64");
  assert.equal(data, expected);
});

test("encodes dynamic strings with head and tail", () => {
  const fn = findFunction(parseAbi(ERC20_ABI), "setName");
  const data = encodeCalldata(fn, ["node"]);
  const expected = selectorOf("setName(string)") + word("20") + word("4") + "6e6f6465".padEnd(64, "0");
  assert.equal(data, expected);
});

test("rejects argument count mismatches", () => {
  const fn = findFunction(parseAbi(ERC20_ABI), "transfer");
  assert.throws(() => encodeCalldata(fn, ["0x000000000000000000000000000000000000dEaD"]), AbiError);
});

test("rejects unknown function names", () => {
  assert.throws(() => findFunction(parseAbi(ERC20_ABI), "mint"), /function not found/);
});
