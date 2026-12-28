# Releasing a version

Copy this list to the release's pull request or notes and tick it from top to bottom. Nothing is published until step 5.

## 1. What goes in

- [ ] Every change is in `CHANGELOG.md` under *Unreleased*, in the words of somebody who uses Marco, with what is off until it is
      turned on and what has had little testing on real devices.
- [ ] The guides (`README.md`, `docs/GUIDE.md`, `docs/INSTALL.md`, `docs/INTEGRATIONS.md`) say it, in both READMEs, and
      `node scripts/screenshots.mjs --check` passes. The pictures that changed are taken again and looked at.
- [ ] The number: `x.y.0` when there is something new to use, `x.y.z` when it only fixes.

## 2. What's new, in the admin

People see it once, after the update. [How to make one](../CONTRIBUTING.md#whats-new-in-every-release).

- [ ] `web/admin/news/<version>/` has a slide for each thing people will notice, with a picture, in the ten languages, and the
      goodbye slide at the end (`closing: true`). A version that only fixes: its number in `web/admin/news/none.json`.
- [ ] `web/admin/news/<version>/cloud/` has the list for Marco Cloud, with only what works there.
- [ ] Looked at with `/admin/#/whats-new`: dark, light and on a phone.
- [ ] Looked at **as somebody who skipped versions**: open the admin with a data folder of an older version (without
      `admin.newsSeen` in `config.json`, as in 0.70). It shows this version and then every one that was missed, in one go. So
      the presentations of older versions are never deleted, and what is no longer true in one of them is corrected there.

## 3. Checks

- [ ] A security review of what changed since the last tag, and its findings fixed.
- [ ] An update from the last version, and from 0.70, with a copy of real data: the settings are the same afterwards.
- [ ] `npm test`, `npm run typecheck`, `npm run build`, and CI green on the commit that will be tagged.

## 4. The number

- [ ] `package.json`, `package-lock.json` and `homeassistant/app/marco/config.yaml` have the version.
- [ ] *Unreleased* in `CHANGELOG.md` is now `## [<version>] - <date>`.
- [ ] `npm run check:release` passes.

## 5. Publish

- [ ] `git tag v<version> && git push --atomic origin main v<version>`. The *Release* workflow makes the release, the installer's
      package and the Docker image.
- [ ] The release has its notes and files, and `ghcr.io/mr-reb00t/marco:<version>` can be pulled.
- [ ] An installation of the last version updates from the admin, and *What's new* opens.

## 6. Afterwards

- [ ] Marco Cloud, with the same version, adapted: what does not work there is hidden.
- [ ] The website and its demo.
- [ ] An answer in the issues it closes, and a note in *Discussions*.
