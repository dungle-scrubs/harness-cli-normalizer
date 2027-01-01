# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.10.10](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.10.9...v0.10.10) (2027-01-01)


### Fixed

* **cursor:** accept seven more @cursor/sdk 1.7.0 catalog models ([#655](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/655)) ([d35f370](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d35f370779ed0bd1ee2beaab6493a73e7769fd39))
* re-verify antigravity against 1.6.5 ([#651](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/651)) ([1e34329](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1e34329aedf50a71eef00680c9299f1b8461183d))
* re-verify antigravity against 1.6.7 ([#654](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/654)) ([955025a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/955025aaa759acfb5183fee63ce7a3059a3169bc))
* re-verify cursor against @cursor/sdk 1.7.0 and accept grok-4.5 and grok-4.6 ([#649](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/649)) ([7bc6ce1](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/7bc6ce144df81d6fcd5d652ad0269a220373fe7f))

## [0.10.9](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.10.8...v0.10.9) (2026-12-27)


### Added

* **antigravity:** express --access read as a session deny list ([#647](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/647)) ([fe50d8e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/fe50d8e7eb14bdf048fcf9df73ac22b5b4916d21))
* **codex:** closed text-only sessions, and memory off on every session path ([#590](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/590)) ([e44b009](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e44b009a2cb7ea69cf2e26b81d759763d4abea43))
* **codex:** name the closed catalog's overrides in the closed preview ([#598](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/598)) ([c4e45d5](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c4e45d59f96dc4f5585c44c25ee4d736eaedefae))
* **pi:** closed text-only sessions with verified native flags ([#578](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/578)) ([63fdb30](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/63fdb3029a9e10f94fdc507f0057fb80f6f6138c))
* **scripts:** one nightly job brings every harness's version and models up to date ([#630](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/630)) ([d43736b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d43736b620b55ae9821328ad8e45eb3b5543d545))


### Fixed

* accept claude-opus-5-6 in Claude Code ([#627](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/627)) ([0445b60](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/0445b605672a6fda7d4084267007aa774359e4a9))
* **antigravity:** run a slug that names its effort without a conflicting --effort ([#646](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/646)) ([7ce4db9](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/7ce4db9dcc593b09f37228a7ff134d24e0b981d4))
* **codex:** closed-session refusals, ledger and overlap follow-ups ([#600](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/600)) ([456e9aa](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/456e9aa004cf517c53c4dc2e437a2693c51ee87b))
* **codex:** stream session replies as tokens from agent message deltas ([#595](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/595)) ([11897de](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/11897dea6d6d90d64cbb26ea3deb25cd4ed3d244))
* **codex:** TOML-encode the system prompt, scope --closed to the argv preview, accept --timeout in every session preview ([#599](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/599)) ([e9274fd](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e9274fdb82d64773cf3859b9f95fb22614370707))
* **cursor:** pin @cursor/sdk 1.7.0 and accept 20 SDK catalog ids verified live ([#642](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/642)) ([4a197b8](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/4a197b82a7e5662d4cb44d72e99187e3e3c5ba7e))
* **inspect:** name the refused option in session preview refusals ([#606](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/606)) ([6336dc7](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6336dc765ede628191ccd418c86c678a9bc68e8b))
* **inspect:** resolve native memory in cursor and antigravity session runtime inspection ([#605](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/605)) ([a876c7a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a876c7a20fedec91275aa03f200908ae77945e4a))
* re-verify antigravity against 1.6.4 ([#633](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/633)) ([8351209](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/8351209bacdf2ac3722ee51fe420087d9dec9357))
* re-verify claude against 2.1.358 and accept its new models ([#636](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/636)) ([1a26342](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1a26342b3ec2743c356f2a0ca7c0f17745bb9f28))
* re-verify codex against 0.180.0 ([#644](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/644)) ([c6d0474](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c6d047414059d5bf86853c574105230a3b396639))
* re-verify muse against 1.5.5 and accept its new models ([#639](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/639)) ([b00f44f](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b00f44fdc0a8f7f0ea83b89a0f125aa9bf94f9ec))
* re-verify pi against 1.11.0 ([#640](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/640)) ([cbda7fc](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/cbda7fcdc80de69e03ac368d4814d2f07522fc16))
* re-verify pi against 1.12.0 ([#645](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/645)) ([d075a48](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d075a48a938081d448570236212ac43ab119f385))
* **refusal:** word a bad value with no option without a dangling preposition, and share the SDK resume-id refusal ([#610](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/610)) ([cfe9e21](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/cfe9e21bd0edbe38e6045cbc74c1f96df704f994))
* release a channel's consumed items, correct a fixture note, decline token identity ([#597](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/597)) ([3a4fbb6](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/3a4fbb6c6f22764a377bee6cf0a4fb3dd4abe3fe))
* **scripts:** do not report a merged update as blocked when GitHub's quota is spent ([#641](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/641)) ([0d6d732](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/0d6d732922a3ebc168deee543abd4aa99c0c8ead))
* **scripts:** stop what a nightly agent leaves running ([#643](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/643)) ([ec49ef7](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ec49ef78d4046d6dd270d05c1e81cb8fb373fa4c))
* **session:** refuse an explicit memory value on cursor and antigravity launches ([#608](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/608)) ([223dca3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/223dca30afdc15835d5c0c93f91985551325aef0))


### Changed

* apply approved oracle laws to new test cases ([#613](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/613)) ([b657987](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b657987be535650b93220cfca30f2e0e63a8ca1b))
* check usage reports against the shared contract ([#628](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/628)) ([c38ac50](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c38ac500d6ef2db304b43395b12fe20a5bd11e62))
* **oracles:** the session argv preview refuses what the session launch refuses ([#603](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/603)) ([1ad83ea](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1ad83ea0156aa32b6ef4698b3ef8feda693a4b75))
* track project grants for new checkouts ([#612](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/612)) ([a2c5a21](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a2c5a21c50b73c2ad85e6ba1089cd57f875035b9))

## [0.10.8](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.10.7...v0.10.8) (2026-12-13)


### Fixed

* accept gpt-6.3-astra in Codex ([#574](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/574)) ([3725cab](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/3725cab2344e179f3cd8c326f51fc16ac8846bdd))


### Changed

* detect new Codex models and update the installed hcn nightly ([#572](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/572)) ([ff2b2c1](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ff2b2c1295ca14e0490ecc23d3a84c335f1d8c83))

## [0.10.7](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.10.6...v0.10.7) (2026-12-12)


### Fixed

* align session previews with launch and retain the latest limit failure ([#571](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/571)) ([d3878d8](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d3878d83d0a2f0d05e6952a597ec7bf44c07667b))


### Changed

* the nightly harness update is a script, listed for fleetq in .fleet.yml ([#569](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/569)) ([5f08d1d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/5f08d1de1735febd3b241e6585e0a11cb8e0e086))

## [0.10.6](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.10.5...v0.10.6) (2026-12-08)


### Added

* **session:** accept the run spawn configuration on claude (ADR 0016) ([#562](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/562)) ([578df8e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/578df8eefab0c6a50ba87c277f157f54a44d6a9b))

## [0.10.5](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.10.4...v0.10.5) (2026-12-07)


### Added

* **inspect:** emit refusals as failure events under --json ([#555](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/555)) ([e9e0e8d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e9e0e8d4483296f274d49bbde056ad1274090fb5))

## [0.10.4](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.10.3...v0.10.4) (2026-12-07)


### Fixed

* **claude:** accept claude-fable-5-2 and move the fable alias to it ([#554](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/554)) ([276248d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/276248dfeadecea272a86385bafd30238bb78b39))
* re-verify antigravity against 1.5.24 ([#552](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/552)) ([1afbbd6](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1afbbd650ba4f6a207364d5e43ec31ded2bf9d30))

## [0.10.3](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.10.2...v0.10.3) (2026-12-05)


### Added

* stream Cursor shell output and expose native settings scopes ([#546](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/546)) ([b129cf0](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b129cf099b1578d6302c5a2fa8acc7cee1e7bbe7))


### Fixed

* antigravity unknown resume id classifies native; nightly job reads agy changelog ([#541](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/541)) ([8c7811b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/8c7811b0da15cd751fdd6853221044943205d205))
* **ci:** approve the release pull request's own runs ([#536](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/536)) ([895bb86](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/895bb867ee50de9510f3969ce7b1892495c23f78))
* classify Claude spend limits and correct shell hook provenance ([#545](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/545)) ([b74996c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b74996c7558e51904967b9d99bb9d0432489d973))
* classify Codex API spend caps as usage limits ([#550](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/550)) ([e065c4f](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e065c4fdb2119aa169189624bbbc3fdf4cdf5197))
* honor pi agent directory in resume lookup ([#543](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/543)) ([a7761d4](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a7761d422bc6191edb5dc473c0ee8025312a441a))
* re-verify claude against 2.1.334 ([602c2f3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/602c2f3d9b81936e727f893e70dd72120b050383))
* re-verify claude against 2.1.334 ([#531](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/531)) ([602c2f3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/602c2f3d9b81936e727f893e70dd72120b050383))
* re-verify claude against 2.1.336 ([d70c8d3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d70c8d3d7645a01f97f448ccd3d12471d90f7454))
* re-verify claude against 2.1.336 ([#539](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/539)) ([d70c8d3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d70c8d3d7645a01f97f448ccd3d12471d90f7454))
* re-verify codex against 0.173.0 ([ea2b390](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ea2b390f9f56dc77534ad5b075a068cb8e2b1224))
* re-verify codex against 0.173.0 ([#533](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/533)) ([ea2b390](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ea2b390f9f56dc77534ad5b075a068cb8e2b1224))
* re-verify codex against 0.174.0 ([91a3a34](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/91a3a347fb874b4117c1876d2a750725d1843b7b))
* re-verify codex against 0.174.0 ([#544](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/544)) ([91a3a34](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/91a3a347fb874b4117c1876d2a750725d1843b7b))
* re-verify cursor against @cursor/sdk 1.5.4 ([#542](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/542)) ([2c12a13](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2c12a1386840fb4066d157aaca7d82a60d380f43))
* re-verify pi against 1.8.0 ([#540](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/540)) ([e43674e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e43674e34062bc8bd90ce3713109ebf0f821ff85))
* **scripts:** read .claude/rules and the gemini and opencode subfolders in the leak check ([#537](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/537)) ([2e5ca3e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2e5ca3e26ecdd3a3ca6c1093868737e174379d92))


### Changed

* attribute Claude's MCP-resource tools to the MCP server set ([#548](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/548)) ([37be8c6](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/37be8c639a3b41271e50ac0797a0dc6560ef4c91))
* **deps-dev:** bump @biomejs/biome from 2.6.8 to 2.6.9 ([#527](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/527)) ([6881bf5](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6881bf53938b78a6125579846b29d87657ed07d0))
* **deps-dev:** bump @types/node from 26.6.6 to 26.6.11 ([#526](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/526)) ([c23536b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c23536ba2d5fe4e9f1eade95aacea811dc74c0e4))
* **deps-dev:** bump lefthook from 2.2.2 to 2.2.4 ([#525](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/525)) ([5021aea](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/5021aea9f041648da5ce6efe05148560c02c0ddc))
* **deps-dev:** bump vitest from 5.1.1 to 5.1.2 ([#528](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/528)) ([0cfcfd7](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/0cfcfd77842f287db5718dfc4025dcaf77f61b17))
* **deps:** override zod to 4.6.7 for a memory exhaustion advisory ([#538](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/538)) ([99050bb](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/99050bb9dbdaf56f0c265ed22917df0f5e93ee11))
* list the rechecks that wait on Claude, Pi and Muse ([#551](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/551)) ([7e81be4](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/7e81be4b4ef9bca76ee6a0fa5c0bd61952e6b8cb))
* move public macOS snapshot builds to hosted runners ([#534](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/534)) ([98b6534](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/98b6534cd91b9dfb713aab58107945fa525d65b5))
* retain Codex settings restoration after 0.174.0 probes ([#547](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/547)) ([c1bebc6](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c1bebc663348ac11b6c1c0ad71616754ffc9c5b6))
* run the runner-policy guard on release pull requests ([#535](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/535)) ([3c3b675](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/3c3b675e5c2e232bb42f68efcb2e62b1dc10150d))
* state that a user-level Cursor rule file does not load ([#549](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/549)) ([cd557fc](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/cd557fcb6984dc32a988e4925bb1085d55b58d22))

## [0.10.2](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.10.1...v0.10.2) (2026-12-03)


### Added

* report a shell tool's exit code where the harness states it ([#529](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/529)) ([9eb75be](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9eb75bec5aa6e6f1d99a9462fc9be039ab877968))
* **scripts:** check a change for this machine's agent configuration ([#505](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/505)) ([300d727](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/300d727e5145b5418c33d6d24948c5c2fee6e604))
* **scripts:** let graybox merge routine re-verifications through a pull request ([#506](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/506)) ([76b747b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/76b747b95a4c044926023e814d15f8a4aa494318))
* **scripts:** save each re-verification request instead of handing it to graybox ([#512](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/512)) ([4f44b31](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/4f44b31e1adb5a0f4f915bc1265b0c31e2c6655b))
* **scripts:** upgrade opencode from npm ([#508](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/508)) ([a323a69](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a323a692dc193850a8f0ec702efabecdc6e8e57b))


### Fixed

* **cli:** size hcn check columns to their longest cell ([#501](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/501)) ([ef5b57d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ef5b57d667aa6e19435a207f40dca72bf24018f3))
* re-verify antigravity against 1.5.21 ([#513](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/513)) ([c8352f0](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c8352f06f200a6fe949d0c275179a8e383dc36e1))
* re-verify claude against 2.1.333 ([b6eb71b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b6eb71bf418c2bc292f8b5df2acb3c17e6aaed4d))
* re-verify claude against 2.1.333 ([#518](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/518)) ([b6eb71b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b6eb71bf418c2bc292f8b5df2acb3c17e6aaed4d))
* re-verify codex against 0.172.0 ([#515](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/515)) ([38d2905](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/38d290536be83c9a70008d262b42075e50269023))
* re-verify cursor against @cursor/sdk 1.5.3 ([#514](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/514)) ([a64416e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a64416ef48c39940af7e0c4071bf77a7e7417393))
* re-verify muse against 1.4.25 ([#516](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/516)) ([ab0dac3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ab0dac3d9b811ee5b5ccce96c4e3f1e06a6e62e2))
* re-verify pi against 1.7.0 ([#517](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/517)) ([ad34da9](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ad34da9d2b01d70e2278d6433108b1a01fb8930f))
* **scripts:** fail the nightly update on every skipped harness upgrade ([#503](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/503)) ([b478f2a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b478f2a3d365944421b0ca711987fff173995380))
* **scripts:** find a quotation split across streamed records ([#510](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/510)) ([e04dd4f](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e04dd4f896f3be3f015d05e5d47bf5a3d9eba489))
* **scripts:** keep one open graybox request per harness ([#504](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/504)) ([49a5917](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/49a59171bdbb868bad05a89cb988b11760e28169))
* **scripts:** let a re-verification keep original captures without asking ([#511](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/511)) ([d8d86ed](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d8d86edee5837f0d54a564876c7d769558b2c257))


### Changed

* **fixtures:** redact operator configuration quotes in the pi 1.6.0 thinking ([#507](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/507)) ([4fa43f6](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/4fa43f62422df7e6541d8437def58f861aca4ea2))
* record the declined post-turn Muse view re-read ([#498](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/498)) ([0aefcd4](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/0aefcd418044714fbdd679a4a97425f38d589fa9))
* **scripts:** hand harnesses past their anchor to graybox nightly ([#500](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/500)) ([c1cd926](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c1cd926d7cc1c02c2ddf3da90ee397d7111e57b1))

## [0.10.1](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.10.0...v0.10.1) (2026-11-21)


### Fixed

* **muse:** re-verify against 1.4.24 and report no live compaction signal ([#497](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/497)) ([3ee9e2c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/3ee9e2c67e41c277febe4adccaf7a34ce6a6dffb))
* re-verify claude against 2.1.330 ([#493](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/493)) ([b7c4633](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b7c4633a45c9e8fab6d93ce0f0b5d5411fd0abc2))

## [0.10.0](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.20...v0.10.0) (2026-11-21)


### ⚠ BREAKING CHANGES

* remove the popeye harness ([#488](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/488))
* a bare Cursor run or session uses the SDK's native defaults, which are writable and unconfined; pass --access read on hcn run to restrict it. hcn session cursor refuses --access, --tools, --no-tools, --native-approvals and --setting-sources with exit 2. Session ids minted by the agent CLI no longer resume.

### Added

* export the NDJSON protocol types at ./protocol ([#482](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/482)) ([252a74b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/252a74b416d155797e22cb9c3f56e169258c1217)), closes [#441](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/441)
* remove the popeye harness ([#488](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/488)) ([1add459](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1add459db565f81e1caf2d2baadd9a5a58384a7d))
* run Cursor through the native SDK ([#481](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/481)) ([285471b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/285471b1182d7073e6a15936d40df1bd95989c59)), closes [#440](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/440)


### Fixed

* hold the crash done to both protocol unions ([#483](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/483)) ([ac443ad](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ac443ad3b494e6d3bb6f1ee463db0662d9d300f8))
* re-verify the harness descriptors against their latest versions ([#489](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/489)) ([aef5926](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/aef5926821eb31cabe0b0235cd5d9b8f806dba9a))
* relay Pi extension select and input dialogs to session callers ([#471](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/471)) ([f868ac4](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/f868ac4572dd836854746813f48530b3b4932e4c))
* settle pending stdout overflows at every turn ending ([#476](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/476)) ([30b45d9](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/30b45d903d2b88e881ecf96fb4e630b662a89b59))


### Changed

* **deps-dev:** bump @biomejs/biome from 2.6.4 to 2.6.6 ([#478](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/478)) ([b5d35ca](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b5d35ca358cdbdf97df3f87265a6907642d709b4))
* **deps-dev:** bump vitest from 5.0.5 to 5.1.0 ([#480](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/480)) ([836de48](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/836de482822cf7bef69762ac60911d0e7910f4f5))
* **deps:** bump biome, koffi and vitest ([#487](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/487)) ([a1e04bc](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a1e04bca0810b7aeaf41f1bbbee3ef3912a92fdc))
* **deps:** bump koffi from 3.3.6 to 3.3.7 ([#479](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/479)) ([0c358fc](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/0c358fce790c9b8fc2d6dbbea301283bd37f76c5))
* retry a fixture placement scan whose compiler stalls ([#477](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/477)) ([685984b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/685984b4d118cb3137d5705c1ac9d97de6eb92d9))

## [0.9.20](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.19...v0.9.20) (2026-11-10)


### Added

* add OpenCode CLI harness ([#472](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/472)) ([5eb28af](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/5eb28affac67f5b86e4231da38d5209f8187ad5f))

## [0.9.19](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.18...v0.9.19) (2026-11-09)


### Added

* Claude background jobs, subagent steps and stop-background ([#468](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/468)) ([2f188ff](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2f188ff92f62fe3c9efd7392fb7a198f582a7ca8))


### Fixed

* keep the models list out of usage field maps ([#465](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/465)) ([7e9451d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/7e9451de4e91efa332f4d314f974c5d91841f95d))
* stop failing a recovered turn on an over-long output line ([#467](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/467)) ([e406b1e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e406b1e03433dc90d6bbc321e7bfafc68a72c400))


### Changed

* **deps-dev:** bump @biomejs/biome from 2.6.3 to 2.6.4 ([#453](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/453)) ([5167231](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/5167231e633a35ee3677255cd9ead584c47837f0))
* **deps-dev:** bump @types/node from 26.6.5 to 26.6.6 ([#451](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/451)) ([9977df7](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9977df77ca0beab4894b98d7bbb8143cedaffed1))
* **deps:** bump koffi from 3.3.4 to 3.3.6 ([#452](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/452)) ([f972142](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/f97214247cc3767b3bdff977f4ebc9bf7d288080))
* point biome.json at the 2.6.4 schema ([#464](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/464)) ([6206d3b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6206d3bace8c9a3c51c34d7eba91cbb5eb890f7c))

## [0.9.18](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.17...v0.9.18) (2026-11-07)


### Added

* session host controls for approvals, mid-session settings and setting sources ([#458](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/458)) ([a81794e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a81794e38160635ba46036fc120e46c64130a9ee))

## [0.9.17](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.16...v0.9.17) (2026-11-04)


### Fixed

* gate pi session sends on the previous send's receipt ([#448](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/448)) ([1ee1936](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1ee1936427f823f648b981c36f551cbbcd75e9eb))

## [0.9.16](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.15...v0.9.16) (2026-11-04)


### Fixed

* preserve Claude login context and refuse ignored session env ([aa07e2e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/aa07e2eacd7a7f89c7ad817c309946c6e7b4cb94))

## [0.9.15](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.14...v0.9.15) (2026-11-03)


### Added

* apply permission controls to Claude and Pi sessions ([#444](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/444)) ([6d206d7](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6d206d784a85383f30d90e02a671d7965f7e9b0d))

## [0.9.14](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.13...v0.9.14) (2026-11-01)


### Fixed

* end a Cursor assistant message at a background-task notification ([#438](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/438)) ([cc101bc](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/cc101bc711578def58848a911f6f69a2f0f744d0))

## [0.9.13](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.12...v0.9.13) (2026-11-01)


### Fixed

* resolve configured tool names on resumed turns ([#436](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/436)) ([e1a7f89](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e1a7f8982ba2088c7cf3fc9ce7d44750360049f3))

## [0.9.12](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.11...v0.9.12) (2026-10-31)


### Added

* support session-preserving Claude interruption ([#434](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/434)) ([8448d9c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/8448d9c9007b55b325b81fbcd6ce3f4dcb0f09af))


### Changed

* **deps:** update toolchain and native dependency ([#433](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/433)) ([a47daea](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a47daea53d43e52892ee4b25fe49b902f9639dad))
* refresh harness evidence and enforce capture integrity ([#432](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/432)) ([e5332e0](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e5332e005d8dc874a45e1d17f122abfbb47354db))
* retain Cursor overflow stage diagnostics ([#430](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/430)) ([28a3fe3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/28a3fe39fd1b822743b000f863563c812362b166))

## [0.9.11](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.10...v0.9.11) (2026-10-30)


### Added

* expose native session controls and fix credential reporting ([#427](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/427)) ([ab7d61c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ab7d61cd61e85c909ac3ec67ee287eefb1b19f65))

## [0.9.10](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.9...v0.9.10) (2026-10-20)


### Added

* expose native tool results, usage, and Cursor access ([e8c19bf](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e8c19bfda2d15bb94b0c6e4c8aa0458bbb698c77))
* ship the hcn agent skill in the package ([#371](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/371)) ([84d0345](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/84d034511a68c307784960c49fac517ed98a572c))


### Fixed

* classify transient pi provider faults as transport ([cd815c6](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/cd815c67b830864c2f11bd1f5c799a2dc811ccfe))
* close CLI permission and package-check gaps ([#412](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/412)) ([ee906c9](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ee906c95061e188de8040ea948239999f33608d0))
* make shared hooks explicit and primary-owned ([#415](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/415)) ([4b4ae5d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/4b4ae5d51e3a6ed508053c2a07d917888fc31d24))
* normalize Claude write access and denial observations ([2a42a2d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2a42a2d854ce71e6b9e8c14931ee62319e03ef68)), closes [#378](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/378) [#379](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/379)
* preserve delivered output after a harness process crash ([#383](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/383)) ([d5e3497](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d5e34979222bb30b781202eeb6e1fbc11c122460))
* refresh Claude Codex and pi compatibility evidence ([#417](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/417)) ([909f72c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/909f72c1335252ea13e187b3c9133049c9b5bc77))
* refuse session access flags and protect denial counts ([893cc9d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/893cc9d1caa92ed22644df689fd15b9a2a91808d))
* suppress false unknown-session errors on verified resumes ([a295af5](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a295af5830bd5d93de748defa3a264f91c3ee5d3))


### Changed

* align supported harness rosters with Popeye ([8740ade](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/8740adef1eaa97f21376740d558eaf1111d42718))
* **ci:** build darwin snapshot on the self-hosted mini runner ([#410](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/410)) ([769c1cd](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/769c1cdbfe92b5419d6430803d67996442399b13))
* clear transcript skill lint diagnostics ([b7777d2](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b7777d2c40f9e6d22671f5251b3da908c7a7e1b1))
* enforce primary-checkout ownership of task artifacts ([#414](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/414)) ([6d7f5c3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6d7f5c36a37cff029a958398676899348cdfc9c3))
* enforce the explicit build prerequisite at runner startup ([#413](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/413)) ([20ff319](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/20ff319d1d842b50dd6063cd5e746664a7371807))
* honor TMPDIR in the skill self-test ([#405](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/405)) ([c99be17](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c99be171b2027c110ea1dd286b44e9a3c1b98315))
* isolate npm cache for package checks ([#408](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/408)) ([cd75476](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/cd75476394e44ba2f422fd695f43860ba5bcb3a8))
* isolate Pi resume fixture from inherited store paths ([#400](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/400)) ([97c0ef3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/97c0ef3fcec0d915cc20ba5f2acd0d6aa72aefcf))
* rewrite the README around one interface for many coding agents ([#369](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/369)) ([a2eec54](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a2eec54518996078e217b3cf7ee2215f0870d622))

## [0.9.9](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.8...v0.9.9) (2026-10-13)


### Fixed

* **question:** keep a leading slash command ahead of the question preamble ([#367](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/367)) ([a703bf2](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a703bf2a2202364e0b5f9e410eedc392bf4177cc))

## [0.9.8](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.7...v0.9.8) (2026-10-12)


### Fixed

* classify OpenAI's server-overloaded error as transport ([#365](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/365)) ([8190773](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/819077353fe8d2b470ce59a0a3ae4efde863543c))

## [0.9.7](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.6...v0.9.7) (2026-10-11)


### Added

* support Haiku 5.5, Claude context windows, and current dependencies ([02e4b5a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/02e4b5a46b18d1e58f2ed75742929e8b55adbb26))


### Fixed

* **harnesses:** refresh admitted tooling and verified native evidence ([#359](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/359)) ([3784f29](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/3784f2942e2c424bf2f73919b2123e52a9c1452d))


### Changed

* break native approval stdout at the OS boundary ([#362](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/362)) ([fec8ade](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/fec8ade3dabdf7656b04bff8c9293f710117c80e))
* **main:** release 0.9.7 ([#360](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/360)) ([42e37f4](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/42e37f4f3f75dc9d22522335c884e6dcb43c687c))

## [0.9.6](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.5...v0.9.6) (2026-10-05)


### Fixed

* classify model-not-supported, stream drops and overloaded errors ([#353](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/353)) ([a82be21](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a82be21d3285e09597e916161c9c3eb857142f03)), closes [#343](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/343) [#346](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/346) [#350](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/350)
* end refused prompts and session opens, and classify no-turn crashes ([#351](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/351)) ([6bde560](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6bde5608ff143b29d63bead057d2c3b665e0e7fe)), closes [#344](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/344) [#345](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/345) [#347](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/347)

## [0.9.5](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.4...v0.9.5) (2026-10-05)


### Fixed

* classify session crashes and provider WebSocket closes ([#348](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/348)) ([be926f0](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/be926f083c267a3e451ecc0c4c960bf1d74175f2)), closes [#341](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/341) [#342](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/342)

## [0.9.4](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.3...v0.9.4) (2026-10-04)


### Fixed

* qualify latest harnesses and repair Pi 1.0 compatibility ([#339](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/339)) ([3b2c7a6](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/3b2c7a6f4dc8de946d2e693eedc4e4848c08a1df))


### Changed

* **deps-dev:** bump @types/node from 26.5.1 to 26.6.3 ([#335](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/335)) ([ddcf03b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ddcf03b6b4b8dc26c6bfe27f9bfebf7dc7348912))
* **deps-dev:** bump vitest from 5.0.0 to 5.0.2 ([#334](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/334)) ([ba26a5e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ba26a5e32034fe962e6f3a852716af62d6f855f6))
* **deps:** bump koffi from 3.2.1 to 3.3.2 ([#336](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/336)) ([3a91ba2](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/3a91ba2a356172c3a34026d12e9dc4d2e3ddfa9c))

## [0.9.3](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.2...v0.9.3) (2026-09-30)


### Added

* accept claude-sonnet-5-5 and move the sonnet alias to it ([f641d74](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/f641d74cb0051b108d2bb5c264de14b44d95c53b))
* add --skills to hcn session ([d78c397](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d78c397a948f19ef13d592f805ec5a7242ec7206))
* add gpt-6.1-sol to the codex model roster ([58f9f32](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/58f9f32c4f774e14b424ce7325899e564808892e))
* back hcn session codex with the app-server JSON-RPC protocol ([ef91f00](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ef91f00323b54a4c6227c106e19d6c3c3e1d9415))


### Fixed

* re-verify five harness descriptors against their latest versions ([a698306](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a698306ae525dcfd782d62d1a1d106b6adc625c5))


### Changed

* name pi's WebSocket transport as the resetsAt gap and SSE as the workaround ([#328](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/328)) ([62c6351](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/62c6351e425982355fe26b11358b0f453ec68880))

## [0.9.2](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.1...v0.9.2) (2026-09-30)


### Fixed

* carry resetsAt on limit walls whose text states the reset time ([#326](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/326)) ([ca5c7c8](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ca5c7c888720cb4b1f967109172293d2845cad46))

## [0.9.1](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.9.0...v0.9.1) (2026-09-29)


### Fixed

* classify provider 429 bodies in pi terminal errors as limit walls ([f6a8a9a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/f6a8a9a51d8de250f2f39f345cae7e109302392a)), closes [#322](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/322)
* re-verify the claude descriptor against 2.1.284 ([edcf1da](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/edcf1daefd113c326f208cff4ca107ffae845494))
* stop silently dropping harness output lines over 64 KiB ([#324](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/324)) ([3786822](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/37868223c9ba2535ffef794ed6d1db4a001c3202))

## [0.9.0](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.8.0...v0.9.0) (2026-09-28)


### ⚠ BREAKING CHANGES

* REFLECT_INTAKE_CAPTURE, released in 0.8.0, is removed. hcn no longer runs reflect-intake capture.

### revert

* remove the reflect capture publisher from the runner ([#319](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/319)) ([7d3b02e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/7d3b02ebe2e0173772355a729e28e76a26112cff))


### Added

* the run lifecycle observer (HCN_OBSERVER, ADR 0011) ([#320](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/320)) ([5c33ae2](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/5c33ae2c1592613018f311e25b03cf67487cd3ba))


### Changed

* restore the redacted fixtures after the history purge ([e55cc8f](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e55cc8f3fc0583460c72498dc6f816b7686a512e))

## [0.8.0](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.7.9...v0.8.0) (2026-09-28)


### ⚠ BREAKING CHANGES

* rename HarnessListing.rows to matched ([#316](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/316))

### Added

* **reflect:** publish invocation lifecycle to the reflection outbox ([#314](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/314)) ([f6eb93d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/f6eb93df38f6e047b446fb77b05981d14545449b))
* rename HarnessListing.rows to matched ([#316](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/316)) ([51300ae](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/51300ae2228b9e833039d3fa7c789c111558c0c3))

## [0.7.9](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.7.8...v0.7.9) (2026-09-28)


### Added

* extension-registered options - runtime probe gate for pi --agent ([#311](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/311)) ([9cf1fe1](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9cf1fe1df815f8e7c0fca1e3b4db264b01739c05))
* **inspect:** extension-registered options on static and runtime surfaces ([#312](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/312)) ([65ce594](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/65ce5942e9366a0940c054dd5698ff4d1ab1d64e))
* **transcript:** read a Codex spawned agent thread's inlined parent prefix ([#310](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/310)) ([53cd878](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/53cd878f18669bda5dd677be99e10091867498b9))


### Fixed

* **skills:** codex narrows by name and path, and restates the picks enabled ([#305](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/305)) ([f5e5535](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/f5e553590873e1504ad6bb1c3f0d1bc2c62fa7cc))


### Changed

* ADR 0010, rosters, and ROADMAP for extension-registered options ([#313](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/313)) ([844f516](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/844f51692d4781b88b905a26004f06d6059660ad))

## [0.7.8](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.7.7...v0.7.8) (2026-09-28)


### Fixed

* **help:** name popeye in the --agent rosters ([#298](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/298)) ([eafe876](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/eafe8767237d1d01dc2e8473d27c1e59d454b1df))

## [0.7.7](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.7.6...v0.7.7) (2026-09-27)


### Added

* normalized named-agent selection (--agent) on run and session ([#294](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/294)) ([4153777](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/4153777a652b122f8c191dc26b3173505133e635))
* **popeye:** --agent selection, descriptor re-verified against 0.1.4 ([#297](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/297)) ([88c304c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/88c304c9bf6b48c94d864cbdf6f04393f801ef12))


### Fixed

* **help:** add popeye to the harness rosters it supports ([#296](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/296)) ([4259c69](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/4259c69cfe1c3647a59b58e9004424a8df4cd1ec))

## [0.7.6](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.7.5...v0.7.6) (2026-09-27)


### Fixed

* **failure:** carry the native exit code on a silent nonzero exit ([#285](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/285)) ([180c3bb](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/180c3bb74de37704b546a9f1bcc3a6bf83d25a98))

## [0.7.5](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.7.4...v0.7.5) (2026-09-27)


### Added

* **pi:** native settings source and --extension for bound continuation ([#283](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/283)) ([8ef46e9](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/8ef46e9db5ec3c39c278db4dcd5229e00b45c4a8))

## [0.7.4](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.7.3...v0.7.4) (2026-09-27)


### Fixed

* **pi:** resolve the session store the way pi does ([#282](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/282)) ([c45c743](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c45c743367af1b19c29e049a659c1ab40c5f3bbd))
* re-verify popeye descriptor against 0.1.3 ([#280](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/280)) ([2b24a29](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2b24a29e3c9cae41490de31cb2dfe3b85ae8308f))

## [0.7.3](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.7.2...v0.7.3) (2026-09-25)


### Fixed

* **codex:** accept GPT-6 Sol and Luna models ([#278](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/278)) ([9ca454b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9ca454b76ba6c81c1e5d2ee02f04ef3c494f5be5))

## [0.7.2](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.7.1...v0.7.2) (2026-09-24)


### Fixed

* **execution:** replace a muse approval helper that fails its start phase ([#276](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/276)) ([dba2405](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/dba2405dac75fc3f366fdc54a74a93b86ac782c8))

## [0.7.1](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.7.0...v0.7.1) (2026-09-24)


### Fixed

* re-verify five descriptors against their current releases ([#274](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/274)) ([5623a10](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/5623a1027a218dede13bf3b3dd69f6a21b8dbdb2))

## [0.7.0](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.25...v0.7.0) (2026-09-24)


### ⚠ BREAKING CHANGES

* **events:** retire the reserved context event ([#252](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/252))

### Added

* **cli:** crash tier, structured dispatch failures, durable command ledger ([#273](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/273)) ([67f57d7](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/67f57d73df8b64794144799497d4e11bd965839e))
* **events:** report antigravity compaction as a compaction event ([#260](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/260)) ([ee82f15](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ee82f153b40638a60944333cbd15845b193d705d))
* **events:** report claude compaction as a lossless compaction event ([#250](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/250)) ([fd33455](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/fd334559cea00d3cd5f0eaee0f406ecc57448e97))
* **events:** report muse compaction from the MSP view ([#261](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/261)) ([62d746f](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/62d746fe97b598723e78c9c6d388f9b0af3c2373))
* **events:** report pi compaction as compaction events ([#259](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/259)) ([9e11697](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9e11697dd25d8cb2119fafd6a4ee3f08a667868a))
* **knowledge:** popeye descriptor entry (RFC-02 P5) ([#271](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/271)) ([c152db9](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c152db99b6584c6befd5b08c6a3dd9afb365709c))
* **knowledge:** report compaction support on the descriptor and identity ([#262](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/262)) ([c322cd3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c322cd35ae11ca36ac146a208246b8ec43664c57))


### Fixed

* **docs:** pi send dispositions wait on native response; native-rejected reason ([#272](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/272)) ([4915362](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/491536288d3b4b0a78744822a791153859d374d2))
* re-verify four descriptors against the compaction probes ([#256](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/256)) ([f3317e4](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/f3317e43ee49590c70a22c85150cc9f8f7aa179c))
* redact operator agent configuration from committed fixtures ([#248](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/248)) ([e4a0762](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e4a0762c633075a830afb145a9d94c01bf6a66db))
* **scripts:** derive the harness column width in check:versions ([#258](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/258)) ([0bc5b9a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/0bc5b9a992ddcce1ff951521f9c0c44246d8a29c))


### Changed

* **approvals:** stop the watchdog racing a loaded CI runner ([#254](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/254)) ([8675335](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/8675335ac2ab661daea338bdff90782b27f6504b))
* close out the compaction map on the roadmap ([#263](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/263)) ([45cfec4](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/45cfec451762b297d6b15d56f3609a8c5399d0de))
* design the compaction-status event and record it as ADR 0009 ([#237](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/237)) ([c2d61c4](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c2d61c49a5f008029880dfe9bc8ce9828ecc6dfe))
* **events:** retire the reserved context event ([#252](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/252)) ([8abcd3b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/8abcd3b97b118b6f01c516709ba94fe2dbb5b6ff))
* land the six compaction research findings under docs/research ([#247](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/247)) ([5982258](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/5982258a21a40fc73733c7c24c6970f8f53d04d4))
* raise the per-test timeout in both lanes ([#257](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/257)) ([29b6ff6](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/29b6ff61b7fa8b4a00ce74f8b8324fc522670cae))
* record [#242](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/242) shipped on the roadmap ([#255](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/255)) ([9407c55](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9407c5579123696837cc7c736c79c0b74e6bf886))
* record the shipped compaction tickets on the roadmap ([#251](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/251)) ([797b1d2](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/797b1d24a94a0529986388fb3fa1bca76179318b))

## [0.6.25](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.24...v0.6.25) (2026-09-20)


### Fixed

* re-verify the claude, codex and pi descriptors against their current releases ([#226](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/226)) ([b3d714e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b3d714eb25c7f4651a7cef8613116af036a396e8))


### Changed

* freeze the supervising list (ADR 0008) and extend the store-resolution rule to probes ([#224](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/224)) ([5c79728](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/5c79728871b206e5d5adde5375d5aee251a78803))

## [0.6.24](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.23...v0.6.24) (2026-09-20)


### Added

* **transcript:** add startedAt, sizeBytes, blocked and --since-time to transcript ls ([cef2a2b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/cef2a2b7d5953ada3d3212c5a132f0867591101a))

## [0.6.23](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.22...v0.6.23) (2026-09-20)


### Fixed

* **transcript:** read Codex rollouts from any writer build ([#207](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/207)) ([528dd5f](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/528dd5f924c65eef98563cd62f8d7cc9acee5194))

## [0.6.22](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.21...v0.6.22) (2026-09-20)


### Added

* add native Antigravity harness and transcript access ([9b5333a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9b5333ab17153eb3be14828a48094f1599c6b953))

## [0.6.21](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.20...v0.6.21) (2026-09-19)


### Fixed

* **failure:** classify a limit wall carried in a terminal error message ([#200](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/200)) ([ba6e724](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ba6e7240f4b5caa44b5047274e88e0f223b18175))
* **interactive:** record the launch owner only after the child has exec'd ([#199](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/199)) ([70331a5](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/70331a51b4cdf3799285657b480ee7e99244fd62))

## [0.6.20](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.19...v0.6.20) (2026-09-19)


### Fixed

* **package:** read the npm 12 pack output in the package check, and run that check under npm@latest in CI ([#196](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/196)) ([c52b8e0](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c52b8e046d7b18fc490c8f29968fa2c878f1dbf4))

## [0.6.19](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.18...v0.6.19) (2026-09-19)


### Fixed

* **package:** publish the bin path npm accepts, and fail the release if npm would rewrite the manifest ([#194](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/194)) ([6c94ac3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6c94ac37896bc97db4d23e8853a2da73c4ecdb9e))

## [0.6.18](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.17...v0.6.18) (2026-09-19)


### Fixed

* **muse:** end a sandbox-escalation approval at once and name --sandbox-network before --autonomy ([#190](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/190)) ([6278f5e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6278f5e4ec7bb8b48132bb63a8c6b2b6d38abde8))

## [0.6.17](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.16...v0.6.17) (2026-09-17)


### Fixed

* re-verify all five harness descriptors against their current releases ([#187](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/187)) ([e48a08e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e48a08e646882a4fc50e4894b7c103265de4c876))

## [0.6.16](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.15...v0.6.16) (2026-09-17)


### Fixed

* **claude:** classify a result marked is_error by its text, so an auth wall reports auth ([2bdff61](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2bdff61ef3fdaafcc05acc81c50ffbaeac6f9fef))
* **muse:** end a headless turn blocked on a native approval instead of hanging ([#179](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/179)) ([2bdff61](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2bdff61ef3fdaafcc05acc81c50ffbaeac6f9fef))
* **passthrough:** stop forwarding hcn's bare -- into harness argv, so native flags reach every harness ([2bdff61](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2bdff61ef3fdaafcc05acc81c50ffbaeac6f9fef))
* **session:** refuse a passthrough tail on hcn session instead of dropping it ([2bdff61](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2bdff61ef3fdaafcc05acc81c50ffbaeac6f9fef))


### Changed

* add RFC-04 draft, opt-in crash reporting at the CLI boundary ([#183](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/183)) ([4825652](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/4825652b035bd3915d8c44872447a672e7e8845b))
* **deps-dev:** bump @biomejs/biome from 2.5.12 to 2.5.13 ([#178](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/178)) ([23f543c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/23f543ce4a56e6f545a77909b5defcacde3815e3))
* **deps-dev:** bump @types/node from 26.4.1 to 26.5.1 ([#177](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/177)) ([2be4d26](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2be4d26166fd9c7d442958f1e5d3bcf159b78998))
* file the claude startup and transcript research evidence ([#185](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/185)) ([9227ba5](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9227ba51118f5596af182c27ef0000daf9418743))

## [0.6.15](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.14...v0.6.15) (2026-09-17)


### Added

* add --resume-last across harnesses (RFC-06) ([#181](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/181)) ([ef42791](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ef427918b30152e49cbedf728b9e7015103a4173))

## [0.6.14](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.13...v0.6.14) (2026-09-17)


### Added

* add the Cursor CLI harness (RFC-05) ([#180](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/180)) ([103fffc](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/103fffc552cea022bb2648f700bd819ee6f08d88))


### Fixed

* **tests:** move installed-models fixture out of the turn-replay inventory ([#174](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/174)) ([47c741a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/47c741a16bbcf0023dabe8c20803b85b1c33f49c))


### Changed

* add ROADMAP.md with Grok Build CLI and Cursor CLI, point AGENTS.md at it ([#175](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/175)) ([8a04767](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/8a0476722674206ce7fafc92db621576c87199a0))

## [0.6.13](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.12...v0.6.13) (2026-09-15)


### Added

* **inspect:** report installed pi provider/model pairs via --models ([#171](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/171)) ([d1e9d5d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d1e9d5d20b1f575c8a2c619fd5d90fd1a27ddf79))


### Fixed

* **tests:** move installed-models fixture out of the turn-replay inventory ([#172](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/172)) ([f84c935](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/f84c93546172ca56fffdbb879a3dd2ff1d162744))

## [0.6.12](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.11...v0.6.12) (2026-09-15)


### Fixed

* **pi:** hold stopReason-error verdict until the turn can no longer recover ([#169](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/169)) ([b6e3b6c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b6e3b6c45368326082c22cf1bf4c906075eb709b))

## [0.6.11](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.10...v0.6.11) (2026-09-14)


### Fixed

* **cli:** keep run.js object spreads ES2023-safe so node 24 parses dist ([#167](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/167)) ([d1af1ec](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d1af1ec076f9ed62c91bdc53cffc1e28f8a2fe3b))

## [0.6.10](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.9...v0.6.10) (2026-09-14)


### Added

* **pi:** report the harness's observed model on identity events ([#165](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/165)) ([e5f535d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e5f535dac9e9dd004c8755ac65562760962dca59))

## [0.6.9](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.8...v0.6.9) (2026-09-13)


### Added

* preserve native Codex settings through continuation and reconnect ([#163](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/163)) ([e493a3a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e493a3a13319efc1872a982c731ddd87cd2b0ee9))

## [0.6.8](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.7...v0.6.8) (2026-09-12)


### Added

* add passive native transcript retrieval ([#161](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/161)) ([d1fd946](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d1fd9462391bff5afa17f0547725901098cdb042))
* normalize persistent cross-session memory behind --memory, default off ([#109](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/109)) ([1fb1760](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1fb17604232b1d894b1df9a503d3db6d6b0f359b))


### Changed

* **deps-dev:** bump vitest from 4.1.10 to 5.0.0 ([#144](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/144)) ([609e18c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/609e18ccbdd9e531b3fd42b3728c8588e2645575))
* **deps-dev:** update Biome, Node types, and Lefthook ([#145](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/145)) ([d2ec9d9](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d2ec9d90b4e3aee2a3ebf3e1b2c735fb39d16d06))

## [0.6.7](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.6...v0.6.7) (2026-09-11)


### Fixed

* admit supported harness invocations across version updates ([#152](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/152)) ([ba9ea03](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ba9ea0359bc5fd0c2fbcd71ab27dbafe284452be))

## [0.6.6](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.5...v0.6.6) (2026-09-10)


### Fixed

* admit Claude turns by operation support ([#150](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/150)) ([7bae15f](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/7bae15fc9a5ae6319bad913689f86be4f1ddc255))

## [0.6.5](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.4...v0.6.5) (2026-09-08)


### Fixed

* **codex:** verify resume and native context management ([#141](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/141)) ([99ba912](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/99ba9122276f7aa74c1b5f7a1017c92ec30c76b9))

## [0.6.4](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.3...v0.6.4) (2026-09-08)


### Added

* verify native resume and context budgets before dispatch ([#139](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/139)) ([aa871e9](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/aa871e97ba9570d0fe3ac3bc3bb5d8fd112b67df))

## [0.6.3](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.2...v0.6.3) (2026-09-08)


### Fixed

* **claude:** add Fable 5.1 to the model catalog ([#137](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/137)) ([6bae47c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6bae47cd7d7cc898ef5132f68eb64d54d66bdf56))

## [0.6.2](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.1...v0.6.2) (2026-09-07)


### Added

* add isolated tool-free turns for optional naming ([effd196](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/effd196653079463f2542dab849693aa5afa3215))

## [0.6.1](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.6.0...v0.6.1) (2026-09-06)


### Added

* consolidate normalization rules and support GPT-6 Astra ([#133](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/133)) ([5784879](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/5784879039a6a9f4b6fc1fdd8703171991a85750))

## [0.6.0](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.5.7...v0.6.0) (2026-08-29)


### Added

* hcn session gains --effort, validated per harness/model ([#112](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/112)) ([6dfd31c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6dfd31ca2c1aff64eebb0cc15a1d50d6d6e4a2d3))

## [0.5.7](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.5.6...v0.5.7) (2026-08-23)


### Added

* codex expresses the sandbox on resume through -c sandbox_mode ([#106](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/106)) ([2c9a9f2](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2c9a9f2bfa31dc874d26d162d14cf4c8b34f9f5d))


### Fixed

* the resume guard searches a nested store, so muse resumes again ([#104](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/104)) ([8f0e6a0](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/8f0e6a0b4a43c2a5d684defea68d7d172de0dab5))

## [0.5.6](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.5.5...v0.5.6) (2026-08-23)


### Added

* codex renders a per-skill allowlist, so --skills reaches three harnesses ([#102](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/102)) ([24ee0a8](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/24ee0a8015a3fe7dd3a930b923e2d5138f4037ba))
* escalation reports its own confidence, and hcn session resumes a conversation ([#100](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/100)) ([a69dfa2](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a69dfa2d894d8b047f29b7e838518972e59338c7))

## [0.5.5](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.5.4...v0.5.5) (2026-08-22)


### Fixed

* bound the stdout hop, and answer sends a broken command stream swallowed ([#70](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/70)) ([9566d48](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9566d48d0157d70792b9df0fd35f2eea8c801048))

## [0.5.4](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.5.3...v0.5.4) (2026-08-22)


### Added

* hcn session --json, the machine session surface ([#68](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/68)) ([30af85a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/30af85a8683ff32ee3dda032bac77724a09e47cb))

## [0.5.3](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.5.2...v0.5.3) (2026-08-21)


### Added

* unavailable failure class - the provider cannot serve this route, retryable ([#66](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/66)) ([b6216e2](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b6216e2fc6353836321bed58267aad719919faf7))

## [0.5.2](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.5.1...v0.5.2) (2026-08-21)


### Fixed

* a bare pi run renders no --tools list, so extension and MCP tools survive ([#64](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/64)) ([431484c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/431484c3a958d9119bd94efcffc5fd0be2ce4ab6))

## [0.5.1](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.5.0...v0.5.1) (2026-08-21)


### Fixed

* stale-resume guard resolves the cwd's real path before slugging the store ([#62](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/62)) ([13cd936](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/13cd9360f0c9c6db416bb870001710c665a30719))

## [0.5.0](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.4.6...v0.5.0) (2026-08-21)


### ⚠ BREAKING CHANGES

* canonical tool vocabulary, toolMap config, native: passthrough, --access preset ([#60](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/60))

### Added

* canonical tool vocabulary, toolMap config, native: passthrough, --access preset ([#60](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/60)) ([194dbe9](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/194dbe97861696abc23ddb5786fdf9f296add1ec))

## [0.4.6](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.4.5...v0.4.6) (2026-08-21)


### Fixed

* readiness audit minors; pi provider-unavailable classified retryable ([#58](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/58)) ([195e55f](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/195e55fe95bf7c3829fb7f084fec393feddfc132))

## [0.4.5](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.4.4...v0.4.5) (2026-08-21)


### Added

* payload-stripping dimensions - systemPrompt / appendSystemPrompt ([#48](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/48)) ([#53](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/53)) ([53c400a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/53c400a54258675077306a48ad973b0aba84d736))


### Fixed

* readiness audit blockers - typed resume refusal, anchored 429 matcher, JSON refusals ([#55](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/55)) ([0c2d873](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/0c2d873cc2b2ea84ba30044a04ce8a34df064ab5))
* readiness audit majors - classification, resume, tools, sessions, previews, evidence ([#56](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/56)) ([4aa0a78](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/4aa0a78748fed2862aa4251f7813e82007167959))

## [0.4.4](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.4.3...v0.4.4) (2026-08-20)


### Changed

* **deps-dev:** bump @biomejs/biome from 2.5.7 to 2.5.8 ([#50](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/50)) ([60ff1dc](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/60ff1dc82b8dd1c473a431c23e9dd819bd07e987))
* top-level help lists session as claude + pi ([#51](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/51)) ([34399aa](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/34399aa69d6c1a6683564b5dfb5a3d8965972c82))

## [0.4.3](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.4.2...v0.4.3) (2026-08-19)


### Added

* session-mode live question channel - claude + pi ask without exit/resume ([#44](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/44)) ([#47](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/47)) ([ddf09c1](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/ddf09c10754cb7f761630d0acbfc4187f42528de))


### Changed

* fixture pi --mode rpc spike evidence (25/25 assertions) ([#45](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/45)) ([2a5c4de](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2a5c4de364a492b5b6c1aa59668b6d16b591ba73))

## [0.4.2](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.4.1...v0.4.2) (2026-08-19)


### Added

* question escalation - headless workers ask the caller's user, answers flow back via resume ([#41](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/41)) ([#42](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/42)) ([5a0205a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/5a0205addc80dfa8d2a0dd0ee6cd978e01abc485))

## [0.4.1](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.4.0...v0.4.1) (2026-08-19)


### Added

* 0.5.0 - round 2 defaults, tools equivalence, skills allowlist ([#39](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/39)) ([06feefe](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/06feefe1363ed6bb7396db396f50fe7835caccac))

## [0.4.0](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.3.1...v0.4.0) (2026-08-19)


### ⚠ BREAKING CHANGES

* 1.0.0 - defaults profile, config tiers, tool selection, CLI-only surface ([#36](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/36))

### Added

* 1.0.0 - defaults profile, config tiers, tool selection, CLI-only surface ([#36](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/36)) ([986ce17](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/986ce1771cc8c538b10b6663f5cd04c9bc434563))

## [0.3.1](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.3.0...v0.3.1) (2026-08-17)


### Fixed

* clean stream-turn cruft and document drift/session scope ([#31](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/31)) ([24c90a3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/24c90a3e7029ac951ab51be007f715bcd58363f9))
* run the hcn bin entry regardless of symlink name ([#34](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/34)) ([3f6a11c](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/3f6a11c51a1eec96941be8f7f1364ffb1dc26f23))


### Changed

* re-verify descriptors against claude 2.1.233 and pi 0.84.2 ([#35](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/35)) ([795670d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/795670d7949e5308d8f71da0fa35512fb7253a6b))

## [0.1.3](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.1.2...v0.1.3) (2026-08-13)


### Fixed

* dispatch npm publish after release ([#26](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/26)) ([3c7a987](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/3c7a987cf02b4f8ce94b00e46ddceb8daa226c7c))

## [0.1.2](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.1.1...v0.1.2) (2026-08-13)


### Added

* publish package on npm ([#23](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/23)) ([07380c3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/07380c36d732059bbd19142b86eb3640f1ae96ae))


### Fixed

* normalize npm repository metadata ([#25](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/25)) ([3008613](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/3008613fa8ff36b266deeb8b7beea3dd4d817dcb))

## [0.1.1](https://github.com/dungle-scrubs/harness-cli-normalizer/compare/v0.1.0...v0.1.1) (2026-08-12)


### Added

* buildLaunchArgv with flag-injection and empty-grant refusals ([1388c51](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1388c5171c1d23adfb6a355b4d8abaacab959ae2))
* codex, pi, muse descriptors + resumeLast corroboration ranking (M2.3) ([e0e1565](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e0e15651880644be1f35729d26a5103129aab14c))
* detect silent provider/auth failures ([#3](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/3) detection) ([e8d6a7f](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/e8d6a7fb36fb9dd459cc47d69d629d762829c235))
* encode resume-of-missing behavior + close resume edge cases ([#5](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/5)) ([544d036](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/544d0366187ebd602174f9ebef7fb212d0d7c906))
* exercise all four harnesses through the runner (codex/pi/muse content) ([2303b31](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/2303b31700b529de3c29ca10eb38694f5fa7f193))
* harness-update detector - check:versions + versionSource + CI (issue on new release) ([1c433fb](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1c433fb8dd63d0e48b88c1284c3c535014508f0f))
* interactive demo CLI - drive any harness and watch events stream live ([43cabb2](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/43cabb294ad867549a4d9668ece1257615f5ef5e))
* move persistent session input into descriptors ([#17](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/17)) ([1b62338](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1b62338daee7f13c1a56a487c880b8c7bc2a457f))
* non-shell tool decoding ([#2](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/2)) ([bcd995e](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/bcd995e60ca6ce0c104bbb142c39c05c5fa97d76))
* openSession persistent session runner (M3.2) ([f49af75](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/f49af75c59e386d4f3aeb26cdaec7397d7533076))
* override file loading - defaults, validated merge, path-naming refusals (D-006) ([3108807](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/31088073f659727a031b4c939b1d0cfd2c995b3f))
* real runtime adapter, resume turns, real-claude smoke script (M3.3) ([caea9dc](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/caea9dc7cdd1952ae6eb593b79682b414623d105))
* seven-scenario compat smoke + spawn-error surfacing fix (M7.2, runner scope) ([6c1e053](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/6c1e053492cc850ea3f13b102ff5e5572a066965))
* store path, context hook, presence, capability resolution, dimension coverage + purity guards ([554692f](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/554692f34f6aa023e8f2378be7e3429eff19d834))
* streamTurn spawn-per-turn runner (M3.1) ([f6bf7a3](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/f6bf7a39dadf0f736b5a55a782594e9036758f42))
* tool-call decoding for codex, pi, and muse ([74134e2](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/74134e22c6af99fc54125fcd6a23b4abb9257ed1))
* verifiedAgainst version anchor on descriptors (harness-update pipeline) ([032c45a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/032c45aebccc898c5e23274976f15109624bc13d))


### Fixed

* apply all-harness review findings ([7708408](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/77084080c55b6a9639d8a0d8ad93849d5e6ce0ef))
* apply M2.1 boundary-review findings ([921f162](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/921f162a14fea96b36f762897b252469dd9830b7))
* apply M2.2 boundary-review findings ([62ded3d](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/62ded3de298bdc9ca761220b306790a54c126291))
* apply M2.3 boundary-review findings (verified against live CLIs) ([cf5df2b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/cf5df2b77691aca3cc393eeb5c84835241eefbbd))
* apply M3.1 boundary-review findings (async hardening) ([a3023bc](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a3023bcd396bd27156983ab18c0d021dc7b0bcc6))
* apply M3.2 boundary-review findings (session lifecycle hardening) ([8471a85](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/8471a85fd71681b4075a3020e6996eeb64950dee))
* apply phase-2 codex review findings ([69cce15](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/69cce15baa4cfaa91715f3defc3ffce5f6426902))
* apply phase-3 codex review findings ([9c15603](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9c156036d58d7d97491c319ccfa0c51988923c97))
* apply tools+smoke review findings ([58ef75b](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/58ef75bc6440977c44e8eaf1dda4bbd96e8ddc68))
* close() awaits full session shutdown (pump drained, session_close logged) ([05b96ff](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/05b96ff25c5158a217f61a9e0a0e73c453b47b70))
* don't double-emit claude result is_error in openSession (review) ([9732438](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9732438202d3c0123c66201a952a7c48fde2e677))
* ENOENT classifies as crash 127 in the real adapter; seam guard test ([bbd7ec4](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/bbd7ec4ac3c993d4008f7125abcc8df7922d59ba))
* kill-and-resume works for all resumable harnesses, not just session-mode ([cf98ddb](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/cf98ddb53f614db3e9134986d607b491ded279fd))
* settle abandoned output pumps ([#18](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/18)) ([1033ec4](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/1033ec419204166b6a5627a0fb01e40f2b3f855d))


### Changed

* 0.1.0 - milestone-1 substrate landed ([87e6ccf](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/87e6ccfcc092e8b69d137dd8b8c5388edc03ce3f))
* apply scaffold review fixes (repo-scoped hooks, scoped test discovery, composed scripts) ([12064d0](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/12064d0f60c071efefe61763d8425bb9c53c843e))
* check main before release ([#19](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/19)) ([b4d8c17](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/b4d8c17d55281fe4aab2c9664a18a81de291afdc))
* complete session backpressure CI plan ([#22](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/22)) ([01a1f57](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/01a1f5752eee56845b4e11cf3764f470c0a02710))
* export execution layer API from index ([c46d210](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c46d21066bdd5320f50ddc0cc68710a835795077))
* migrate biome config to 2.x preset key ([c12dabe](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c12dabe242d3923455c995015490e99499cc7816))
* pin bun install off, widen types hook glob (codex review) ([436b14a](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/436b14a5ad943690ac6319432c2f2c7c72d657f8))
* prepare repository for public release ([#12](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/12)) ([a8f9f61](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/a8f9f616018267b8d5eb4f3e6a021a9e7865a4a7))
* root commit ([c42ea33](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/c42ea3324cd58fea436626cf8de545180642ae5f))
* target repository for release PR checks ([#21](https://github.com/dungle-scrubs/harness-cli-normalizer/issues/21)) ([9575456](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/9575456754d28abe7a6e06ab6e7c7e12cac811c6))
* verify descriptor against claude 2.1.227, bump verifiedAgainst ([d1574eb](https://github.com/dungle-scrubs/harness-cli-normalizer/commit/d1574eb4279ed63b0a53730f3ec291b210290e8b))

## [Unreleased]

Release entries below this section are generated by release-please from
conventional commits when a release PR is merged.
