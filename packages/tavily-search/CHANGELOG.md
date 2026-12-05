# Changelog

## [4.0.1](https://github.com/jmcombs/pi-extensions/compare/tavily-search/v4.0.0...tavily-search/v4.0.1) (2026-12-05)


### Bug Fixes

* **prompt-enhancer:** accept readonly picker render lines ([#423](https://github.com/jmcombs/pi-extensions/issues/423)) ([86e9aba](https://github.com/jmcombs/pi-extensions/commit/86e9abaec0800b320089c1e94cf85f5ced5ac872))

## [4.0.0](https://github.com/jmcombs/pi-extensions/compare/tavily-search/v3.1.0...tavily-search/v4.0.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* packages no longer accept @earendil-works/pi-coding-agent 1.4.

### Features

* **omlx:** document the package and register it for release ([#382](https://github.com/jmcombs/pi-extensions/issues/382)) ([eb7f0c4](https://github.com/jmcombs/pi-extensions/commit/eb7f0c4e81f467527a05ebe91571ba4d960bbd31))
* require Pi 1.5 ([2b249bd](https://github.com/jmcombs/pi-extensions/commit/2b249bd2888222022693d99be1ae7d0055689e40))

## [3.1.0](https://github.com/jmcombs/pi-extensions/compare/tavily-search/v3.0.1...tavily-search/v3.1.0) (2026-10-03)


### Features

* add search-tool annotations and mirrored output schemas ([#317](https://github.com/jmcombs/pi-extensions/issues/317)) ([63474fa](https://github.com/jmcombs/pi-extensions/commit/63474fab84f9118ffc0074290af4924579195f15))

## [3.0.1](https://github.com/jmcombs/pi-extensions/compare/tavily-search/v3.0.0...tavily-search/v3.0.1) (2026-09-29)


### Bug Fixes

* make tool details and parameter schemas JSON-safe ([#287](https://github.com/jmcombs/pi-extensions/issues/287)) ([2d8b72c](https://github.com/jmcombs/pi-extensions/commit/2d8b72c63da173239668ccd21982f2d50b46c072))

## [3.0.0](https://github.com/jmcombs/pi-extensions/compare/tavily-search/v2.1.0...tavily-search/v3.0.0) (2026-07-19)


### ⚠ BREAKING CHANGES

* **tavily-search:** pi 0.80.8 removed the AuthStorage API this extension used to store and read its API key. Credentials now resolve through the @jmcombs/pi-1password credential API, a hard dependency that installs automatically. Onboarding is availability-branched (1Password vault picker when `op` is configured, masked manual entry otherwise). Existing Tavily keys in ~/.pi/agent/auth.json keep resolving unchanged — no migration action is required.

### Documentation

* **tavily-search:** note AuthStorage removal and 1Password credential-API migration ([2219357](https://github.com/jmcombs/pi-extensions/commit/22193577c32bc0ff32be6da4fedebd55805dd1db))

## [2.1.0](https://github.com/jmcombs/pi-extensions/compare/tavily-search/v2.0.1...tavily-search/v2.1.0) (2026-05-20)


### Features

* **tavily-search:** add auto-auth prompt and /tavily_authenticate command ([#24](https://github.com/jmcombs/pi-extensions/issues/24)) ([4b227b1](https://github.com/jmcombs/pi-extensions/commit/4b227b1e3e6d62ba269f323025161c76183c9776))

## [2.0.1](https://github.com/jmcombs/pi-extensions/compare/tavily-search/v2.0.0...tavily-search/v2.0.1) (2026-05-08)


### Bug Fixes

* migrate @mariozechner/* peer deps to @earendil-works/* ([8621f46](https://github.com/jmcombs/pi-extensions/commit/8621f46498add5b871ac206e17ceb78f28657038)), closes [#13](https://github.com/jmcombs/pi-extensions/issues/13)

## [2.0.0](https://github.com/jmcombs/pi-extensions/compare/tavily-search/v1.0.0...tavily-search/v2.0.0) (2026-05-04)


### ⚠ BREAKING CHANGES

* **tavily-search:** Consumers running Node 20 must upgrade to Node 22 or later before installing this version.

### Features

* **tavily-search:** require Node &gt;=22.0.0 ([416bb91](https://github.com/jmcombs/pi-extensions/commit/416bb9140d40b48494308e4256df7c6f35c5dc2e))

## 1.0.0 (2026-05-03)


### Features

* **tavily-search:** initial Tavily web search extension ([a7cfc69](https://github.com/jmcombs/pi-extensions/commit/a7cfc694f0fe972eea4a7e02550a4074cdb1c025))
