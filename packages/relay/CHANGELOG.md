# Changelog

## [4.0.1](https://github.com/jmcombs/pi-extensions/compare/relay/v4.0.0...relay/v4.0.1) (2026-12-05)


### Bug Fixes

* **prompt-enhancer:** accept readonly picker render lines ([#423](https://github.com/jmcombs/pi-extensions/issues/423)) ([86e9aba](https://github.com/jmcombs/pi-extensions/commit/86e9abaec0800b320089c1e94cf85f5ced5ac872))

## [4.0.0](https://github.com/jmcombs/pi-extensions/compare/relay/v3.0.0...relay/v4.0.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* packages no longer accept @earendil-works/pi-coding-agent 1.4.

### Features

* **omlx:** document the package and register it for release ([#382](https://github.com/jmcombs/pi-extensions/issues/382)) ([eb7f0c4](https://github.com/jmcombs/pi-extensions/commit/eb7f0c4e81f467527a05ebe91571ba4d960bbd31))
* require Pi 1.5 ([2b249bd](https://github.com/jmcombs/pi-extensions/commit/2b249bd2888222022693d99be1ae7d0055689e40))

## [3.0.0](https://github.com/jmcombs/pi-extensions/compare/relay/v2.0.0...relay/v3.0.0) (2026-10-27)


### ⚠ BREAKING CHANGES

* **relay:** relay-claude and relay-cursor no longer accept opus, sonnet, haiku, composer-2-5, or other partial ids. Those calls fail.

### Bug Fixes

* **relay:** require exact Claude and Cursor model ids ([#352](https://github.com/jmcombs/pi-extensions/issues/352)) ([170cf50](https://github.com/jmcombs/pi-extensions/commit/170cf50b115dcd0ea012cc7d4f62c494d4f9cc1e))

## [2.0.0](https://github.com/jmcombs/pi-extensions/compare/relay/v1.6.2...relay/v2.0.0) (2026-10-25)


### ⚠ BREAKING CHANGES

* **relay:** Unversioned relay ids (opus, sonnet, haiku, cursor) and dotted ids such as opus-4.8 no longer run a model. Use hyphenated versioned ids such as opus-4-8 and opus-5-5. The unversioned ids stay listed as 0 context, 0 max-out, thinking=no and are rejected without spawning a CLI.

### Bug Fixes

* **relay:** pin versioned Claude and Cursor model ids ([1f9644a](https://github.com/jmcombs/pi-extensions/commit/1f9644a16b2df41f78ad8d5ea144241399ce0c8c)), closes [#340](https://github.com/jmcombs/pi-extensions/issues/340)

## [1.6.2](https://github.com/jmcombs/pi-extensions/compare/relay/v1.6.1...relay/v1.6.2) (2026-10-03)


### Bug Fixes

* **relay:** pre-approve Claude bash without prompting ([#319](https://github.com/jmcombs/pi-extensions/issues/319)) ([db8ab6a](https://github.com/jmcombs/pi-extensions/commit/db8ab6abab15de642ab301544b79ab389e096e51))

## [1.6.1](https://github.com/jmcombs/pi-extensions/compare/relay/v1.6.0...relay/v1.6.1) (2026-09-29)


### Bug Fixes

* **relay:** pin pi 0.87.1, including 1password, and read transcript prompts ([#282](https://github.com/jmcombs/pi-extensions/issues/282)) ([46b71db](https://github.com/jmcombs/pi-extensions/commit/46b71db34bb39e0471311a066b5457ad1863e108))

## [1.6.0](https://github.com/jmcombs/pi-extensions/compare/relay/v1.5.0...relay/v1.6.0) (2026-09-29)


### Features

* **relay:** add Sonnet 5.5 to Claude and Cursor providers ([#276](https://github.com/jmcombs/pi-extensions/issues/276)) ([a00c474](https://github.com/jmcombs/pi-extensions/commit/a00c474ea40a3bd732a996535b470b164a184e06))

## [1.5.0](https://github.com/jmcombs/pi-extensions/compare/relay/v1.4.0...relay/v1.5.0) (2026-09-23)


### Features

* **relay:** add Cursor Composer and Opus 5.5 Medium models ([#267](https://github.com/jmcombs/pi-extensions/issues/267)) ([1eba5c1](https://github.com/jmcombs/pi-extensions/commit/1eba5c1ab9616bf4077622f6df0771f5ef5dbb8f))

## [1.4.0](https://github.com/jmcombs/pi-extensions/compare/relay/v1.3.1...relay/v1.4.0) (2026-09-12)


### Features

* **relay:** stream Claude print mode and idle-reset the wall-cap ([#258](https://github.com/jmcombs/pi-extensions/issues/258)) ([f2af719](https://github.com/jmcombs/pi-extensions/commit/f2af7195f4b9169d771bb047a653aca43518a4e8))

## [1.3.1](https://github.com/jmcombs/pi-extensions/compare/relay/v1.3.0...relay/v1.3.1) (2026-09-12)


### Bug Fixes

* **relay:** seed Cursor config dir so headless tool calls do not hang ([#255](https://github.com/jmcombs/pi-extensions/issues/255)) ([7afa795](https://github.com/jmcombs/pi-extensions/commit/7afa79533fc90a228ce6b2a97f901603515f7bc2))

## [1.3.0](https://github.com/jmcombs/pi-extensions/compare/relay/v1.2.1...relay/v1.3.0) (2026-09-12)


### Features

* **relay:** map Pi thinking onto Cursor, Claude, and Grok drivers ([#252](https://github.com/jmcombs/pi-extensions/issues/252)) ([9034297](https://github.com/jmcombs/pi-extensions/commit/9034297ed4940737fa1c8c670e07b6cf0ece7773))

## [1.2.1](https://github.com/jmcombs/pi-extensions/compare/relay/v1.2.0...relay/v1.2.1) (2026-09-11)


### Bug Fixes

* **relay:** strip Pi provider/thinking from Cursor --model ([#249](https://github.com/jmcombs/pi-extensions/issues/249)) ([09efee1](https://github.com/jmcombs/pi-extensions/commit/09efee1cbfd202906d4b5e1a25e8d8705f62ffb3))

## [1.2.0](https://github.com/jmcombs/pi-extensions/compare/relay/v1.1.3...relay/v1.2.0) (2026-09-11)


### Features

* **relay:** add Cursor Agent CLI driver (relay-cursor) ([#245](https://github.com/jmcombs/pi-extensions/issues/245)) ([95f9b36](https://github.com/jmcombs/pi-extensions/commit/95f9b3627620e206a59dd14a18c47db9f4a6c896))

## [1.1.3](https://github.com/jmcombs/pi-extensions/compare/relay/v1.1.2...relay/v1.1.3) (2026-08-17)


### Bug Fixes

* **relay:** parse Claude Code 2.1.220 array output shape ([#211](https://github.com/jmcombs/pi-extensions/issues/211)) ([4118de8](https://github.com/jmcombs/pi-extensions/commit/4118de86a39f789d357f06a590560b5d00607c6d))

## [1.1.2](https://github.com/jmcombs/pi-extensions/compare/relay/v1.1.1...relay/v1.1.2) (2026-08-16)


### Bug Fixes

* **relay:** terminate OMP tasks through yield ([#197](https://github.com/jmcombs/pi-extensions/issues/197)) ([95646a5](https://github.com/jmcombs/pi-extensions/commit/95646a5b321145abf3f4309446c13eaf898ab56a))

## [1.1.1](https://github.com/jmcombs/pi-extensions/compare/relay/v1.1.0...relay/v1.1.1) (2026-07-19)


### Bug Fixes

* **relay:** normalize oh-my-pi string[] systemPrompt so relay roles dispatch ([6d275d3](https://github.com/jmcombs/pi-extensions/commit/6d275d36aa471b9461db51111a9c09d7cebfb1eb))

## [1.1.0](https://github.com/jmcombs/pi-extensions/compare/relay/v1.0.0...relay/v1.1.0) (2026-07-12)


### Features

* **relay:** add Grok Build CLI driver (relay-grok) ([#134](https://github.com/jmcombs/pi-extensions/issues/134)) ([b984d9e](https://github.com/jmcombs/pi-extensions/commit/b984d9e6e9406aef486689f341acc5287b390c88))

## 1.0.0 (2026-07-09)


### Features

* **relay:** async agent-dispatch primitive + logo ([#104](https://github.com/jmcombs/pi-extensions/issues/104)) ([80e0be5](https://github.com/jmcombs/pi-extensions/commit/80e0be5f9bdeb5ed9afe7de40ed6fa5b70d86f09))
* **relay:** live-session integration + Q1 (Phase 2) ([#105](https://github.com/jmcombs/pi-extensions/issues/105)) ([cf2add8](https://github.com/jmcombs/pi-extensions/commit/cf2add85f263649edda5aba3033931f2c8a03ef3))
* **relay:** Phase 3 — Relay Roles (provider seam) ([#107](https://github.com/jmcombs/pi-extensions/issues/107)) ([5e1536b](https://github.com/jmcombs/pi-extensions/commit/5e1536b4d09f6929517908b886aaafbec58ca712))
* **relay:** prepare @jmcombs/pi-relay for its first public release ([#128](https://github.com/jmcombs/pi-extensions/issues/128)) ([de7c87e](https://github.com/jmcombs/pi-extensions/commit/de7c87e67ebd2ad2c26af0f09ce2e45f10cb82d0))


### Bug Fixes

* **relay:** heartbeat so a long verify isn't misread as a 60s stall ([#111](https://github.com/jmcombs/pi-extensions/issues/111)) ([3e2631e](https://github.com/jmcombs/pi-extensions/commit/3e2631ebcb90f6c1604f51add24379def01b19fa))
