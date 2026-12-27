# File browser: images to a USB drive

Status: built; open: pulling out a real drive during a copy, Windows, a phone
Date: 2026-12-27

## Goal

After the night the user plugs a USB stick into the computer of the rig, taps one button on the phone and takes all new images home.
On the way the file browser becomes easier to use: the list is in view at once, images have thumbnails, and files can be copied and moved between folders.

## Scope

- Runtime modes: both
- Surface: plugin `filebrowser`, and a notice on every page
- Backends touched: plugin server `/api/v3/storage/*` and `/api/v3/files/*` ([CONTRACT.md](../rebuild/CONTRACT.md))

## Non-goals

- Formatting a drive
- Copying without a tap
- Deleting the originals after a copy to the drive
- Grouping the images by night
- Rigs without `/api/v3`: they keep the file browser without these functions

## Acceptance criteria

1. When a USB drive the system mounts is plugged in, the file browser shows its name, free space, and number and size of the new images within 5 s. Where nobody mounts it, the plugin does so after 6 s.
2. One tap on "Copy to USB drive" copies the whole image folder with its subfolders. What is on the drive with the same path and size is left out; nothing on the drive is overwritten or deleted.
3. Selected files and folders can be copied to the drive the same way.
4. The copy goes on when the app is closed. Progress and cancel are there again when it is opened.
5. After a cancel or when the drive was pulled out, no incomplete file has a real name on the drive, and the next copy goes on from there.
6. Too little space, a write-protected drive and files over 4 GB on FAT32 are told before the copy starts. Without space for all, the newest images that fit can be copied.
7. "You can unplug the drive now" appears only after everything was written and the drive was ejected.
8. When a drive is plugged in, the app offers to copy once, on every page. The file browser is on in new installations; whoever has the app already keeps their setting.
9. Files and folders can be copied and moved to another folder. Nothing is overwritten, and to another drive the originals are deleted only after everything was copied.
10. FITS and XISF files show a thumbnail in the list, others a symbol.

## Dimensions considered

| Dimension        | Applies | Note                                                                                                        |
| ---------------- | ------- | ----------------------------------------------------------------------------------------------------------- |
| Runtime modes    | yes     | feature-detected: only a plugin that delivers the topic `storage` offers any of this                        |
| Polling          | no      | topics `storage` and `jobs`; no poller in the app                                                           |
| Mobile           | yes     | looked at in 360, 390 and 1024 px in the browser                                                            |
| i18n             | yes     | `en.json`; the other 13 languages come in one batch                                                         |
| Equipment safety | yes     | moves nothing. While a sequence runs or the camera exposes it copies at most 10 MB/s                        |
| Error paths      | yes     | every error code has a text; a copy that fails is told on every page                                        |
| Native           | no      | the drive is at the computer, not at the phone                                                              |
| Persistence      | yes     | drives and jobs go with the rig. Which drives were offered is kept in `localStorage`                        |
| Tests            | yes     | `storage.test.js`, `fileSize.test.js`; plugin: `StorageApiTests`, `FilesApiTests` and the tests beside them |

## Open questions

- Users who have the app already have the file browser switched off unless they turned it on, so they see neither the card nor the notice. Should it be switched on for them once? (maintainer)
