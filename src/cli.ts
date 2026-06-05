#!/usr/bin/env node
import { readFileSync } from "node:fs";

import { AbiError, encodeCalldata, findFunction, parseAbi, signatureOf } from "./abi.ts";

type Options = {
  abiPath: string;
  fnName: string;
  args: string[];
  list: boolean;
};

const USAGE = [
  "Usage: abienc <abi.json> <function> --args <a,b,...>",
  "       abienc <abi.json> --list",
  "",
  "Options:",
  "  --args <values>  comma separated arguments in ABI order",
  "  --list           print every function signature in the ABI",
].join("\n");

function parseArgv(argv: string[]): Options {
  const positional: string[] = [];
  let args: string[] = [];
  let list = false;
  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === "--args") {
      const value = argv[index + 1];
      if (value === undefined) throw new AbiError("--args needs a value");
      index += 1;
      args = value.length === 0 ? [] : value.split(",");
    } else if (token === "--list") {
      list = true;
    } else if (token === "--help" || token === "-h") {
      console.log(USAGE);
      process.exit(0);
    } else if (token.startsWith("--")) {
      throw new AbiError(`unknown flag: ${token}`);
    } else {
      positional.push(token);
    }
  }
  if (positional.length === 0) throw new AbiError("missing ABI file path");
  return { abiPath: positional[0], fnName: positional[1] ?? "", args, list };
}

function fail(error: unknown, code: number): number {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`abienc: ${message}`);
  return code;
}

function main(argv: string[]): number {
  let options: Options;
  try {
    options = parseArgv(argv);
  } catch (error) {
    return fail(error, 1);
  }
  let abi: ReturnType<typeof parseAbi>;
  try {
    abi = parseAbi(readFileSync(options.abiPath, "utf8"));
  } catch (error) {
    return fail(error, 2);
  }
  if (options.list) {
    for (const fn of abi) console.log(signatureOf(fn));
    return 0;
  }
  if (options.fnName.length === 0) {
    console.error(USAGE);
    return 1;
  }
  try {
    console.log(encodeCalldata(findFunction(abi, options.fnName), options.args));
    return 0;
  } catch (error) {
    return fail(error, 2);
  }
}

process.exitCode = main(process.argv.slice(2));
