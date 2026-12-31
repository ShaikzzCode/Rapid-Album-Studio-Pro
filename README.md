<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/43ab435d-3431-4a2a-bccb-4fe9715f1de2

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

```
rapid-album-studio
├─ .aistudio
│  └─ artifacts
│     └─ brain
│        └─ 146ecbde-8e88-4c38-b6d0-74faa0469a64
│           └─ .system_generated
│              └─ logs
│                 └─ media
│                    └─ step_41_media_0.txt
├─ .env.example
├─ .rapid-certs
│  └─ certs
│     ├─ controller-cert.pem
│     ├─ controller-ips.json
│     └─ controller-key.pem
├─ bun.lock
├─ controllerPage.ts
├─ dist-server
│  └─ server.cjs
├─ electron
│  ├─ icon.ico
│  ├─ main.cjs
│  ├─ nativeMouseBridge.cjs
│  └─ preload.cjs
├─ index.html
├─ metadata.json
├─ package-lock.json
├─ package.json
├─ public
│  └─ assets
│     └─ aistudio
│        └─ Rapid_Album_294679c5.jsx
├─ README.md
├─ release
│  ├─ builder-debug.yml
│  ├─ builder-effective-config.yaml
│  ├─ RapidAlbum Studio Setup 1.0.0.exe
│  ├─ RapidAlbum Studio Setup 1.0.0.exe.blockmap
│  └─ win-unpacked
│     ├─ chrome_100_percent.pak
│     ├─ chrome_200_percent.pak
│     ├─ d3dcompiler_47.dll
│     ├─ dxcompiler.dll
│     ├─ electron_wer.dll
│     ├─ ffmpeg.dll
│     ├─ icudtl.dat
│     ├─ LICENSE.electron.txt
│     ├─ LICENSES.chromium.html
│     ├─ locales
│     │  ├─ af.pak
│     │  ├─ am.pak
│     │  ├─ ar.pak
│     │  ├─ bg.pak
│     │  ├─ bn.pak
│     │  ├─ ca.pak
│     │  ├─ cs.pak
│     │  ├─ da.pak
│     │  ├─ de.pak
│     │  ├─ el.pak
│     │  ├─ en-GB.pak
│     │  ├─ en-US.pak
│     │  ├─ es-419.pak
│     │  ├─ es.pak
│     │  ├─ et.pak
│     │  ├─ fa.pak
│     │  ├─ fi.pak
│     │  ├─ fil.pak
│     │  ├─ fr.pak
│     │  ├─ gu.pak
│     │  ├─ he.pak
│     │  ├─ hi.pak
│     │  ├─ hr.pak
│     │  ├─ hu.pak
│     │  ├─ id.pak
│     │  ├─ it.pak
│     │  ├─ ja.pak
│     │  ├─ kn.pak
│     │  ├─ ko.pak
│     │  ├─ lt.pak
│     │  ├─ lv.pak
│     │  ├─ ml.pak
│     │  ├─ mr.pak
│     │  ├─ ms.pak
│     │  ├─ nb.pak
│     │  ├─ nl.pak
│     │  ├─ pl.pak
│     │  ├─ pt-BR.pak
│     │  ├─ pt-PT.pak
│     │  ├─ ro.pak
│     │  ├─ ru.pak
│     │  ├─ sk.pak
│     │  ├─ sl.pak
│     │  ├─ sr.pak
│     │  ├─ sv.pak
│     │  ├─ sw.pak
│     │  ├─ ta.pak
│     │  ├─ te.pak
│     │  ├─ th.pak
│     │  ├─ tr.pak
│     │  ├─ uk.pak
│     │  ├─ ur.pak
│     │  ├─ vi.pak
│     │  ├─ zh-CN.pak
│     │  └─ zh-TW.pak
│     ├─ RapidAlbum Studio.exe
│     ├─ resources
│     │  ├─ app.asar
│     │  │  ├─ dist-server
│     │  │  │  └─ server.cjs
│     │  │  ├─ electron
│     │  │  │  ├─ icon.ico
│     │  │  │  ├─ main.cjs
│     │  │  │  ├─ nativeMouseBridge.cjs
│     │  │  │  └─ preload.cjs
│     │  │  └─ package.json
│     │  ├─ app.asar.unpacked
│     │  └─ elevate.exe
│     ├─ resources.pak
│     ├─ snapshot_blob.bin
│     ├─ v8_context_snapshot.bin
│     ├─ vk_swiftshader.dll
│     ├─ vk_swiftshader_icd.json
│     └─ vulkan-1.dll
├─ scripts
│  ├─ launch-desktop.mjs
│  └─ remove_bg.py
├─ server.ts
├─ src
│  ├─ App.tsx
│  ├─ assets
│  │  └─ images
│  │     ├─ splash_bride_portrait_1798558659514.jpg
│  │     ├─ splash_hero_album_1798558660558.jpg
│  │     ├─ splash_print_craft_1798558660592.jpg
│  │     ├─ splash_retouch_closeup_1798558662356.jpg
│  │     ├─ splash_studio_spread_1798558661208.jpg
│  │     ├─ wedding_big_ceremony_1798296666470.jpg
│  │     ├─ wedding_landscape_details_1798296667419.jpg
│  │     ├─ wedding_landscape_reception_1798296663902.jpg
│  │     ├─ wedding_landscape_walk_1798296668540.jpg
│  │     ├─ wedding_portrait_bride_1798296664579.jpg
│  │     └─ wedding_portrait_groom_1798296667475.jpg
│  ├─ components
│  │  ├─ AdjustmentModal.tsx
│  │  ├─ AutoAlbumModal.tsx
│  │  ├─ BottomDock.tsx
│  │  ├─ BrushSettingsPopup.tsx
│  │  ├─ CanvasEditor.tsx
│  │  ├─ ContextMenu.tsx
│  │  ├─ ExportPsdModal.tsx
│  │  ├─ FolderBrowserModal.tsx
│  │  ├─ GoogleFontPicker.tsx
│  │  ├─ HistoryPanel.tsx
│  │  ├─ HomeScreen.tsx
│  │  ├─ HueSaturationModal.tsx
│  │  ├─ LayersPanel.tsx
│  │  ├─ LayerStylesModal.tsx
│  │  ├─ LeftToolRail.tsx
│  │  ├─ MobileControllerModal.tsx
│  │  ├─ PdfConverterModal.tsx
│  │  ├─ PFixPanel.tsx
│  │  ├─ SettingsModal.tsx
│  │  ├─ SheetSizeModal.tsx
│  │  ├─ SplashScreen.tsx
│  │  ├─ SplitImagesWindow.tsx
│  │  ├─ StudioTooltip.tsx
│  │  ├─ TemplatePanel.tsx
│  │  ├─ TopToolbar.tsx
│  │  └─ WorkRecordsModal.tsx
│  ├─ data
│  │  ├─ captions.ts
│  │  ├─ defaultControllerStudio.ts
│  │  ├─ defaultVoiceCommands.ts
│  │  ├─ demoLibrary.ts
│  │  └─ themes.json
│  ├─ index.css
│  ├─ main.tsx
│  ├─ types
│  │  ├─ album.ts
│  │  └─ electron.d.ts
│  └─ utils
│     ├─ adjustmentLut.ts
│     ├─ autoAlbumPlanner.ts
│     ├─ bgRemoval.ts
│     ├─ brushEngine.ts
│     ├─ fileSystem.ts
│     ├─ freeTransformEngine.ts
│     ├─ googleFonts.ts
│     ├─ homography.ts
│     ├─ jpegDpi.ts
│     ├─ layoutBuilder.ts
│     ├─ maskEngine.ts
│     ├─ patchBlender.ts
│     ├─ patchWorker.ts
│     ├─ pfixEngine.ts
│     ├─ psdEngine.ts
│     ├─ selectionEngine.ts
│     ├─ shapeEngine.ts
│     ├─ skinFixEngine.ts
│     ├─ smartObjectStore.ts
│     ├─ smartSelectEngine.ts
│     └─ workRecords.ts
├─ tsconfig.json
└─ vite.config.ts

```