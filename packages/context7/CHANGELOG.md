# Changelog

## [3.0.1](https://github.com/jmcombs/pi-extensions/compare/context7/v3.0.0...context7/v3.0.1) (2026-12-05)


### Bug Fixes

* **prompt-enhancer:** accept readonly picker render lines ([#423](https://github.com/jmcombs/pi-extensions/issues/423)) ([86e9aba](https://github.com/jmcombs/pi-extensions/commit/86e9abaec0800b320089c1e94cf85f5ced5ac872))

## [3.0.0](https://github.com/jmcombs/pi-extensions/compare/context7/v2.1.0...context7/v3.0.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* packages no longer accept @earendil-works/pi-coding-agent 1.4.

### Features

* **omlx:** document the package and register it for release ([#382](https://github.com/jmcombs/pi-extensions/issues/382)) ([eb7f0c4](https://github.com/jmcombs/pi-extensions/commit/eb7f0c4e81f467527a05ebe91571ba4d960bbd31))
* require Pi 1.5 ([2b249bd](https://github.com/jmcombs/pi-extensions/commit/2b249bd2888222022693d99be1ae7d0055689e40))

## [2.1.0](https://github.com/jmcombs/pi-extensions/compare/context7/v2.0.1...context7/v2.1.0) (2026-10-03)


### Features

* add search-tool annotations and mirrored output schemas ([#317](https://github.com/jmcombs/pi-extensions/issues/317)) ([63474fa](https://github.com/jmcombs/pi-extensions/commit/63474fab84f9118ffc0074290af4924579195f15))

## [2.0.1](https://github.com/jmcombs/pi-extensions/compare/context7/v2.0.0...context7/v2.0.1) (2026-09-29)


### Bug Fixes

* make tool details and parameter schemas JSON-safe ([#287](https://github.com/jmcombs/pi-extensions/issues/287)) ([2d8b72c](https://github.com/jmcombs/pi-extensions/commit/2d8b72c63da173239668ccd21982f2d50b46c072))

## [2.0.0](https://github.com/jmcombs/pi-extensions/compare/context7/v1.0.0...context7/v2.0.0) (2026-07-19)


### ⚠ BREAKING CHANGES

* **context7:** pi 0.80.8 removed the AuthStorage API this extension used to store and read its API key. Credentials now resolve through the @jmcombs/pi-1password credential API, a hard dependency that installs automatically. Onboarding is availability-branched (1Password vault picker when `op` is configured, masked manual entry otherwise). Existing Context7 keys in ~/.pi/agent/auth.json keep resolving unchanged — no migration action is required.

### Documentation

* **context7:** note AuthStorage removal and 1Password credential-API migration ([df27901](https://github.com/jmcombs/pi-extensions/commit/df27901c61c7dcba7d4c55becef2498b5cd2c8e3))

## [1.0.0](https://github.com/jmcombs/pi-extensions/compare/context7/v0.2.0...context7/v1.0.0) (2026-05-25)


### Features

* **context7:** initial implementation of @jmcombs/pi-context7 ([#39](https://github.com/jmcombs/pi-extensions/issues/39)) ([e5c3988](https://github.com/jmcombs/pi-extensions/commit/e5c39882bf5bbf42aa0e7ff3b705790e53db0648))

## [0.2.0](https://github.com/jmcombs/pi-extensions/compare/context7/v0.1.1...context7/v0.2.0) (2026-05-25)


### Features

* **context7:** initial implementation of @jmcombs/pi-context7 ([#39](https://github.com/jmcombs/pi-extensions/issues/39)) ([e5c3988](https://github.com/jmcombs/pi-extensions/commit/e5c39882bf5bbf42aa0e7ff3b705790e53db0648))
