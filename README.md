# abi-calldata-enc

Encode EVM function calldata from a JSON ABI and a plain argument list. No npm packages, no build step, no network calls.

## Quick start

```bash
node --experimental-strip-types src/cli.ts erc20.json transfer --args 0x000000000000000000000000000000000000dEaD,100
```

Output:

```text
0xa9059cbb000000000000000000000000000000000000000000000000000000000000dead0000000000000000000000000000000000000000000000000000000000000064
```

List the callable functions in an ABI:

```bash
node --experimental-strip-types src/cli.ts erc20.json --list
transfer(address,uint256)
```

## How it works

The selector comes from an in-file keccak-256 implementation. Arguments follow the ABI head and tail layout: static values take one 32-byte word, while `bytes`, `string`, and dynamic arrays put an offset in the head and their payload in the tail. Addresses are lowercased and left padded, integers are range checked against their declared width, and negative `intN` values are written in two's complement.

## Options

| Flag | Description |
| --- | --- |
| `--args <values>` | Comma separated arguments in ABI order |
| `--list` | Print every function signature in the ABI |

Exit codes: `0` success, `1` usage problem, `2` ABI or encoding error.

## Supported types

- `uintN` and `intN` for any width that is a multiple of 8
- `address`, `bool`, and `bytesN`
- `bytes` and `string`
- Dynamic arrays such as `uint256[]`, passed as JSON: `--args "[1,2,3]"`

Fixed-size arrays, tuples, and nested arrays are rejected with a message naming the type.

A string argument and a boolean argument look like this:

```bash
node --experimental-strip-types src/cli.ts token.json setName --args "node"
node --experimental-strip-types src/cli.ts token.json setPaused --args false
```

## Project layout

```text
src/abi.ts    keccak-256, ABI parsing, argument encoding
src/cli.ts    argument handling and output
tests/        node:test suites
```

## Development and tests

```bash
node --experimental-strip-types --test tests/
```

## Limitations

Calldata only: no RPC calls and no transaction signing. Overloaded function names are rejected, so pass an ABI whose entries are unambiguous. MIT licensed.
