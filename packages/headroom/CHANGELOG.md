# Changelog

## [3.0.1](https://github.com/jmcombs/pi-extensions/compare/headroom/v3.0.0...headroom/v3.0.1) (2026-12-05)


### Bug Fixes

* **prompt-enhancer:** accept readonly picker render lines ([#423](https://github.com/jmcombs/pi-extensions/issues/423)) ([86e9aba](https://github.com/jmcombs/pi-extensions/commit/86e9abaec0800b320089c1e94cf85f5ced5ac872))

## [3.0.0](https://github.com/jmcombs/pi-extensions/compare/headroom/v2.0.1...headroom/v3.0.0) (2026-11-04)


### ⚠ BREAKING CHANGES

* packages no longer accept @earendil-works/pi-coding-agent 1.4.

### Features

* **omlx:** document the package and register it for release ([#382](https://github.com/jmcombs/pi-extensions/issues/382)) ([eb7f0c4](https://github.com/jmcombs/pi-extensions/commit/eb7f0c4e81f467527a05ebe91571ba4d960bbd31))
* require Pi 1.5 ([2b249bd](https://github.com/jmcombs/pi-extensions/commit/2b249bd2888222022693d99be1ae7d0055689e40))


### Bug Fixes

* **headroom:** narrow retrieve render args ([03366e3](https://github.com/jmcombs/pi-extensions/commit/03366e334f26245e86227defc6c75e4143e036e9))

## [2.0.1](https://github.com/jmcombs/pi-extensions/compare/headroom/v2.0.0...headroom/v2.0.1) (2026-09-29)


### Bug Fixes

* make tool details and parameter schemas JSON-safe ([#287](https://github.com/jmcombs/pi-extensions/issues/287)) ([2d8b72c](https://github.com/jmcombs/pi-extensions/commit/2d8b72c63da173239668ccd21982f2d50b46c072))

## [2.0.0](https://github.com/jmcombs/pi-extensions/compare/headroom/v1.0.1...headroom/v2.0.0) (2026-07-19)


### ⚠ BREAKING CHANGES

* **headroom:** pi 0.80.8 removed the AuthStorage API this extension used to store and read its API key. Credentials now resolve through the @jmcombs/pi-1password credential API, a hard dependency that installs automatically. Onboarding is availability-branched (1Password vault picker when `op` is configured, masked manual entry otherwise). Existing keys in ~/.pi/agent/auth.json keep resolving unchanged — no migration action is required.

### Documentation

* **headroom:** note AuthStorage removal and 1Password credential-API migration ([726aa2d](https://github.com/jmcombs/pi-extensions/commit/726aa2d5be114a557666a87cdbbb89a9503269e1))

## [1.0.1](https://github.com/jmcombs/pi-extensions/compare/headroom/v1.0.0...headroom/v1.0.1) (2026-07-14)


### Bug Fixes

* **headroom:** oh-my-pi AuthStorage compatibility, quieter health checks ([#136](https://github.com/jmcombs/pi-extensions/issues/136)) ([639cb97](https://github.com/jmcombs/pi-extensions/commit/639cb97a2d0b2370e56da2fc05b5f2666b5a01fd))

## 1.0.0 (2026-06-29)


### Features

* **headroom:** headroom_retrieve tool ([#93](https://github.com/jmcombs/pi-extensions/issues/93)) ([969b669](https://github.com/jmcombs/pi-extensions/commit/969b6694ffab5aaf24a996fec4152d2fad457e8b))
* **headroom:** powerline status widget, honest states, and README polish ([#99](https://github.com/jmcombs/pi-extensions/issues/99)) ([c044e17](https://github.com/jmcombs/pi-extensions/commit/c044e17e762a741a0c7191c2efd5e55629311319))
* **headroom:** proxy status display with live stats ([#95](https://github.com/jmcombs/pi-extensions/issues/95)) ([5840ae1](https://github.com/jmcombs/pi-extensions/commit/5840ae16e32b24af9d6edd1c15d166b0b9512a59))
* **headroom:** query-aware auto-retrieve for model-independent recall (Phase 6) ([#98](https://github.com/jmcombs/pi-extensions/issues/98)) ([68e39c7](https://github.com/jmcombs/pi-extensions/commit/68e39c79234fa0951b66735a4694fc18b71cfe74))
* **headroom:** scaffold + proxy client + status commands ([#86](https://github.com/jmcombs/pi-extensions/issues/86)) ([57d584b](https://github.com/jmcombs/pi-extensions/commit/57d584b3cf6a669d61206577cc01560a78869dc1))
* **headroom:** stats + simulate commands and README ([#96](https://github.com/jmcombs/pi-extensions/issues/96)) ([9c7c2c0](https://github.com/jmcombs/pi-extensions/commit/9c7c2c00a1607ddf372a9f055d8aef523e53c36f))
* **headroom:** whole-conversation compression via context ([#92](https://github.com/jmcombs/pi-extensions/issues/92)) ([9d98c76](https://github.com/jmcombs/pi-extensions/commit/9d98c760748e02f40aacd9360bc82bd54a50138c))


### Bug Fixes

* **headroom:** fall back to full retrieval when headroom_retrieve query matches nothing ([#97](https://github.com/jmcombs/pi-extensions/issues/97)) ([119999f](https://github.com/jmcombs/pi-extensions/commit/119999f37e173299e5bbec2ff621fa06c3e2c8d0))
