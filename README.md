# سراج منير — Siraj Munir

> **Install guide (Arabic + English):** https://mhassan9021.github.io/Siraj-Munir/install.html — the four downloads, and how to install each one.

A Quran app for the TV, the phone and the PC: the full mushaf, the surah list with a reciter for every surah, and radio. It is the Quran part of the owner's IPTV app, shipped on its own so it can be installed without the player.

**No account, no playlist, no provider line.** Open it and read.

## See it running

The four screens below are the app itself, running from the LG package payload on a desktop browser engine. They are not mockups.

| Home | Surahs and reciters |
|---|---|
| ![Home: the app's opening screen](screenshots/home.jpg) | ![Surah list with the reciter chooser](screenshots/reciters.jpg) |
| **Surah playing** | **Radio** |
| ![A surah playing, with the player bar advancing](screenshots/playing.jpg) | ![Quran radio playing a station](screenshots/radio.jpg) |

## Downloads

Each package is the same app, wrapped for one platform. Take the one for the device you have.

| Package | File | For |
|---|---|---|
| LG webOS | `sirajmunir_0.1.14_all.ipk` | LG TVs, installed with Developer Mode |
| Samsung Tizen | `sirajmunir-tizen-0.1.14.wgt` | Samsung TVs, installed with Tizen Studio in Developer Mode |
| Android | `sirajmunir-android.apk` | Android phones, tablets and Android TV boxes |
| Windows | `sirajmunir-windows-64bit-folder.zip` | Windows 10/11, 64-bit. Unzip the whole folder and run `SirajMunir.exe` inside it |

Every file is on the [latest release](https://github.com/mhassan9021/Siraj-Munir/releases/latest). The install page above has the step-by-step for each one.

## Install

**LG webOS.** Turn on Developer Mode on the TV (Developer Mode app, free LG account), note the TV's IP and the passphrase, then from a computer with the webOS CLI run `ares-install --device tv sirajmunir_0.1.14_all.ipk`. Developer Mode expires after 1000 hours; re-arm it the same way.

**Samsung Tizen.** Put the TV in Developer Mode (Apps panel, enter 12345, set the host PC's IP, reboot), connect with Tizen Studio's Device Manager, then install `sirajmunir-tizen-0.1.14.wgt`. A `.wgt` cannot be installed from a USB stick.

**Android / Android TV.** Copy the `.apk` to the device and open it, allowing installs from that source when asked. On Android TV, use a file manager such as "Send files to TV" to get the file onto the TV.

**Windows.** Unzip the whole zip, keeping the folder together, and run `SirajMunir.exe`. Windows SmartScreen may warn about an unknown publisher: choose More info, then Run anyway.

## What it does
- The mushaf, page by page, with the ayah marked under your finger or remote.
- A text mushaf as well as the printed page: the same 604 pages, the Uthmani text in the Amiri Quran typeface, each page set to fill the frame, day and night, with the ayah number in the verse marker and a page counter. A switch inside the reader moves between the text and the printed page.
- The surah list, with the reciter chosen per surah and remembered.
- Quran radio, with the station list.
- Works on a TV remote: arrow keys and OK, back to leave.

## Where the Quran files live

This repository does not carry the Quran engine. The shared files — `js/quran.js`, `js/quran-data.js`, `js/quran-print.js` and the Quran CSS — live in that app's repository, and `scripts/build.sh` copies them from a pinned commit at build time. `shared.lock` records the commit and the SHA-256 of every shared file; the build stops if any of them differs. One source of truth, checked, not two copies that drift.

## Status

Version 0.1.14. Surah numbers, playback timers, reciter counts and the prayer date use Arabic-Indic digits. Radio Back leaves the radio screen without stopping the station. Use Stop to end playback. The radio rail opens the Cairo prayer times screen. The surah list has larger, high-contrast numbers. The ayah marker keeps its shape and size, with more clear space around the digits. The reader is now a 604-page mushaf: the page breaks come from the printed Madani mushaf, each page is set to fill the frame at a size chosen for a sofa rather than a desk, and the printed page and the text are the same page number, so the two are one book seen two ways. Also in this build: the whole Quran section is in Arabic (it was falling back to English), the surah name in the band is set in a plain readable typeface, and the verse marker has room on both sides with a larger number. Still missing: the settings panels, word tap, tafsir, translations and search. The Quran text is Tanzil's, unmodified; the typeface is Amiri Quran under the SIL Open Font License. Both credits are in `SOURCES.md`, which the About screen renders. The LG, Samsung and Windows packages are built from the same payload; the Windows build was launched and checked on this machine. **The Android package has been verified statically (package name, activity, signed) but has not been launched on an Android device** — no device was available. If you install it and it does not start, that is a known open item, not something you did wrong.

## Licence

The app code in this repository is the owner's. The Quran text, translations and recitations come from their published sources and keep their own terms.
