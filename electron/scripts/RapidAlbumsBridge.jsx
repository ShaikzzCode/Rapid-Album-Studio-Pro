/* RapidAlbum Studio — Adobe Photoshop 2025 ExtendScript (JSX) Automation Bridge
 * Invoked via COM DoJavaScriptFile with temp JSON request/response paths in arguments[].
 * ES3-compatible syntax (no let/const/arrow functions/JSON.parse) for Adobe ExtendScript.
 */
#target photoshop

(function () {
  var origRuler = app.preferences.rulerUnits;
  var origDialogs = app.displayDialogs;
  app.preferences.rulerUnits = Units.PIXELS;
  app.displayDialogs = DialogModes.NO;

  // Minimal safe JSON serializer for ExtendScript
  function jsonStr(v) {
    if (v === null || v === undefined) return 'null';
    var t = typeof v;
    if (t === 'number') return isFinite(v) ? String(v) : '0';
    if (t === 'boolean') return v ? 'true' : 'false';
    if (t === 'string') {
      return '"' + v
        .replace(/\\/g, '\\\\')
        .replace(/"/g, '\\"')
        .replace(/\r/g, '\\r')
        .replace(/\n/g, '\\n')
        .replace(/\t/g, '\\t') + '"';
    }
    if (v instanceof Array) {
      var a = [];
      for (var i = 0; i < v.length; i++) a.push(jsonStr(v[i]));
      return '[' + a.join(',') + ']';
    }
    var pairs = [];
    for (var k in v) {
      if (v.hasOwnProperty(k)) {
        pairs.push(jsonStr(String(k)) + ':' + jsonStr(v[k]));
      }
    }
    return '{' + pairs.join(',') + '}';
  }

  function readTextFile(p) {
    var f = new File(p);
    if (!f.exists) return '';
    f.encoding = 'UTF8';
    f.open('r');
    var s = f.read();
    f.close();
    return s;
  }

  function writeTextFile(p, s) {
    var f = new File(p);
    f.encoding = 'UTF8';
    f.open('w');
    f.write(s);
    f.close();
  }

  function parseJsonSafe(raw) {
    if (!raw) return {};
    // Restrict strictly to JSON syntax written by our own Electron main process
    try {
      return eval('(' + raw + ')');
    } catch (e) {
      return {};
    }
  }

  function cTID(s) { return app.charIDToTypeID(s); }
  function sTID(s) { return app.stringIDToTypeID(s); }

  function placeFileAsSmartObject(filePath) {
    var f = new File(filePath);
    if (!f.exists) return null;
    var desc = new ActionDescriptor();
    desc.putPath(cTID('null'), f);
    desc.putEnumerated(cTID('FTcs'), cTID('QCSt'), cTID('Qcsa'));
    var off = new ActionDescriptor();
    off.putUnitDouble(cTID('Hrzn'), cTID('#Pxl'), 0);
    off.putUnitDouble(cTID('Vrtc'), cTID('#Pxl'), 0);
    desc.putObject(cTID('Ofst'), cTID('Ofst'), off);
    executeAction(cTID('Plc '), desc, DialogModes.NO);
    return app.activeDocument.activeLayer;
  }

  function fitLayerToBox(layer, left, top, width, height, coverMode) {
    var b = layer.bounds;
    var curW = Number(b[2].as('px')) - Number(b[0].as('px'));
    var curH = Number(b[3].as('px')) - Number(b[1].as('px'));
    if (curW <= 0 || curH <= 0) return;
    var sx = width / curW;
    var sy = height / curH;
    var scale = coverMode ? Math.max(sx, sy) : Math.min(sx, sy);
    var pct = scale * 100;
    layer.resize(pct, pct, AnchorPosition.MIDDLECENTER);
    b = layer.bounds;
    var ncx = (Number(b[0].as('px')) + Number(b[2].as('px'))) / 2;
    var ncy = (Number(b[1].as('px')) + Number(b[3].as('px'))) / 2;
    var tcx = left + width / 2;
    var tcy = top + height / 2;
    layer.translate(tcx - ncx, tcy - ncy);
  }

  function createClipBoxLayer(doc, name, left, top, width, height, fillRgb) {
    var prev = doc.activeLayer;
    var layer = doc.artLayers.add();
    layer.name = name;
    var region = [
      [left, top],
      [left + width, top],
      [left + width, top + height],
      [left, top + height]
    ];
    doc.selection.select(region);
    var col = new SolidColor();
    col.rgb.red = fillRgb ? fillRgb[0] : 226;
    col.rgb.green = fillRgb ? fillRgb[1] : 230;
    col.rgb.blue = fillRgb ? fillRgb[2] : 236;
    doc.selection.fill(col);
    doc.selection.deselect();
    if (prev && prev.parent === doc) {
      try { layer.move(prev, ElementPlacement.PLACEBEFORE); } catch (e) {}
    }
    return layer;
  }

  function collectClipBoxes(container, out) {
    for (var i = 0; i < container.layers.length; i++) {
      var lyr = container.layers[i];
      if (lyr.typename === 'LayerSet') {
        collectClipBoxes(lyr, out);
      } else if (/^RAPID_CLIP_BOX/i.test(lyr.name)) {
        out.push(lyr);
      }
    }
  }

  function buildGridSlots(count, halfLeft, halfTop, halfW, halfH, gap) {
    var cols = 1;
    var rows = 1;
    if (count === 1) { cols = 1; rows = 1; }
    else if (count === 2) { cols = 2; rows = 1; }
    else if (count === 3) { cols = 3; rows = 1; }
    else if (count === 4) { cols = 2; rows = 2; }
    else if (count === 5 || count === 6) { cols = 3; rows = 2; }
    else if (count === 7 || count === 8) { cols = 4; rows = 2; }
    else { cols = 3; rows = 3; }

    var cellW = (halfW - gap * (cols + 1)) / cols;
    var cellH = (halfH - gap * (rows + 1)) / rows;
    var slots = [];
    for (var i = 0; i < count; i++) {
      var r = Math.floor(i / cols);
      var c = i % cols;
      slots.push({
        x: halfLeft + gap + c * (cellW + gap),
        y: halfTop + gap + r * (cellH + gap),
        w: cellW,
        h: cellH,
        isVert: cellH > cellW
      });
    }
    return slots;
  }

  function docSummary() {
    if (app.documents.length === 0) {
      return { hasDoc: false, name: '', width: 0, height: 0, dpi: 0, layerCount: 0, activeLayerName: '' };
    }
    var doc = app.activeDocument;
    var activeName = '';
    try { activeName = doc.activeLayer ? doc.activeLayer.name : ''; } catch (e) {}
    return {
      hasDoc: true,
      name: doc.name,
      width: Number(doc.width.as('px')),
      height: Number(doc.height.as('px')),
      dpi: Number(doc.resolution),
      layerCount: doc.layers.length,
      activeLayerName: activeName
    };
  }

  var reqPath = (typeof arguments !== 'undefined' && arguments.length > 0) ? String(arguments[0]) : '';
  var resPath = (typeof arguments !== 'undefined' && arguments.length > 1) ? String(arguments[1]) : '';
  var result = { ok: false, error: 'Unknown command' };

  try {
    var payload = parseJsonSafe(readTextFile(reqPath));
    var cmd = String(payload.cmd || '');

    if (cmd === 'get_active_doc_info') {
      result = { ok: true, doc: docSummary() };
    } else if (cmd === 'new_sheet') {
      var title = String(payload.title || 'RS_01');
      var wIn = Number(payload.widthIn || 36);
      var hIn = Number(payload.heightIn || 12);
      var dpi = Number(payload.dpi || 300);
      var pxW = Math.round(wIn * dpi);
      var pxH = Math.round(hIn * dpi);
      var doc = app.documents.add(pxW, pxH, dpi, title, NewDocumentMode.RGB, DocumentFill.WHITE);
      try {
        doc.guides.add(Direction.VERTICAL, pxW / 2);
      } catch (e) {}
      if (payload.savePath) {
        try {
          var saveFile = new File(String(payload.savePath));
          if (saveFile.parent && !saveFile.parent.exists) saveFile.parent.create();
          var newPsdOpts = new PhotoshopSaveOptions();
          newPsdOpts.layers = true;
          newPsdOpts.embedColorProfile = true;
          doc.saveAs(saveFile, newPsdOpts, false, Extension.LOWERCASE);
        } catch (saveErr) {}
      }
      result = { ok: true, doc: docSummary(), savedPath: payload.savePath ? String(payload.savePath) : '' };
    } else if (cmd === 'build_manual_sheet') {
      var mTitle = String(payload.title || 'RS_01');
      var mwIn = Number(payload.widthIn || 36);
      var mhIn = Number(payload.heightIn || 12);
      var mDpi = Number(payload.dpi || 300);
      var mpxW = Math.round(mwIn * mDpi);
      var mpxH = Math.round(mhIn * mDpi);
      var mDoc = app.documents.add(mpxW, mpxH, mDpi, mTitle, NewDocumentMode.RGB, DocumentFill.WHITE);
      try { mDoc.guides.add(Direction.VERTICAL, mpxW / 2); } catch (e) {}
      if (payload.bgPath) {
        try {
          var mBg = placeFileAsSmartObject(String(payload.bgPath));
          if (mBg) {
            mBg.name = 'Background';
            fitLayerToBox(mBg, 0, 0, mpxW, mpxH, true);
          }
        } catch (bgErr) {}
      }
      var mClipped = [];
      var mHalfDefs = payload.halves || [];
      for (var hi = 0; hi < mHalfDefs.length; hi++) {
        var hDef = mHalfDefs[hi];
        var hSide = String(hDef.side || (hi === 0 ? 'left' : 'right'));
        var hW = mpxW / 2;
        var hX = hSide === 'right' ? hW : 0;
        var hImgs = hDef.imagePaths || [];
        var hBoxes = [];
        var hPath = String(hDef.layoutPath || '');
        var hFile = hPath ? new File(hPath) : null;
        if (hFile && hFile.exists) {
          var hSrc = app.open(hFile);
          var hSrcW = Number(hSrc.width.as('px'));
          var hSrcH = Number(hSrc.height.as('px'));
          var hSet = mDoc.layerSets.add();
          hSet.name = 'RapidLayout_' + hSide + '_' + hFile.name.replace(/\.psd$/i, '');
          app.activeDocument = hSrc;
          for (var hli = hSrc.layers.length - 1; hli >= 0; hli--) {
            var hl = hSrc.layers[hli];
            if (hl.isBackgroundLayer) continue;
            try { hl.duplicate(hSet, ElementPlacement.INSIDE); } catch (e) {}
          }
          hSrc.close(SaveOptions.DONOTSAVECHANGES);
          app.activeDocument = mDoc;
          var hScale = Math.min(hW / Math.max(1, hSrcW), mpxH / Math.max(1, hSrcH)) * 100;
          if (Math.abs(hScale - 100) > 0.5) hSet.resize(hScale, hScale, AnchorPosition.TOPLEFT);
          var hgb = hSet.bounds;
          var hgcx = (Number(hgb[0].as('px')) + Number(hgb[2].as('px'))) / 2;
          var hgcy = (Number(hgb[1].as('px')) + Number(hgb[3].as('px'))) / 2;
          hSet.translate(hX + hW / 2 - hgcx, mpxH / 2 - hgcy);
          collectClipBoxes(hSet, hBoxes);
        } else {
          var hCount = Number(hDef.builderCount || hImgs.length || 0);
          if (hCount <= 0) continue;
          var hGap = Math.max(24, Math.round(mpxH * 0.018));
          var hSlots = buildGridSlots(hCount, hX, 0, hW, mpxH, hGap);
          for (var hsi = 0; hsi < hSlots.length; hsi++) {
            var hs = hSlots[hsi];
            var hName = 'RAPID_CLIP_BOX_' + (hs.isVert ? 'V_' : 'H_') + (hsi + 1);
            hBoxes.push(createClipBoxLayer(mDoc, hName, hs.x, hs.y, hs.w, hs.h));
          }
        }
        for (var hci = 0; hci < hBoxes.length && hci < hImgs.length; hci++) {
          var hBox = hBoxes[hci];
          var hImgPath = String(hImgs[hci] || '');
          if (!hImgPath) continue;
          var hbb = hBox.bounds;
          var hbx = Number(hbb[0].as('px'));
          var hby = Number(hbb[1].as('px'));
          var hbw = Number(hbb[2].as('px')) - hbx;
          var hbh = Number(hbb[3].as('px')) - hby;
          mDoc.activeLayer = hBox;
          var hPlaced = placeFileAsSmartObject(hImgPath);
          if (hPlaced) {
            hPlaced.move(hBox, ElementPlacement.PLACEBEFORE);
            fitLayerToBox(hPlaced, hbx, hby, hbw, hbh, true);
            hPlaced.grouped = true;
            mClipped.push(hImgPath);
          }
        }
      }
      if (payload.savePath) {
        try {
          var msFile = new File(String(payload.savePath));
          if (msFile.parent && !msFile.parent.exists) msFile.parent.create();
          var msOpts = new PhotoshopSaveOptions();
          msOpts.layers = true;
          msOpts.embedColorProfile = true;
          mDoc.saveAs(msFile, msOpts, false, Extension.LOWERCASE);
        } catch (msErr) {}
      }
      result = { ok: true, clippedPaths: mClipped, doc: docSummary(), savedPath: payload.savePath ? String(payload.savePath) : '' };
    } else if (cmd === 'open_psd') {
      var psdPath = String(payload.filePath || '');
      var psdFile = new File(psdPath);
      if (!psdFile.exists) {
        result = { ok: false, error: 'PSD file not found: ' + psdPath };
      } else {
        app.open(psdFile);
        result = { ok: true, doc: docSummary() };
      }
    } else if (cmd === 'builder_layout') {
      if (app.documents.length === 0) {
        app.documents.add(36 * 300, 12 * 300, 300, 'RS_01', NewDocumentMode.RGB, DocumentFill.WHITE);
      }
      var bDoc = app.activeDocument;
      var dw = Number(bDoc.width.as('px'));
      var dh = Number(bDoc.height.as('px'));
      var side = String(payload.side || 'left');
      var count = Math.max(1, Math.min(9, Number(payload.count || 4)));
      var halfW = dw / 2;
      var halfLeft = side === 'right' ? halfW : 0;
      var gap = Math.max(20, Math.round(dw * 0.006));
      var slots = buildGridSlots(count, halfLeft, 0, halfW, dh, gap);
      var created = [];
      for (var si = 0; si < slots.length; si++) {
        var s = slots[si];
        var boxName = s.isVert ? ('RAPID_CLIP_BOX_V_' + (si + 1)) : ('RAPID_CLIP_BOX_' + (si + 1));
        var boxLayer = createClipBoxLayer(bDoc, boxName, s.x, s.y, s.w, s.h, [224, 228, 236]);
        created.push(boxLayer.name);
      }
      result = { ok: true, created: created, doc: docSummary() };
    } else if (cmd === 'apply_layout') {
      var layoutPath = String(payload.filePath || '');
      var lFile = new File(layoutPath);
      if (!lFile.exists) {
        result = { ok: false, error: 'Layout PSD not found: ' + layoutPath };
      } else {
        if (app.documents.length === 0) {
          app.documents.add(36 * 300, 12 * 300, 300, 'RS_01', NewDocumentMode.RGB, DocumentFill.WHITE);
        }
        var targetDoc = app.activeDocument;
        var tw = Number(targetDoc.width.as('px'));
        var th = Number(targetDoc.height.as('px'));
        var tSide = String(payload.side || 'left');
        var srcDoc = app.open(lFile);
        var srcW = Number(srcDoc.width.as('px'));
        var srcH = Number(srcDoc.height.as('px'));
        var grpName = 'RapidLayout_' + tSide + '_' + lFile.name.replace(/\.psd$/i, '');
        var targetSet = targetDoc.layerSets.add();
        targetSet.name = grpName;
        // Duplicate layers into target document group
        app.activeDocument = srcDoc;
        for (var li = srcDoc.layers.length - 1; li >= 0; li--) {
          var srcLyr = srcDoc.layers[li];
          if (srcLyr.isBackgroundLayer) continue;
          try {
            srcLyr.duplicate(targetSet, ElementPlacement.INSIDE);
          } catch (e) {}
        }
        srcDoc.close(SaveOptions.DONOTSAVECHANGES);
        app.activeDocument = targetDoc;
        // Fit group into left/right half
        var halfWidth = tw / 2;
        var targetX = tSide === 'right' ? halfWidth : 0;
        var fitScale = Math.min(halfWidth / Math.max(1, srcW), th / Math.max(1, srcH)) * 100;
        if (Math.abs(fitScale - 100) > 0.5) {
          targetSet.resize(fitScale, fitScale, AnchorPosition.TOPLEFT);
        }
        var gb = targetSet.bounds;
        var gcx = (Number(gb[0].as('px')) + Number(gb[2].as('px'))) / 2;
        var gcy = (Number(gb[1].as('px')) + Number(gb[3].as('px'))) / 2;
        targetSet.translate(targetX + halfWidth / 2 - gcx, th / 2 - gcy);

        var clippedPaths = [];
        if (payload.autoClip && payload.imagePaths && payload.imagePaths.length > 0) {
          var boxes = [];
          collectClipBoxes(targetSet, boxes);
          var clipCount = Math.min(boxes.length, payload.imagePaths.length);
          for (var ci = 0; ci < clipCount; ci++) {
            var box = boxes[ci];
            var imgP = String(payload.imagePaths[ci] || '');
            if (!imgP) continue;
            var bb = box.bounds;
            var bx = Number(bb[0].as('px'));
            var by = Number(bb[1].as('px'));
            var bw = Number(bb[2].as('px')) - bx;
            var bh = Number(bb[3].as('px')) - by;
            targetDoc.activeLayer = box;
            var placed = placeFileAsSmartObject(imgP);
            if (placed) {
              placed.move(box, ElementPlacement.PLACEBEFORE);
              fitLayerToBox(placed, bx, by, bw, bh, true);
              placed.grouped = true;
              clippedPaths.push(imgP);
            }
          }
        }
        result = { ok: true, clippedPaths: clippedPaths, doc: docSummary() };
      }
    } else if (cmd === 'fill_images') {
      if (app.documents.length === 0) {
        result = { ok: false, error: 'Open or create a sheet in Photoshop first.' };
      } else {
        var fDoc = app.activeDocument;
        var fBoxes = [];
        collectClipBoxes(fDoc, fBoxes);
        var used = [];
        var paths = payload.imagePaths || [];
        var startIdx = 0;
        if (fDoc.activeLayer && /^RAPID_CLIP_BOX/i.test(fDoc.activeLayer.name)) {
          var activeB = fDoc.activeLayer;
          var ab = activeB.bounds;
          var ax = Number(ab[0].as('px'));
          var ay = Number(ab[1].as('px'));
          var aw = Number(ab[2].as('px')) - ax;
          var ah = Number(ab[3].as('px')) - ay;
          if (paths.length > 0) {
            var p0 = placeFileAsSmartObject(String(paths[0]));
            if (p0) {
              p0.move(activeB, ElementPlacement.PLACEBEFORE);
              fitLayerToBox(p0, ax, ay, aw, ah, true);
              p0.grouped = true;
              used.push(String(paths[0]));
              startIdx = 1;
            }
          }
        }
        for (var fi = startIdx; fi < paths.length && fi < fBoxes.length; fi++) {
          var fBox = fBoxes[fi];
          var fb = fBox.bounds;
          var fx = Number(fb[0].as('px'));
          var fy = Number(fb[1].as('px'));
          var fw = Number(fb[2].as('px')) - fx;
          var fh = Number(fb[3].as('px')) - fy;
          fDoc.activeLayer = fBox;
          var fp = placeFileAsSmartObject(String(paths[fi]));
          if (fp) {
            fp.move(fBox, ElementPlacement.PLACEBEFORE);
            fitLayerToBox(fp, fx, fy, fw, fh, true);
            fp.grouped = true;
            used.push(String(paths[fi]));
          }
        }
        result = { ok: true, usedPaths: used, doc: docSummary() };
      }
    } else if (cmd === 'apply_background') {
      if (app.documents.length === 0) {
        result = { ok: false, error: 'Open or create a sheet in Photoshop first.' };
      } else {
        var bgDoc = app.activeDocument;
        var bgPath = String(payload.filePath || '');
        var bgLayer = placeFileAsSmartObject(bgPath);
        if (!bgLayer) {
          result = { ok: false, error: 'Background file not found: ' + bgPath };
        } else {
          bgLayer.name = 'Background';
          fitLayerToBox(bgLayer, 0, 0, Number(bgDoc.width.as('px')), Number(bgDoc.height.as('px')), true);
          try {
            var bottom = bgDoc.layers[bgDoc.layers.length - 1];
            if (bottom && bottom !== bgLayer && !bottom.isBackgroundLayer) {
              bgLayer.move(bottom, ElementPlacement.PLACEAFTER);
            } else if (bottom && bottom.isBackgroundLayer) {
              bgLayer.move(bottom, ElementPlacement.PLACEBEFORE);
            }
          } catch (e) {}
          result = { ok: true, doc: docSummary() };
        }
      }
    } else if (cmd === 'undo') {
      executeAction(sTID('undo'), undefined, DialogModes.NO);
      result = { ok: true, doc: docSummary() };
    } else if (cmd === 'redo') {
      executeAction(sTID('redo'), undefined, DialogModes.NO);
      result = { ok: true, doc: docSummary() };
    } else if (cmd === 'delete_layer') {
      if (app.documents.length > 0 && app.activeDocument.activeLayer) {
        try {
          if (!app.activeDocument.activeLayer.isBackgroundLayer) {
            app.activeDocument.activeLayer.remove();
          }
        } catch (e) {}
      }
      result = { ok: true, doc: docSummary() };
    } else if (cmd === 'save_active') {
      if (app.documents.length > 0) {
        var sDoc = app.activeDocument;
        if (payload.outputPath) {
          var psdOpts = new PhotoshopSaveOptions();
          psdOpts.layers = true;
          psdOpts.embedColorProfile = true;
          sDoc.saveAs(new File(String(payload.outputPath)), psdOpts, false, Extension.LOWERCASE);
        } else {
          sDoc.save();
        }
      }
      result = { ok: true, doc: docSummary() };
    }
  } catch (err) {
    result = { ok: false, error: String(err && err.message ? err.message : err) };
  } finally {
    app.preferences.rulerUnits = origRuler;
    app.displayDialogs = origDialogs;
    if (resPath) {
      writeTextFile(resPath, jsonStr(result));
    }
  }
})();
