# `src`

The package source. [`index.ts`](index.ts) is the only entry point, built by tsup into `dist/` as ESM and CommonJS with type declarations. What the client does and how to use it is in the [root README](../README.md).

## Contents

| Path                 | What it holds                                                                                                                                                   |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `testmotorClient.ts` | `createTestmotorClient`, its default limits and types: the built-in transport, caching, and reading apps, main form XML and subform XML from the FtPB testmotor |
| `index.ts`           | Re-exports the client factory, the `DEFAULT_*` constants and the types                                                                                          |

Tests run with `yarn test` (Node's test runner on `*.test.ts`). `testmotorClient.test.ts` covers the client with the HTTP side stubbed, and `relatedRepositories.test.ts` checks this repository's row in the related repositories table in the root README against `package.json`.
