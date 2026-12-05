# Changelog

## [3.0.1](https://github.com/jmcombs/pi-extensions/compare/grok-search/v3.0.0...grok-search/v3.0.1) (2026-12-05)


### Bug Fixes

* **prompt-enhancer:** accept readonly picker render lines ([#423](https://github.com/jmcombs/pi-extensions/issues/423)) ([86e9aba](https://github.com/jmcombs/pi-extensions/commit/86e9abaec0800b320089c1e94cf85f5ced5ac872))

## [3.0.0](https://github.com/jmcombs/pi-extensions/compare/grok-search/v2.3.0...grok-search/v3.0.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* packages no longer accept @earendil-works/pi-coding-agent 1.4.

### Features

* **omlx:** document the package and register it for release ([#382](https://github.com/jmcombs/pi-extensions/issues/382)) ([eb7f0c4](https://github.com/jmcombs/pi-extensions/commit/eb7f0c4e81f467527a05ebe91571ba4d960bbd31))
* require Pi 1.5 ([2b249bd](https://github.com/jmcombs/pi-extensions/commit/2b249bd2888222022693d99be1ae7d0055689e40))

## [2.3.0](https://github.com/jmcombs/pi-extensions/compare/grok-search/v2.2.0...grok-search/v2.3.0) (2026-10-31)


### Features

* **agent-files:** write auth.json and settings.json in place ([#358](https://github.com/jmcombs/pi-extensions/issues/358)) ([b5d9577](https://github.com/jmcombs/pi-extensions/commit/b5d9577af71e9017bb25c62adae0a0a27babc7fd))

## [2.2.0](https://github.com/jmcombs/pi-extensions/compare/grok-search/v2.1.1...grok-search/v2.2.0) (2026-10-03)


### Features

* add search-tool annotations and mirrored output schemas ([#317](https://github.com/jmcombs/pi-extensions/issues/317)) ([63474fa](https://github.com/jmcombs/pi-extensions/commit/63474fab84f9118ffc0074290af4924579195f15))

## [2.1.1](https://github.com/jmcombs/pi-extensions/compare/grok-search/v2.1.0...grok-search/v2.1.1) (2026-09-29)


### Bug Fixes

* make tool details and parameter schemas JSON-safe ([#287](https://github.com/jmcombs/pi-extensions/issues/287)) ([2d8b72c](https://github.com/jmcombs/pi-extensions/commit/2d8b72c63da173239668ccd21982f2d50b46c072))

## [2.1.0](https://github.com/jmcombs/pi-extensions/compare/grok-search/v2.0.0...grok-search/v2.1.0) (2026-09-13)


### Features

* **grok-search:** use xAI OAuth when available ([#263](https://github.com/jmcombs/pi-extensions/issues/263)) ([14d5444](https://github.com/jmcombs/pi-extensions/commit/14d54440f89660b0830ce5f2a44b94e9796a739e))

## [2.0.0](https://github.com/jmcombs/pi-extensions/compare/grok-search/v1.1.1...grok-search/v2.0.0) (2026-07-19)


### ⚠ BREAKING CHANGES

* **grok-search:** pi 0.80.8 removed the AuthStorage API this extension used to store and read its API key. Credentials now resolve through the @jmcombs/pi-1password credential API, a hard dependency that installs automatically. Onboarding is availability-branched (1Password vault picker when `op` is configured, masked manual entry otherwise). Existing xai_search/xai/grok keys in ~/.pi/agent/auth.json keep resolving unchanged — no migration action is required.

### Documentation

* **grok-search:** note AuthStorage removal and 1Password credential-API migration ([bfdc99c](https://github.com/jmcombs/pi-extensions/commit/bfdc99c11b835bfe2195b6e500ace5dd40530c96))

## [1.1.1](https://github.com/jmcombs/pi-extensions/compare/grok-search/v1.1.0...grok-search/v1.1.1) (2026-05-25)


### Bug Fixes

* **grok-search:** improve tool description for better intent matching ([3b50c5d](https://github.com/jmcombs/pi-extensions/commit/3b50c5ddbe963ebcd3ffb0ed1cad14bb505aa578))

## [1.1.0](https://github.com/jmcombs/pi-extensions/compare/grok-search/v1.0.0...grok-search/v1.1.0) (2026-05-23)


### Features

* **grok-search:** center logo + shields and size image in README ([#30](https://github.com/jmcombs/pi-extensions/issues/30)) ([761185f](https://github.com/jmcombs/pi-extensions/commit/761185f4a39c3e5dd12b396a275906078fe709ac))

## 1.0.0 (2026-05-23)


### Features

* **grok-search:** initial release ([#26](https://github.com/jmcombs/pi-extensions/issues/26)) ([c813fc8](https://github.com/jmcombs/pi-extensions/commit/c813fc8262d5d6fbd4bdee0626b3a85d36183fe5))
* **grok-search:** initial release ([#27](https://github.com/jmcombs/pi-extensions/issues/27)) ([9d59142](https://github.com/jmcombs/pi-extensions/commit/9d59142dd2c569f816064a62f0f71d18150cffed))

## [0.0.1](https://github.com/jmcombs/pi-extensions/releases/tag/grok-search/v0.0.1) (2026-05-22)


### Features

* initial release ([28d79d8](https://github.com/jmcombs/pi-extensions/commit/28d79d876418151028148bffc84976f08382bf2f))
