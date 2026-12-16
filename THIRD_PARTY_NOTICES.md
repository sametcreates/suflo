# Third-party notices / Üçüncü taraf bildirimleri

Suflo is MIT-licensed (see [LICENSE](LICENSE)). Some Suflo files contain portions adapted
from other open-source projects. Each one is listed below with its source, pinned commit,
license and the Suflo files that contain the adapted code. Every adapted file carries a
header naming the source, and every ported function is marked with a
`// <Project>: <original name>` comment.

Suflo MIT lisanslıdır ([LICENSE](LICENSE)). Bazı Suflo dosyaları başka açık kaynak
projelerden uyarlanmış bölümler içerir. Her biri aşağıda kaynağı, sabitlenmiş commit'i,
lisansı ve uyarlanan kodu içeren Suflo dosyalarıyla listelenmiştir.

## Adapted source code / Uyarlanan kaynak kod

### Raunen

- Project: Raunen — https://github.com/Zeyphers/raunen
- Pinned commit: `063df7b8453b79ca04331bebdeef2eaf5cfe2b99` (063df7b, "Raunen 1.1")
- License: MIT (SPDX: `MIT`)
- Copyright: `Copyright (c) 2026 Jacob Szczepaniak`
- Adapted in Suflo:
  - `js/whisper-words.js` — `tokensToWords()` (as `kelimelereAyir`: sub-word tokens merged
    into words, special tokens skipped, untimed tokens interpolated) and `splitByWords()`
    (as `kelimeGrupla`: N-word groups across segment boundaries, broken on pauses). Both
    ported from `com.raunen.premiere/js/lib/subtitles.js` to ES5 (CEF 74 / Node 12.3) and
    extended for Suflo (character-weighted interpolation, VAD time-base alignment, byte-level
    UTF-8 merge for older whisper.cpp builds, sentence-end flush). Raunen's DTW path was not
    ported: the DTW word timing in the same file (`dtwZamani`, `dtwUygula`: `t_dtw` word starts,
    next-word ends) and the engine flags in `js/whisper-args.js` (fast / accurate decoding,
    `-dtw <preset> -nfa`, offline `-tr`) are Suflo's own clean-room code (3.2 step 5; only the idea of
    exposing decoding flags came from Raunen).
  - `tests/test-whisper-words.js` exercises the adapted functions (test cases are Suflo's own).
  - `js/caption-text.js` — `NOISE_PATTERNS` and `isNoise()` (as `SES_ETIKETLERI` / `gurultuMu`:
    whole-cue `[BLANK_AUDIO]`, bracketed and parenthesised non-speech tags such as `[music]` or
    `(applause)`, and `*tag*`), ported from `com.raunen.premiere/js/lib/subtitles.js` to ES5 and
    extended for Suflo with a Turkish tag vocabulary (`müzik`, `alkış`, `gülüşme(ler)`, `kahkaha`,
    `sessizlik`, `gürültü`, `anlaşılmıyor`, `şarkı`, `nefes`, `öksürük`), Turkish-aware case folding,
    ♪/♫-only cues, `*tag*` only for vocabulary words (so Suflo's `*emphasis*` syntax survives),
    inline tag removal in mixed cues, word-list filtering and an optional "keep tags" mode.
    `tests/test-caption-text.js` covers it (test cases are Suflo's own). The silent-audio warning
    (`js/sessiz-ses.js`) takes only the idea of Raunen's peak-below-0.001 check; its code is Suflo's own.
  - `js/caption-layout.js` — `wrapText()` (as `dengeliSar`: balanced wrap to at most N lines, a 21/21
    split instead of 38/4, greedy fallback that never drops a word) and the merge, split and
    min/max-duration passes of `shapeSegments()` (as `kisaBirlestir`, `karakterleBol` and
    `zamanHijyeni`), ported from `com.raunen.premiere/js/lib/subtitles.js` to ES5 and extended for
    Suflo: exact balanced partition shared with the styled overlay's two-line split, the split pass
    keeps measured word timings and rebalances the greedy chunk count, merging never crosses a sentence
    end or the word limit, the duration pass follows Suflo's caption-quality `fixTiming` rules (never
    overlaps) and keeps words inside their caption. The word-to-line builder (`kelimedenSatirlar`,
    character + word limits with measured word timings) and the LCS word re-alignment after edits
    (`kelimeleriHizala`) are Suflo's own (ideas only from Animated Captions / TranscriptAI; no code).
    `tests/test-caption-layout.js` covers it (test cases are Suflo's own).

```
MIT License

Copyright (c) 2026 Jacob Szczepaniak

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### TranscriptAI (Animated Captions)

- Project: TranscriptAI / Animated Captions — https://github.com/aktugantika/animated-captions-transcriptai
- Pinned commit: `f1881ea74a228ad5e1a500a98b6753c6e94bf224` (f1881ea)
- License: MIT (SPDX: `MIT`)
- Copyright: `Copyright (c) 2026 Aktuğ Antika`
- Caption template used with the author's permission / Altyazı şablonu yazarın izniyle kullanılır:
  `assets/mogrt/altyazi-efekt-v1.mogrt` is TranscriptAI's `dist/source/dinamik_altyazi_motoru.mogrt`,
  unchanged (sha256 `32c2394de3f639fede180bc274e30166daa0375298af5c5f7ae3dfbf73989969`). The Suflo owner
  (Samet Kaygısız) confirmed the author's permission to bundle it (2026-10-12). Its After Effects project uses
  only Adobe built-ins (Drop Shadow, Slider Control) and the Classic 3D renderer (`ADBE Escher`), and references
  two fonts by name: the system font Arial (`ArialMT`, the visible caption text) and **DharmaGothicE-Heavy** (a
  commercial font, only the default font of the hidden `JSON_Input` data layer; `definition.json` lists it in
  `usedFontsLocalized`). Neither font is bundled with Suflo or embedded in the template; no footage or
  third-party plug-in is embedded either. Whether Premiere flags DharmaGothicE-Heavy as missing on a machine
  without it is a pre-release check (`marketing/v3.3-deneme-listesi.md` › 21.16).
  `tools/verify-release.ps1` allows exactly this path and hash; any other `.mogrt` still stops a release.
- Adapted in Suflo:
  - `jsx/host.jsx` — `KS_placeCaptionJsonMogrt` and `KS_captionJsonParam` adapt the placement steps of
    `addMOGRTCaption()` in `host/index.jsx` (`importMGT`, `getMGTComponent`, `getParamForDisplayName("JSON_Input")`
    + `setValue` of the JSON array) to Suflo's style: direct placement on a free video track of the active sequence,
    read-back verification of `JSON_Input`, `Caption_Position` / Motion › Scale, trimming to the caption range, and
    removal on any failure. TranscriptAI's nested `CAPTIONS [V]` sequence, QE audio-track removal, audio-track
    locking and razor trimming were not adopted. The JSON contract
    (`[highlightRGB, textRGB, font, size, outline, shadow, box, textAnim, hlAnim, lines]`) is followed in
    `js/altyazi-efekt.js` (`sablonStili`) and `js/caption-mogrt-json.js` (Suflo's own code; data layout only).
- TranscriptAI's LICENSE (section 5) keeps MOGRT assets outside the MIT grant unless stated otherwise; the
  template is therefore bundled on the basis of the author's permission above, not the MIT License.
- Not shipped / Pakette yok: TranscriptAI's fonts, ffmpeg / ffprobe binaries, Python engine (`whisper_engine.py`)
  and `CSInterface.js`.

```
MIT License

Copyright (c) 2026 Aktuğ Antika

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

### Rebound

- Project: Rebound — https://github.com/meszmate/rebound
- Pinned commit: `0f9fd6c526514d20b688b13c393061606f166ad5` (0f9fd6c, "Merge pull request #6 from
  meszmate/fix/cep12-manifest-guardrails")
- License: MIT (SPDX: `MIT`)
- Copyright: `Copyright (c) 2026 Rebound contributors`
- Adapted in Suflo (3.4):
  - `js/ease-curve.js` (`window.SufloEase`) — the easing engine from `client/js/easing/`, ported into one
    ES5 UMD module (CEF 74 / Node 12.3) with the namespace renamed from `Rebound.easing` to `SufloEase`:
    `bezier.js` (`cubicBezier`: Newton with a bisection fallback; Suflo caps the bisection loop),
    `penner.js` (the Penner set, `get`, `isMonotonic`, `elasticOutWith`), `spring.js` (`resolveParams`,
    `spring`, `springNormalized`, `settleTime`), `sampler.js` (`toFunction`, `samplePoints`, `range`,
    `bakeFactors`, `turningPoints`, `slopeAt`), `speedgraph.js` (`endpointSpeeds`, `withStartSpeed`,
    `withEndSpeed`, `sampleSpeed`, `speedRange`) and `overshoot.js` (`dampedSine`, `extremaTimes`,
    `autoDuration`, `followThroughAnchors`). Each ported function is marked `// Rebound: <name>`.
    Suflo modification: `spring` computes its settle time per damping regime, including the initial
    amplitude and, for overdamped springs, the slow root (Rebound's envelope formula left critically and
    overdamped springs well short of the target at the end of `springNormalized`); Rebound's own
    `settleTime(w0, zeta)` stays exported unchanged.
    Rebound's After Effects temporal-ease conversion, sparse Hermite fitting and its ingest server were
    not ported. Suflo's own clean-room additions in the same file: multi-point curves (a chain of cubic
    segments, each solved with its own general-cubic Newton plus bisection), `normalize`, `split`
    (de Casteljau), `flip`, `invert`, `toCss` / `fromCss` (a single `cubic-bezier()` only), the built-in
    curve list and `bakePlan` (dense keyframes on timeline frame times), plus exact 0/1 endpoints and a
    numeric speed graph for non-bezier curves. The share layer (SFC1 codes, the `.suflo-egri` file, cubic-bezier /
    CSS paste and the JSON export reader of a third-party curve tool, 3.4 step 15) is also Suflo's own clean-room
    code; that reader parses only a file format and contains no code from that tool.
  - `docs/js/ease-curve.js` — a byte-for-byte copy of `js/ease-curve.js` served by the suflo.app/egri share page so the
    site decodes curve codes exactly like the panel (tests check that the two files are identical).
  - `tests/test-ease-curve.js` — Rebound's `bezier`, `penner`, `spring`, `sampler`, `speedgraph` and
    `overshoot` unit-test cases (vitest) adapted to Suflo's test style, next to Suflo's own cases.
  - `jsx/host.jsx` (3.4 step 12, custom curves on Motion presets) — `KS_egriTabloDeger` follows `lookup` from Rebound's
    `host/commands/spring.jsx` (linear interpolation in the evenly spaced factor table the panel computes with
    `bakeFactors`), and `KS_egriYogun` builds each value per dimension as `va + (vb - va) * factor` after that file's
    `bakeSegment` (same split: the panel computes the factor table, the host only samples it and writes keys). Both are
    marked `// Rebound: <name>` under a block header naming Rebound and its license. Frame selection, anchors, the key
    cap and the Opacity clamp around them are Suflo's own.
  - `js/key-records.js` (keyframe records and liveness check) is Suflo's own code; no Rebound code.
- Rebound also states: "After Effects, Adobe, and ExtendScript are trademarks of Adobe Inc." Rebound is
  an independent project; Suflo is not affiliated with it.

```
MIT License

Copyright (c) 2026 Rebound contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Bundled assets / Pakete dahil varlıklar

- Fonts in `fonts/` (Anton, Archivo Black, Bebas Neue, Bungee, Lora, Montserrat; 3.3 additions below) are
  licensed under the SIL Open Font License 1.1 (SPDX: `OFL-1.1`). Each font's license text
  ships next to it as `fonts/OFL-<Family>.txt`. `Montserrat-Bold.ttf` and
  `Montserrat-Regular.ttf` are static instances (wght 700 / 400) of the bundled variable
  `Montserrat.ttf`, made with fontTools so libass can select them; same license.
- Suflo 3.3 adds seven curated caption families from google/fonts (https://github.com/google/fonts),
  all under the SIL Open Font License 1.1 (SPDX: `OFL-1.1`), none with a Reserved Font Name;
  each ships with its own `fonts/OFL-<Family>.txt`:
  - Bangers (`Bangers.ttf`), Copyright 2010 The Bangers Project Authors (`fonts/OFL-Bangers.txt`)
  - Chakra Petch (`ChakraPetch-Regular.ttf`, `ChakraPetch-Bold.ttf`), Copyright 2018 The Chakra Petch
    Project Authors (`fonts/OFL-ChakraPetch.txt`)
  - Exo 2 (`Exo2-Regular.ttf`, `Exo2-Bold.ttf`), Copyright 2013 The Exo 2 Project Authors (`fonts/OFL-Exo2.txt`)
  - Inter (`Inter-Regular.ttf`, `Inter-Bold.ttf`), Copyright 2020 The Inter Project Authors (`fonts/OFL-Inter.txt`)
  - Libre Caslon Display (`LibreCaslonDisplay.ttf`), Copyright 2012 The Libre Caslon Display Authors
    (`fonts/OFL-LibreCaslonDisplay.txt`)
  - Nunito (`Nunito-Regular.ttf`, `Nunito-Bold.ttf`), Copyright 2014 The Nunito Project Authors (`fonts/OFL-Nunito.txt`)
  - Poppins (`Poppins-Regular.ttf`, `Poppins-Bold.ttf`), Copyright 2020 The Poppins Project Authors (`fonts/OFL-Poppins.txt`)

  The Inter, Exo 2 and Nunito files are static instances (wght 400 / 700) of the upstream variable
  fonts, made with fontTools so libass can select them; the others are the upstream static files.
  Their internal family names are unchanged.
  Provenance (3.3 step 18): only the idea of a categorized font dropdown comes from Animated Captions /
  TranscriptAI (MIT); the picker (`js/style-share.js` `fontGruplari`, the `<optgroup>` lists in
  `index.html`) is Suflo's own clean-room code. No font files or code were taken from TranscriptAI; all of
  the files above come from google/fonts upstream (OFL-1.1).
  Kaynak: Animated Captions / TranscriptAI (MIT) yalnız fikir (kategorili font listesi); font dosyaları
  google/fonts upstream (OFL-1.1), TranscriptAI'dan dosya / kod alınmadı.
- Emoji images in `emoji/` come from Twemoji (https://github.com/jdecked/twemoji),
  Copyright Twitter, Inc and other contributors, licensed under CC-BY 4.0
  (SPDX: `CC-BY-4.0`); see `emoji/LISANS.txt`.
- Previews `assets/pro-mogrt-showcase/previews/243-*` … `247-*` (Highlighted Text, Money Text Pro,
  Cinematic Duo, Comment Your Word, Apple Selection) are made from the thumbnails of five MOGRT title
  templates by ClashiVFX (AutoCaptions bonus titles), included in Suflo Pro with the author's permission.
  The `.mogrt` files themselves are Pro cloud content and are not in this repository or the public package.
  The templates name fonts (SF Pro, Apple Garamond, Akira Expanded, Tempting, Ocean Delight, Inter) that
  are not bundled; Premiere substitutes missing fonts and the user can pick another font in Essential Graphics.
  Kaynak: ClashiVFX'in beş MOGRT başlık şablonu, yazarın izniyle Suflo Pro içeriğinde; önizlemeler küçük resimlerinden.
- The "AutoCaptions" collection in Altyazı Efektleri recreates caption styles and entrance motions from
  ClashiVFX AutoCaptions (After Effects panel 0.1.0, Premiere panel 1.0.0), included with the author's
  permission. It has 19 looks in `js/altyazi-efekt.js` (category `autocaptions`, ids `ac-*`) and 12 text
  animations in `js/yazi-animasyonlari.js` (category `autocaptions`). They are rebuilt for Suflo's own
  style engine (`js/style-engine.js`) and After Effects plan (`js/ae-plan.js`) from values read out of the
  plugin's preset data: colors from its preview images, shadow / glow values from its style presets,
  durations and curves from its motion metadata. No code, `.ffx`, `.mogrt` or `.prfpset` files from the
  plugin are in this repository.
  Previews `assets/pro-caption-showcase/previews/18-autocaptions-*` … `31-autocaptions-*` (the locked Pro
  showcase cards of the 14 Premiere caption MOGRTs) are made from those templates' own `thumb.png`
  (`tools/build-autocaptions-showcase.js`). The templates name fonts (Arial Bold, Tempting, Apple Garamond
  Italic, Tactic Sans Bold) that are not bundled; Premiere substitutes missing fonts.
  The plugin's engine, license / copy-protection components and bundled third-party binaries were not
  taken: whisper.cpp / ggml (MIT), SDL2 (zlib), parakeet, Anton and Inter fonts (OFL-1.1), React (MIT).
  Suflo already ships its own copies of Anton and Inter from google/fonts (see above).
  The plugin's paid template files (14 Premiere-editable and 14 After Effects caption MOGRTs, 2 `.prfpset`,
  39 `.ffx`) are prepared as a separate Pro content add-on outside this repository and are not in the
  public package.
  Kaynak: ClashiVFX AutoCaptions, yazarın izniyle; stiller ve hareketler Suflo motorunda yeniden kuruldu,
  eklentiden kod / şablon dosyası alınmadı; ücretli şablonlar depo dışındaki Pro içerik ekinde, vitrin
  önizlemeleri onların küçük resimlerinden. AutoCaptions görünüm, animasyon ve şablonları yalnız Suflo Pro'da.
- `js/CSInterface.js` is Suflo's own minimal wrapper around Adobe's CEP runtime; Adobe CEP
  itself is provided by the host application under Adobe's terms.

## Runtime downloads (not bundled) / Çalışırken indirilenler (pakette yok)

Suflo downloads these on the user's computer when the user installs the local engine or
ffmpeg, or first uses the YouTube downloader. They are not part of the Suflo package and keep
their own licenses; they are listed here for transparency.

- whisper.cpp — https://github.com/ggml-org/whisper.cpp, release `v1.9.1`
  (commit `f049fff95a089aa9969deb009cdd4892b3e74916`), MIT (SPDX: `MIT`),
  Copyright (c) 2023-2026 The ggml authors. On macOS it is installed through Homebrew
  (`whisper-cpp`). Suflo only reads its JSON output (`-ojf`); no whisper.cpp source code is
  included in Suflo. The test fixture `tests/fixtures/whisper-cli-v1.9.1-yardim.txt` is the
  unmodified `whisper-cli -h` output of that release (used to test flag detection; not shipped).
- Whisper models in ggml format (https://huggingface.co/ggerganov/whisper.cpp) — OpenAI
  Whisper weights, MIT (SPDX: `MIT`).
- Silero VAD in ggml format (`ggml-silero-v5.1.2.bin`, https://huggingface.co/ggml-org/whisper-vad)
  — Silero VAD, MIT (SPDX: `MIT`).
- ffmpeg builds — each build keeps the license its provider publishes:
  - BtbN FFmpeg-Builds `win64-lgpl` (https://github.com/BtbN/FFmpeg-Builds): LGPL
    (SPDX: `LGPL-3.0-or-later`), Suflo's first choice on Windows;
  - gyan.dev `release-essentials` (https://www.gyan.dev/ffmpeg/builds/): GPL
    (SPDX: `GPL-3.0-or-later`), Windows fallback;
  - martin-riedl.de macOS builds (https://ffmpeg.martin-riedl.de/) and evermeet.cx
    (https://evermeet.cx/ffmpeg/, Intel Macs only): GPL builds of FFmpeg.
- Free VFX library (Library › VFX; `js/vfx.js`) — free effects by Make Big Films
  (https://www.makebigfilms.com), © BIGFILMS, LLC. Distributed inside Suflo with the owner's
  permission, free for every Suflo user. The panel downloads them on demand from
  `https://assets.suflo.app/vfx/v1/` (size and SHA-256 checked). They are downscaled versions of the
  originals (at most 1920×1080, H.264, transparency composited on black for the Screen blend mode),
  made with `tools/vfx-paketle.js`; the original 4K / alpha versions are available at makebigfilms.com.
  The effect files are not in this repository or the Suflo package and are not licensed for
  redistribution outside Suflo.
  Kaynak: Make Big Films'in ücretsiz efektleri, sahibinin izniyle yalnız Suflo içinde ücretsiz; küçültülmüş,
  siyah zeminli H.264 sürümler. Özgün 4K ve saydam sürümler makebigfilms.com'da. Suflo dışında dağıtılamaz.
- yt-dlp — https://github.com/yt-dlp/yt-dlp, The Unlicense (SPDX: `Unlicense`), public domain.
  Downloaded only when the user first uses the YouTube downloader (3.3): the latest release's
  platform executable (`yt-dlp.exe` on Windows, `yt-dlp_arm64.exe` on ARM Windows when listed,
  `yt-dlp_macos` on macOS) together with that same release's `SHA2-256SUMS`; the executable is
  run only after its SHA-256 matches. Suflo runs it as a separate program with an argument
  list and includes none of its code. The official yt-dlp executables bundle Python and other
  third-party components under their own licenses, as documented in the yt-dlp repository. The test
  fixture `tests/fixtures/yt-dlp-2026.08.19-SHA2-256SUMS.txt` is that release's unmodified
  checksum list (used to test parsing; not shipped).
