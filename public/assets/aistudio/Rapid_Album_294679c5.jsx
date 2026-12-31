// Rapid Album Panel
#target photoshop
#targetengine "rapidAlbumFizal"

// =========================
// Global cache + progress
// =========================
var imageCache = imageCache || {};   // key: file.fsName -> {width, height, orientation}
var progress = null;               // {win, bar, text, update(), close()}
var progressStep = 0;
var progressTotal = 0;



function openProgress(title, total) {
    closeProgress();
    var win = new Window("palette", title || "Working...", undefined, { closeButton: false });
    win.orientation = "column";
    win.alignChildren = "fill";
    var text = win.add("statictext", undefined, "Starting...");
    var bar = win.add("progressbar", undefined, 0, Math.max(1, total || 1));
    bar.preferredSize = [320, 18];
    win.show();
    progress = {
        win: win,
        bar: bar,
        text: text,
        update: function (step, label) {
            try {
                this.bar.value = Math.min(step, this.bar.maxvalue);
                var pct = Math.round((this.bar.value / this.bar.maxvalue) * 100);
                this.text.text = (label ? (label + " — ") : "") + pct + "%  (" + this.bar.value + "/" + this.bar.maxvalue + ")";
                this.win.update();
            } catch (e) { }
        },
        close: function () { try { this.win.close(); } catch (e) { } }
    };
    progressStep = 0;
    progressTotal = Math.max(1, total || 1);
}
function closeProgress() { if (progress) { try { progress.close(); } catch (e) { } } progress = null; }

// Use this at the top of big functions
function beginProgressFor(images, title) {
    var total = (images && images.length) ? images.length : 1;
    openProgress(title, total);
}

// Orientation cache (opens a file only once per unique path)
function getOrientationsFromCache(images) {
    var out = [];
    for (var i = 0; i < images.length; i++) {
        var f = images[i];
        var key = f.fsName;
        var info = imageCache[key];
        if (!info) {
            try {
                var d = open(f);
                var iw = d.width.as("px");
                var ih = d.height.as("px");
                d.close(SaveOptions.DONOTSAVECHANGES);
                info = { width: iw, height: ih, orientation: ih > iw ? "portrait" : "landscape" };
                imageCache[key] = info;
            } catch (e) {
                info = { width: 1, height: 1, orientation: "landscape" };
                imageCache[key] = info;
            }
        }
        out.push(info.orientation);
    }
    return out;
}


function rapidAlbumFizalMain() {
    // var win = new Window("palette", "📌Rapid Album by Fizal Shaikzz - 2025", undefined);
    var win = new Window("palette", "⚡Rapid Album - 2025", undefined);
    win.orientation = "column";
    win.alignChildren = "fill";
    win.spacing = 0;
    win.margins = 10;
    win.preferredSize.width = 200;
    // Set background color (light gray)
    win.graphics.backgroundColor = win.graphics.newBrush(win.graphics.BrushType.SOLID_COLOR, [0.2, 0.2, 0.2]); // RGB in 0–1


    // ---------- TAB PANEL ----------
    var tabPanel = win.add("tabbedpanel");
    // tabPanel.alignChildren = ["fill", "fill"];
    tabPanel.margins = 0;
    tabPanel.spacing = 0;

    // --- Home Tab ---
    var homeTab = tabPanel.add("tab", undefined, "Home");
    homeTab.orientation = "column";
    homeTab.alignChildren = ["fill", "top"];
    homeTab.margins = 0;
    homeTab.spacing = 2;


    // --- More Sizes Tab ---
    var moreTab = tabPanel.add("tab", undefined, "Settings");
    moreTab.orientation = "column";
    moreTab.alignChildren = ["fill", "top"];
    moreTab.margins = 0;
    moreTab.spacing = 2;

    // AUTO code started here...
    ////////////////////////////////////////////////////////////////////////////////////////////////
    // === ⚡ Rapid Auto Album Tab ===
    var autoTab = tabPanel.add("tab", undefined, "⚡ Rapid Album");
    autoTab.orientation = "column";
    autoTab.alignChildren = ["fill", "top"];
    autoTab.margins = 10;

    // --- Sheet count input ---
    var sheetsGroupControl = autoTab.add("group");
    sheetsGroupControl.orientation = "row";
    sheetsGroupControl.alignChildren = ["left", "center"];
    sheetsGroupControl.spacing = 6;

    sheetsGroupControl.add("statictext", undefined, "Number of Sheets:");
    var sheetsInput = sheetsGroupControl.add("edittext", undefined, "1");
    sheetsInput.characters = 3;

    // Pick folder button
    var pickBtn = autoTab.add("button", undefined, "📁 Pick Images Folder");
    var folderInfo = autoTab.add("statictext", undefined, "No folder selected");

    // Container for dynamic sheet rows
    var sheetsGroup = autoTab.add("group");
    sheetsGroup.orientation = "column";
    sheetsGroup.alignChildren = ["fill", "top"];
    sheetsGroup.spacing = 4;

    // Track data
    var allFiles = [];
    var allFilesWithOrient = [];
    var sheetRows = [];

    // Helper: sanitize input → only digits
    function cleanNumberField(field) {
        var v = field.text.replace(/[^\d]/g, "");
        if (v === "") v = "0";
        field.text = v;
        return parseInt(v, 10) || 0;
    }

    // Helper: get orientation counts for precomputed files
    function getOrientationCounts(files) {
        var landscape = 0, portrait = 0;
        for (var i = 0; i < files.length; i++) {
            if (files[i].orientation === "L") landscape++;
            else portrait++;
        }
        return { L: landscape, P: portrait };
    }

    // Update orientation labels
    function updateOrientationLabels(sheetIndex) {
        var row = sheetRows[sheetIndex];
        if (!row.group) return;

        var start = 0;
        for (var k = 0; k < sheetIndex; k++) {
            start += cleanNumberField(sheetRows[k].left) + cleanNumberField(sheetRows[k].right);
        }

        var leftCount = cleanNumberField(row.left);
        var rightCount = cleanNumberField(row.right);

        var leftFiles = allFilesWithOrient.slice(start, start + leftCount);
        var rightFiles = allFilesWithOrient.slice(start + leftCount, start + leftCount + rightCount);

        var leftOrient = getOrientationCounts(leftFiles);
        var rightOrient = getOrientationCounts(rightFiles);

        row.leftOrient.text = "(L:" + leftOrient.L + " P:" + leftOrient.P + ")";
        row.rightOrient.text = "(L:" + rightOrient.L + " P:" + rightOrient.P + ")";
    }

    // Rebalance totals (from changed sheet onwards)
    function rebalanceTotals(changedIndex) {
        var totalImages = allFilesWithOrient.length;
        var totalSheets = cleanNumberField(sheetsInput);
        if (totalSheets < 1) totalSheets = 1;

        // Count images used up to changed sheet
        var usedUpTo = 0;
        for (var i = 0; i <= changedIndex; i++) {
            usedUpTo += cleanNumberField(sheetRows[i].left) + cleanNumberField(sheetRows[i].right);
            updateOrientationLabels(i);
        }

        var remaining = totalImages - usedUpTo;

        // Redistribute across later sheets
        for (var j = changedIndex + 1; j < sheetRows.length; j++) {
            if (remaining <= 0) {
                sheetRows[j].left.text = "0";
                sheetRows[j].right.text = "0";
            } else {
                var takeLeft = Math.min(4, remaining);
                var takeRight = Math.min(9 - takeLeft, remaining - takeLeft);
                if (takeLeft + takeRight > remaining) takeRight = remaining - takeLeft;

                sheetRows[j].left.text = String(takeLeft);
                sheetRows[j].right.text = String(takeRight);

                remaining -= (takeLeft + takeRight);
            }
            updateOrientationLabels(j);
        }

        autoTab.layout.layout(true);
        win.layout.layout(true);
    }

    // Build sheet rows
    function buildSheets(filesWithOrient) {
        allFilesWithOrient = [];
        allFiles = [];

        for (var i = 0; i < filesWithOrient.length; i++) {
            if (filesWithOrient[i] && filesWithOrient[i].file) {
                allFilesWithOrient.push(filesWithOrient[i]);
                allFiles.push(filesWithOrient[i].file);
            }
        }

        sheetRows = [];

        // clear old UI
        while (sheetsGroup.children.length) sheetsGroup.children[0].remove();

        var totalSheets = cleanNumberField(sheetsInput);
        if (totalSheets < 1) totalSheets = 1;

        for (var i = 0; i < totalSheets; i++) {
            var g = sheetsGroup.add("group");
            g.orientation = "row";
            g.spacing = 6;

            g.add("statictext", undefined, (i + 1)); // Sheet number

            // Left
            g.add("statictext", undefined, "Left:");
            var leftInput = g.add("edittext", undefined, "0");
            leftInput.characters = 3;
            var leftOrientLabel = g.add("statictext", undefined, "");

            // Right
            g.add("statictext", undefined, "Right:");
            var rightInput = g.add("edittext", undefined, "0");
            rightInput.characters = 3;
            var rightOrientLabel = g.add("statictext", undefined, "");

            var createBtn = g.add("button", undefined, "Create");

            // Save in sheetRows
            sheetRows.push({
                left: leftInput,
                right: rightInput,
                leftOrient: leftOrientLabel,
                rightOrient: rightOrientLabel,
                group: g
            });

            // Live update + rebalance when input changes
            (function (idx) {
                sheetRows[idx].left.onChange = sheetRows[idx].right.onChange = function () {
                    rebalanceTotals(idx);
                };
            })(i);

            // Event: Create this sheet
            (function (sheetIndex, lInput, rInput) {
                createBtn.onClick = function () {
                    var leftCount = cleanNumberField(lInput);
                    var rightCount = cleanNumberField(rInput);

                    if (leftCount + rightCount === 0) return;

                    var start = 0;
                    for (var k = 0; k < sheetIndex; k++) {
                        start += cleanNumberField(sheetRows[k].left) + cleanNumberField(sheetRows[k].right);
                    }

                    var slice = [];
                    for (var s = start; s < start + leftCount + rightCount && s < allFilesWithOrient.length; s++) {
                        slice.push(allFilesWithOrient[s].file);
                    }

                    if (leftCount > 0) autoArrangeAndClip("left", slice.slice(0, leftCount));
                    if (rightCount > 0) autoArrangeAndClip("right", slice.slice(leftCount));
                };
            })(i, leftInput, rightInput);
        }

        // Initial distribution
        rebalanceTotals(0);
    }

    // Pick folder
    pickBtn.onClick = function () {
        var folder = Folder.selectDialog("Select Images Folder");
        if (!folder) return;

        var files = folder.getFiles(/\.(jpg|jpeg|png|tif)$/i);
        files.sort(function (a, b) {
            return a.name.toLowerCase() > b.name.toLowerCase() ? 1 : -1;
        });

        if (files.length === 0) { alert("⚠️ No images found."); return; }

        folderInfo.text = "Picked folder of: " + files.length + " images";

        // precompute orientations once
        var filesWithOrient = [];
        for (var i = 0; i < files.length; i++) {
            var doc = app.open(files[i]);
            var orient = doc.width > doc.height ? "L" : "P";
            doc.close(SaveOptions.DONOTSAVECHANGES);
            filesWithOrient.push({ file: files[i], orientation: orient });
        }

        buildSheets(filesWithOrient);
    };

    // Update sheets dynamically when user changes sheet count
    sheetsInput.onChange = function () {
        if (allFilesWithOrient.length > 0) buildSheets(allFilesWithOrient);
    };
    ////////////////////////////////////////////////////////////////////////////////////////



    // --- Passport Tab ---
    var passportTab = tabPanel.add("tab", undefined, "Passport");
    passportTab.orientation = "column";
    passportTab.alignChildren = ["fill", "top"];
    passportTab.margins = 10;
    passportTab.spacing = 8;

    // Title
    var passportTitle = passportTab.add("statictext", undefined, "📸 Passport Photo Generator");
    passportTitle.graphics.font = ScriptUI.newFont("Arial", "BOLD", 14);

    // === Sizes Section ===
    var sizeGroup = passportTab.add("panel", undefined, "Select Size");
    sizeGroup.orientation = "column";
    sizeGroup.alignChildren = ["left", "top"];
    sizeGroup.margins = 10;
    sizeGroup.spacing = 4;

    var rb_USA = sizeGroup.add("radiobutton", undefined, "USA/India (2x2 in / 51x51mm)");
    var rb_EU = sizeGroup.add("radiobutton", undefined, "EU/UK (35x45 mm)");
    var rb_CAN = sizeGroup.add("radiobutton", undefined, "Canada/Brazil (50x70 mm)");
    var rb_CHN = sizeGroup.add("radiobutton", undefined, "China (33x48 mm)");
    var rb_JPN = sizeGroup.add("radiobutton", undefined, "Japan (45x45 mm)");

    rb_USA.value = true; // default

    // === Rows & Columns ===
    var inputGroup = passportTab.add("group");
    inputGroup.orientation = "row";
    inputGroup.alignChildren = ["left", "center"];

    inputGroup.add("statictext", undefined, "Columns:");
    var colInput = inputGroup.add("edittext", undefined, "3");
    colInput.characters = 4;

    inputGroup.add("statictext", undefined, "Rows:");
    var rowInput = inputGroup.add("edittext", undefined, "4");
    rowInput.characters = 4;

    // === Start Button ===
    var btnStartPassport = passportTab.add("button", undefined, "▶️ Create Passport Sheet");
    btnStartPassport.preferredSize.width = 200;

    // ================= Process =================
    btnStartPassport.onClick = function () {
        var cols = parseInt(colInput.text, 10);
        var rows = parseInt(rowInput.text, 10);
        if (isNaN(cols) || isNaN(rows) || cols <= 0 || rows <= 0) {
            alert("⚠️ Enter valid numbers for columns and rows.");
            return;
        }

        var dpi = 300;
        var pxPerInch = dpi;

        // === Pick Size (in pixels at 300dpi) ===
        var pw, ph;
        if (rb_USA.value) { pw = 2 * pxPerInch; ph = 2 * pxPerInch; }           // 2x2 in
        else if (rb_EU.value) { pw = Math.round(35 / 25.4 * pxPerInch); ph = Math.round(45 / 25.4 * pxPerInch); }
        else if (rb_CAN.value) { pw = Math.round(50 / 25.4 * pxPerInch); ph = Math.round(70 / 25.4 * pxPerInch); }
        else if (rb_CHN.value) { pw = Math.round(33 / 25.4 * pxPerInch); ph = Math.round(48 / 25.4 * pxPerInch); }
        else if (rb_JPN.value) { pw = Math.round(45 / 25.4 * pxPerInch); ph = Math.round(45 / 25.4 * pxPerInch); }

        var gap = 38; // px between photos
        var margin = 38; // outer margin

        // === Final sheet size ===
        var sheetW = (cols * pw) + ((cols - 1) * gap) + (2 * margin);
        var sheetH = (rows * ph) + ((rows - 1) * gap) + (2 * margin);

        // === Create PSD with that exact size ===
        var doc = app.documents.add(UnitValue(sheetW, "px"), UnitValue(sheetH, "px"), dpi, "Passport Sheet");
        var group = doc.layerSets.add();
        group.name = "Passport Photos";

        // === Ask user for one photo ===
        var photoFile = File.openDialog("Pick a photo for passport sheet", "*.jpg;*.png;*.jpeg");
        if (!photoFile) {
            alert("⚠️ No photo selected.");
            return;
        }

        // Place photo as smart object once
        placeFile(photoFile);
        var placedLayer = doc.activeLayer;
        placedLayer.name = "Source Photo";

        // Hide original
        placedLayer.visible = false;

        // === Generate rectangles and duplicate photo ===
        var idx = 1;
        for (var r = 0; r < rows; r++) {
            for (var c = 0; c < cols; c++) {
                var x = margin + c * (pw + gap);
                var y = margin + r * (ph + gap);

                // Create rectangle shape
                var rect = makeShapeRect(x, y, pw, ph, "Mask " + idx);
                rect.move(group, ElementPlacement.PLACEATEND);

                // Duplicate photo into place
                var photoCopy = placedLayer.duplicate();
                photoCopy.visible = true;
                photoCopy.move(rect, ElementPlacement.PLACEBEFORE);

                // Resize photoCopy to fit rectangle
                fitLayerToRect(photoCopy, x, y, pw, ph);

                // Clip
                photoCopy.grouped = true;

                idx++;
            }
        }

        alert("✅ Passport sheet created with " + (rows * cols) + " photos.");
    };

    // === Helpers ===
    function makeShapeRect(x, y, w, h, name) {
        var doc = app.activeDocument;
        var shapeRef = doc.pathItems.rectangle(y + h, x, w, h);
        shapeRef.name = name;
        var shapeLayer = doc.artLayers.add();
        doc.selection.select(shapeRef.subPathItems[0].pathPoints.map(function (pt) { return [pt.anchor[0], pt.anchor[1]]; }));
        doc.selection.fill(app.foregroundColor);
        doc.selection.deselect();
        shapeRef.remove();
        shapeLayer.name = name;
        return shapeLayer;
    }

    function placeFile(file) {
        var desc = new ActionDescriptor();
        desc.putPath(charIDToTypeID('null'), file);
        executeAction(charIDToTypeID('Plc '), desc, DialogModes.NO);
    }

    function fitLayerToRect(layer, x, y, w, h) {
        var b = layer.bounds;
        var lw = b[2].as("px") - b[0].as("px");
        var lh = b[3].as("px") - b[1].as("px");

        var scaleX = (w / lw) * 100;
        var scaleY = (h / lh) * 100;
        var scale = Math.max(scaleX, scaleY);

        layer.resize(scale, scale, AnchorPosition.MIDDLECENTER);
        layer.translate(x - layer.bounds[0].as("px"), y - layer.bounds[1].as("px"));
    }

    // ======================================================
    // 🖼️ Frames Section
    // ======================================================

    // --- Frames Panel ---
    var framesPanel = autoTab.add("panel", undefined, "Frames:");
    framesPanel.orientation = "column";
    framesPanel.alignChildren = ["fill", "top"];
    // SIZES               L , T , R , B
    framesPanel.margins = [0, 10, 0, 0];
    framesPanel.spacing = 0;

    // ---------- Row 1 ----------
    var framesRow1 = framesPanel.add("group");
    framesRow1.orientation = "row";
    framesRow1.alignChildren = ["fill", "center"];
    framesRow1.spacing = 0;

    // ---------- Row 2 ----------
    var framesRow2 = framesPanel.add("group");
    framesRow2.orientation = "row";
    framesRow2.alignChildren = ["fill", "center"];
    framesRow2.spacing = 0;

    // ======================================================
    // Helper Function → Create Document
    // ======================================================
    function createFrameDocument(wInch, hInch, docName) {

        var dpi = 300;

        // Save current ruler units
        var oldUnits = app.preferences.rulerUnits;
        app.preferences.rulerUnits = Units.INCHES;

        // Create white background document
        var doc = app.documents.add(
            UnitValue(wInch, "in"),
            UnitValue(hInch, "in"),
            dpi,
            docName,
            NewDocumentMode.RGB,
            DocumentFill.WHITE
        );

        // Restore units
        app.preferences.rulerUnits = oldUnits;

        return doc;
    }

    // ======================================================
    // Frame Buttons
    // ======================================================

    // ---------- Row 1 ----------
    var frbt1 = framesRow1.add("button", undefined, "12 x 18");
    var frbt2 = framesRow1.add("button", undefined, "18 x 12");
    var frbt3 = framesRow1.add("button", undefined, "12 x 10");

    // ---------- Row 2 ----------
    var frbt4 = framesRow2.add("button", undefined, "16 x 20");
    var frbt5 = framesRow2.add("button", undefined, "20 x 24");
    var frbt6 = framesRow2.add("button", undefined, "20 x 30");
    var frbt7 = framesRow2.add("button", undefined, "30 x 40");

    // ======================================================
    // Button Sizes
    // ======================================================

    var allFrameButtons = [
        frbt1, frbt2, frbt3,
        frbt4, frbt5, frbt6, frbt7
    ];

    for (var i = 0; i < allFrameButtons.length; i++) {
        allFrameButtons[i].preferredSize.width = 90;
        allFrameButtons[i].preferredSize.height = 28;
    }

    // ======================================================
    // Button Click Events
    // ======================================================

    frbt1.onClick = function () {
        createFrameDocument(12, 18, "12x18 Frame");
    };

    frbt2.onClick = function () {
        createFrameDocument(18, 12, "18x12 Frame");
    };

    frbt3.onClick = function () {
        createFrameDocument(12, 10, "12x10 Frame");
    };

    frbt4.onClick = function () {
        createFrameDocument(16, 20, "16x20 Frame");
    };

    frbt5.onClick = function () {
        createFrameDocument(20, 24, "20x24 Frame");
    };

    frbt6.onClick = function () {
        createFrameDocument(20, 30, "20x30 Frame");
    };

    frbt7.onClick = function () {
        createFrameDocument(30, 40, "30x40 Frame");
    };







    // Make sure first tab is active
    // tabPanel.selection = homeTab;
    // tabPanel.selection = moreTab;
    // tabPanel.selection = autoTab;
















    // AUTO code ended here...

    var selectMovePanel = homeTab.add("panel", undefined, "Select Images & Move Images");
    selectMovePanel.orientation = "row";
    selectMovePanel.alignChildren = ["fill", "top"];
    selectMovePanel.spacing = 0;


    // Move your existing buttons/input to Home tab
    var selectBtn = selectMovePanel.add("button", undefined, "📁 Select Images");
    selectBtn.margin = 0;
    selectBtn.graphics.foregroundColor = selectBtn.graphics.newPen(
        selectBtn.graphics.PenType.SOLID_COLOR,
        [0.5, 0.9, 0],
        1
    );

    // --- Button to move selected images to 'Used' folder ---
    var moveUsedBtn = selectMovePanel.add("button", undefined, "📂 Move to Used");
    moveUsedBtn.helpTip = "Move selected images to 'Used' folder";
    moveUsedBtn.margin = 0;
    moveUsedBtn.graphics.foregroundColor = selectBtn.graphics.newPen(
        selectBtn.graphics.PenType.SOLID_COLOR,
        [0.5, 0.9, 0.9],
        1
    );
    moveUsedBtn.enabled = false;   // <--- disable at startup






    ////////////////////////////////////////////////////////////////////////



    // ===================== IMAGE FOLDER MANAGEMENT =====================
    var allFolderImages = [];       // All images in loaded folder
    var selectedImages = [];        // Currently selected subset
    var currentFolder = null;       // Store loaded folder for reloading
    var usedImages = []; // ✅ track images that were actually used



    // User input for number of images
    var userInputGroup = homeTab.add("group");
    userInputGroup.orientation = "row";
    userInputGroup.alignChildren = ["fill", "center"];
    userInputGroup.spacing = 1;


    var loadFolderBtn = userInputGroup.add("button", undefined, "📂 Load Folder of Images");
    loadFolderBtn.graphics.foregroundColor = selectBtn.graphics.newPen(
        selectBtn.graphics.PenType.SOLID_COLOR,
        [0.5, 0.9, 0],
        1
    );
    // userInputGroup.add("statictext", undefined, "Images to use:");
    var imageCountInput = userInputGroup.add("edittext", undefined, "0");
    imageCountInput.characters = 5;
    imageCountInput.preferredSize.width = 50;

    // Move Used button
    var moveUsedBtnF = userInputGroup.add("button", undefined, "➡ Move Used");
    moveUsedBtnF.preferredSize.width = 100;
    moveUsedBtnF.enabled = false;   // <--- disable at startup

    // Status text for count
    var imageCountText = homeTab.add("statictext", undefined, "Using Images : 0");
    imageCountText.graphics.font = ScriptUI.newFont("Arial", "BOLD", 12);
    imageCountText.preferredSize.width = 200;
    imageCountText.graphics.foregroundColor = selectBtn.graphics.newPen(
        selectBtn.graphics.PenType.SOLID_COLOR,
        [1, 0.5, 0],
        1
    );

    // ===================== FUNCTIONS =====================


    // Image Picker start//
    selectBtn.onClick = function () {
        imageCountInput.text = 0;
        moveUsedBtnF.enabled = false;
        var files = File.openDialog(
            "Select image(s)",
            "Images:*.jpg;*.jpeg;*.png;*.tif",
            true
        );

        if (files && files.length > 0) {
            // Make sure it's an array
            if (!(files instanceof Array)) {
                files = [files];
            }
            selectedImages = files;

            // Detect once + cache
            var orientations = detectOrientationsOnce(selectedImages);
            var split = splitByOrientationCached(selectedImages);

            var total = selectedImages.length;
            var nL = split.landscape.length;
            var nP = split.portrait.length;

            // ✅ Update UI
            imageCountText.text = "Images selected: " + total + "   (L: " + nL + ", P: " + nP + ")";
            statusText.text = "✅ Images loaded.";

            // ✅ Enable Move Used button if we have images
            moveUsedBtn.enabled = total > 0;

        } else {
            selectedImages = [];
            imageCountText.text = "Images selected: 0";
            statusText.text = "⚠️ No images selected.";

            // ❌ Disable Move Used button
            moveUsedBtn.enabled = false;
        }
    };


    // ================= Move Used Images =================
    // moveUsedBtn.onClick = function () {
    //     if (!selectedImages || selectedImages.length === 0) {
    //         alert("⚠️ No selected images to move.");
    //         return;
    //     }

    //     // Get folder from first selected image
    //     var firstFile = selectedImages[0];
    //     if (!(firstFile instanceof File) || !firstFile.exists) {
    //         alert("⚠️ Cannot determine folder from selected images.");
    //         return;
    //     }

    //     var currentFolder = firstFile.parent;

    //     var usedFolder = new Folder(currentFolder.fsName + "/used");
    //     if (!usedFolder.exists) usedFolder.create();

    //     for (var i = 0; i < selectedImages.length; i++) {
    //         var srcFile = selectedImages[i];
    //         if (!(srcFile instanceof File) || !srcFile.exists) continue;

    //         var destFile = new File(usedFolder.fsName + "/" + srcFile.name);

    //         try {
    //             srcFile.copy(destFile.fsName); // copy to used folder
    //             srcFile.remove();               // remove original
    //         } catch (e) {
    //             alert("⚠️ Failed to move: " + srcFile.name + "\n" + e);
    //         }
    //     }
    //     // Reset selected images and UI counters
    //     selectedImages = [];
    //     imageCountInput.text = "0";
    //     imageCountText.text = "Using Images : 0";
    //     statusText.text = "✅ Moved images to 'used' folder.";
    // };

    moveUsedBtn.onClick = function () {
        if (!selectedImages || selectedImages.length === 0) {
            alert("⚠️ No selected images to move.");
            return;
        }

        var firstFile = selectedImages[0];
        if (!(firstFile instanceof File) || !firstFile.exists) {
            alert("⚠️ Cannot determine folder from selected images.");
            return;
        }

        var currentFolder = firstFile.parent;
        var usedFolder = new Folder(currentFolder.fsName + "/used");
        if (!usedFolder.exists) usedFolder.create();

        var errors = [];
        var movedCount = 0;

        for (var i = 0; i < selectedImages.length; i++) {
            var srcFile = selectedImages[i];
            if (!(srcFile instanceof File) || !srcFile.exists) {
                errors.push("❌ Skipped missing file: " + srcFile.name);
                continue;
            }

            var destFile = new File(usedFolder.fsName + "/" + srcFile.name);

            try {
                // If file exists, optionally rename or overwrite
                if (destFile.exists) {
                    destFile.remove(); // overwrite; or implement renaming here
                }

                // Copy
                if (!srcFile.copy(destFile.fsName)) {
                    throw new Error("Copy failed");
                }

                // Remove original
                if (!srcFile.remove()) {
                    throw new Error("Remove failed");
                }

                movedCount++;
            } catch (e) {
                errors.push("❌ Failed for: " + srcFile.name + " → " + e.message);
            }
        }

        // Reset state
        selectedImages = [];
        imageCountInput.text = "0";
        imageCountText.text = "Using Images : 0";

        // Show summary
        if (errors.length > 0) {
            statusText.text = "✅ Moved " + movedCount + " images, " + errors.length + " errors.";
            alert("Finished with some errors:\n" + errors.join("\n"));
        } else {
            statusText.text = "✅ Successfully moved all " + movedCount + " images.";
        }
    };





    // Image Picker end//








    // Folder Picker start//
    loadFolderBtn.onClick = function () {
        var folder = Folder.selectDialog("Select a folder containing images");
        if (!folder) {
            statusText.text = "⚠️ No folder selected.";
            return;
        }
        moveUsedBtn.enabled = false;

        // ✅ Get only top-level images (no subfolders)
        var files = folder.getFiles(function (f) {
            return f instanceof File &&
                /\.(jpg|jpeg|png|tif)$/i.test(f.name) &&
                f.parent.fsName === folder.fsName; // only direct children
        });

        files.sort(function (a, b) {
            return a.name.toLowerCase() > b.name.toLowerCase() ? 1 : -1;
        });

        if (files.length > 0) {
            currentFolder = folder;
            allFolderImages = files;
            selectedImages = [];
            imageCountText.text = "Images selected: 0";
            imageCountInput.text = "0";
            statusText.text = "✅ Folder loaded (" + allFolderImages.length + " images). Enter N to select.";
        } else {
            allFolderImages = [];
            selectedImages = [];
            currentFolder = null;
            imageCountText.text = "Images selected: 0";
            statusText.text = "⚠️ No images found in the folder.";
        }
    };


    // User changes number to select N images
    imageCountInput.onChanging = function () {
        var count = parseInt(imageCountInput.text, 10);
        if (isNaN(count) || count <= 0) {
            selectedImages = [];
            imageCountText.text = "Using Images : 0";
            moveUsedBtnF.enabled = false;   // ❌ disable when no images selected
            return;
        }

        if (count > allFolderImages.length) {
            count = allFolderImages.length;
            imageCountInput.text = String(count); // adjust to available count
        }

        selectedImages = allFolderImages.slice(0, count);

        // ✅ Orientation detection (cached) + counts
        var orientations = detectOrientationsOnce(selectedImages);
        var split = splitByOrientationCached(selectedImages);

        var total = selectedImages.length;
        var nL = split.landscape.length;
        var nP = split.portrait.length;

        imageCountText.text = "Using Images : " + total + "   (L: " + nL + ", P: " + nP + ")";
        statusText.text = "✅ Selected " + total + " image(s).";

        // ✅ enable only if we have some images selected
        moveUsedBtnF.enabled = total > 0;
    };


    // Move used images
    moveUsedBtnF.onClick = function () {
        if (selectedImages.length === 0) {
            alert("⚠️ No selected images to move.");
            return;
        }

        if (!currentFolder || !currentFolder.exists) {
            alert("⚠️ No folder loaded.");
            return;
        }

        var usedFolder = new Folder(currentFolder.fsName + "/used");
        if (!usedFolder.exists) usedFolder.create();

        for (var i = 0; i < selectedImages.length; i++) {
            var srcFile = selectedImages[i];
            var destFile = new File(usedFolder.fsName + "/" + srcFile.name);
            try {
                srcFile.copy(destFile.fsName);
                srcFile.remove();
            } catch (e) {
                alert("⚠️ Failed to move: " + srcFile.name + "\n" + e);
            }
        }

        // ✅ Reload remaining files (only top-level images, no subfolders)
        allFolderImages = currentFolder.getFiles(function (f) {
            return f instanceof File &&
                /\.(jpg|jpeg|png|tif)$/i.test(f.name) &&
                f.parent.fsName === currentFolder.fsName; // only direct children
        });
        allFolderImages.sort(function (a, b) {
            return a.name.toLowerCase() > b.name.toLowerCase() ? 1 : -1;
        });

        selectedImages = [];
        imageCountInput.text = "0";
        imageCountText.text = "Using Images : 0";
        statusText.text = "✅ Moved images to 'used' folder. Remaining: " + allFolderImages.length;
    };

    // Clear Folder Images button
    var clearImagesBtn = userInputGroup.add("button", undefined, "🗑️");
    clearImagesBtn.onClick = function () {
        allFolderImages = [];
        selectedImages = [];
        currentFolder = null;
        imageCountInput.text = "0";
        imageCountText.text = "Images selected: 0";
        statusText.text = "🧹 Images cleared.";
    };
    // Folder Picker End//


    ////////////////////////////////////////////////////////////////////////









    // === 2x2 Layout Group ===
    var fitSwapGroup = homeTab.add("group");
    fitSwapGroup.orientation = "row";
    fitSwapGroup.alignChildren = ["fill", "center"];
    fitSwapGroup.spacing = 0;

    // === Left Column (Checkboxes) ===
    var fitGroup = fitSwapGroup.add("group");
    fitGroup.orientation = "row";
    fitGroup.alignChildren = ["left", "top"];
    fitGroup.spacing = 0;

    // Left column (Fit 1x, Fit 1.2x)
    var leftCol = fitGroup.add("group");
    leftCol.orientation = "column";
    leftCol.alignChildren = ["left", "center"];
    leftCol.spacing = 5;

    var fitToggle = leftCol.add("checkbox", undefined, "📐 Fit 1x");
    fitToggle.value = true;

    var mediumFitToggle = leftCol.add("checkbox", undefined, "🔍 Fit 1.2x");

    // Right column (Fit 1.1x, Fit 1.5x)
    var rightCol = fitGroup.add("group");
    rightCol.orientation = "column";
    rightCol.alignChildren = ["left", "center"];
    rightCol.spacing = 5;

    var smallFitToggle = rightCol.add("checkbox", undefined, "🔍 Fit 1.1x");
    var biggerFitToggle = rightCol.add("checkbox", undefined, "🔍 Fit 1.5x");

    // === Right Column (Swap Button Centered) ===
    var rightColBig = fitSwapGroup.add("group");
    rightColBig.orientation = "column";

    // === Smart Object Conversion Toggle ===
    var smartObjectToggle = rightColBig.add("checkbox", undefined, "🧩 Convert to Smart Object");
    smartObjectToggle.value = true; // default ON

    var rightCol = rightColBig.add("group");
    rightCol.orientation = "row";
    rightCol.alignChildren = ["center", "center"]; // center horizontally & vertically
    rightCol.spacing = 0;
    rightCol.margin = 0;
    rightCol.minimumSize = [100, 20];


    var btnFlipIt = rightCol.add("button", undefined, "🔄 Flip Layer");
    // === Rotate 90° Clockwise ===
    var btnRotateCW = rightCol.add("button", undefined, "⟳");
    btnRotateCW.onClick = function () {
        rotateSelectedLayers(90);
    };

    // === Rotate 90° Counterclockwise ===
    var btnRotateCCW = rightCol.add("button", undefined, "⟲");
    btnRotateCCW.onClick = function () {
        rotateSelectedLayers(-90);
    };

    // === Helper function ===
    function rotateSelectedLayers(angle) {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }

        var doc = app.activeDocument;
        var selectedLayers = getSelectedLayersAM();

        if (selectedLayers.length === 0) {
            alert("⚠️ Please select at least one layer to rotate.");
            return;
        }

        for (var i = 0; i < selectedLayers.length; i++) {
            var layer = selectedLayers[i];

            // Skip text layers
            if (layer.kind === LayerKind.TEXT) {
                alert("⚠️ Cannot rotate text layers: " + layer.name);
                continue;
            }

            // Activate layer
            doc.activeLayer = layer;

            // Rotate around layer's center
            doc.activeLayer.rotate(angle, AnchorPosition.MIDDLECENTER);
        }

        statusText.text = "✅ Layer(s) rotated " + angle + "°!";
    }

    btnFlipIt.onClick = function () {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }

        var doc = app.activeDocument;
        var selectedLayers = getSelectedLayersAM();

        if (selectedLayers.length === 0) {
            alert("⚠️ Please select at least one layer to flip.");
            return;
        }

        for (var i = 0; i < selectedLayers.length; i++) {
            var layer = selectedLayers[i];

            // Skip text layers
            if (layer.kind === LayerKind.TEXT) {
                alert("⚠️ Cannot flip text layers: " + layer.name);
                continue;
            }

            // Set layer active
            doc.activeLayer = layer;

            // Flip horizontally (negative scale transform)
            var bounds = layer.bounds;
            var centerX = (bounds[0].as("px") + bounds[2].as("px")) / 2;
            var centerY = (bounds[1].as("px") + bounds[3].as("px")) / 2;

            doc.activeLayer.translate(-centerX, -centerY);
            doc.activeLayer.resize(-100, 100, AnchorPosition.MIDDLECENTER); // horizontal flip
            doc.activeLayer.translate(centerX, centerY);
        }

        statusText.text = "✅ Layer(s) flipped horizontally!";
    };






    var enableFit = true;
    var enableFit1_2 = false;
    var enableFit1_5 = false;
    var enableFitMedium = false; // <--- missing one



    fitToggle.onClick = function () {
        enableFit = fitToggle.value;
        if (fitToggle.value) {
            mediumFitToggle.value = false;
            biggerFitToggle.value = false;
            smallFitToggle.value = false;
            enableFit1_2 = false;
            enableFit1_5 = false;
            enableFitMedium = false;
        }
    };

    smallFitToggle.onClick = function () {
        enableFit1_2 = smallFitToggle.value;
        if (smallFitToggle.value) {
            fitToggle.value = false;
            mediumFitToggle.value = false;
            biggerFitToggle.value = false;
            enableFit = false;
            enableFit1_5 = false;
            enableFitMedium = false;
        }
    };

    mediumFitToggle.onClick = function () {
        enableFitMedium = mediumFitToggle.value; // ✅ now uses its own variable
        if (mediumFitToggle.value) {
            fitToggle.value = false;
            smallFitToggle.value = false;
            biggerFitToggle.value = false;
            enableFit = false;
            enableFit1_2 = false;
            enableFit1_5 = false;
        }
    };

    biggerFitToggle.onClick = function () {
        enableFit1_5 = biggerFitToggle.value;
        if (biggerFitToggle.value) {
            fitToggle.value = false;
            smallFitToggle.value = false;
            mediumFitToggle.value = false;
            enableFit = false;
            enableFit1_2 = false;
            enableFitMedium = false;
        }
    };







    var clipBts1 = homeTab.add("group");
    clipBts1.orientation = "row";
    clipBts1.spacing = 0;

    var clipBts2 = homeTab.add("group");
    clipBts2.orientation = "row";
    clipBts2.spacing = 0;

    var clipBts3 = homeTab.add("group");
    clipBts3.orientation = "row";
    clipBts3.spacing = 0;

    var clipBts4 = homeTab.add("group");
    clipBts4.orientation = "row";
    clipBts4.spacing = 0;


    var btnSmartFill = clipBts2.add("button", undefined, "🎯 Smart Clip");
    btnSmartFill.preferredSize.width = 120;
    btnSmartFill.graphics.foregroundColor = selectBtn.graphics.newPen(
        selectBtn.graphics.PenType.SOLID_COLOR,
        [1, 1, 0],
        1
    );

    var btnSearchPSD = clipBts2.add("button", undefined, "🔍 Search PSD...");
    btnSearchPSD.preferredSize.width = 120;

    var btnSearchDigitals = clipBts2.add("button", undefined, "🔍 Search Digitals...");
    btnSearchDigitals.preferredSize.width = 120;

    btnSearchDigitals.onClick = function () {
        // Custom path for .psdt files
        var folderPath = "C:/Program Files/Adobe/Adobe Photoshop 2025/Presets/Scripts/Rapid Assets/rapidPsds/rapid_digitals";
        var folder = new Folder(folderPath);

        // Check if folder exists
        if (!folder.exists) {
            alert("Folder not found:\n" + folderPath);
            return;
        }

        // Collect all .psdt files in folder
        var psdtFiles = folder.getFiles("*.psdt");
        if (psdtFiles.length === 0) {
            alert("No .psdt files found in:\n" + folderPath);
            return;
        }

        // Close all open documents (without saving)
        while (app.documents.length > 0) {
            app.activeDocument.close(SaveOptions.DONOTSAVECHANGES);
        }

        // Pick a random .psdt file
        var randomIndex = Math.floor(Math.random() * psdtFiles.length);
        var randomFile = psdtFiles[randomIndex];

        // Open the random .psdt file
        app.open(randomFile);

        // Optional: show which file was opened
        // alert("Opened: " + decodeURI(randomFile.name));
    };

    // STOKE CODE
    var btnAddStroke = clipBts3.add("button", undefined, "🖌 Add Stroke");
    // btnAddStroke.preferredSize.width = 180;

    var fitThisBtn = clipBts3.add("button", undefined, "📐 Fit This Image");
    // fitThisBtn.preferredSize.width = 180;


    // === ⇄ Swap between two clipped images ===
    var btnSwap = clipBts3.add("button", undefined, "⇄ Swap");
    btnSwap.preferredSize.width = 135;
    btnSwap.onClick = function () {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }

        var doc = app.activeDocument;
        var sel = getSelectedLayersAM();
        if (!sel || sel.length !== 2) {
            alert("⚠️ Select exactly 2 layers (either two boxes OR two clipped images).");
            return;
        }

        // --- Helpers ---
        function indexInParent(layer) {
            var parent = layer.parent;
            for (var i = 0; i < parent.layers.length; i++) {
                if (parent.layers[i] === layer) return i;
            }
            return -1;
        }

        // Resolve selection into {box, img}
        function resolvePair(layer) {
            var pair = { box: null, img: null };

            // If it's a clipped image
            if (layer.grouped) {
                pair.img = layer;
                var idx = indexInParent(layer);
                var parent = layer.parent;
                if (idx >= 0 && idx < parent.layers.length - 1) {
                    pair.box = parent.layers[idx + 1];
                }
                return pair;
            }

            // If it's a box: look above it for an image
            var idxBox = indexInParent(layer);
            var parentBox = layer.parent;
            pair.box = layer;
            if (idxBox > 0) {
                var candidate = parentBox.layers[idxBox - 1];
                if (candidate && candidate.grouped) pair.img = candidate;
            }
            return pair;
        }

        // Fit function according to toggles
        function applyFit(imgLayer, boxLayer) {
            if (fitToggle && fitToggle.value) {
                fitToBounds(imgLayer, boxLayer);
            } else if (mediumFitToggle && mediumFitToggle.value) {
                fitBiggerThanLayer(imgLayer, boxLayer, 1.2);
            } else if (biggerFitToggle && biggerFitToggle.value) {
                fitBiggerThanLayer(imgLayer, boxLayer, 1.5);
            } else {
                centerToLayer(imgLayer, boxLayer);
            }
        }

        // --- Resolve both selections ---
        var A = resolvePair(sel[0]);
        var B = resolvePair(sel[1]);

        if (!A.img || !A.box || !B.img || !B.box) {
            alert("⚠️ Could not resolve both selections.\nSelect either two photos or two boxes that have photos clipped.");
            return;
        }
        if (A.img === B.img) {
            alert("⚠️ Same image selected twice — nothing to swap.");
            return;
        }

        // --- Do the swap ---
        doc.suspendHistory("Swap two clipped images", "doSwap()");

        function doSwap() {
            // temp group to park one image while moving the other
            var tmpGroup = doc.layerSets.add();
            tmpGroup.name = "__swap_temp__";

            // Move A.img into temp
            A.img.move(tmpGroup, ElementPlacement.PLACEATBEGINNING);

            // Move B.img into A.box slot
            B.img.move(A.box, ElementPlacement.PLACEBEFORE);
            B.img.grouped = true;

            // Move A.img (from temp) into B.box slot
            A.img.move(B.box, ElementPlacement.PLACEBEFORE);
            A.img.grouped = true;

            // Fit both into their new boxes
            applyFit(B.img, A.box);
            applyFit(A.img, B.box);

            // cleanup temp group
            try { tmpGroup.remove(); } catch (e) { }
        }

        statusText.text = "✅ Swapped!";
    };











    //////////////////////////////////////////////////////










    // Create panels
    var myPanel1236 = homeTab.add("panel", undefined, "12 x 36");
    var myPanel1624 = homeTab.add("panel", undefined, "16 x 24");

    // //////// Smart canvas size detectore/////////////////
    /////////MODEL 1//////////////
    // Function to "fade" a panel when disabled
    // function fadePanel(panel) {
    //     panel.enabled = false;
    //     panel.graphics.foregroundColor = panel.graphics.newPen(panel.graphics.PenType.SOLID_COLOR, [0.1, 0.1, 0.1], 0.1); // grey text
    //     panel.graphics.backgroundColor = panel.graphics.newBrush(panel.graphics.BrushType.SOLID_COLOR, [0.1, 0.1, 0.1]); // light grey bg
    // }
    // // Function to "restore" a panel when enabled
    // function restorePanel(panel) {
    //     panel.enabled = true;
    //     panel.graphics.foregroundColor = panel.graphics.newPen(panel.graphics.PenType.SOLID_COLOR, [1, 1, 1], 1); // black text
    //     panel.graphics.backgroundColor = panel.graphics.newBrush(panel.graphics.BrushType.SOLID_COLOR, [0.2, 0.2, 0.2]); // white bg
    // }
    // // Disable (fade) all by default
    // fadePanel(myPanel1236);
    // fadePanel(myPanel1624);
    // // Detect size of current document (if open)
    // if (app.documents.length > 0) {
    //     var doc = app.activeDocument;
    //     var wInches = doc.width.as("in");
    //     var hInches = doc.height.as("in");

    //     // Check both orientations (landscape or portrait)
    //     if ((wInches === 36 && hInches === 12) || (wInches === 12 && hInches === 36)) {
    //         restorePanel(myPanel1236);
    //     }
    //     else if ((wInches === 24 && hInches === 16) || (wInches === 16 && hInches === 24)) {
    //         restorePanel(myPanel1624);
    //     }
    // } else {
    //     alert("⚠️ No document open — size detection skipped.");
    // }
    // //////// Smart canvas size detectore/////////////////

    myPanel1236.graphics.font = ScriptUI.newFont("Arial", "BOLD", 12);
    myPanel1624.graphics.font = ScriptUI.newFont("Arial", "BOLD", 12);

    myPanel1236.orientation = "column";
    myPanel1236.alignChildren = ["fill", "top"];
    myPanel1236.margins = 8;

    var autoArrangeGroup = myPanel1236.add("group");
    autoArrangeGroup.orientation = "row";
    autoArrangeGroup.alignChildren = ["fill", "center"];
    autoArrangeGroup.spacing = 1;
    // autoArrangeGroup.preferredSize.width = 150;

    var btnAutoLeft = autoArrangeGroup.add("button", undefined, "📥 Auto LEFT");
    var btnAutoRight = autoArrangeGroup.add("button", undefined, "📥 Auto RIGHT");
    var fillPageBtn = autoArrangeGroup.add("button", undefined, "Auto Fill Page");



    btnAutoLeft.onClick = function () {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }
        if (!selectedImages || selectedImages.length === 0) {
            alert("⚠️ Please select images first.");
            return;
        }


        try {
            autoArrangeAndClip("left", selectedImages);
        } catch (e) {
            alert("⚠️ Error: " + e.message);
        }
    };

    btnAutoRight.onClick = function () {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }
        if (!selectedImages || selectedImages.length === 0) {
            alert("⚠️ Please select images first.");
            return;
        }


        try {
            autoArrangeAndClip("right", selectedImages);
        } catch (e) {
            alert("⚠️ Error: " + e.message);
        }
    };




    // Auto Fill Page Button click event

    fillPageBtn.onClick = function () {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }

        var imagesToUse = (selectedImages.length > 0) ? selectedImages : folderImages;

        if (!imagesToUse || imagesToUse.length === 0) {
            alert("⚠️ Please select or load images first.");
            return;
        }

        try {
            fillPageLayout(imagesToUse);
        } catch (e) {
            alert("⚠️ Error: " + e.message);
        }
    };



    // ================== RECTANGLE LAYOUT SYSTEM (Photoshop 2025) ==================
    // Assumes a parent panel/group named `myPanel1236` already exists.

    // ---------- UI: Options ----------
    var optionsRow = myPanel1236.add("group");
    optionsRow.orientation = "row";
    optionsRow.alignChildren = ["center", "center"];
    optionsRow.spacing = 2;

    var cornerCheck = optionsRow.add("checkbox", undefined, "Rounded");
    cornerCheck.value = false; // default OFF

    var strokeCheck = optionsRow.add("checkbox", undefined, "Stroke");
    strokeCheck.value = true;  // default ON

    // ---------------- Side + Number Buttons ----------------
    var buttonGrid = myPanel1236.add("group");
    buttonGrid.orientation = "column";
    buttonGrid.alignChildren = ["center", "top"];
    buttonGrid.spacing = 0;
    buttonGrid.margin = 0;

    // optionsRow.add("statictext", undefined, "|");
    // optionsRow.add("statictext", undefined, "BOXES:");
    var chkLeft = optionsRow.add("checkbox", undefined, "LEFT");
    var chkRight = optionsRow.add("checkbox", undefined, "RIGHT");

    var btnSearchMask = optionsRow.add("button", undefined, "🔍 Mask...");
    btnSearchMask.preferredSize.width = 80;

    btnSearchMask.onClick = function () {
        var folderPath = "C:/Program Files/Adobe/Adobe Photoshop 2025/Presets/Scripts/Rapid Assets/masks";
        var folder = new Folder(folderPath);

        if (!folder.exists) {
            alert("Folder not found:\n" + folderPath);
            return;
        }

        var pngFiles = folder.getFiles("*.png");
        if (pngFiles.length === 0) {
            alert("No .png mask files found in:\n" + folderPath);
            return;
        }

        if (app.documents.length === 0) {
            alert("Please open a PSD first.");
            return;
        }

        // Reference current active document
        var doc = app.activeDocument;

        // Try to find an existing mask layer
        var existingMask = null;
        try {
            existingMask = doc.artLayers.getByName("_RapidMask");
        } catch (e) {
            // none found
        }

        // If mask layer exists, remove it
        if (existingMask) {
            existingMask.remove();
        }

        // Choose random PNG
        var randomIndex = Math.floor(Math.random() * pngFiles.length);
        var randomFile = pngFiles[randomIndex];

        // Place the PNG file
        var placedLayer = placeFile(randomFile);
        placedLayer.name = "_RapidMask"; // fixed name for replacement tracking

        // Optional: rename visible layer name to png name too
        try {
            placedLayer.name = decodeURI(randomFile.name.replace(/\.[^\.]+$/, ""));
        } catch (e) { }

        // Bring it to top
        doc.activeLayer = placedLayer;
        placedLayer.move(doc.layers[0], ElementPlacement.PLACEBEFORE);

        // alert("Mask applied: " + decodeURI(randomFile.name));
    };

    // Helper function for placing external files
    function placeFile(file) {
        var idPlc = charIDToTypeID("Plc ");
        var desc = new ActionDescriptor();
        desc.putPath(charIDToTypeID("null"), new File(file));
        desc.putEnumerated(charIDToTypeID("FTcs"), charIDToTypeID("QCSt"), charIDToTypeID("Qcsa"));
        var result = executeAction(idPlc, desc, DialogModes.NO);
        return app.activeDocument.activeLayer;
    }


    // default selection
    chkLeft.value = false;
    chkRight.value = true;

    // make them mutually exclusive
    chkLeft.onClick = function () {
        if (chkLeft.value) chkRight.value = false;
        else chkLeft.value = true; // always one selected
    };
    chkRight.onClick = function () {
        if (chkRight.value) chkLeft.value = false;
        else chkRight.value = true;
    };

    // Numbered buttons row
    var btnRow = buttonGrid.add("group");
    btnRow.orientation = "row";
    btnRow.alignChildren = ["center", "center"];
    btnRow.spacing = 0;

    // layout mapping (edit as needed)
    var layoutMap = [
        "fullhalf",  // 1
        "stack2",    // 2
        "stack3",    // 3
        "grid2x2",   // 4
        "model1",    // 5
        "grid3x2",   // 6
        "7boxes",    // 7
        "8boxes",    // 8
        "9boxes"     // 9
    ];

    // helper to build group name
    function makeGroupName(side) {
        return "Rapid " + (side === "left" ? "Left" : "Right");
    }

    // create numeric buttons (1..N)
    for (var n = 0; n < layoutMap.length; n++) {
        (function (i) {
            var b = btnRow.add("button", undefined, String(i + 1));
            b.preferredSize = [36, 22];
            b.onClick = function () {
                // decide side
                var side = chkLeft.value ? "left" : (chkRight.value ? "right" : null);
                if (!side) {
                    alert("Select LEFT or RIGHT first.");
                    return;
                }
                var layoutType = layoutMap[i];
                if (!layoutType) { alert("No layout mapped for button " + (i + 1)); return; }
                // var groupName = makeGroupName("Preset", side, i);
                var groupName = makeGroupName(side);

                try {
                    runLayout(groupName, side, layoutType);
                } catch (err) {
                    alert("Error running layout:\n" + err);
                }
            };
        })(n);
    }


    // ================== CORE: Layout orchestration ==================
    function runLayout(name, side, layoutType) {
        if (!app.documents.length) {
            alert("⚠️ Open a PSD first.");
            return;
        }
        app.activeDocument.suspendHistory("Draw Rectangles", "drawRectangles('" + name + "', '" + side + "', '" + layoutType + "')");
    }

    function drawRectangles(groupName, side, layoutType) {
        var doc = app.activeDocument;
        var oldUnits = app.preferences.rulerUnits;
        app.preferences.rulerUnits = Units.PIXELS;

        try {
            var dpi = doc.resolution;
            var W = doc.width.as("px");
            var H = doc.height.as("px");

            var spacing = 20;
            var inch = dpi;

            var outerMargin = inch;              // 1" from outer page edge
            var innerMarginFromCenter = inch;    // 1" from center fold
            var halfWUsable = (W / 2) - outerMargin - innerMarginFromCenter;
            var halfStartX = (side === "left") ? outerMargin : (W / 2) + innerMarginFromCenter;

            var layoutGroup = doc.layerSets.add();
            layoutGroup.name = groupName;

            var i, x, y, rectLayer;
            var idx = 1;

            // ---------------- Layouts ----------------
            if (layoutType === "model1") {
                // Top: 2 columns; Bottom: 3 columns
                var topH = 1450;
                var botH = 1033;

                var topW = (halfWUsable - spacing) / 2;
                var topY = inch;

                var r1 = makeShapeRect(halfStartX, topY, topW, topH, "Rect " + (idx++));
                var r2 = makeShapeRect(halfStartX + topW + spacing, topY, topW, topH, "Rect " + (idx++));
                r1.move(layoutGroup, ElementPlacement.PLACEATEND);
                r2.move(layoutGroup, ElementPlacement.PLACEATEND);

                var botW = (halfWUsable - (2 * spacing)) / 3;
                var botY = topY + topH + spacing;

                for (i = 0; i < 3; i++) {
                    x = halfStartX + i * (botW + spacing);
                    rectLayer = makeShapeRect(x, botY, botW, botH, "Rect " + (idx++));
                    rectLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                }
            }


            else if (layoutType === "grid2x2") {
                var margin = inch;
                var cellW = (halfWUsable - spacing) / 2;
                var usableH = H - (2 * margin);
                var cellH = (usableH - spacing) / 2;
                var startY = margin;

                for (var r = 0; r < 2; r++) {
                    for (var c = 0; c < 2; c++) {
                        x = halfStartX + c * (cellW + spacing);
                        y = startY + r * (cellH + spacing);
                        rectLayer = makeShapeRect(x, y, cellW, cellH, "Rect " + (idx++));
                        rectLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    }
                }
            }



            else if (layoutType === "grid3x2") {
                // Randomly choose between 3x2 and 2x3
                var modelType = Math.random() < 0.5 ? "3x2" : "2x3";

                var gW, gH, rows, cols;
                var blockStartX, blockStartY;

                if (modelType === "3x2") {
                    // === 3 rows × 2 columns ===
                    gW = 1260;
                    gH = 820;
                    rows = 3;
                    cols = 2;

                    var totalW = (gW * cols) + ((cols - 1) * spacing);
                    blockStartX = (side === "left")
                        ? outerMargin
                        : (W - totalW - outerMargin);
                    blockStartY = outerMargin;
                } else {
                    // === 2 rows × 3 columns (centered vertically, half side) ===
                    rows = 2;
                    cols = 3;

                    var margin = 0.6 * dpi; // 0.6 inch margin
                    var usableW = (W / 2) - margin * 2;

                    gH = 1020;
                    gW = (usableW - (spacing * (cols - 1))) / cols;

                    var totalH = (gH * rows) + (spacing * (rows - 1));
                    blockStartX = (side === "left")
                        ? margin
                        : (W / 2) + margin;  // ✅ place inside right half
                    blockStartY = (H - totalH) / 2;
                }

                // Draw rectangles
                for (var gr = 0; gr < rows; gr++) {
                    for (var gc = 0; gc < cols; gc++) {
                        var x = blockStartX + gc * (gW + spacing);
                        var y = blockStartY + gr * (gH + spacing);
                        var rectLayer = makeShapeRect(x, y, gW, gH, "Rect " + (idx++));
                        rectLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    }
                }

            }

            else if (layoutType === "stack3") {
                // Randomly pick vertical or horizontal layout
                var orientation = Math.random() < 0.5 ? "vertical" : "horizontal";

                var s3_margin = inch;
                var s3_H = 890; // height remains fixed

                if (orientation === "vertical") {
                    var s3_W = 1465; // fixed width for vertical
                    var s3_startY = s3_margin / 2;
                    for (i = 0; i < 3; i++) {
                        x = (side === "left") ? halfStartX : (W - s3_W - inch);
                        y = s3_startY + i * (s3_H + spacing);
                        rectLayer = makeShapeRect(x, y, s3_W, s3_H, "Rect " + (idx++));
                        rectLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    }
                } else { // horizontal
                    var halfCanvasStart = (side === "left") ? halfStartX : W / 2;
                    var halfCanvasWidth = W / 2 - s3_margin * 2; // half canvas minus 1-inch margin both sides
                    var s3_W = halfCanvasWidth / 3; // divide equally among 3 boxes
                    var s3_Y = s3_margin / 2;

                    for (i = 0; i < 3; i++) {
                        x = halfCanvasStart + s3_margin + i * (s3_W + spacing);
                        y = s3_Y;
                        rectLayer = makeShapeRect(x, y, s3_W, s3_H, "Rect " + (idx++));
                        rectLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    }
                }
            }

            else if (layoutType === "stack2") {
                // Randomly choose between vertical stack or side-by-side
                var modelType = Math.random() < 0.5 ? "vertical" : "horizontal";

                if (modelType === "vertical") {
                    // === Current vertical 2-stack ===
                    var s2_margin = inch;
                    var s2_W = (halfWUsable - spacing) / 2;
                    var s2_usableH = H - (2 * s2_margin);
                    var s2_H = (s2_usableH - spacing) / 2;
                    var s2_startY = s2_margin;

                    for (var i = 0; i < 2; i++) {
                        var x = (side === "left") ? halfStartX : (W - s2_W - inch);
                        var y = s2_startY + i * (s2_H + spacing);
                        var rectLayer = makeShapeRect(x, y, s2_W, s2_H, "Rect " + (idx++));
                        rectLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    }
                } else {
                    // === New horizontal 2-stack (side by side) ===
                    var h2_margin = inch;
                    var h2_usableW = halfWUsable;
                    var h2_W = (h2_usableW - spacing) / 2; // 2 side by side
                    // var h2_H = H - (2 * h2_margin); // full height minus margins
                    var h2_H = 1240;
                    var h2_startY = h2_margin;

                    for (var j = 0; j < 2; j++) {
                        var x = (side === "left")
                            ? halfStartX + j * (h2_W + spacing)
                            : (W - h2_usableW - inch) + j * (h2_W + spacing);
                        var y = h2_startY;
                        var rectLayer2 = makeShapeRect(x, y, h2_W, h2_H, "Rect " + (idx++));
                        rectLayer2.move(layoutGroup, ElementPlacement.PLACEATEND);
                    }
                }

            }

            else if (layoutType === "fullhalf") {
                var fh_margin = inch;
                var fh_H = H - (2 * fh_margin);
                var fh_W = (W / 2) - (2 * fh_margin);
                x = (side === "left") ? fh_margin : (W / 2) + fh_margin;
                y = fh_margin;
                var rh = makeShapeRect(x, y, fh_W, fh_H, "Rect " + (idx++));
                rh.move(layoutGroup, ElementPlacement.PLACEATEND);
            }

            else if (layoutType === "7boxes") {
                var margin = inch;
                var usableH = H - (2 * margin);

                var colW = (halfWUsable - (2 * spacing)) / 3;
                var col1X_local = halfStartX;
                var col2X_local = halfStartX + (colW + spacing);
                var col3X_local = halfStartX + 2 * (colW + spacing);

                function mirrorX(localX) {
                    if (side === "left") return localX;
                    var offsetFromHalf = localX - halfStartX;
                    return (W / 2) + innerMarginFromCenter + offsetFromHalf;
                }

                // --- STANDARD layout only ---
                var twoRowH = 840;
                var threeRowH = (usableH - (2 * spacing)) / 3;

                var totalCol1H = (twoRowH * 2) + spacing;
                var totalCol2H = (threeRowH * 3) + (2 * spacing);
                var totalCol3H = (twoRowH * 2) + spacing;

                var blockHeight = Math.max(totalCol1H, totalCol2H, totalCol3H);
                var startY = (H - blockHeight) / 2;

                // Column 1
                for (var i2 = 0; i2 < 2; i2++) {
                    var x = mirrorX(col1X_local);
                    var y = startY + i2 * (twoRowH + spacing) + ((blockHeight - totalCol1H) / 2);
                    var rectLayer = makeShapeRect(x, y, colW, twoRowH, "Rect " + (idx++));
                    rectLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                }

                // Column 2
                for (var j2 = 0; j2 < 3; j2++) {
                    var x2 = mirrorX(col2X_local);
                    var y2 = startY + j2 * (threeRowH + spacing) + ((blockHeight - totalCol2H) / 2);
                    var rectLayer2 = makeShapeRect(x2, y2, colW, threeRowH, "Rect " + (idx++));
                    rectLayer2.move(layoutGroup, ElementPlacement.PLACEATEND);
                }

                // Column 3
                for (var k2 = 0; k2 < 2; k2++) {
                    var x3 = mirrorX(col3X_local);
                    var y3 = startY + k2 * (twoRowH + spacing) + ((blockHeight - totalCol3H) / 2);
                    var rectLayer3 = makeShapeRect(x3, y3, colW, twoRowH, "Rect " + (idx++));
                    rectLayer3.move(layoutGroup, ElementPlacement.PLACEATEND);
                }

            }

            else if (layoutType === "8boxes") {
                // 8-box layout: 3 columns with rows [3,2,3], columns shuffle randomly
                // NOTE: 2-row columns use a fixed row height of 920px as requested.
                var margin = inch;
                var usableH = H - (2 * margin);

                // column width inside half usable width
                var colW = (halfWUsable - (2 * spacing)) / 3;

                // local X positions for 3 column slots (left-to-right within the half)
                var colXs = [
                    halfStartX,
                    halfStartX + (colW + spacing),
                    halfStartX + 2 * (colW + spacing)
                ];

                // helper to mirror X for right side (keeps same offset from halfStartX)
                function mirrorX(localX) {
                    if (side === "left") return localX;
                    var offsetFromHalf = localX - halfStartX;
                    return (W / 2) + innerMarginFromCenter + offsetFromHalf;
                }

                // define columns with their row counts (we'll shuffle these)
                var cols = [
                    { rows: 3, label: "C1" },
                    { rows: 2, label: "C2" },
                    { rows: 3, label: "C3" }
                ];

                // Shuffle cols in place (Fisher-Yates)
                for (var s = cols.length - 1; s > 0; s--) {
                    var r = Math.floor(Math.random() * (s + 1));
                    var tmp = cols[s];
                    cols[s] = cols[r];
                    cols[r] = tmp;
                }

                // For each column compute per-row height and total column height
                for (var ci = 0; ci < cols.length; ci++) {
                    var rc = cols[ci].rows;
                    if (rc === 3) {
                        cols[ci].rowH = (usableH - (2 * spacing)) / 3;
                    } else if (rc === 2) {
                        // Fixed height per your request
                        cols[ci].rowH = 920;
                    } else {
                        // fallback: split evenly
                        cols[ci].rowH = (usableH - ((rc - 1) * spacing)) / rc;
                    }
                    cols[ci].totalH = (cols[ci].rowH * rc) + ((rc - 1) * spacing);
                }

                // block height is the tallest column (so smaller columns get vertically centered inside block)
                var blockHeight = Math.max(cols[0].totalH, cols[1].totalH, cols[2].totalH);

                // center the block vertically within the page (full page height H)
                var blockStartY = (H - blockHeight) / 2;

                // create rects column by column (in shuffled order)
                for (var colIndex = 0; colIndex < cols.length; colIndex++) {
                    var col = cols[colIndex];
                    var slotX = colXs[colIndex];            // slot position (left/mid/right) for this shuffled column
                    var x = mirrorX(slotX);
                    var offsetY = (blockHeight - col.totalH) / 2; // center this column inside the block

                    for (var r = 0; r < col.rows; r++) {
                        var y = blockStartY + offsetY + r * (col.rowH + spacing);
                        var rect = makeShapeRect(x, y, colW, col.rowH, "Rect " + (idx++));
                        rect.move(layoutGroup, ElementPlacement.PLACEATEND);
                    }
                }



            }

            else if (layoutType === "9boxes") {
                // 9-box layout: simple 3 columns × 3 rows grid (centered vertically)
                // Set to true to randomly shuffle cell positions (3x3 positions shuffled).
                var shuffle = false;

                var margin = inch;
                var usableH = H - (2 * margin);

                // compute cell width & height inside half usable width
                var cellW = (halfWUsable - (2 * spacing)) / 3;
                var cellH = (usableH - (2 * spacing)) / 3;

                // local X positions for 3 column slots (left-to-right within the half)
                var colXs = [
                    halfStartX,
                    halfStartX + (cellW + spacing),
                    halfStartX + 2 * (cellW + spacing)
                ];

                // local Y positions for 3 rows (top-to-bottom inside usable vertical area, will center block)
                var totalGridHeight = (cellH * 3) + (2 * spacing);
                var gridStartY = (H - totalGridHeight) / 2; // centers the 3-row block vertically

                var rowYs = [
                    gridStartY,
                    gridStartY + (cellH + spacing),
                    gridStartY + 2 * (cellH + spacing)
                ];

                // helper to mirror X for right side (keeps same offset from halfStartX)
                function mirrorX(localX) {
                    if (side === "left") return localX;
                    var offsetFromHalf = localX - halfStartX;
                    return (W / 2) + innerMarginFromCenter + offsetFromHalf;
                }

                // Build position slots (9 total), optionally shuffle them
                var slots = [];
                for (var ry = 0; ry < 3; ry++) {
                    for (var cx = 0; cx < 3; cx++) {
                        slots.push({
                            xLocal: colXs[cx],
                            yLocal: rowYs[ry],
                            col: cx,
                            row: ry
                        });
                    }
                }

                if (shuffle) {
                    // Fisher-Yates shuffle
                    for (var s = slots.length - 1; s > 0; s--) {
                        var r = Math.floor(Math.random() * (s + 1));
                        var tmp = slots[s];
                        slots[s] = slots[r];
                        slots[r] = tmp;
                    }
                }

                // Create 9 rects in slot order (shuffled if requested)
                for (var si = 0; si < slots.length; si++) {
                    var slot = slots[si];
                    var x = mirrorX(slot.xLocal);
                    var y = slot.yLocal;
                    var rect = makeShapeRect(x, y, cellW, cellH, "Rect " + (idx++));
                    rect.move(layoutGroup, ElementPlacement.PLACEATEND);
                }


            }


        } catch (e) {
            alert("Layout error:\n" + e);
        } finally {
            app.preferences.rulerUnits = oldUnits;
        }
    }


    // ================== SHAPE CREATOR (true vector shape layer) ==================
    function s2t(s) { return stringIDToTypeID(s); }

    function makeShapeRect(x, y, w, h, name) {
        var desc = new ActionDescriptor();
        var ref = new ActionReference();
        ref.putClass(s2t("contentLayer"));
        desc.putReference(s2t("null"), ref);

        var using = new ActionDescriptor();

        // --- Fill: Solid Black ---
        var solid = new ActionDescriptor();
        var fillColor = new ActionDescriptor();
        fillColor.putDouble(s2t("red"), 0);
        fillColor.putDouble(s2t("green"), 0);
        fillColor.putDouble(s2t("blue"), 0);
        solid.putObject(s2t("color"), s2t("RGBColor"), fillColor);
        using.putObject(s2t("type"), s2t("solidColorLayer"), solid);

        // --- Shape: Rectangle geometry ---
        var rect = new ActionDescriptor();
        rect.putUnitDouble(s2t("top"), s2t("pixelsUnit"), y);
        rect.putUnitDouble(s2t("left"), s2t("pixelsUnit"), x);
        rect.putUnitDouble(s2t("bottom"), s2t("pixelsUnit"), y + h);
        rect.putUnitDouble(s2t("right"), s2t("pixelsUnit"), x + w);

        // Rounded corners (uniform 100 px) if enabled
        if (cornerCheck.value) {
            rect.putUnitDouble(s2t("radius"), s2t("pixelsUnit"), 100);
        }

        using.putObject(s2t("shape"), s2t("rectangle"), rect);

        // --- Stroke (optional) ---
        if (strokeCheck.value) {
            var strokeStyle = new ActionDescriptor();

            // exact 10 px
            strokeStyle.putUnitDouble(s2t("strokeStyleLineWidth"), s2t("pixelsUnit"), 10.0);

            // inside alignment
            strokeStyle.putEnumerated(
                s2t("strokeStyleLineAlignment"),
                s2t("strokeStyleLineAlignment"),
                s2t("strokeStyleAlignInside")
            );

            // solid stroke
            strokeStyle.putEnumerated(
                s2t("strokeStyle"),
                s2t("strokeStyle"),
                s2t("strokeStyleSolid")
            );

            // stroke color = white
            var strokeRGB = new ActionDescriptor();
            strokeRGB.putDouble(s2t("red"), 255);
            strokeRGB.putDouble(s2t("green"), 255);
            strokeRGB.putDouble(s2t("blue"), 255);

            var strokeContent = new ActionDescriptor();
            strokeContent.putObject(s2t("color"), s2t("RGBColor"), strokeRGB);

            strokeStyle.putObject(s2t("strokeStyleContent"), s2t("solidColorLayer"), strokeContent);

            using.putObject(s2t("strokeStyle"), s2t("strokeStyle"), strokeStyle);
        }

        desc.putObject(s2t("using"), s2t("contentLayer"), using);
        executeAction(s2t("make"), desc, DialogModes.NO);

        var lyr = app.activeDocument.activeLayer;
        if (name) lyr.name = name;
        return lyr;
    }


    // LAYOUT CODE FINISHED










    //////////////////////////////////////////////////////

    // ===== Background controls =====
    var bgGroup = moreTab.add("group");
    bgGroup.orientation = "row";

    var btnGenerateBG = bgGroup.add("button", undefined, "Generate BG");
    var chkGradient = bgGroup.add("checkbox", undefined, "Gradient");
    var chkSplit = bgGroup.add("checkbox", undefined, "Split");
    var chkHalf = bgGroup.add("checkbox", undefined, "Half");
    var chkImageBG = bgGroup.add("checkbox", undefined, "Rapid");


    // Make Gradient / Split / Half mutually exclusive
    chkGradient.onClick = function () { if (chkGradient.value) { chkSplit.value = false; chkHalf.value = false; chkImageBG.value = false; } };
    chkSplit.onClick = function () { if (chkSplit.value) { chkGradient.value = false; chkHalf.value = false; chkImageBG.value = false; } };
    chkHalf.onClick = function () { if (chkHalf.value) { chkGradient.value = false; chkSplit.value = false; chkImageBG.value = false; } };
    chkImageBG.onClick = function () { if (chkImageBG.value) { chkGradient.value = false; chkSplit.value = false; chkHalf.value = false; } };



    // ===== Helpers =====






    function findLayerByName(container, name) {
        for (var i = 0; i < container.layers.length; i++) {
            var l = container.layers[i];
            if (l.name === name) return l;
            if (l.typename === "LayerSet") {
                var found = findLayerByName(l, name);
                if (found) return found;
            }
        }
        return null;
    }

    function getOrCreateBGLayer(name) {
        var doc = app.activeDocument;
        var layer = findLayerByName(doc, name || "new BG");
        if (layer) {
            doc.activeLayer = layer;
            try { doc.selection.selectAll(); doc.selection.clear(); doc.selection.deselect(); } catch (e) { }
            return layer;
        } else {
            var l = doc.artLayers.add();
            l.name = name || "new BG";
            try { l.move(doc, ElementPlacement.PLACEATEND); } catch (e) { }
            return l;
        }
    }

    function createSolidColor(r, g, b) {
        var c = new SolidColor();
        c.rgb.red = Math.round(r);
        c.rgb.green = Math.round(g);
        c.rgb.blue = Math.round(b);
        return c;
    }
    function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
    function randInt(min, max) { return Math.floor(Math.random() * (max - min + 1)) + min; }

    function lerp(a, b, t) { return a + (b - a) * t; }
    function lerpColor(c1, c2, t) {
        return createSolidColor(
            lerp(c1.rgb.red, c2.rgb.red, t),
            lerp(c1.rgb.green, c2.rgb.green, t),
            lerp(c1.rgb.blue, c2.rgb.blue, t)
        );
    }

    function randomLightColor() {
        return createSolidColor(180 + Math.random() * 60, 180 + Math.random() * 60, 180 + Math.random() * 60);
    }
    function randomColor() {
        return createSolidColor(Math.random() * 255, Math.random() * 255, Math.random() * 255);
    }
    function oppositeColor(color) {
        return createSolidColor(255 - color.rgb.red, 255 - color.rgb.green, 255 - color.rgb.blue);
    }
    function deepVersion(color, amount) {
        amount = (typeof amount === "undefined") ? 60 : amount;
        return createSolidColor(
            clamp(color.rgb.red - amount, 0, 255),
            clamp(color.rgb.green - amount, 0, 255),
            clamp(color.rgb.blue - amount, 0, 255)
        );
    }

    // ===== Filling primitives =====
    function fillSolidOnLayer(layer, color) {
        var doc = app.activeDocument;
        doc.activeLayer = layer;
        doc.selection.selectAll();
        doc.selection.fill(color);
        doc.selection.deselect();
    }

    // Gradient by drawing vertical strips
    function fillGradientByStrips(layer, stops) {
        var doc = app.activeDocument;
        doc.activeLayer = layer;
        var w = Math.round(doc.width.as("px"));
        var h = Math.round(doc.height.as("px"));

        var steps = Math.min(1000, Math.max(200, Math.round(w / 2)));
        var stripW = w / steps;

        for (var i = 0; i < steps; i++) {
            var t = i / (steps - 1);
            var segmentCount = stops.length - 1;
            var segT = t * segmentCount;
            var segIndex = Math.min(segmentCount - 1, Math.floor(segT));
            var localT = segT - segIndex;
            var c = lerpColor(stops[segIndex], stops[segIndex + 1], localT);

            var x1 = Math.round(i * stripW);
            var x2 = Math.round((i + 1) * stripW);
            if (x2 <= x1) x2 = x1 + 1;
            doc.selection.select([[x1, 0], [x2, 0], [x2, h], [x1, h]]);
            doc.selection.fill(c);
        }
        doc.selection.deselect();
    }

    function fillSplit(layer, lightCol, otherCol, leftIsLight) {
        var doc = app.activeDocument;
        doc.activeLayer = layer;
        var w = Math.round(doc.width.as("px"));
        var h = Math.round(doc.height.as("px"));
        var cut = Math.round(w / 4);

        if (leftIsLight) {
            doc.selection.select([[0, 0], [cut, 0], [cut, h], [0, h]]); doc.selection.fill(lightCol);
            doc.selection.select([[cut, 0], [w, 0], [w, h], [cut, h]]); doc.selection.fill(otherCol);
        } else {
            doc.selection.select([[0, 0], [w - cut, 0], [w - cut, h], [0, h]]); doc.selection.fill(otherCol);
            doc.selection.select([[w - cut, 0], [w, 0], [w, h], [w - cut, h]]); doc.selection.fill(lightCol);
        }
        doc.selection.deselect();
    }

    function fillHalf(layer, colA, colB) {
        var doc = app.activeDocument;
        doc.activeLayer = layer;
        var w = Math.round(doc.width.as("px"));
        var h = Math.round(doc.height.as("px"));
        var mid = Math.round(w / 2);
        doc.selection.select([[0, 0], [mid, 0], [mid, h], [0, h]]); doc.selection.fill(colA);
        doc.selection.select([[mid, 0], [w, 0], [w, h], [mid, h]]); doc.selection.fill(colB);
        doc.selection.deselect();
    }

    function loadBGImageFromFolder(folderPath) {
        var folder = new Folder(folderPath);
        if (!folder.exists) {
            alert("⚠ Background folder not found:\n" + folder.fsName);
            return null;
        }

        var bgFiles = folder.getFiles(function (f) {
            return f instanceof File && /\.(jpg|jpeg|png|tif)$/i.test(f.name);
        });

        if (bgFiles.length === 0) {
            alert("⚠ No background images found in:\n" + folder.fsName);
            return null;
        }

        var file = bgFiles[Math.floor(Math.random() * bgFiles.length)];
        var tempDoc = app.open(file);
        tempDoc.selection.selectAll();
        tempDoc.selection.copy();
        tempDoc.close(SaveOptions.DONOTSAVECHANGES);

        var doc = app.activeDocument;
        doc.paste();
        var placed = doc.activeLayer;

        var docW = doc.width.as("px");
        var docH = doc.height.as("px");
        var bounds = placed.bounds;
        var imgW = bounds[2].as("px") - bounds[0].as("px");
        var imgH = bounds[3].as("px") - bounds[1].as("px");

        var scale = Math.max(docW / imgW, docH / imgH) * 100;
        placed.resize(scale, scale, AnchorPosition.MIDDLECENTER);

        var placedBounds = placed.bounds;
        var placedCenterX = (placedBounds[0].as("px") + placedBounds[2].as("px")) / 2;
        var placedCenterY = (placedBounds[1].as("px") + placedBounds[3].as("px")) / 2;
        placed.translate((docW / 2) - placedCenterX, (docH / 2) - placedCenterY);

        return placed;
    }

    // ===== Main generator =====
    function generateBG() {
        if (!app.documents.length) {
            alert("Open a document first.");
            return;
        }
        var doc = app.activeDocument;

        var bg = getOrCreateBGLayer("new BG");

        // --- New: Handle Image BG mode ---
        if (chkImageBG.value) {
            // Make sure "new BG" exists
            doc.activeLayer = bg;

            // Place image on a temp layer above BG
            var placed = loadBGImageFromFolder("C:/Program Files/Adobe/Adobe Photoshop 2025/Presets/Scripts/Rapid Assets/backgrounds");

            // Merge placed layer into "new BG"
            placed.move(bg, ElementPlacement.PLACEBEFORE);
            placed.merge();

            statusText.text = "✅ Random background image placed.";
            return;
        }





        var useGradient = chkGradient.value;
        var useSplit = chkSplit.value && !useGradient;
        var useHalf = chkHalf.value && !useGradient;

        var base1 = null, base2 = null;

        if (!useGradient && !useSplit && !useHalf) {
            base1 = randomLightColor();
            fillSolidOnLayer(bg, base1);
        } else if (useGradient) {
            var cA = randomColor();
            var cB = randomColor();
            var useThird = (Math.random() < 0.4);
            if (useThird) {
                var cC = randomColor();
                fillGradientByStrips(bg, [cA, cB, cC]);
            } else {
                fillGradientByStrips(bg, [cA, cB]);
            }
            base1 = cA; base2 = cB;
        } else if (useSplit) {
            base1 = randomLightColor();
            base2 = oppositeColor(base1);
            var leftLight = Math.random() < 0.5;
            fillSplit(bg, base1, base2, leftLight);
        } else if (useHalf) {
            base1 = randomColor();
            base2 = deepVersion(base1, 60);
            fillHalf(bg, base1, base2);
        }

        try {
            statusText.text = "✅ new BG created (" +
                (useGradient ? "Gradient" : useSplit ? "Split" : useHalf ? "Half" : "Solid") +
                ")";
        } catch (e) { }
    }


    // hook button
    btnGenerateBG.onClick = function () {
        app.activeDocument.suspendHistory("Generate BG", "generateBG()");
    };







    //////////////////////////////////////////////////////


    btnAddStroke.onClick = addStrokeToSelected;
    function addStrokeToSelected() {
        var selected = getSelectedLayers();

        if (!selected || selected.length === 0) {
            alert("Please select at least one layer or group.");
            return;
        }

        for (var i = 0; i < selected.length; i++) {
            applyStroke(selected[i]);
        }

    }

    function applyStroke(layer) {
        var desc = new ActionDescriptor();
        var ref = new ActionReference();
        ref.putEnumerated(charIDToTypeID("Lyr "), charIDToTypeID("Ordn"), charIDToTypeID("Trgt"));
        desc.putReference(charIDToTypeID("null"), ref);

        var effectDesc = new ActionDescriptor();
        var strokeDesc = new ActionDescriptor();
        var colorDesc = new ActionDescriptor();

        // Set white stroke color
        colorDesc.putDouble(charIDToTypeID("Rd  "), 255);
        colorDesc.putDouble(charIDToTypeID("Grn "), 255);
        colorDesc.putDouble(charIDToTypeID("Bl  "), 255);

        strokeDesc.putBoolean(charIDToTypeID("enab"), true);
        strokeDesc.putUnitDouble(charIDToTypeID("Sz  "), charIDToTypeID("#Pxl"), 8);
        strokeDesc.putEnumerated(charIDToTypeID("Styl"), charIDToTypeID("FStl"), charIDToTypeID("Insd")); // INSIDE!
        strokeDesc.putObject(charIDToTypeID("Clr "), charIDToTypeID("RGBC"), colorDesc);
        strokeDesc.putEnumerated(charIDToTypeID("Pstn"), charIDToTypeID("FrFl"), charIDToTypeID("SClr")); // Solid Color

        effectDesc.putObject(charIDToTypeID("FrFX"), charIDToTypeID("FrFX"), strokeDesc);
        desc.putObject(charIDToTypeID("T   "), charIDToTypeID("Lefx"), effectDesc);

        executeAction(charIDToTypeID("setd"), desc, DialogModes.NO);
    }

    function getSelectedLayers() {
        var selectedLayers = [];
        var ref = new ActionReference();
        ref.putProperty(charIDToTypeID("Prpr"), stringIDToTypeID("targetLayers"));
        ref.putEnumerated(charIDToTypeID("Dcmn"), charIDToTypeID("Ordn"), charIDToTypeID("Trgt"));

        try {
            var desc = executeActionGet(ref);
            if (desc.hasKey(stringIDToTypeID("targetLayers"))) {
                var selIndexList = desc.getList(stringIDToTypeID("targetLayers"));
                for (var i = 0; i < selIndexList.count; i++) {
                    var index = selIndexList.getReference(i).getIndex();
                    var layer = getLayerByItemIndex(app.activeDocument, index);
                    if (layer) selectedLayers.push(layer);
                }
            }
        } catch (e) {
            selectedLayers.push(app.activeDocument.activeLayer);
        }

        return selectedLayers;
    }

    function getLayerByItemIndex(doc, index) {
        var ref = new ActionReference();
        ref.putIndex(charIDToTypeID("Lyr "), index);
        var desc = executeActionGet(ref);
        var name = desc.getString(charIDToTypeID("Nm  "));
        return findLayerByName(doc, name);
    }

    function findLayerByName(container, name) {
        for (var i = 0; i < container.layers.length; i++) {
            var layer = container.layers[i];
            if (layer.name === name) return layer;
            if (layer.typename === "LayerSet") {
                var result = findLayerByName(layer, name);
                if (result) return result;
            }
        }
        return null;
    }
    // STOKE CODE







    ////////////////////////////////////////////////////////////////////////////////





    // === Shape Selection Options ===
    var maskIGroup = moreTab.add("group");
    maskIGroup.orientation = "row";
    maskIGroup.alignChildren = ["fill", "center"];
    maskIGroup.spacing = 1;



    // Generate Mask
    var btnGenerateMask = maskIGroup.add("button", undefined, "🎨 Generate Mask");
    btnGenerateMask.preferredSize.width = 120;
    // === Re-Mask Button ===
    var btnReMask = maskIGroup.add("button", undefined, "♻️ Re-Mask");
    btnReMask.preferredSize.width = 120;


    btnReMask.onClick = function () {
        if (!app.documents.length) {
            alert("⚠ No document open.");
            return;
        }

        var doc = app.activeDocument;
        var selectedLayers = getSelectedLayersAM();

        if (selectedLayers.length !== 1) {
            alert("⚠ Please select exactly one box layer.");
            return;
        }

        var boxLayer = selectedLayers[0];

        // Get box bounds in pixels
        var bounds = boxLayer.bounds;
        var xPos = bounds[0].as("px");
        var yPos = bounds[1].as("px");
        var maskWidth = bounds[2].as("px") - xPos;
        var maskHeight = bounds[3].as("px") - yPos;

        // Clear the box's fill
        doc.activeLayer = boxLayer;
        doc.selection.selectAll();
        doc.selection.clear();
        doc.selection.deselect();

        // === Get rounding from UI ===
        var rounding = round25.value ? 25 : round50.value ? 50 : round75.value ? 75 : 100;

        // === Get shape type from UI ===
        var maskType;
        if (shapeRect.value) maskType = 0;
        else if (shapeEllipse.value) maskType = 1;
        else if (shapeSplash.value) maskType = 2;
        else if (shapeCloudy.value) maskType = 3;
        else if (shapeAsset.value) maskType = 4; // new type
        else maskType = (rounding <= 25) ? rand(2, 3) : rand(0, 3);


        // === Get layer count from UI ===
        var layersCount = 1;
        if (multiLayerCheckbox.value) {
            layersCount = rand(2, 3);
        } else if (tenLayerCheckbox.value) {
            layersCount = 10;
        } else if (thirtyLayerCheckbox.value) {
            layersCount = 30;
        }

        // === Draw mask layers ===
        for (var l = 0; l < layersCount; l++) {
            var offsetX = xPos + rand(-100, 100);
            var offsetY = yPos + rand(-100, 100);

            var scaleFactor = 1 + rand(-20, 20) / 100;
            if (thirtyLayerCheckbox.value && Math.random() < 0.3) {
                scaleFactor = 1.2; // occasional bigger scale for 30-layered
            }

            var shape;
            switch (maskType) {
                case 0: shape = generateBrushyRectangle(offsetX, offsetY, maskWidth * scaleFactor, maskHeight * scaleFactor, rounding); break;
                case 1: shape = generateEllipse(offsetX, offsetY, maskWidth * scaleFactor, maskHeight * scaleFactor, rounding); break;
                case 2: shape = generateSplash(offsetX, offsetY, maskWidth * scaleFactor, maskHeight * scaleFactor, rounding); break;
                case 3: shape = generateCloudy(offsetX, offsetY, maskWidth * scaleFactor, maskHeight * scaleFactor, rounding); break;
                case 4: // From File
                    loadMaskFromAssetsFolderForBounds(bounds, scaleFactor);
                    continue; // skip polygon selection for this iteration
            }


            // Rotation for multiple layers
            if (layersCount > 1) {
                var centerX = xPos + maskWidth / 2;
                var centerY = yPos + maskHeight / 2;
                var angle = rand(0, 360);
                rotateSelection(shape, centerX, centerY, angle);
            }

            if (l === 0) doc.selection.select(shape);
            else doc.selection.select(shape, SelectionType.EXTEND);
        }

        // === Fill black and apply effects ===
        app.foregroundColor.rgb.red = 0;
        app.foregroundColor.rgb.green = 0;
        app.foregroundColor.rgb.blue = 0;
        doc.selection.fill(app.foregroundColor);
        doc.selection.deselect();

        applyRipple(mapRoundingToEffect(rounding, 600, 1500), "large");
        applySpatter(mapRoundingToEffect(rounding, 10, 35));
        applyGaussianBlur(mapRoundingToEffect(rounding, 5, 20));
        if (Math.random() > 0.5) applyNoise(mapRoundingToEffect(rounding, 5, 25));

        statusText.text = "♻️ Re-Mask applied using full options.";
    };




    var roundingGroup = moreTab.add("group");
    roundingGroup.orientation = "row";
    roundingGroup.alignChildren = "left";

    var round25 = roundingGroup.add("radiobutton", undefined, "25%");
    var round50 = roundingGroup.add("radiobutton", undefined, "50%");
    var round75 = roundingGroup.add("radiobutton", undefined, "75%");
    var round100 = roundingGroup.add("radiobutton", undefined, "100%");
    round75.value = true;

    // === Shape Selection Options ===
    var shapeGroup = moreTab.add("group");
    shapeGroup.orientation = "row";
    shapeGroup.alignChildren = "left";

    var shapeRect = shapeGroup.add("radiobutton", undefined, "Box");
    var shapeEllipse = shapeGroup.add("radiobutton", undefined, "Ellipse");
    var shapeSplash = shapeGroup.add("radiobutton", undefined, "Splash");
    var shapeCloudy = shapeGroup.add("radiobutton", undefined, "Fadey");
    var shapeAsset = shapeGroup.add("radiobutton", undefined, "Rapid");


    // === Multi-layer Checkbox ===
    // === Layer count checkboxes (mutually exclusive) ===
    var multiLayerGroup = moreTab.add("group");
    multiLayerGroup.orientation = "row";

    var multiLayerCheckbox = multiLayerGroup.add("checkbox", undefined, "Multi-layer Mask");
    var tenLayerCheckbox = multiLayerGroup.add("checkbox", undefined, "10 Layered");
    var thirtyLayerCheckbox = multiLayerGroup.add("checkbox", undefined, "30 Layered");

    // Toggle logic (only one active at a time)
    multiLayerCheckbox.onClick = function () {
        if (multiLayerCheckbox.value) { tenLayerCheckbox.value = false; thirtyLayerCheckbox.value = false; }
    };
    tenLayerCheckbox.onClick = function () {
        if (tenLayerCheckbox.value) { multiLayerCheckbox.value = false; thirtyLayerCheckbox.value = false; }
    };
    thirtyLayerCheckbox.onClick = function () {
        if (thirtyLayerCheckbox.value) { multiLayerCheckbox.value = false; tenLayerCheckbox.value = false; }
    };



    // === Generate Mask Logic ===
    btnGenerateMask.onClick = function () {
        if (!app.documents.length) {
            alert("⚠ No document open.");
            return;
        }

        var doc = app.activeDocument;
        var dpi = doc.resolution;
        var oneInch = dpi;
        var maskWidth = 1820;
        var maskGap = oneInch;
        var maskHeight = doc.height.as("px") - (maskGap * 2);
        var centerX = doc.width.as("px") / 2;
        var xPos = centerX - (maskWidth / 2);

        var rounding = round25.value ? 25 : round50.value ? 50 : round75.value ? 75 : 100;

        var maskLayer = doc.artLayers.add();
        maskLayer.name = "Mask_" + (Math.floor(Math.random() * 10000) + 1);
        doc.activeLayer = maskLayer;

        var maskType;
        if (shapeRect.value) maskType = 0;
        else if (shapeEllipse.value) maskType = 1;
        else if (shapeSplash.value) maskType = 2;
        else if (shapeCloudy.value) maskType = 3;
        else if (shapeAsset.value) maskType = 4; // new type
        else maskType = (rounding <= 25) ? rand(2, 3) : rand(0, 3);


        // var layersCount = multiLayerCheckbox.value ? rand(2, 3) : 1;
        var layersCount = 1;
        if (multiLayerCheckbox.value) {
            layersCount = rand(2, 3);
        } else if (tenLayerCheckbox.value) {
            layersCount = 10;
        } else if (thirtyLayerCheckbox.value) {
            layersCount = 30;
        }


        for (var l = 0; l < layersCount; l++) {
            var offsetX = xPos + rand(-100, 100);
            var offsetY = maskGap + rand(-100, 100);

            // Size variation for 30-layered
            var scaleFactor = 1 + rand(-20, 20) / 100;
            if (thirtyLayerCheckbox.value && Math.random() < 0.3) {
                scaleFactor = 1.2; // 20% bigger for some layers
            }

            var shape;
            switch (maskType) {
                case 0: shape = generateBrushyRectangle(offsetX, offsetY, maskWidth * scaleFactor, maskHeight * scaleFactor, rounding); break;
                case 1: shape = generateEllipse(offsetX, offsetY, maskWidth * scaleFactor, maskHeight * scaleFactor, rounding); break;
                case 2: shape = generateSplash(offsetX, offsetY, maskWidth * scaleFactor, maskHeight * scaleFactor, rounding); break;
                case 3: shape = generateCloudy(offsetX, offsetY, maskWidth * scaleFactor, maskHeight * scaleFactor, rounding); break;
                case 4: // From File
                    loadMaskFromAssetsFolder(offsetX, offsetY, scaleFactor);
                    continue; // skip polygon selection for this iteration
            }


            // Rotation (center-based)
            if (layersCount > 1) {
                var centerX = xPos + maskWidth / 2;
                var centerY = maskGap + maskHeight / 2;
                var angle = rand(0, 360);
                rotateSelection(shape, centerX, centerY, angle);
            }

            if (l === 0) doc.selection.select(shape);
            else doc.selection.select(shape, SelectionType.EXTEND);
        }


        app.foregroundColor.rgb.red = 0;
        app.foregroundColor.rgb.green = 0;
        app.foregroundColor.rgb.blue = 0;
        doc.selection.fill(app.foregroundColor);
        doc.selection.deselect();

        applyRipple(mapRoundingToEffect(rounding, 600, 1500), "large");
        applySpatter(mapRoundingToEffect(rounding, 10, 35));
        applyGaussianBlur(mapRoundingToEffect(rounding, 5, 20));
        if (Math.random() > 0.5) applyNoise(mapRoundingToEffect(rounding, 5, 25));

        // alert("✅ " + maskName(maskType) + (multiLayerCheckbox.value ? " (Multi-layer)" : "") + " created!");
    };

    function loadMaskFromAssetsFolder(offsetX, offsetY, scaleFactor) {
        var folder = new Folder("C:/Program Files/Adobe/Adobe Photoshop 2025/Presets/Scripts/Rapid Assets/masks");
        if (!folder.exists) {
            alert("⚠ Mask folder not found:\n" + folder.fsName);
            return null;
        }

        var maskFiles = folder.getFiles(function (f) {
            return f instanceof File && /\.(png|svg)$/i.test(f.name);
        });

        if (maskFiles.length === 0) {
            alert("⚠ No PNG or SVG masks found in:\n" + folder.fsName);
            return null;
        }

        var file = maskFiles[Math.floor(Math.random() * maskFiles.length)];

        // Open as a normal document
        var tempDoc = app.open(file);
        tempDoc.selection.selectAll();
        tempDoc.selection.copy();
        tempDoc.close(SaveOptions.DONOTSAVECHANGES);

        // Paste into active doc
        var doc = app.activeDocument;
        doc.paste();
        var placed = doc.activeLayer;

        // Apply offset and scale
        placed.translate(offsetX, offsetY);
        placed.resize(scaleFactor * 100, scaleFactor * 100, AnchorPosition.MIDDLECENTER);

        return placed;
    }


    function loadMaskFromAssetsFolderForBounds(bounds, scaleFactor) {
        var folder = new Folder("C:/Program Files/Adobe/Adobe Photoshop 2025/Presets/Scripts/Rapid Assets/masks");
        if (!folder.exists) {
            alert("⚠ Mask folder not found:\n" + folder.fsName);
            return null;
        }

        var maskFiles = folder.getFiles(function (f) {
            return f instanceof File && /\.(png|svg)$/i.test(f.name);
        });

        if (maskFiles.length === 0) {
            alert("⚠ No PNG or SVG masks found in:\n" + folder.fsName);
            return null;
        }

        var file = maskFiles[Math.floor(Math.random() * maskFiles.length)];

        // Open the mask file (as a normal doc, not Smart Object)
        var tempDoc = app.open(file);
        tempDoc.selection.selectAll();
        tempDoc.selection.copy();
        tempDoc.close(SaveOptions.DONOTSAVECHANGES);

        // Paste into the active document
        var doc = app.activeDocument;
        doc.paste();
        var placed = doc.activeLayer;

        // Get center of the target bounds
        var targetCenterX = (bounds[0].as("px") + bounds[2].as("px")) / 2;
        var targetCenterY = (bounds[1].as("px") + bounds[3].as("px")) / 2;

        // Move placed mask to target center
        var placedBounds = placed.bounds;
        var placedCenterX = (placedBounds[0].as("px") + placedBounds[2].as("px")) / 2;
        var placedCenterY = (placedBounds[1].as("px") + placedBounds[3].as("px")) / 2;
        placed.translate(targetCenterX - placedCenterX, targetCenterY - placedCenterY);

        // Scale mask to roughly fit the box
        var boxWidth = bounds[2].as("px") - bounds[0].as("px");
        var boxHeight = bounds[3].as("px") - bounds[1].as("px");
        var placedWidth = placedBounds[2].as("px") - placedBounds[0].as("px");
        var placedHeight = placedBounds[3].as("px") - placedBounds[1].as("px");

        var scaleX = (boxWidth / placedWidth) * scaleFactor * 100;
        var scaleY = (boxHeight / placedHeight) * scaleFactor * 100;
        placed.resize(scaleX, scaleY, AnchorPosition.MIDDLECENTER);

        return placed;
    }



    // === SHAPE GENERATORS ===
    function generateBrushyRectangle(x, y, w, h, rounding) {
        var points = [];
        var jagged = mapRoundingToEffect(rounding, 50, 10);
        for (var i = 0; i <= w; i += 200) points.push([x + i, y + rand(-jagged, jagged)]);
        for (var j = 0; j <= h; j += 200) points.push([x + w + rand(-jagged, jagged), y + j]);
        for (var i = w; i >= 0; i -= 200) points.push([x + i, y + h + rand(-jagged, jagged)]);
        for (var j = h; j >= 0; j -= 200) points.push([x + rand(-jagged, jagged), y + j]);
        return points;
    }

    function generateEllipse(x, y, w, h, rounding) {
        var points = [];
        var cx = x + w / 2, cy = y + h / 2;
        var segments = 36;
        var jagged = mapRoundingToEffect(rounding, 50, 5);
        for (var i = 0; i < segments; i++) {
            var angle = (i / segments) * 2 * Math.PI;
            points.push([
                cx + Math.cos(angle) * (w / 2 + rand(-jagged, jagged)),
                cy + Math.sin(angle) * (h / 2 + rand(-jagged, jagged))
            ]);
        }
        return points;
    }

    function generateSplash(x, y, w, h, rounding) {
        var points = [];
        var blobs = mapRoundingToEffect(rounding, 6, 3);
        var radiusVariation = mapRoundingToEffect(rounding, 200, 80);
        var centerX = x + w / 2;
        var centerY = y + h / 2;
        for (var b = 0; b < blobs; b++) {
            var angle = Math.random() * 2 * Math.PI;
            var distance = rand(50, 200);
            var blobX = centerX + Math.cos(angle) * distance;
            var blobY = centerY + Math.sin(angle) * distance;
            var blobRadius = radiusVariation;
            var segments = 18;
            for (var i = 0; i < segments; i++) {
                var a = (i / segments) * 2 * Math.PI;
                points.push([
                    blobX + Math.cos(a) * (blobRadius + rand(-30, 30)),
                    blobY + Math.sin(a) * (blobRadius + rand(-30, 30))
                ]);
            }
        }
        return points;
    }

    function generateCloudy(x, y, w, h, rounding) {
        return generateBrushyRectangle(x, y, w, h, rounding);
    }

    function rotateSelection(points, cx, cy, angle) {
        var rad = angle * Math.PI / 180;
        for (var i = 0; i < points.length; i++) {
            var dx = points[i][0] - cx;
            var dy = points[i][1] - cy;
            var nx = dx * Math.cos(rad) - dy * Math.sin(rad);
            var ny = dx * Math.sin(rad) + dy * Math.cos(rad);
            points[i][0] = cx + nx;
            points[i][1] = cy + ny;
        }
    }

    // === FILTERS ===
    function applyGaussianBlur(r) { var id = stringIDToTypeID("gaussianBlur"); var d = new ActionDescriptor(); d.putUnitDouble(stringIDToTypeID("radius"), charIDToTypeID("#Pxl"), r); executeAction(id, d, DialogModes.NO); }
    function applyRipple(a, size) { var id = stringIDToTypeID("ripple"); var d = new ActionDescriptor(); d.putInteger(stringIDToTypeID("amount"), a); d.putEnumerated(stringIDToTypeID("size"), stringIDToTypeID("rippleSize"), stringIDToTypeID(size)); executeAction(id, d, DialogModes.NO); }
    function applyNoise(a) { var id = stringIDToTypeID("addNoise"); var d = new ActionDescriptor(); d.putUnitDouble(stringIDToTypeID("amount"), charIDToTypeID("#Prc"), a); d.putBoolean(stringIDToTypeID("monochromatic"), true); executeAction(id, d, DialogModes.NO); }
    function applySpatter(r) { var id = stringIDToTypeID("spatter"); var d = new ActionDescriptor(); d.putInteger(stringIDToTypeID("radius"), r); executeAction(id, d, DialogModes.NO); }

    // === UTILS ===
    function mapRoundingToEffect(rounding, strong, soft) {
        return Math.floor(((100 - rounding) / 100) * strong + (rounding / 100) * soft);
    }

    function maskName(type) {
        return ["Brushy Rectangle", "Ellipse", "Splash", "Cloudy"][type];
    }

    function rand(min, max) {
        return Math.floor(Math.random() * (max - min + 1)) + min;
    }












    ////////////////////////////////////////////////////////////////////////////////




    // === RANDOM CAPTION + FLIP + ROTATE BUTTONS ===
    moreTab.add("statictext", undefined, "Text Tools:");
    var captionGroup = moreTab.add("group");
    captionGroup.orientation = "row";
    captionGroup.spacing = 0;

    var captionGroup2 = moreTab.add("group");
    captionGroup2.orientation = "row";
    captionGroup2.spacing = 0;

    // Buttons
    // var captionButton = captionGroup.add("button", undefined, "Random Caption");
    var flipHButton = captionGroup.add("button", undefined, "↔");
    var flipVButton = captionGroup.add("button", undefined, "↕");
    var rotateButton = captionGroup.add("button", undefined, "⟳");

    // Track rotation state
    var currentRotation = 0;


    // Add radio buttons for categories
    var categoryGroup = captionGroup2.add("panel", undefined, "Select Category");
    categoryGroup.orientation = "row";
    categoryGroup.spacing = 0;
    categoryGroup.margins = 5;

    // Create radio buttons
    var weddingRadio = categoryGroup.add("radiobutton", undefined, "Wedding");
    var engagementRadio = categoryGroup.add("radiobutton", undefined, "Enga");
    var seemanthamRadio = categoryGroup.add("radiobutton", undefined, "Seemantham");
    var halfSareeRadio = categoryGroup.add("radiobutton", undefined, "Half Saree");
    var birthdayRadio = categoryGroup.add("radiobutton", undefined, "Birthday");

    // Default selection
    weddingRadio.value = true;

    // Captions grouped by category
    var captionsByCategory = {
        "Wedding": [
            "Best Day", "Best Moments", "Beautiful Day", "The Couple",
            "Wedding", "The Wedding", "Forever Begins Today",
            "Tied with Love", "Two Hearts, One Story", "A Promise Made",
            "You & Me", "Always", "Whispers of Love", "Timeless Union",
            "Eternal Embrace", "In Bloom Together", "#ForeverUs", "#Forever",
            "A Day to Remember", "Two souls, one heart. 💍", "Forever starts today – let's celebrate love!",
            "Love in full bloom on this magical day. 🌸", "Wedding vibes: Pure joy and endless romance.",
            "Cheers to the couple who found their perfect match!", "A day of dreams coming true. 💕"
        ],
        "Engagement": [
            "Engaged and in love!", "Two hearts united", "The beginning of forever",
            "A spark that lights up life", "Sealed with a kiss 💍", "The ring says it all",
            "Our adventure begins", "Together is a beautiful place to be"
        ],
        "Seemantham": [
            "Blessings on this special day", "A joyful celebration", "Traditions and love",
            "Family ties that strengthen", "A beautiful beginning", "Cherished moments ahead"
        ],
        "Half Saree": [
            "Grace and elegance", "A radiant glow", "A celebration of tradition",
            "Youthful charm and beauty", "Wrapped in silk and smiles", "Moments to treasure forever"
        ],
        "Birthday": [
            "Happy Birthday!", "Celebrate your special day", "Wishing you joy and love",
            "Another year wiser", "May all your dreams come true", "Cheers to more adventures"
        ]
    };

    // Random Caption button
    var captionButton = captionGroup.add("button", undefined, "Random Caption");


    captionButton.onClick = function () {
        if (!app.documents.length) {
            alert("⚠ Please open a document first.");
            return;
        }

        var doc = app.activeDocument;
        var selectedCategory = "Wedding"; // default
        if (engagementRadio.value) selectedCategory = "Engagement";
        else if (seemanthamRadio.value) selectedCategory = "Seemantham";
        else if (halfSareeRadio.value) selectedCategory = "Half Saree";
        else if (birthdayRadio.value) selectedCategory = "Birthday";

        var captions = captionsByCategory[selectedCategory];
        if (!captions || captions.length === 0) {
            alert("⚠ No captions found for " + selectedCategory);
            return;
        }

        var randomCaption = captions[Math.floor(Math.random() * captions.length)];

        try {
            var textLayer = null;

            // Check if a text layer is selected
            if (doc.activeLayer && doc.activeLayer.kind === LayerKind.TEXT) {
                textLayer = doc.activeLayer;
                textLayer.textItem.contents = randomCaption; // replace existing text
                statusText.text = "✅ Updated text layer with random caption.";
            } else {
                // No text layer selected → create new one
                textLayer = doc.artLayers.add();
                textLayer.kind = LayerKind.TEXT;
                textLayer.name = "Caption";
                textLayer.textItem.contents = randomCaption;
                textLayer.textItem.position = [doc.width.as("px") / 2, doc.height.as("px") / 2]; // center
                textLayer.textItem.justification = Justification.CENTER;
                textLayer.textItem.size = 120; // ✅ set font size to 120 px

                statusText.text = "✅ Created new text layer with random caption.";
            }
        } catch (e) {
            alert("⚠ An error occurred:\n" + e.message);
        }
    };



    flipHButton.onClick = function () {
        try {
            var layer = app.activeDocument.activeLayer;
            if (layer.kind === LayerKind.TEXT) {
                layer.resize(-100, 100, AnchorPosition.MIDDLECENTER);
            } else {
                alert("⚠ Please select a text layer first!");
            }
        } catch (e) {
            alert("⚠ No layer selected!");
        }
    };

    // Flip Vertical
    flipVButton.onClick = function () {
        try {
            var layer = app.activeDocument.activeLayer;
            if (layer.kind === LayerKind.TEXT) {
                layer.resize(100, -100, AnchorPosition.MIDDLECENTER);
            } else {
                alert("⚠ Please select a text layer first!");
            }
        } catch (e) {
            alert("⚠ No layer selected!");
        }
    };

    // Rotate 90° each click
    rotateButton.onClick = function () {
        try {
            var layer = app.activeDocument.activeLayer;
            if (layer.kind === LayerKind.TEXT) {
                currentRotation = (currentRotation + 90) % 360;
                layer.rotate(90, AnchorPosition.MIDDLECENTER);
            } else {
                alert("⚠ Please select a text layer first!");
            }
        } catch (e) {
            alert("⚠ No layer selected!");
        }
    };
    // === RANDOM CAPTION + FLIP + ROTATE BUTTONS ===





    var scaleGroup = moreTab.add("group");
    scaleGroup.orientation = "row";
    scaleGroup.spacing = 0;
    scaleGroup.alignChildren = ["left", "center"];
    scaleGroup.add("statictext", undefined, "Layer Size:");

    var btnSizeMinus = scaleGroup.add("button", undefined, "−");
    var btnSizePlus = scaleGroup.add("button", undefined, "+");
    btnSizeMinus.preferredSize.width = 40;
    btnSizePlus.preferredSize.width = 40;

    // === 250 DPI BUTTON ===
    scaleGroup.add("statictext", undefined, "Canvas DPI:");
    var btnSet250DPI = scaleGroup.add("button", undefined, "📏 250");
    btnSet250DPI.onClick = function () {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }
        var doc = app.activeDocument;
        var currentResample = app.preferences.resizeImageResample;
        app.preferences.resizeImageResample = ResampleMethod.NONE;
        doc.resizeImage(undefined, undefined, 250);
        app.preferences.resizeImageResample = currentResample;
        statusText.text = "✅ Resolution set to 250 DPI.";
    };
    // === 300 DPI BUTTON ===
    var btnSet300DPI = scaleGroup.add("button", undefined, "📏 300");
    btnSet300DPI.onClick = function () {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }
        var doc = app.activeDocument;
        var currentResample = app.preferences.resizeImageResample;
        app.preferences.resizeImageResample = ResampleMethod.NONE;
        doc.resizeImage(undefined, undefined, 300);
        app.preferences.resizeImageResample = currentResample;
        statusText.text = "✅ Resolution set to 300 DPI.";
    };


    // ===================== RANDOM ASSET UI (EMOJI RADIO BUTTONS) =====================



    moreTab.add("statictext", undefined, "Rapid Assets:").preferredSize.width = 200;
    // Category mapping: emoji → folder name
    var categoryMap = {
        "🌸": "Flowers",
        "🎂": "Birthday",
        "🦋": "Butterflies",
        "✨": "Effects",
        "❤️": "Hearts",
        "📷": "Lens"
    };

    // Manual emoji list for compatibility
    var emojis = ["🌸", "🎂", "🦋", "✨", "❤️", "📷"];

    var grpCategory = moreTab.add("group");
    grpCategory.orientation = "row";
    grpCategory.alignChildren = ["left", "center"];
    grpCategory.spacing = 0;

    var catRadios = {};
    for (var i = 0; i < emojis.length; i++) {
        var emoji = emojis[i];
        catRadios[emoji] = grpCategory.add("radiobutton", undefined, emoji);
    }
    // Default category: Flowers (🌸)
    catRadios["🌸"].value = true;

    // Checkbox: Smart Object or not
    var chkSmartObject = grpCategory.add("checkbox", undefined, "Obj");
    chkSmartObject.value = true; // default checked

    // Random Asset Button
    var btnAddRandomAsset = grpCategory.add("button", undefined, "🎨 Add");

    btnAddRandomAsset.onClick = function () {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }

        var doc = app.activeDocument;

        // Find selected category emoji and map to folder
        var selectedCategoryFolder = categoryMap["🌸"]; // default
        for (var i = 0; i < emojis.length; i++) {
            if (catRadios[emojis[i]].value) {
                selectedCategoryFolder = categoryMap[emojis[i]];
                break;
            }
        }

        // Build category folder path
        var categoryFolder = new Folder("C:/Program Files/Adobe/Adobe Photoshop 2025/Presets/Scripts/Rapid Assets/" + selectedCategoryFolder);

        if (!categoryFolder.exists) {
            alert("⚠️ Category folder not found:\n" + categoryFolder.fsName);
            return;
        }

        // Get all SVG & PNG files in category
        var assetFiles = categoryFolder.getFiles(function (f) {
            return f instanceof File && /\.(svg|png)$/i.test(f.name);
        });

        if (assetFiles.length === 0) {
            alert("⚠️ No SVG or PNG files found in:\n" + categoryFolder.fsName);
            return;
        }

        // Pick a random file
        var randomIndex = Math.floor(Math.random() * assetFiles.length);
        var assetFile = assetFiles[randomIndex];

        // Remember currently selected layer (if any)
        var targetLayer = null;
        try {
            targetLayer = doc.activeLayer;
        } catch (e) {
            targetLayer = null;
        }

        // Place the file
        if (chkSmartObject.value) {
            // Place as Smart Object
            var desc = new ActionDescriptor();
            desc.putPath(charIDToTypeID('null'), new File(assetFile));
            executeAction(charIDToTypeID('Plc '), desc, DialogModes.NO);
        } else {
            // Open and paste rasterized
            var tempDoc = app.open(assetFile);
            tempDoc.selection.selectAll();
            tempDoc.selection.copy();
            tempDoc.close(SaveOptions.DONOTSAVECHANGES);
            doc.paste();
        }

        var placedLayer = doc.activeLayer;

        // Move the placed asset
        if (targetLayer && targetLayer != placedLayer) {
            placedLayer.move(targetLayer, ElementPlacement.PLACEBEFORE);
        } else {
            var bgLayer = findLayerByName(doc, "new BG");
            if (bgLayer) {
                placedLayer.move(bgLayer, ElementPlacement.PLACEBEFORE);
            } else {
                try {
                    var background = doc.backgroundLayer;
                    placedLayer.move(background, ElementPlacement.PLACEBEFORE);
                } catch (e) {
                    // if no background layer, leave on top
                }
            }
        }

        // Update panel status
        try {
            statusText.text = "✅ Added from " + selectedCategoryFolder + ": " + assetFile.name;
        } catch (e) {
            alert("✅ Added from " + selectedCategoryFolder + ": " + assetFile.name);
        }
    };

    // ===================== HELPER FUNCTION =====================
    function findLayerByName(container, name) {
        for (var i = 0; i < container.layers.length; i++) {
            var l = container.layers[i];
            if (l.name === name) return l;
            if (l.typename === "LayerSet") {
                var found = findLayerByName(l, name);
                if (found) return found;
            }
        }
        return null;
    }









    moreTab.add("statictext", undefined, "📐 Guide Presets:").preferredSize.width = 200;

    // --- Two Buttons per Row ---
    var guideRow1 = moreTab.add("group");
    guideRow1.orientation = "row";
    guideRow1.spacing = 0;
    guideRow1.alignChildren = ["fill", "center"];


    var customGuideGroup = moreTab.add("group");
    customGuideGroup.orientation = "row";
    customGuideGroup.spacing = 0;

    customGuideGroup.add("statictext", undefined, "Margin (in):");
    var marginInput = customGuideGroup.add("edittext", undefined, "1.0");
    marginInput.characters = 4;
    // marginInput.preferredSize.width = 40;

    var btnCustomGolden = customGuideGroup.add("button", undefined, "📐 New Guideline");
    // btnCustomGolden.preferredSize.width = 110;

    var clearGuidesBtn = customGuideGroup.add("button", undefined, "🩹 Clear");
    // clearGuidesBtn.preferredSize.width = 60;


    // ========== QUICK FX PANEL ==========

    moreTab.add("panel", undefined, "🛠️ Quick FX / Canvas Tools").alignChildren = "fill";
    moreTab.add("statictext", undefined, "Canvas:").preferredSize.width = 200;

    var fxGroup = moreTab.add("group");
    fxGroup.orientation = "column";
    fxGroup.spacing = 0;
    fxGroup.alignChildren = "fill";

    var flipGroup = fxGroup.add("group");
    flipGroup.orientation = "row";
    flipGroup.spacing = 0;


    var btnFlipH = flipGroup.add("button", undefined, "↔ Flip H");
    var btnFlipV = flipGroup.add("button", undefined, "↕ Flip V");
    var btnRotateCanvas = flipGroup.add("button", undefined, "🔄 Rotate 90°");




    // ================= Curve/Shape Tools inside moreTab =================
    var curveData = {}; // optional per-layer store (kept for compatibility)

    // --- Panel inside moreTab ---
    var rectPanel = moreTab.add("panel", undefined, "Shapes");
    rectPanel.orientation = "row";
    rectPanel.alignChildren = ["fill", "fill"];
    rectPanel.spacing = 5;

    // --- Rectangle Only button ---
    var btnRectangleOnly = rectPanel.add("button", undefined, "Rectangle");
    btnRectangleOnly.onClick = function () {
        var selIDs = getSelectedLayerIDs();
        if (!selIDs || selIDs.length === 0) {
            alert("No layers selected");
            return;
        }

        // Process each selected layer (no grouping)
        for (var i = 0; i < selIDs.length; i++) {
            try {
                selectLayerByID(selIDs[i]);
                var layer = app.activeDocument.activeLayer;

                // Default radius 5; keep curveData compatibility if you want to change later
                if (!curveData[layer.id]) {
                    curveData[layer.id] = { radius: 5, bounds: layer.bounds };
                }

                var bounds = layer.bounds;
                createCurvedShape(bounds, curveData[layer.id].radius); // creates rectangle shape above current layer
                layer.remove(); // remove original
            } catch (e) {
                // Skip any problematic layer and continue
            }
        }
    };

    // --- Rectangle + Clip button ---
    var btnRectangleClip = rectPanel.add("button", undefined, "Rectangle + Clip");
    btnRectangleClip.onClick = function () {
        var selIDs = getSelectedLayerIDs();
        if (!selIDs || selIDs.length === 0) {
            alert("No layers selected");
            return;
        }

        // Process each selected layer (no grouping)
        for (var i = 0; i < selIDs.length; i++) {
            try {
                selectLayerByID(selIDs[i]);
                var layer = app.activeDocument.activeLayer;

                if (!curveData[layer.id]) {
                    curveData[layer.id] = { radius: 5, bounds: layer.bounds };
                }

                var bounds = layer.bounds;
                var newShape = createCurvedShape(bounds, curveData[layer.id].radius); // created above current layer
                layer.remove(); // remove original

                // Ensure the new shape is active
                app.activeDocument.activeLayer = newShape;

                // === Select the layer above ===
                var idslct = charIDToTypeID("slct");
                var desc1 = new ActionDescriptor();
                var ref1 = new ActionReference();
                ref1.putEnumerated(charIDToTypeID("Lyr "), charIDToTypeID("Ordn"), charIDToTypeID("Frwr")); // Forward = above
                desc1.putReference(charIDToTypeID("null"), ref1);
                executeAction(idslct, desc1, DialogModes.NO);

                // === Clip it to the shape below ===
                var idGrpL = stringIDToTypeID("groupEvent");
                var desc2 = new ActionDescriptor();
                var ref2 = new ActionReference();
                ref2.putEnumerated(charIDToTypeID("Lyr "), charIDToTypeID("Ordn"), charIDToTypeID("Trgt"));
                desc2.putReference(charIDToTypeID("null"), ref2);
                executeAction(idGrpL, desc2, DialogModes.NO);
            } catch (e) {
                // If no layer above or clip fails, keep going
                // You can uncomment to see errors:
                // alert("Could not clip: " + e.message);
            }
        }
    };

    // ======= Helper Functions =======

    // Get IDs of all selected layers without grouping
    function getSelectedLayerIDs() {
        var ids = [];
        var s2t = stringIDToTypeID;
        var c2t = charIDToTypeID;

        var ref = new ActionReference();
        ref.putProperty(s2t("property"), s2t("targetLayers"));
        ref.putEnumerated(s2t("document"), s2t("ordinal"), s2t("targetEnum"));

        try {
            var desc = executeActionGet(ref);
            if (desc.hasKey(s2t("targetLayers"))) {
                var list = desc.getList(s2t("targetLayers"));
                for (var i = 0; i < list.count; i++) {
                    var index = list.getReference(i).getIndex(); // Photoshop 1-based layer index in the stack
                    var ref2 = new ActionReference();
                    ref2.putIndex(c2t("Lyr "), index);
                    var desc2 = executeActionGet(ref2);
                    var id = desc2.getInteger(s2t("layerID"));
                    ids.push(id);
                }
            } else {
                // Single selection fallback
                ids.push(getActiveLayerId());
            }
        } catch (e) {
            // Some versions throw if only one layer is selected
            ids.push(getActiveLayerId());
        }
        return ids;
    }

    function getActiveLayerId() {
        var ref = new ActionReference();
        ref.putEnumerated(charIDToTypeID("Lyr "), charIDToTypeID("Ordn"), charIDToTypeID("Trgt"));
        var desc = executeActionGet(ref);
        return desc.getInteger(stringIDToTypeID("layerID"));
    }

    function selectLayerByID(id) {
        var ref = new ActionReference();
        ref.putIdentifier(charIDToTypeID("Lyr "), id);
        var desc = new ActionDescriptor();
        desc.putReference(charIDToTypeID("null"), ref);
        executeAction(charIDToTypeID("slct"), desc, DialogModes.NO);
    }

    // Your existing rectangle shape creator (kept unchanged)
    function createCurvedShape(bounds, radius) {
        var left = bounds[0].as("px");
        var top = bounds[1].as("px");
        var right = bounds[2].as("px");
        var bottom = bounds[3].as("px");

        var idMk = charIDToTypeID("Mk  ");
        var desc = new ActionDescriptor();
        var idnull = charIDToTypeID("null");
        var ref = new ActionReference();
        ref.putClass(stringIDToTypeID("contentLayer"));
        desc.putReference(idnull, ref);

        var desc2 = new ActionDescriptor();
        var idType = charIDToTypeID("Type");
        var desc3 = new ActionDescriptor();

        // Fill color (#dcdcdc)
        var idClr = charIDToTypeID("Clr ");
        var colorDesc = new ActionDescriptor();
        colorDesc.putDouble(charIDToTypeID("Rd  "), 220);
        colorDesc.putDouble(charIDToTypeID("Grn "), 220);
        colorDesc.putDouble(charIDToTypeID("Bl  "), 220);
        desc3.putObject(idClr, charIDToTypeID("RGBC"), colorDesc);
        desc2.putObject(idType, stringIDToTypeID("solidColorLayer"), desc3);

        // Rectangle with corner radius
        var idShp = charIDToTypeID("Shp ");
        var rectDesc = new ActionDescriptor();
        rectDesc.putUnitDouble(charIDToTypeID("Top "), charIDToTypeID("#Pxl"), top);
        rectDesc.putUnitDouble(charIDToTypeID("Left"), charIDToTypeID("#Pxl"), left);
        rectDesc.putUnitDouble(charIDToTypeID("Btom"), charIDToTypeID("#Pxl"), bottom);
        rectDesc.putUnitDouble(charIDToTypeID("Rght"), charIDToTypeID("#Pxl"), right);
        rectDesc.putUnitDouble(stringIDToTypeID("cornerRadius"), charIDToTypeID("#Pxl"), radius || 0);
        desc2.putObject(idShp, charIDToTypeID("Rctn"), rectDesc);

        desc.putObject(charIDToTypeID("Usng"), stringIDToTypeID("contentLayer"), desc2);
        executeAction(idMk, desc, DialogModes.NO);

        return app.activeDocument.activeLayer; // the new rectangle shape layer
    }


    /////////////////////////////////////////////////////////////



    // Group panel for feather box controls
    var featherPanel = homeTab.add("panel", undefined, "Feather Box");
    featherPanel.orientation = "column";
    featherPanel.alignChildren = ["fill", "center"];
    featherPanel.spacing = 0;
    featherPanel.margins = 6;

    // --- Row 1: Height & Width ---
    var row1 = featherPanel.add("group");
    row1.orientation = "row";
    row1.alignChildren = ["left", "center"];
    row1.spacing = 0;

    row1.add("statictext", undefined, "H:");
    var heightInput = row1.add("edittext", undefined, "1900");
    heightInput.preferredSize.width = 60;

    row1.add("statictext", undefined, "W:");
    var widthInput = row1.add("edittext", undefined, "1275");
    widthInput.preferredSize.width = 60;



    row1.add("statictext", undefined, "Fr:");
    var featherInput = row1.add("edittext", undefined, "50");
    featherInput.preferredSize.width = 60;

    var featherBtn = row1.add("button", undefined, "Feather Box");

    // --- Button Action ---
    featherBtn.onClick = function () {
        if (!app.documents.length) {
            alert("No document open!");
            return;
        }

        var doc = app.activeDocument;
        var boxH = parseInt(heightInput.text, 10);
        var boxW = parseInt(widthInput.text, 10);
        var featherPx = parseInt(featherInput.text, 10);

        if (isNaN(boxH) || isNaN(boxW) || isNaN(featherPx)) {
            alert("Please enter valid numbers.");
            return;
        }

        // Center coordinates
        var fullW = doc.width.as("px");
        var fullH = doc.height.as("px");
        var startX = (fullW - boxW) / 2;
        var startY = (fullH - boxH) / 2;
        var endX = startX + boxW;
        var endY = startY + boxH;

        // Create new layer
        var boxLayer = doc.artLayers.add();
        boxLayer.name = "Feather Box";

        // Make selection
        doc.selection.select([
            [startX, startY],
            [endX, startY],
            [endX, endY],
            [startX, endY]
        ]);

        // Apply feather
        doc.selection.feather(featherPx);

        // Fill with foreground color
        var fillColor = new SolidColor();
        fillColor.rgb.red = 55;
        fillColor.rgb.green = 55;
        fillColor.rgb.blue = 55;
        doc.selection.fill(fillColor);

        doc.selection.deselect();
    };








    /////////////////////////////////////////////////////////////






    // Sorting Layers
    var btnSort = win.add("button", undefined, "⇈ Sort Selected Layer by Name");
    btnSort.onClick = sortSelectedLayersByName;

    function sortSelectedLayersByName() {
        var doc = app.activeDocument;
        var selected = getSelectedLayersSORT(doc);

        if (selected.length < 2) {
            alert("⚠️ Select at least 2 layers to sort.");
            return;
        }
        // Sort layers by the number in their name (Box 1, Box 2, etc.)
        selected.sort(function (a, b) {
            return extractBoxNumberSORT(a.name) - extractBoxNumberSORT(b.name);
        });

        // Move layers in correct order to the topmost position among selected
        var referenceLayer = selected[0];
        for (var i = 1; i < selected.length; i++) {
            selected[i].move(referenceLayer, ElementPlacement.PLACEAFTER);
            referenceLayer = selected[i]; // Update reference to maintain order
        }
    }
    function extractBoxNumberSORT(name) {
        var match = name.match(/\d+/);
        return match ? parseInt(match[0]) : 0;
    }
    // Recursive selection collector
    function getSelectedLayersSORT(doc) {
        var selectedLayers = [];
        var ref = new ActionReference();
        ref.putProperty(charIDToTypeID("Prpr"), stringIDToTypeID("targetLayers"));
        ref.putEnumerated(charIDToTypeID("Dcmn"), charIDToTypeID("Ordn"), charIDToTypeID("Trgt"));
        try {
            var desc = executeActionGet(ref);
            if (desc.hasKey(stringIDToTypeID("targetLayers"))) {
                var selIndexList = desc.getList(stringIDToTypeID("targetLayers"));
                for (var i = 0; i < selIndexList.count; i++) {
                    var index = selIndexList.getReference(i).getIndex();
                    var layer = getLayerByItemIndexSORT(doc, index);
                    if (layer) selectedLayers.push(layer);
                }
            }
        } catch (e) {
            // Only one layer selected
            selectedLayers.push(doc.activeLayer);
        }
        return selectedLayers;
    }
    function getLayerByItemIndexSORT(doc, index) {
        var ref = new ActionReference();
        ref.putIndex(charIDToTypeID("Lyr "), index);
        var desc = executeActionGet(ref);
        var layerId = desc.getInteger(stringIDToTypeID("layerID"));
        return findLayerByIdSORT(doc, layerId);
    }
    function findLayerByIdSORT(parent, layerId) {
        for (var i = 0; i < parent.layers.length; i++) {
            var layer = parent.layers[i];
            if (layer.id === layerId) return layer;
            if (layer.typename === "LayerSet") {
                var found = findLayerByIdSORT(layer, layerId);
                if (found) return found;
            }
        }
        return null;
    }
    function forEachLayerSORT(container, callback) {
        for (var i = 0; i < container.layers.length; i++) {
            var layer = container.layers[i];
            if (layer.typename === "ArtLayer") {
                callback(layer);
            } else if (layer.typename === "LayerSet") {
                forEachLayerSORT(layer, callback);
            }
        }
    }
    // Sorting Layers




    /////////////////////////////////////////////////

    // === New File + Random BG + Mode Selection ===
    var newFileGroup = win.add("group");
    newFileGroup.orientation = "row";
    newFileGroup.alignChildren = ["center", "center"];
    newFileGroup.spacing = 10;

    // === Create New File with Random BG ===
    var btnNewRandBG = newFileGroup.add("button", undefined, "📄 New File");
    btnNewRandBG.preferredSize.width = 200;
    btnNewRandBG.graphics.foregroundColor = selectBtn.graphics.newPen(
        selectBtn.graphics.PenType.SOLID_COLOR,
        [0.9, 0.7, 0.2],
        1
    );

    // === Radio Buttons ===
    var modeGroup = newFileGroup.add("group");
    modeGroup.orientation = "row";
    modeGroup.alignChildren = ["left", "center"];
    modeGroup.spacing = 5;

    var rbPremium = modeGroup.add("radiobutton", undefined, "🌟 Premium");
    var rbClassic = modeGroup.add("radiobutton", undefined, "📄 Classic");
    rbPremium.value = true; // ✅ Premium default

    btnNewRandBG.onClick = function () {
        var w, h, res;

        if (app.documents.length > 0) {
            // ✅ Use active document size
            var srcDoc = app.activeDocument;
            w = srcDoc.width;
            h = srcDoc.height;
            res = srcDoc.resolution;
        } else {
            // ✅ Default size: 36×12 inch at 250 dpi
            w = new UnitValue(36, "in");
            h = new UnitValue(12, "in");
            res = 250;
        }

        // Create new doc with WHITE Background
        var newDoc = app.documents.add(w, h, res, "RandomBG Doc", NewDocumentMode.RGB, DocumentFill.WHITE);

        // Add "new BG" above Background
        var bgLayer = newDoc.artLayers.add();
        bgLayer.name = "new BG";
        try {
            bgLayer.move(newDoc.backgroundLayer, ElementPlacement.PLACEAFTER);
        } catch (e) {
            bgLayer.move(newDoc, ElementPlacement.PLACEATBEGINNING);
        }
        newDoc.activeLayer = bgLayer;

        // 🌟 Premium Mode
        if (rbPremium.value) {
            var gray = Math.floor(200 + Math.random() * 35);
            var col = createSolidColor(gray, gray, gray);
            fillSolidOnLayer(bgLayer, col);
            statusText.text = "🌟 Premium: New file created with Gray BG.";
        }

        // 📄 Classic Mode
        else if (rbClassic.value) {
            var choice = Math.floor(Math.random() * 3);

            if (choice === 0) {
                var base1 = randomLightColor();
                var base2 = oppositeColor(base1);
                var leftLight = Math.random() < 0.5;
                fillSplit(bgLayer, base1, base2, leftLight);
                statusText.text = "✅ New file created with Split BG.";
            }
            else if (choice === 1) {
                var base1 = randomColor();
                var base2 = deepVersion(base1, 60);
                fillHalf(bgLayer, base1, base2);
                statusText.text = "✅ New file created with Half BG.";
            }
            else {
                var placed = loadBGImageFromFolder("C:/Program Files/Adobe/Adobe Photoshop 2025/Presets/Scripts/Rapid Assets/backgrounds");
                if (placed) {
                    placed.move(bgLayer, ElementPlacement.PLACEBEFORE);
                    placed.merge();
                    statusText.text = "✅ New file created with Rapid Image BG.";
                } else {
                    statusText.text = "⚠️ No rapid image found, fallback to Half.";
                    var base1 = randomColor();
                    var base2 = deepVersion(base1, 60);
                    fillHalf(bgLayer, base1, base2);
                }
            }
        }

        // ✅ Apply guides to the new document
        addGuidesWithMargins(newDoc);
    };

    // --- Helper: add guides (1 inch margins + 3 center verticals) ---
    function addGuidesWithMargins(doc) {
        var wInches = doc.width.as("in");
        var hInches = doc.height.as("in");

        // 1 inch margins
        doc.guides.add(Direction.VERTICAL, new UnitValue(1, "in"));
        doc.guides.add(Direction.VERTICAL, new UnitValue(wInches - 1, "in"));
        doc.guides.add(Direction.HORIZONTAL, new UnitValue(1, "in"));
        doc.guides.add(Direction.HORIZONTAL, new UnitValue(hInches - 1, "in"));

        // Center + ±1 inch (vertical only)
        var centerX = wInches / 2;
        doc.guides.add(Direction.VERTICAL, new UnitValue(centerX, "in"));
        doc.guides.add(Direction.VERTICAL, new UnitValue(centerX - 1, "in"));
        doc.guides.add(Direction.VERTICAL, new UnitValue(centerX + 1, "in"));
    }

    /////////////////////////////////////////////////


    // ====================== SMART CLIP BUTTON ======================
    btnSmartFill.onClick = function () {
        if (app.documents.length === 0) {
            alert("⚠️ No document open.");
            return;
        }

        var doc = app.activeDocument;
        var layers = getSelectedLayersAM();

        if (layers.length === 0) {
            alert("⚠️ Please select some layers.");
            return;
        }

        if (!selectedImages || selectedImages.length === 0) {
            alert("⚠️ No images loaded. Please select or load a folder.");
            return;
        }

        // Split selected images by orientation (like your selectBtn does)
        var split = splitByOrientationCached(selectedImages);
        var portraits = split.portrait.slice();
        var landscapes = split.landscape.slice();

        var N = layers.length;
        statusText.text = "🔄 Smart Clipping " + N + " layers...";

        var usedImages = [];

        for (var i = 0; i < N; i++) {
            var boxLayer = layers[i];
            var b = boxLayer.bounds;
            var boxW = b[2].as("px") - b[0].as("px");
            var boxH = b[3].as("px") - b[1].as("px");
            var isPortraitBox = boxH > boxW;

            // Pick matching image
            var matchedImage = null;
            if (isPortraitBox && portraits.length > 0) {
                matchedImage = portraits.shift();
            } else if (!isPortraitBox && landscapes.length > 0) {
                matchedImage = landscapes.shift();
            } else if (selectedImages.length > 0) {
                matchedImage = selectedImages.shift(); // fallback
            }

            if (!matchedImage) continue;

            // --- Open & Copy ---
            var imgDoc = open(matchedImage);
            imgDoc.selection.selectAll();
            imgDoc.selection.copy();
            imgDoc.close(SaveOptions.DONOTSAVECHANGES);

            app.activeDocument = doc;
            selectLayerById(boxLayer.id);

            var pasted = doc.paste();
            pasted.move(boxLayer, ElementPlacement.PLACEBEFORE);



            // Optional Smart Object conversion (controlled by toggle)
            if (smartObjectToggle.value) {
                try {
                    app.activeDocument.activeLayer = pasted;
                    executeAction(stringIDToTypeID("newPlacedLayer"), undefined, DialogModes.NO);
                    pasted = doc.activeLayer; // update reference to smart object
                } catch (e) { }
            }




            // Clip
            pasted.grouped = true;


            // Fit according to toggles
            if (fitToggle.value) {
                fitToBounds(pasted, boxLayer);
            } else if (biggerFitToggle.value) {
                fitBiggerThanLayer(pasted, boxLayer, 1.5);
            } else if (mediumFitToggle.value) {
                fitBiggerThanLayer(pasted, boxLayer, 1.2);
            } else if (smallFitToggle.value) {
                fitBiggerThanLayer(pasted, boxLayer, 1.1);
            } else {
                centerToLayer(pasted, boxLayer);
            }

            usedImages.push(matchedImage);
        }

        // Remove used images from pool
        for (var j = 0; j < usedImages.length; j++) {
            var idx = selectedImages.indexOf(usedImages[j]);
            if (idx > -1) selectedImages.splice(idx, 1);
        }

        // Update UI
        var splitNow = splitByOrientationCached(selectedImages);
        imageCountText.text =
            "Images selected: " + selectedImages.length +
            "   (L: " + splitNow.landscape.length + ", P: " + splitNow.portrait.length + ")";
        statusText.text = "✅ " + usedImages.length + " images clipped!";
    };













    //////////////////////////////
    //////////////////////////////
    //////////////////////////////
    //////////////////////////////



    var statusText = win.add("statictext", undefined, "Status: Waiting...");
    statusText.preferredSize.width = 200;
    // Change font size
    statusText.graphics.font = ScriptUI.newFont("Arial", "BOLD", 12);
    statusText.graphics.foregroundColor = selectBtn.graphics.newPen(
        selectBtn.graphics.PenType.SOLID_COLOR,
        [1, 1, 0],
        1
    );



    var closeBtn = win.add("button", undefined, "❌ Close Panel");
    closeBtn.preferredSize.width = 200;
    closeBtn.onClick = function () {
        win.close();
    };
    closeBtn.graphics.foregroundColor = selectBtn.graphics.newPen(
        selectBtn.graphics.PenType.SOLID_COLOR,
        [1, 0, 0],
        1
    );




    win.add("statictext", undefined, "\"Click. Clip. Chill.\" - Lazy Clipper").preferredSize.width = 200;





    btnSizePlus.onClick = function () {
        scaleActiveLayer(1.05); // +5%
    };

    btnSizeMinus.onClick = function () {
        scaleActiveLayer(0.95); // −5%
    };



    btnCustomGolden.onClick = function () {
        if (!app.documents.length) return;
        var doc = app.activeDocument;
        var originalUnits = app.preferences.rulerUnits;

        var margin = parseFloat(marginInput.text);
        if (isNaN(margin) || margin <= 0) {
            alert("⚠️ Please enter a valid margin in inches.");
            return;
        }

        app.preferences.rulerUnits = Units.INCHES;
        var w_in = doc.width.as("in");
        var h_in = doc.height.as("in");

        doc.guides.add(Direction.HORIZONTAL, UnitValue(margin, "in"));
        doc.guides.add(Direction.HORIZONTAL, UnitValue(h_in - margin, "in"));
        doc.guides.add(Direction.VERTICAL, UnitValue(margin, "in"));
        doc.guides.add(Direction.VERTICAL, UnitValue(w_in - margin, "in"));

        app.preferences.rulerUnits = Units.PIXELS;
        var w_px = doc.width.as("px");
        var dpi = doc.resolution;
        var inchInPixels = dpi * margin;
        var centerX = w_px / 2;

        doc.guides.add(Direction.VERTICAL, UnitValue(centerX, "px"));
        doc.guides.add(Direction.VERTICAL, UnitValue(centerX - inchInPixels, "px"));
        doc.guides.add(Direction.VERTICAL, UnitValue(centerX + inchInPixels, "px"));

        app.preferences.rulerUnits = originalUnits;
        statusText.text = "📐 Custom Golden (" + margin + "\") added.";
    };

    clearGuidesBtn.onClick = function () {
        if (!app.documents.length) return;
        var doc = app.activeDocument;
        var guides = doc.guides;

        for (var i = guides.length - 1; i >= 0; i--) {
            guides[i].remove();
        }

        statusText.text = "🧹 All guides cleared.";
    };

    fitThisBtn.onClick = function () {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }

        var doc = app.activeDocument;
        var selectedLayers = getSelectedLayersAM();

        if (selectedLayers.length === 0) {
            alert("⚠️ No layers selected.");
            return;
        }

        var failed = 0;

        for (var i = 0; i < selectedLayers.length; i++) {
            var imgLayer = selectedLayers[i];

            var parent = imgLayer.parent; // could be a group or doc
            var siblings = parent.layers;

            var layerIndex = -1;
            for (var j = 0; j < siblings.length; j++) {
                if (siblings[j] === imgLayer) {
                    layerIndex = j;
                    break;
                }
            }

            if (layerIndex < 0 || layerIndex === siblings.length - 1) {
                failed++;
                continue;
            }

            var targetLayer = siblings[layerIndex + 1]; // layer just below
            if (!targetLayer.visible || targetLayer.typename !== "ArtLayer") {
                failed++;
                continue;
            }

            // ✅ Fit and center
            fitToBounds(imgLayer, targetLayer);
            centerToLayer(imgLayer, targetLayer);
        }

        if (failed === selectedLayers.length) {
            statusText.text = "⚠️ No valid image layers to fit.";
        } else if (failed > 0) {
            statusText.text = "⚠️ Some layers failed to fit.";
        } else {
            statusText.text = "📐 All image layers fitted to the layer below.";
        }
    };


    btnFlipH.onClick = function () {
        if (!app.documents.length) return;
        var doc = app.activeDocument;
        doc.flipCanvas(Direction.HORIZONTAL);
        statusText.text = "↔ Canvas flipped horizontally.";
    };

    btnFlipV.onClick = function () {
        if (!app.documents.length) return;
        var doc = app.activeDocument;
        doc.flipCanvas(Direction.VERTICAL);
        statusText.text = "↕ Canvas flipped vertically.";
    };


    btnRotateCanvas.onClick = function () {
        if (!app.documents.length) {
            alert("⚠️ No document open to rotate.");
            return;
        }

        try {
            app.activeDocument.rotateCanvas(90); // Rotate clockwise 90 degrees
            statusText.text = "🔄 Canvas rotated 90°.";
        } catch (e) {
            alert("❌ Failed to rotate canvas.\n" + e.message);
        }
    };





    function findLayerIndex(doc, layer) {
        for (var i = 0; i < doc.layers.length; i++) {
            if (doc.layers[i] === layer) return i;
        }
        return -1;
    }


    function scaleActiveLayer(factor) {
        if (!app.documents.length) return;
        var layer = app.activeDocument.activeLayer;
        if (!layer) return;

        layer.resize(factor * 100, factor * 100, AnchorPosition.MIDDLECENTER);
    }



    function getSelectedLayersAM() {
        var selectedLayers = [];

        try {
            var ref = new ActionReference();
            ref.putProperty(stringIDToTypeID("property"), stringIDToTypeID("targetLayers"));
            ref.putEnumerated(stringIDToTypeID("document"), stringIDToTypeID("ordinal"), stringIDToTypeID("targetEnum"));
            var desc = executeActionGet(ref);

            if (!desc.hasKey(stringIDToTypeID("targetLayers"))) return [];

            var list = desc.getList(stringIDToTypeID("targetLayers"));
            var doc = app.activeDocument;
            var offset = hasBackground() ? 0 : 1;

            for (var i = 0; i < list.count; i++) {
                var index = list.getReference(i).getIndex() + offset;
                try {
                    var ref2 = new ActionReference();
                    ref2.putIndex(charIDToTypeID("Lyr "), index);
                    var desc2 = executeActionGet(ref2);
                    var layerID = desc2.getInteger(stringIDToTypeID("layerID"));
                    var layer = findLayerById(layerID);
                    if (layer) selectedLayers.push(layer);
                } catch (e) { }
            }

        } catch (e) { }

        return selectedLayers.reverse();
    }

    function hasBackground() {
        try {
            var ref = new ActionReference();
            ref.putProperty(charIDToTypeID("Prpr"), charIDToTypeID("Bckg"));
            ref.putEnumerated(charIDToTypeID("Lyr "), charIDToTypeID("Ordn"), charIDToTypeID("Back"));
            var desc = executeActionGet(ref);
            return desc.getBoolean(charIDToTypeID("Bckg"));
        } catch (e) {
            return false;
        }
    }



    function findLayerById(id) {
        var all = [];
        collectLayers(app.activeDocument, all);
        for (var i = 0; i < all.length; i++) {
            if (all[i].id === id) return all[i];
        }
        return null;
    }

    function collectLayers(parent, out) {
        for (var i = 0; i < parent.layers.length; i++) {
            var layer = parent.layers[i];
            if (layer.typename === "LayerSet") {
                collectLayers(layer, out);
            } else {
                out.push(layer);
            }
        }
    }

    function selectLayerById(id) {
        var desc = new ActionDescriptor();
        var ref = new ActionReference();
        ref.putIdentifier(charIDToTypeID("Lyr "), id);
        desc.putReference(charIDToTypeID("null"), ref);
        desc.putBoolean(charIDToTypeID("MkVs"), false);
        executeAction(charIDToTypeID("slct"), desc, DialogModes.NO);
    }

    function fitToBounds(imgLayer, refLayer) {
        var b1 = refLayer.bounds;
        var b2 = imgLayer.bounds;

        var scaleW = ((b1[2] - b1[0]) / (b2[2] - b2[0])) * 100;
        var scaleH = ((b1[3] - b1[1]) / (b2[3] - b2[1])) * 100;
        var scale = Math.max(scaleW, scaleH);

        imgLayer.resize(scale, scale, AnchorPosition.MIDDLECENTER);
        centerToLayer(imgLayer, refLayer);
    }

    function fitToBoundsSmart(layer, targetLayer, scaleFactor) {
        scaleFactor = scaleFactor || 1.0;

        var b = targetLayer.bounds;
        var tw = b[2].as("px") - b[0].as("px");
        var th = b[3].as("px") - b[1].as("px");

        var lb = layer.bounds;
        var lw = lb[2].as("px") - lb[0].as("px");
        var lh = lb[3].as("px") - lb[1].as("px");

        var scale = Math.max(tw / lw, th / lh) * scaleFactor;
        layer.resize(scale * 100, scale * 100, AnchorPosition.MIDDLECENTER);

        // Center it
        var lbc = layer.bounds;
        var cx = (lbc[0].as("px") + lbc[2].as("px")) / 2;
        var cy = (lbc[1].as("px") + lbc[3].as("px")) / 2;
        var tx = (b[0].as("px") + b[2].as("px")) / 2;
        var ty = (b[1].as("px") + b[3].as("px")) / 2;
        layer.translate(tx - cx, ty - cy);
    }


    function fitBiggerThanLayer(imgLayer, refLayer, multiplier) {
        var b1 = refLayer.bounds;
        var b2 = imgLayer.bounds;

        var scaleW = ((b1[2] - b1[0]) / (b2[2] - b2[0])) * 100 * multiplier;
        var scaleH = ((b1[3] - b1[1]) / (b2[3] - b2[1])) * 100 * multiplier;
        var scale = Math.max(scaleW, scaleH);

        imgLayer.resize(scale, scale, AnchorPosition.MIDDLECENTER);
        centerToLayer(imgLayer, refLayer);
    }

    function centerToLayer(imgLayer, refLayer) {
        var b1 = refLayer.bounds;
        var b2 = imgLayer.bounds;

        var x = ((b1[0] + b1[2]) - (b2[0] + b2[2])) / 2;
        var y = ((b1[1] + b1[3]) - (b2[1] + b2[3])) / 2;

        imgLayer.translate(x, y);
    }

    function getTopLevelVisibleLayers(doc) {
        var layers = [];
        for (var i = 0; i < doc.layers.length; i++) {
            var layer = doc.layers[i];
            if (layer.typename === "ArtLayer" && layer.visible) {
                layers.push(layer);
            }
        }
        return layers;
    }


    //////////////////////////////////////

    function autoArrangeAndClip(side, images) {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }
        if (!images || images.length === 0) {
            alert("⚠️ Please select or load images first.");
            return;
        }

        var doc = app.activeDocument;
        var dpi = doc.resolution;
        app.preferences.rulerUnits = Units.PIXELS;

        var W = doc.width.as("px");
        var H = doc.height.as("px");
        var inch = dpi;
        var margin = inch;
        var gapLandscape = 20;
        var gapPortraitLandscape = 150;

        var halfW = W / 2;
        var startX = (side === "left") ? margin : halfW + margin;
        var usableW = halfW - (2 * margin);
        var usableH = H - (2 * margin);

        var layoutGroup = doc.layerSets.add();
        layoutGroup.name = "Auto " + (side === "left" ? "Left" : "Right");

        // ✅ Replaced old orientation block
        beginProgressFor(images, "⏳ Auto Arrange (" + side + ")");
        var orientations = getOrientationsFromCache(images);


        // ================= 9 LANDSCAPE =================
        if (images.length === 9) {
            var landscapeIdx = [];
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] === "landscape") landscapeIdx.push(i);
            }

            if (landscapeIdx.length === 9) {
                var gap = 50;
                var cols = 3, rows = 3;

                // Calculate box size for half canvas
                var L_W = (usableW - (gap * (cols - 1))) / cols;
                var L_H = (H - (gap * (rows - 1)) - (2 * margin)) / rows;

                var totalHeight = rows * L_H + (rows - 1) * gap;
                var startY = (H / 2) - (totalHeight / 2);
                var startX = (side === "left") ? margin : (W / 2) + margin;

                for (var r = 0; r < rows; r++) {
                    for (var c = 0; c < cols; c++) {
                        var idx = r * cols + c;
                        var x = startX + c * (L_W + gap);
                        var y = startY + r * (L_H + gap);

                        var Lbox = makeLayerBox(x, y, L_W, L_H, "Box L" + (idx + 1));
                        Lbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[landscapeIdx[idx]], Lbox);
                    }
                }

                return;
            }
        }

        // ================= 7 LANDSCAPE =================
        if (images.length === 7) {
            var landscapeIdx = [], portraitIdx = [];
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] === "landscape") landscapeIdx.push(i);
                else if (orientations[i] === "portrait") portraitIdx.push(i);
            }

            // 7 Landscapes
            if (landscapeIdx.length === 7) {
                var gap = 50;
                var imgCounter = 0;

                // Margins
                var inch = margin; // Assuming 'margin' is already set to 1 inch in px

                // === Column widths (adjust if needed)
                var col1_W = 1260;
                var col3_W = 1260;
                var col2_W = 1260; // middle column width

                // === Heights for col1 & col3 (2 rows)
                var col1_H = 965;
                var col3_H = 965;

                // === Heights for col2 (3 rows filling full height with 1 inch margin)
                var col2_totalH = H - (2 * inch); // full height minus top/bottom margin
                var col2_H = (col2_totalH - (2 * gap)) / 3;

                // === Base X for selected half
                var startX = (side === "left") ? inch : (W / 2) + inch;

                // === StartY for col1 & col3 (centered vertically relative to full height)
                var totalCol1H = (2 * col1_H + gap);
                var col1_Y = (H / 2) - (totalCol1H / 2);

                var totalCol3H = (2 * col3_H + gap);
                var col3_Y = (H / 2) - (totalCol3H / 2);

                // ==== First Column (2 rows) ====
                var col1_X = startX;
                for (var r = 0; r < 2; r++) {
                    var x = col1_X;
                    var y = col1_Y + r * (col1_H + gap);
                    var Lbox = makeLayerBox(x, y, col1_W, col1_H, "Box L" + (imgCounter + 1));
                    Lbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[landscapeIdx[imgCounter++]], Lbox);
                }

                // ==== Second Column (3 rows, full height) ====
                var col2_X = col1_X + col1_W + gap;
                var col2_Y = inch;
                for (var r = 0; r < 3; r++) {
                    var x = col2_X;
                    var y = col2_Y + r * (col2_H + gap);
                    var Lbox = makeLayerBox(x, y, col2_W, col2_H, "Box L" + (imgCounter + 1));
                    Lbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[landscapeIdx[imgCounter++]], Lbox);
                }

                // ==== Third Column (2 rows) ====
                var col3_X = col2_X + col2_W + gap;
                for (var r = 0; r < 2; r++) {
                    var x = col3_X;
                    var y = col3_Y + r * (col3_H + gap);
                    var Lbox = makeLayerBox(x, y, col3_W, col3_H, "Box L" + (imgCounter + 1));
                    Lbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[landscapeIdx[imgCounter++]], Lbox);
                }

                return;
            }

            // Expect 6 landscapes + 1 portrait
            if (landscapeIdx.length === 6 && portraitIdx.length === 1) {
                var gap = 50;

                var colLW = 1270, rowLH = 820;   // each landscape in 3-stack
                var colPW = 1360, colPH = 2500;  // portrait full height

                // Randomize column order (2x3L + 1P)
                var columns = [0, 0, 1]; // 0=3 landscapes, 1=portrait
                for (var i = columns.length - 1; i > 0; i--) {
                    var j = Math.floor(Math.random() * (i + 1));
                    var tmp = columns[i]; columns[i] = columns[j]; columns[j] = tmp;
                }

                var currentX = (side === "left") ? margin : (W / 2) + margin;
                var usedL = 0, usedP = 0;

                for (var c = 0; c < 3; c++) {
                    if (columns[c] === 0) {
                        // Column of 3 landscapes stacked
                        var totalH = 3 * rowLH + 2 * gap;
                        var startY = (H - totalH) / 2;

                        for (var r = 0; r < 3; r++) {
                            var idx = landscapeIdx[usedL++];
                            if (idx !== undefined) {
                                var y = startY + r * (rowLH + gap);
                                var box = makeLayerBox(currentX, y, colLW, rowLH, "Box L" + usedL);
                                box.move(layoutGroup, ElementPlacement.PLACEATEND);
                                clipImageToBox(images[idx], box);
                            }
                        }
                        currentX += colLW + gap;

                    } else if (columns[c] === 1) {
                        // Portrait column
                        var idxP = portraitIdx[usedP++];
                        if (idxP !== undefined) {
                            var y = (H - colPH) / 2;
                            var boxP = makeLayerBox(currentX, y, colPW, colPH, "Box P" + usedP);
                            boxP.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(images[idxP], boxP);
                        }
                        currentX += colPW + gap;
                    }
                }

                return;
            }

        }

        // ================= 6 IMAGES (ALL LANDSCAPES) =================
        if (images.length === 6) {
            var landscapeIdx = [], portraitIdx = [];
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] === "landscape") landscapeIdx.push(i);
                else if (orientations[i] === "portrait") portraitIdx.push(i);
            }

            // 6 LANDSCAPES
            if (landscapeIdx.length === 6) {
                var model = Math.floor(Math.random() * 2) + 1; // only 1 or 2
                var gap = 50;

                if (model === 1) {
                    // MODEL 1: 3 columns × 2 rows
                    var L_W = 1310, L_H = 965;
                    var totalHeight = 2 * L_H + gap;
                    var startY = (H / 2) - (totalHeight / 2);
                    var startX = (side === "left") ? margin : (W / 2) + margin;

                    for (var r = 0; r < 2; r++) {
                        for (var c = 0; c < 3; c++) {
                            var idx = r * 3 + c;
                            var x = startX + c * (L_W + gap);
                            var y = startY + r * (L_H + gap);

                            var Lbox = makeLayerBox(x, y, L_W, L_H, "Box L" + (idx + 1));
                            Lbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(images[landscapeIdx[idx]], Lbox);
                        }
                    }

                } else if (model === 2) {
                    // MODEL 2: 2 columns × 3 rows (aligned RIGHT of selected half)
                    var L_W = 1260, L_H = 820;
                    var totalHeight = 3 * L_H + 2 * gap;
                    var startY = (H / 2) - (totalHeight / 2);

                    // Base X for selected half
                    var halfStartX = (side === "left") ? margin : (W / 2) + margin;
                    var totalWidth = 2 * L_W + gap;
                    var startX = halfStartX + (usableW - totalWidth); // align right inside the half

                    for (var r = 0; r < 3; r++) {
                        for (var c = 0; c < 2; c++) {
                            var idx = r * 2 + c;
                            var x = startX + c * (L_W + gap);
                            var y = startY + r * (L_H + gap);

                            var Lbox = makeLayerBox(x, y, L_W, L_H, "Box L" + (idx + 1));
                            Lbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(images[landscapeIdx[idx]], Lbox);
                        }
                    }
                }

                return;
            }

            // 3L + 1P + 2L
            if (landscapeIdx.length === 5 && portraitIdx.length === 1) {
                var gap = 50;

                var col3LW = 1268, row3LH = 820;   // 3 stacked landscapes
                var colPW = 1285, colPH = 2500;  // portrait
                var col2LW = 1390, row2LH = 962;   // 2 stacked landscapes

                var columns = [0, 1, 2]; // 0=3L, 1=P, 2=2L
                for (var i = columns.length - 1; i > 0; i--) {
                    var j = Math.floor(Math.random() * (i + 1));
                    var tmp = columns[i]; columns[i] = columns[j]; columns[j] = tmp;
                }

                var currentX = (side === "left") ? margin : (W / 2) + margin;
                var usedL = 0, usedP = 0;

                for (var c = 0; c < 3; c++) {
                    if (columns[c] === 0) {
                        // Column: 3 stacked landscapes
                        var totalH = 3 * row3LH + 2 * gap;
                        var startY = (H - totalH) / 2;

                        for (var r = 0; r < 3; r++) {
                            var idx = landscapeIdx[usedL++];
                            if (idx !== undefined) {
                                var y = startY + r * (row3LH + gap);
                                var box = makeLayerBox(currentX, y, col3LW, row3LH, "Box L" + usedL);
                                box.move(layoutGroup, ElementPlacement.PLACEATEND);
                                clipImageToBox(images[idx], box);
                            }
                        }
                        currentX += col3LW + gap;

                    } else if (columns[c] === 1) {
                        // Column: portrait
                        var idxP = portraitIdx[usedP++];
                        if (idxP !== undefined) {
                            var y = (H - colPH) / 2;
                            var box = makeLayerBox(currentX, y, colPW, colPH, "Box P" + usedP);
                            box.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(images[idxP], box);
                        }
                        currentX += colPW + gap;

                    } else if (columns[c] === 2) {
                        // Column: 2 stacked landscapes
                        var totalH2 = 2 * row2LH + gap;
                        var startY2 = (H - totalH2) / 2;

                        for (var r2 = 0; r2 < 2; r2++) {
                            var idx2 = landscapeIdx[usedL++];
                            if (idx2 !== undefined) {
                                var y2 = startY2 + r2 * (row2LH + gap);
                                var box2 = makeLayerBox(currentX, y2, col2LW, row2LH, "Box L" + usedL);
                                box2.move(layoutGroup, ElementPlacement.PLACEATEND);
                                clipImageToBox(images[idx2], box2);
                            }
                        }
                        currentX += col2LW + gap;
                    }
                }

                return;
            }

        }

        // ================= 5 IMAGE HANDLER =================
        if (images.length === 5) {
            var portraitIndexes = [];
            var landscapeIndexes = [];
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] === "portrait") portraitIndexes.push(i);
                else landscapeIndexes.push(i);
            }

            var halfStartX = (side === "left") ? margin : (W / 2) + margin;
            var positions = [];

            // --- Case: 2 Portraits + 3 Landscapes ---
            if (images.length === 5 && portraitIndexes.length === 2 && landscapeIndexes.length === 3) {
                // Column widths and heights
                var col1W = 1360, rowH = 885;   // landscapes
                var col2W = 1300, col2H = 2500; // portraits

                // Prepare 3 columns and shuffle their order
                var columns = [0, 1, 2]; // 0=landscape col, 1=portrait, 2=portrait
                for (var i = columns.length - 1; i > 0; i--) {
                    var j = Math.floor(Math.random() * (i + 1));
                    var temp = columns[i];
                    columns[i] = columns[j];
                    columns[j] = temp;
                }

                var currentX = halfStartX;
                var usedLand = 0, usedPort = 0;

                for (var c = 0; c < 3; c++) {
                    if (columns[c] === 0) {
                        // Column 1: 3 stacked landscapes (center vertically)
                        var totalH = 3 * rowH + 2 * gapLandscape;
                        var startY = (H - totalH) / 2;

                        for (var r = 0; r < 3; r++) {
                            var boxY = startY + r * (rowH + gapLandscape);
                            var boxLayer = makeLayerBox(currentX, boxY, col1W, rowH, "Box L" + (r + 1));
                            boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(images[landscapeIndexes[usedLand++]], boxLayer);
                        }
                        currentX += col1W + gapLandscape;

                    } else {
                        // Column 2/3: portrait (center vertically)
                        var boxY = (H - col2H) / 2;
                        var boxLayer = makeLayerBox(currentX, boxY, col2W, col2H, "Box P" + (usedPort + 1));
                        boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[portraitIndexes[usedPort++]], boxLayer);

                        currentX += col2W + gapLandscape;
                    }
                }

                return; // Stop further layout logic
            }

            // --- Case: 4 Landscapes + 1 Portrait ---
            if (images.length === 5 && landscapeIndexes.length === 4 && portraitIndexes.length === 1) {
                var colLandW = 1390, rowLandH = 962;   // landscapes
                var colPortW = 1285, colPortH = 2500;  // portrait

                // Shuffle columns (2L | P | 2L)
                var columns = [0, 1, 2]; // 0=2L, 1=P, 2=2L
                for (var i = columns.length - 1; i > 0; i--) {
                    var j = Math.floor(Math.random() * (i + 1));
                    var temp = columns[i];
                    columns[i] = columns[j];
                    columns[j] = temp;
                }

                var currentX = halfStartX;
                var usedLand = 0, usedPort = 0;

                for (var c = 0; c < 3; c++) {
                    if ((columns[c] === 0 || columns[c] === 2)) {
                        // Column: 2 stacked landscapes
                        var totalH = 2 * rowLandH + gapLandscape;
                        var startY = (H - totalH) / 2;

                        for (var r = 0; r < 2; r++) {
                            var idx = landscapeIndexes[usedLand++];
                            if (idx !== undefined) {
                                var boxY = startY + r * (rowLandH + gapLandscape);
                                var boxLayer = makeLayerBox(currentX, boxY, colLandW, rowLandH, "Box L" + usedLand);
                                boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                                clipImageToBox(images[idx], boxLayer);
                            }
                        }
                        currentX += colLandW + gapLandscape;

                    } else if (columns[c] === 1) {
                        // Column: portrait
                        var idxP = portraitIndexes[usedPort++];
                        if (idxP !== undefined) {
                            var boxY = (H - colPortH) / 2;
                            var boxLayer = makeLayerBox(currentX, boxY, colPortW, colPortH, "Box P" + usedPort);
                            boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(images[idxP], boxLayer);
                        }
                        currentX += colPortW + gapLandscape;
                    }
                }

                return; // stop further layout logic
            }



            // --- Default Random Models if not special case ---
            var model = Math.floor(Math.random() * 4) + 1;

            if (model === 1) {
                // Model 1
                var row1H = 1450, row2H = 1033, boxW2 = 1990, boxW3 = 1320;
                positions = [
                    [halfStartX, margin, boxW2, row1H],                                          // 1
                    [halfStartX + boxW2 + gapLandscape, margin, boxW2, row1H],                  // 2
                    [halfStartX, margin + row1H + gapLandscape, boxW3, row2H],                  // 3
                    [halfStartX + boxW3 + gapLandscape, margin + row1H + gapLandscape, boxW3, row2H], // 4
                    [halfStartX + 2 * (boxW3 + gapLandscape), margin + row1H + gapLandscape, boxW3, row2H] // 5
                ];

            } else if (model === 2) {
                // Model 2
                var row1H = 1033, row2H = 1450, boxW3 = 1320, boxW2 = 1990;
                positions = [
                    [halfStartX, margin, boxW3, row1H],                                             // 1
                    [halfStartX + boxW3 + gapLandscape, margin, boxW3, row1H],                     // 2
                    [halfStartX + 2 * (boxW3 + gapLandscape), margin, boxW3, row1H],              // 3
                    [halfStartX, margin + row1H + gapLandscape, boxW2, row2H],                     // 4
                    [halfStartX + boxW2 + gapLandscape, margin + row1H + gapLandscape, boxW2, row2H] // 5
                ];

            } else if (model === 3) {
                // Model 3: Left column → 3L, Right column → 2L (both centered vertically)
                var col1W = 1629, col1H = 912;
                var col2W = 1990, col2H = 1240;

                var col1X = halfStartX;
                var col2X = halfStartX + col1W + gapLandscape;

                var totalCol1Height = 3 * col1H + 2 * gapLandscape;
                var totalCol2Height = 2 * col2H + gapLandscape;

                var startYCol1 = (H - totalCol1Height) / 2;
                var startYCol2 = (H - totalCol2Height) / 2;

                positions = [
                    [col1X, startYCol1, col1W, col1H],                                  // 1
                    [col1X, startYCol1 + col1H + gapLandscape, col1W, col1H],           // 2
                    [col1X, startYCol1 + 2 * (col1H + gapLandscape), col1W, col1H],     // 3
                    [col2X, startYCol2, col2W, col2H],                                  // 4
                    [col2X, startYCol2 + col2H + gapLandscape, col2W, col2H]            // 5
                ];

            } else if (model === 4) {
                // Model 4: Left column → 2L, Right column → 3L (centered vertically)
                var col1W = 1990, col1H = 1240;
                var col2W = 1629, col2H = 912;

                var col1X = halfStartX;
                var col2X = halfStartX + col1W + gapLandscape;

                var totalCol2Height = 3 * col2H + 2 * gapLandscape;
                var startYCol2 = (H / 2) - (totalCol2Height / 2);

                positions = [
                    [col1X, margin, col1W, col1H],                                             // 1
                    [col1X, margin + col1H + gapLandscape, col1W, col1H],                     // 2
                    [col2X, startYCol2, col2W, col2H],                                       // 3
                    [col2X, startYCol2 + col2H + gapLandscape, col2W, col2H],               // 4
                    [col2X, startYCol2 + 2 * (col2H + gapLandscape), col2W, col2H]         // 5
                ];
            }

            // Draw and clip (only for models 1–4, special case already returned)
            if (positions.length > 0) {
                for (var i = 0; i < 5; i++) {
                    var boxLayer = makeLayerBox(positions[i][0], positions[i][1], positions[i][2], positions[i][3], "Box " + (i + 1));
                    boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[i], boxLayer);
                }
            }

            return; // Stop further layout logic
        }

        // ================= 4 IMAGE HANDLER =================
        if (images.length === 4) {
            var portraitIndexes = [];
            var landscapeIndexes = [];

            // Separate orientations
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] === "portrait") portraitIndexes.push(i);
                else landscapeIndexes.push(i);
            }

            var halfStartX = (side === "left") ? margin : (W / 2) + margin;

            // Helper: shuffle array
            function shuffleArray(arr) {
                for (var i = arr.length - 1; i > 0; i--) {
                    var j = Math.floor(Math.random() * (i + 1));
                    var temp = arr[i];
                    arr[i] = arr[j];
                    arr[j] = temp;
                }
                return arr;
            }

            // --- CASE A: 3 Landscapes + 1 Portrait ---
            if (portraitIndexes.length === 1 && landscapeIndexes.length === 3) {
                var portraitIndex = portraitIndexes[0];
                var landscapeImgs = [];
                for (var k = 0; k < images.length; k++) if (k !== portraitIndex) landscapeImgs.push(images[k]);

                // Shuffle for random placement
                landscapeImgs = shuffleArray(landscapeImgs);

                var landscapeBoxW = 1629, landscapeBoxH = 911;
                var portraitBoxW = usableW / 2;
                var portraitBoxH = (3 * landscapeBoxH) + (2 * gapLandscape);

                var totalLandscapeHeight = (3 * landscapeBoxH) + (2 * gapLandscape);
                var startY = (H - totalLandscapeHeight) / 2;

                var randomModel = Math.random() < 0.5 ? "portraitRight" : "portraitLeft";

                if (randomModel === "portraitRight") {
                    // Portrait on RIGHT
                    var landscapeStartX = halfStartX;
                    var portraitStartX = landscapeStartX + landscapeBoxW + gapPortraitLandscape;

                    for (var j = 0; j < 3; j++) {
                        var boxLayer = makeLayerBox(landscapeStartX, startY + j * (landscapeBoxH + gapLandscape), landscapeBoxW, landscapeBoxH, "Box L" + (j + 1));
                        boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapeImgs[j], boxLayer);
                    }

                    var portraitBox = makeLayerBox(portraitStartX, startY, portraitBoxW, portraitBoxH, "Box P");
                    portraitBox.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[portraitIndex], portraitBox);

                } else {
                    // Portrait on LEFT
                    var portraitStartX = halfStartX;
                    var landscapeStartX = portraitStartX + portraitBoxW + gapPortraitLandscape;

                    var portraitBox = makeLayerBox(portraitStartX, startY, portraitBoxW, portraitBoxH, "Box P");
                    portraitBox.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[portraitIndex], portraitBox);

                    for (var j = 0; j < 3; j++) {
                        var boxLayer = makeLayerBox(landscapeStartX, startY + j * (landscapeBoxH + gapLandscape), landscapeBoxW, landscapeBoxH, "Box L" + (j + 1));
                        boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapeImgs[j], boxLayer);
                    }
                }
                return;
            }

            // --- CASE B: 2 Landscapes + 2 Portraits ---
            if (landscapeIndexes.length === 2 && portraitIndexes.length === 2) {
                var landscapeImgs = [images[landscapeIndexes[0]], images[landscapeIndexes[1]]];
                var portraitImgs = [images[portraitIndexes[0]], images[portraitIndexes[1]]];

                // Shuffle inside groups
                landscapeImgs = shuffleArray(landscapeImgs);
                portraitImgs = shuffleArray(portraitImgs);

                var L_W = 1574, L_H = 1035;
                var P_W = 1203, P_H = 2206;
                var gap = 50;
                var startX = halfStartX;

                // Random shuffle layout 1,2,3
                var model = Math.floor(Math.random() * 3) + 1;

                if (model === 1) {
                    // === MODEL 1: Landscapes Left | Portraits Right ===
                    var totalLHeight = 2 * L_H + gap;
                    var startYL = (H - totalLHeight) / 2;

                    for (var i = 0; i < 2; i++) {
                        var y = startYL + i * (L_H + gap);
                        var Lbox = makeLayerBox(startX, y, L_W, L_H, "Box L" + (i + 1));
                        Lbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapeImgs[i], Lbox);
                    }

                    var startX_P = startX + L_W + gap;
                    var startYP = (H - P_H) / 2;
                    for (var j = 0; j < 2; j++) {
                        var x = startX_P + j * (P_W + gap);
                        var Pbox = makeLayerBox(x, startYP, P_W, P_H, "Box P" + (j + 1));
                        Pbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraitImgs[j], Pbox);
                    }

                } else if (model === 2) {
                    // === MODEL 2: Portraits Left | Landscapes Right ===
                    var startYP = (H - P_H) / 2;
                    for (var j = 0; j < 2; j++) {
                        var x = startX + j * (P_W + gap);
                        var Pbox = makeLayerBox(x, startYP, P_W, P_H, "Box P" + (j + 1));
                        Pbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraitImgs[j], Pbox);
                    }

                    var startX_L = startX + (2 * P_W) + (2 * gap);
                    var totalLHeight = 2 * L_H + gap;
                    var startYL = (H - totalLHeight) / 2;

                    for (var i = 0; i < 2; i++) {
                        var y = startYL + i * (L_H + gap);
                        var Lbox = makeLayerBox(startX_L, y, L_W, L_H, "Box L" + (i + 1));
                        Lbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapeImgs[i], Lbox);
                    }

                } else {
                    // === MODEL 3: Portrait | Landscapes Middle | Portrait ===
                    var startYP = (H - P_H) / 2;
                    var Pbox1 = makeLayerBox(startX, startYP, P_W, P_H, "Box P1");
                    Pbox1.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(portraitImgs[0], Pbox1);

                    var startX_L = startX + P_W + gap;
                    var totalLHeight = 2 * L_H + gap;
                    var startYL = (H - totalLHeight) / 2;

                    for (var i = 0; i < 2; i++) {
                        var y = startYL + i * (L_H + gap);
                        var Lbox = makeLayerBox(startX_L, y, L_W, L_H, "Box L" + (i + 1));
                        Lbox.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapeImgs[i], Lbox);
                    }

                    var startX_P2 = startX_L + L_W + gap;
                    var Pbox2 = makeLayerBox(startX_P2, startYP, P_W, P_H, "Box P2");
                    Pbox2.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(portraitImgs[1], Pbox2);
                }

                return;
            }



        }

        // ================= 3 IMAGES =================
        if (images.length === 3) {
            var portraitIndexes = [];
            var landscapeIndexes = [];
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] === "portrait") portraitIndexes.push(i);
                else landscapeIndexes.push(i);
            }

            var startX = (side === "left") ? margin : (W / 2) + margin;

            // === Case 1: 1 Portrait + 2 Landscapes ===
            if (portraitIndexes.length === 1 && landscapeIndexes.length === 2) {
                var portraitIndex = portraitIndexes[0];
                // var portraitBoxW = usableW / 2;
                var portraitBoxW = 1975;
                var landscapeBoxW = 1980;
                var gapLandscape = 50;
                var gapPortraitLandscape = 50;
                var landscapeBoxH = (usableH - gapLandscape) / 2;

                // Collect landscape images
                var landscapeImgs = [];
                for (var k = 0; k < images.length; k++) {
                    if (k !== portraitIndex) landscapeImgs.push(images[k]);
                }

                var randomModel = Math.random() < 0.5 ? 1 : 2;

                if (randomModel === 1) {
                    // Portrait right
                    var landscapeStartX = startX;
                    var portraitStartX = startX + landscapeBoxW + gapPortraitLandscape;

                    for (var j = 0; j < 2; j++) {
                        var boxLayer = makeLayerBox(
                            landscapeStartX,
                            margin + j * (landscapeBoxH + gapLandscape),
                            landscapeBoxW,
                            landscapeBoxH,
                            "Box L" + (j + 1)
                        );
                        boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapeImgs[j], boxLayer);
                    }

                    var portraitBox = makeLayerBox(portraitStartX, 0, portraitBoxW, H, "Box P"); // FULL CANVAS HEIGHT
                    portraitBox.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[portraitIndex], portraitBox);

                } else {
                    // Portrait left
                    var portraitBox = makeLayerBox(startX, 0, portraitBoxW, H, "Box P"); // FULL CANVAS HEIGHT
                    portraitBox.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[portraitIndex], portraitBox);

                    var landscapeStartX = startX + portraitBoxW + gapPortraitLandscape;
                    for (var j = 0; j < 2; j++) {
                        var boxLayer = makeLayerBox(
                            landscapeStartX,
                            margin + j * (landscapeBoxH + gapLandscape),
                            landscapeBoxW,
                            landscapeBoxH,
                            "Box L" + (j + 1)
                        );
                        boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapeImgs[j], boxLayer);
                    }
                }
                return;
            }

            // === Case 2: All 3 Portraits ===
            if (portraitIndexes.length === 3) {
                var gapPortrait = 50;
                var boxW = (usableW - (2 * gapPortrait)) / 3;
                var boxH = 2500; // fixed height

                // Y start so portraits are centered vertically
                var startY = (H - boxH) / 2;

                for (var i = 0; i < 3; i++) {
                    var boxX = startX + i * (boxW + gapPortrait);
                    var boxLayer = makeLayerBox(boxX, startY, boxW, boxH, "Box P" + (i + 1));
                    boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[i], boxLayer);
                }
                return;
            }

            // === Case 3: All 3 Landscapes ===
            if (landscapeIndexes.length === 3) {
                var gapLandscape = 50;
                var boxW = 1465;
                var boxH = 890;

                // total height of the 3 boxes + 2 gaps
                var totalHeight = (3 * boxH) + gapLandscape;

                // Y start so that the group is vertically centered
                var startY = (H - totalHeight) / 2;


                for (var i = 0; i < 3; i++) {
                    var boxY = startY + i * (boxH + gapLandscape);
                    var boxLayer = makeLayerBox(startX, boxY, boxW, boxH, "Box L" + (i + 1));
                    boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[i], boxLayer);
                }
                return;
            }

            // === No Matching Layout ===
            alert("⚠️ No matching layout found for 3 images (mixed orientation).");
            return;
        }

        // ================= 2 IMAGES (2 Portrait) =================
        if (images.length === 2) {
            var portraitCount = 0;
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] === "portrait") portraitCount++;
            }

            if (portraitCount === 2) {
                var gapPortrait = 50;
                var boxW = (usableW - gapPortrait) / 2;
                var startX = (side === "left") ? margin : (W / 2) + margin;

                // Randomly choose which box is full height
                var fullHeightOnLeft = Math.random() < 0.5;

                for (var i = 0; i < 2; i++) {
                    var isFullHeight = (i === 0 && fullHeightOnLeft) || (i === 1 && !fullHeightOnLeft);

                    var boxH = isFullHeight ? H : usableH;          // Full height or margin height
                    var boxY = isFullHeight ? 0 : margin;           // Y-position based on height

                    var boxX = startX + i * (boxW + gapPortrait);

                    var boxLayer = makeLayerBox(boxX, boxY, boxW, boxH, "Box P" + (i + 1));
                    boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[i], boxLayer);
                }

                return; // stop further layouts
            }
        }

        // Big Image on one side
        // ================= 1 IMAGE (1 Landscape) =================
        if (images.length === 1) {
            var boxW = usableW;        // full half-canvas width
            var boxH = usableH;        // full canvas height (with margins)
            var boxX = (side === "left") ? margin : (W / 2) + margin;
            var boxY = margin;

            var boxLayer = makeLayerBox(boxX, boxY, boxW, boxH, "Box 1");
            boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
            clipImageToBox(images[0], boxLayer);

            return; // stop further layouts
        }


        // ================= Fallback: grid =================
        var boxW = (usableW - gapLandscape) / 2;
        var boxH = (usableH - gapLandscape) / 2;
        var positions = [
            [startX, margin],
            [startX + boxW + gapLandscape, margin],
            [startX, margin + boxH + gapLandscape],
            [startX + boxW + gapLandscape, margin + boxH + gapLandscape]
        ];

        for (var i = 0; i < Math.min(images.length, 4); i++) {
            var boxLayer = makeLayerBox(positions[i][0], positions[i][1], boxW, boxH, "Box " + (i + 1));
            boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
            clipImageToBox(images[i], boxLayer);
        }

        // ✅ Close progress when done
        closeProgress();
    }


    ////////////////////////////////////////



    function fillPageLayout(images) {
        var doc = app.activeDocument;
        var dpi = doc.resolution;
        app.preferences.rulerUnits = Units.PIXELS;

        var W = doc.width.as("px");
        var H = doc.height.as("px");

        function detectOrientations(imgs) {
            var result = [];
            for (var i = 0; i < imgs.length; i++) {
                var imgDoc = open(imgs[i]);
                var iw = imgDoc.width.as("px");
                var ih = imgDoc.height.as("px");
                result.push(ih > iw ? "portrait" : "landscape");
                imgDoc.close(SaveOptions.DONOTSAVECHANGES);
            }
            return result;
        }

        // var orientations = detectOrientations(images);
        var orientations = detectOrientationsOnce(images);

        function splitByOrientation(imgs, orients) {
            var landscape = [], portrait = [];
            for (var i = 0; i < imgs.length; i++) {
                if (orients[i] === "landscape") landscape.push(imgs[i]);
                else portrait.push(imgs[i]);
            }
            return { landscape: landscape, portrait: portrait };
        }

        function ensureLayoutGroup(name) {
            var group = app.activeDocument.layerSets.add();
            group.name = name;
            return group;
        }



        // === 2 LANDSCAPE (FILL PAGE) ===
        if (images.length === 2) {
            // var split = splitByOrientation(images, orientations);
            var split = splitByOrientationCached(images);
            if (split.landscape.length === 2) {
                var layoutGroup = ensureLayoutGroup("2L Layout");
                var margin = dpi;
                // alert("📌 Running 2L Layout (Half Canvas)");
                var boxW = (W / 2) - (2 * margin);
                var boxH = H - (2 * margin);
                var leftBox = makeLayerBox(margin, margin, boxW, boxH, "Box L1");
                leftBox.move(layoutGroup, ElementPlacement.PLACEATEND);
                clipImageToBox(split.landscape[0], leftBox);
                var rightBox = makeLayerBox((W / 2) + margin, margin, boxW, boxH, "Box L2");
                rightBox.move(layoutGroup, ElementPlacement.PLACEATEND);
                clipImageToBox(split.landscape[1], rightBox);
                return;
            }
        }

        // === 6 IMAGES (Auto: random 4L+2P or 2L+1P & 2L+1P) ===
        if (images.length === 6) {
            var margin = dpi;
            var halfW = W / 2;
            var usableHalfW = halfW - (2 * margin);
            var usableH = H - (2 * margin);

            var layoutGroup = ensureLayoutGroup("6 Images Layout");

            // Detect orientations
            var meta = [];
            for (var i = 0; i < images.length; i++) {
                var imgDoc = open(images[i]);
                var iw = imgDoc.width.as("px");
                var ih = imgDoc.height.as("px");
                meta.push({ file: images[i], orient: (ih > iw) ? "portrait" : "landscape" });
                imgDoc.close(SaveOptions.DONOTSAVECHANGES);
            }

            // Count types
            var totalP = 0, totalL = 0;
            for (var i = 0; i < meta.length; i++) {
                if (meta[i].orient === "portrait") totalP++;
                else totalL++;
            }

            // Only run if 4L + 2P
            if (totalL === 4 && totalP === 2) {

                // Split into arrays
                var landscapes = [];
                var portraits = [];
                for (var i = 0; i < meta.length; i++) {
                    if (meta[i].orient === "landscape") landscapes.push(meta[i].file);
                    else portraits.push(meta[i].file);
                }

                // Functions
                function create4L(startX, imgs) {
                    var gap = 50;
                    var boxW = (usableHalfW - gap) / 2;
                    var boxH = (usableH - gap) / 2;
                    var idx = 0;
                    for (var r = 0; r < 2; r++) {
                        for (var c = 0; c < 2; c++) {
                            var x = startX + c * (boxW + gap);
                            var y = margin + r * (boxH + gap);
                            var box = makeLayerBox(x, y, boxW, boxH, "L" + (idx + 1));
                            box.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(imgs[idx], box);
                            idx++;
                        }
                    }
                }

                function create2P(startX, imgs) {
                    var gap = 50;
                    var boxW = (usableHalfW - gap) / 2;
                    var boxH = usableH;
                    for (var i = 0; i < 2; i++) {
                        var x = startX + i * (boxW + gap);
                        var box = makeLayerBox(x, margin, boxW, boxH, "P" + (i + 1));
                        box.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(imgs[i], box);
                    }
                }

                function create2L1P(startX, portraitImg, landscapesSet) {
                    var gap = 50;
                    var colW = (usableHalfW - gap) / 2;
                    var boxH_L = (usableH - gap) / 2;

                    if (Math.random() < 0.5) {
                        // Portrait left
                        var boxP = makeLayerBox(startX, margin, colW, usableH, "P");
                        boxP.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraitImg, boxP);

                        for (var j = 0; j < 2; j++) {
                            var boxL = makeLayerBox(startX + colW + gap, margin + j * (boxH_L + gap), colW, boxH_L, "L" + (j + 1));
                            boxL.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(landscapesSet[j], boxL);
                        }
                    } else {
                        // Portrait right
                        for (var j = 0; j < 2; j++) {
                            var boxL = makeLayerBox(startX, margin + j * (boxH_L + gap), colW, boxH_L, "L" + (j + 1));
                            boxL.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(landscapesSet[j], boxL);
                        }

                        var boxP = makeLayerBox(startX + colW + gap, margin, colW, usableH, "P");
                        boxP.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraitImg, boxP);
                    }
                }

                // Random choice between the two layouts
                if (Math.random() < 0.5) {
                    // Layout A: 4L + 2P
                    var fourLLeft = Math.random() < 0.5;
                    if (fourLLeft) {
                        create4L(margin, landscapes);
                        create2P(halfW + margin, portraits);
                    } else {
                        create2P(margin, portraits);
                        create4L(halfW + margin, landscapes);
                    }
                } else {
                    // Layout B: 2L+1P & 2L+1P
                    create2L1P(margin, portraits[0], [landscapes[0], landscapes[1]]);
                    create2L1P(halfW + margin, portraits[1], [landscapes[2], landscapes[3]]);
                }
                return;
            }

            // 6 IMAGES (Portraits) 3P + 3P
            if (totalP === 6 && totalL === 0) {
                var layoutGroup = ensureLayoutGroup("6P Layout");

                var margin = dpi;
                var gap = 50;
                var halfW = W / 2;
                var usableHalfW = halfW - (2 * margin);
                var usableH = H - (2 * margin);

                // Gather exactly 6 portraits in order
                var portraits = [];
                for (var i = 0; i < meta.length; i++) {
                    if (meta[i].orient === "portrait" && portraits.length < 6) {
                        portraits.push(meta[i].file);
                    }
                }
                if (portraits.length < 6) {
                    alert("Need 6 portrait images for this layout.");
                    return;
                }

                function create3P(startX, imgs) {
                    var boxW = (usableHalfW - (2 * gap)) / 3; // 3 equal columns
                    var boxH = usableH; // full height
                    for (var i = 0; i < 3; i++) {
                        var box = makeLayerBox(
                            startX + i * (boxW + gap),
                            margin,
                            boxW,
                            boxH,
                            "P" + (i + 1)
                        );
                        box.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(imgs[i], box);
                    }
                }

                // Left half: first 3 portraits, Right half: next 3 portraits
                create3P(margin, portraits.slice(0, 3));
                create3P(halfW + margin, portraits.slice(3, 6));

                return;
            }

        }


        // === 7 IMAGES (Auto: 6L+1P, 5L+2P, or 4L+3P) ===
        if (images.length === 7) {
            var split = splitByOrientationCached(images);
            var totalL = split.landscape.length;
            var totalP = split.portrait.length;

            var margin = dpi;
            var halfW = W / 2;
            var usableHalfW = halfW - (2 * margin);
            var usableH = H - (2 * margin);
            var gap = 50;

            var layoutGroup;

            // ===================================================
            // 📌 CASE 1: 6 Landscapes + 1 Portrait
            // ===================================================
            if (totalL === 6 && totalP === 1) {
                layoutGroup = ensureLayoutGroup("6L + 1P Layout");

                function create4L(startX, imgs) {
                    var boxW = (usableHalfW - gap) / 2;
                    var boxH = (usableH - gap) / 2;
                    var idx = 0;
                    for (var r = 0; r < 2; r++) {
                        for (var c = 0; c < 2; c++) {
                            var x = startX + c * (boxW + gap);
                            var y = margin + r * (boxH + gap);
                            var box = makeLayerBox(x, y, boxW, boxH, "L" + (idx + 1));
                            box.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(imgs[idx], box);
                            idx++;
                        }
                    }
                }

                function create1P2L(startX, portraitImage, landscapes) {
                    var gapPortraitLandscape = 150;
                    var portraitW = usableHalfW / 2;
                    var portraitH = usableH;
                    var landscapeW = usableHalfW / 2;
                    var landscapeH = (usableH - gap) / 2;
                    var randomModel = Math.random() < 0.5 ? 1 : 2;

                    if (randomModel === 1) {
                        var landscapeStartX = startX;
                        var portraitStartX = startX + landscapeW + gapPortraitLandscape;
                        for (var j = 0; j < 2; j++) {
                            var box = makeLayerBox(landscapeStartX, margin + j * (landscapeH + gap), landscapeW, landscapeH, "L" + (j + 1));
                            box.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(landscapes[j], box);
                        }
                        var portraitBox = makeLayerBox(portraitStartX, margin, portraitW, portraitH, "P");
                        portraitBox.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraitImage, portraitBox);
                    } else {
                        var portraitBox2 = makeLayerBox(startX, margin, portraitW, portraitH, "P");
                        portraitBox2.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraitImage, portraitBox2);

                        var landscapeStartX2 = startX + portraitW + gapPortraitLandscape;
                        for (var j2 = 0; j2 < 2; j2++) {
                            var box2 = makeLayerBox(landscapeStartX2, margin + j2 * (landscapeH + gap), landscapeW, landscapeH, "L" + (j2 + 1));
                            box2.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(landscapes[j2], box2);
                        }
                    }
                }

                var fourLLeft = Math.random() < 0.5;
                if (fourLLeft) {
                    create4L(margin, split.landscape.slice(0, 4));
                    create1P2L(halfW + margin, split.portrait[0], split.landscape.slice(4, 6));
                } else {
                    create1P2L(margin, split.portrait[0], split.landscape.slice(0, 2));
                    create4L(halfW + margin, split.landscape.slice(2, 6));
                }
                return;
            }

            // ===================================================
            // 📌 CASE 2: 5 Landscapes + 2 Portraits
            // ===================================================
            if (totalL === 5 && totalP === 2) {
                layoutGroup = ensureLayoutGroup("5L + 2P Layout");
                var halfInch = dpi / 2;

                function create5L_custom(startX, isLeftSide, landscapes) {
                    var idx = 0;

                    // Top row: 2 landscapes
                    var L_W_row1 = (usableHalfW - gap) / 2;
                    var L_H_row1 = 1420;
                    for (var c = 0; c < 2; c++) {
                        var box = makeLayerBox(
                            startX + c * (L_W_row1 + gap),
                            margin,
                            L_W_row1,
                            L_H_row1,
                            "L" + (idx + 1)
                        );
                        box.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapes[idx++], box);
                    }

                    // Bottom row: 3 landscapes with half-inch margin
                    var L_W_row2 = 1360;
                    var L_H_row2 = 1049;
                    var yRow2 = margin + L_H_row1 + gap;
                    var startX_row2 = isLeftSide ? halfInch : halfW + halfInch;

                    for (var c = 0; c < 3; c++) {
                        var box2 = makeLayerBox(
                            startX_row2 + c * (L_W_row2 + gap),
                            yRow2,
                            L_W_row2,
                            L_H_row2,
                            "L" + (idx + 1)
                        );
                        box2.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapes[idx++], box2);
                    }
                }

                function create2P(startX, portraits) {
                    var boxW = (usableHalfW - gap) / 2;
                    var boxH = usableH;
                    for (var i = 0; i < 2; i++) {
                        var box = makeLayerBox(startX + i * (boxW + gap), margin, boxW, boxH, "P" + (i + 1));
                        box.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraits[i], box);
                    }
                }

                var landscapesLeft = Math.random() < 0.5;
                if (landscapesLeft) {
                    create5L_custom(margin, true, split.landscape);
                    create2P(halfW + margin, split.portrait);
                } else {
                    create2P(margin, split.portrait);
                    create5L_custom(halfW + margin, false, split.landscape);
                }
                return;
            }

            // ===================================================
            // 📌 CASE 3: 4 Landscapes + 3 Portraits
            // ===================================================
            if (totalL === 4 && totalP === 3) {
                layoutGroup = ensureLayoutGroup("4L + 3P Layout");

                function create4L(startX, imgs) {
                    var boxW = (usableHalfW - gap) / 2;
                    var boxH = (usableH - gap) / 2;
                    var idx = 0;
                    for (var r = 0; r < 2; r++) {
                        for (var c = 0; c < 2; c++) {
                            var x = startX + c * (boxW + gap);
                            var y = margin + r * (boxH + gap);
                            var box = makeLayerBox(x, y, boxW, boxH, "L" + (idx + 1));
                            box.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(imgs[idx], box);
                            idx++;
                        }
                    }
                }

                function create2P2L(startX, portraits, landscapes) {
                    var colW = (usableHalfW - (2 * gap)) / 3;
                    // 2 Portraits
                    for (var i = 0; i < 2; i++) {
                        var boxP = makeLayerBox(startX + i * (colW + gap), margin, colW, usableH, "P" + (i + 1));
                        boxP.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraits[i], boxP);
                    }
                    // 2 Landscapes stacked
                    var boxH = (usableH - gap) / 2;
                    for (var j = 0; j < 2; j++) {
                        var boxL = makeLayerBox(startX + 2 * (colW + gap), margin + j * (boxH + gap), colW, boxH, "L" + (j + 1));
                        boxL.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapes[j], boxL);
                    }
                }

                function create1P2L(startX, portraitImg, landscapes) {
                    var portraitW = usableHalfW / 2;
                    var portraitH = usableH;
                    var landscapeW = usableHalfW / 2;
                    var landscapeH = (usableH - gap) / 2;

                    var portraitBox = makeLayerBox(startX, margin, portraitW, portraitH, "P");
                    portraitBox.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(portraitImg, portraitBox);

                    var lStartX = startX + portraitW + 150;
                    for (var j = 0; j < 2; j++) {
                        var lBox = makeLayerBox(lStartX, margin + j * (landscapeH + gap), landscapeW, landscapeH, "L" + (j + 1));
                        lBox.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapes[j], lBox);
                    }
                }

                function create3P(startX, portraits) {
                    var boxW = (usableHalfW - 2 * gap) / 3;
                    for (var i = 0; i < 3; i++) {
                        var box = makeLayerBox(startX + i * (boxW + gap), margin, boxW, usableH, "P" + (i + 1));
                        box.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraits[i], box);
                    }
                }

                var model = Math.random() < 0.5 ? 1 : 2;
                if (model === 1) {
                    if (Math.random() < 0.5) {
                        create2P2L(margin, split.portrait.slice(0, 2), split.landscape.slice(0, 2));
                        create1P2L(halfW + margin, split.portrait[2], split.landscape.slice(2, 4));
                    } else {
                        create1P2L(margin, split.portrait[2], split.landscape.slice(0, 2));
                        create2P2L(halfW + margin, split.portrait.slice(0, 2), split.landscape.slice(2, 4));
                    }
                } else {
                    if (Math.random() < 0.5) {
                        create3P(margin, split.portrait);
                        create4L(halfW + margin, split.landscape);
                    } else {
                        create4L(margin, split.landscape);
                        create3P(halfW + margin, split.portrait);
                    }
                }
                return;
            }

            // ===================================================
            // 📌 CASE 5: 3 Landscapes + 4 Portraits
            // ===================================================
            if (totalL === 3 && totalP === 4) {
                layoutGroup = ensureLayoutGroup("3L + 4P Layout");

                // --- First Half: 2 Portraits side-by-side ---
                function create2P_half(startX, portraits) {
                    var boxW = 1575;
                    var boxH = 2500;
                    var totalW = boxW * 2 + gap;
                    var offsetX = (usableHalfW - totalW) / 2;
                    var offsetY = (usableH - boxH) / 2;

                    for (var i = 0; i < 2; i++) {
                        var x = startX + offsetX + i * (boxW + gap);
                        var y = margin + offsetY;
                        var box = makeLayerBox(x, y, boxW, boxH, "P" + (i + 1));
                        box.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraits[i], box);
                    }
                }

                // --- Second Half: 3 Landscapes + 2 Portraits ---
                function create3L2P_half(startX, landscapes, portraits) {
                    var gap = 20;

                    // Column 1: 3 Landscapes stacked (ignores top/bottom canvas margins but vertically centered)
                    var Lw = 1386;
                    var Lh = 875;
                    var totalLh = (3 * Lh) + (2 * gap);
                    var yStartL = (H - totalLh) / 2;
                    for (var r = 0; r < 3; r++) {
                        var boxL = makeLayerBox(startX, yStartL + r * (Lh + gap), Lw, Lh, "L" + (r + 1));
                        boxL.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(landscapes[r], boxL);
                    }

                    // Columns 2 & 3: Portraits full height
                    var Pw = 1320;
                    var Ph = 2500;
                    var yStartP = (H - Ph) / 2;
                    for (var c = 0; c < 2; c++) {
                        var xP = startX + Lw + (c * (Pw + gap)) + gap;
                        var boxP = makeLayerBox(xP, yStartP, Pw, Ph, "P" + (c + 1));
                        boxP.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraits[c], boxP);
                    }
                }

                // Randomize which side gets which half
                var leftIsPortraits = Math.random() < 0.5;
                if (leftIsPortraits) {
                    create2P_half(margin, split.portrait.slice(0, 2));
                    create3L2P_half(halfW + margin, split.landscape.slice(0, 3), split.portrait.slice(2, 4));
                } else {
                    create3L2P_half(margin, split.landscape.slice(0, 3), split.portrait.slice(0, 2));
                    create2P_half(halfW + margin, split.portrait.slice(2, 4));
                }

                return;
            }

            // ===================================================
            // 📌 CASE 6: 2 Landscapes + 5 Portraits
            // ===================================================
            if (totalL === 2 && totalP === 5) {
                layoutGroup = ensureLayoutGroup("2L + 5P Layout");

                // Utility: shuffle an array in place (classic loops)
                function shuffleArray(arr) {
                    for (var i = arr.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var temp = arr[i];
                        arr[i] = arr[j];
                        arr[j] = temp;
                    }
                }

                // --- First Half: 3 Portraits (columns can shuffle) ---
                function create3P_half(startX, portraits) {
                    var gap = 20;
                    var Pw = 1318, Ph = 2500;
                    var yStart = (H - Ph) / 2;

                    // shuffle column order
                    var order = [0, 1, 2];
                    shuffleArray(order);

                    for (var i = 0; i < 3; i++) {
                        var idx = order[i];
                        var x = startX + i * (Pw + gap);
                        var box = makeLayerBox(x, yStart, Pw, Ph, "P" + (idx + 1));
                        box.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(portraits[idx], box);
                    }
                }

                // --- Second Half: 2 Landscapes + 2 Portraits (columns can shuffle) ---
                function create2L2P_half(startX, landscapes, portraits) {
                    var gap = 20;

                    // build columns as objects
                    var cols = [];

                    // Column A: Landscapes stacked
                    cols.push({
                        type: "L",
                        imgs: landscapes
                    });

                    // Column B: Portrait
                    cols.push({
                        type: "P",
                        imgs: [portraits[0]]
                    });

                    // Column C: Portrait
                    cols.push({
                        type: "P",
                        imgs: [portraits[1]]
                    });

                    // shuffle column order
                    shuffleArray(cols);

                    var curX = startX;
                    for (var i = 0; i < cols.length; i++) {
                        if (cols[i].type === "L") {
                            var Lw = 1435, Lh = 1015;
                            var totalLh = (2 * Lh) + gap;
                            var yStartL = (H - totalLh) / 2;
                            for (var r = 0; r < 2; r++) {
                                var boxL = makeLayerBox(curX, yStartL + r * (Lh + gap), Lw, Lh, "L" + (r + 1));
                                boxL.move(layoutGroup, ElementPlacement.PLACEATEND);
                                clipImageToBox(cols[i].imgs[r], boxL);
                            }
                            curX += Lw + gap;
                        } else if (cols[i].type === "P") {
                            var Pw = 1280, Ph = 2230;
                            var yStartP = (H - Ph) / 2;
                            var boxP = makeLayerBox(curX, yStartP, Pw, Ph, "P");
                            boxP.move(layoutGroup, ElementPlacement.PLACEATEND);
                            clipImageToBox(cols[i].imgs[0], boxP);
                            curX += Pw + gap;
                        }
                    }
                }

                // === Random assignment of halves ===
                var leftIs3P = Math.random() < 0.5;
                if (leftIs3P) {
                    create3P_half(margin, split.portrait.slice(0, 3));
                    create2L2P_half(halfW + margin, split.landscape.slice(0, 2), split.portrait.slice(3, 5));
                } else {
                    create2L2P_half(margin, split.landscape.slice(0, 2), split.portrait.slice(0, 2));
                    create3P_half(halfW + margin, split.portrait.slice(2, 5));
                }

                return;
            }




            // 7 images end
        }

        // === 8 IMAGES (7L+1P, 8L, or 6L+2P) ===
        if (images.length === 8) {
            // var split = splitByOrientation(images, orientations);
            var split = splitByOrientationCached(images);


            // 7 Landscape + 1 Portrait
            if (split.landscape.length === 7 && split.portrait.length === 1) {
                var group = ensureLayoutGroup("7L + 1P Layout");
                var margin = dpi;
                var gap = 50;

                var halfW = W / 2;
                var usableHalfW = halfW - (2 * margin);
                var usableH = H - (2 * margin);

                // Randomize which side is "left" for the first half
                var firstHalfSide = Math.random() < 0.5 ? "left" : "right";
                var secondHalfSide = (firstHalfSide === "left") ? "right" : "left";

                // Helper to get X start for a side
                function getStartX(side) {
                    return (side === "left") ? margin : (W / 2) + margin;
                }

                // === Model 1 ===
                function model1(idx) {
                    // ---- First half: 5 landscapes ----
                    var startX = getStartX(firstHalfSide);

                    var L_W_row1 = (usableHalfW - gap) / 2;
                    var L_H_row1 = 1420; // px — custom height for row 1

                    // Row 1: 2 images
                    for (var c = 0; c < 2; c++) {
                        var box = makeLayerBox(
                            startX + c * (L_W_row1 + gap),
                            margin,
                            L_W_row1,
                            L_H_row1,
                            "L" + (idx + 1)
                        );
                        box.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.landscape[idx++], box);
                    }

                    var L_W_row2 = 1360; // px — custom width for row 2
                    var L_H_row2 = 1049; // px — custom height for row 2
                    var halfInch = dpi / 2; // px value for half inch margin
                    var yRow2 = margin + L_H_row1 + gap; // offset from row 1

                    // Total width of the 3 images + gaps
                    var totalRow2Width = (3 * L_W_row2) + (2 * gap);
                    var halfCanvasWidth = W / 2;
                    var halfCanvasHeight = H;

                    // Start position with half-inch margin
                    var startX_row2 = (firstHalfSide === "left")
                        ? halfInch
                        : halfCanvasWidth + halfInch;

                    for (var c = 0; c < 3; c++) {
                        var box = makeLayerBox(
                            startX_row2 + c * (L_W_row2 + gap),
                            yRow2,
                            L_W_row2,
                            L_H_row2,
                            "L" + (idx + 1)
                        );
                        box.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.landscape[idx++], box);
                    }

                    // ---- Second half: 2 landscapes + 1 portrait ----
                    startX = getStartX(secondHalfSide);

                    var L_W = (usableHalfW - gap) / 2;
                    var L_H = (usableH - gap) / 2;
                    var P_W = L_W;
                    var P_H = usableH;

                    // First column: 2 landscapes
                    for (var r = 0; r < 2; r++) {
                        var box = makeLayerBox(startX, margin + r * (L_H + gap), L_W, L_H, "L" + (idx + 1));
                        box.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.landscape[idx++], box);
                    }

                    // Second column: 1 portrait full height
                    var Pbox = makeLayerBox(startX + L_W + gap, margin, P_W, P_H, "P");
                    Pbox.move(group, ElementPlacement.PLACEATEND);
                    clipImageToBox(split.portrait[0], Pbox);

                    return idx;
                }

                // === Model 2 ===
                function model2(idx) {
                    // ---- First half: 4 landscapes (2x2) ----
                    var startX = getStartX(firstHalfSide);
                    var L_W = (usableHalfW - gap) / 2;
                    var L_H = (usableH - gap) / 2;

                    for (var r = 0; r < 2; r++) {
                        for (var c = 0; c < 2; c++) {
                            var box = makeLayerBox(startX + c * (L_W + gap), margin + r * (L_H + gap), L_W, L_H, "L" + (idx + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[idx++], box);
                        }
                    }


                    // ---- Second half: 3 landscapes + 1 portrait ----
                    startX = getStartX(secondHalfSide);

                    var halfInch = dpi / 2; // half-inch in pixels

                    var col1_W = (usableHalfW - gap) / 2;
                    var col1_H = 890; // custom height
                    var custom_W = 1465; // px width for landscapes in column 1
                    var P_W = col1_W;
                    var P_H = H - (2 * halfInch); // portrait full height with half-inch top/bottom

                    // First column X start is still based on side
                    var col1_X = startX;

                    // First column Y start with half-inch margin
                    var col1_Y = halfInch;

                    // First column: 3 landscapes stacked (with half-inch vertical margin)
                    for (var r = 0; r < 3; r++) {
                        var box = makeLayerBox(
                            col1_X,                                 // X position stays fixed for col 1
                            col1_Y + r * (col1_H + gap),            // Y position stacks
                            custom_W,                               // width
                            col1_H,                                 // height
                            "L" + (idx + 1)
                        );
                        box.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.landscape[idx++], box);
                    }


                    // Second column: 1 portrait full height (with half-inch vertical margin)
                    var Pbox = makeLayerBox(
                        startX + col1_W + gap, // X position for col 2
                        halfInch,              // Y position top
                        P_W,                   // width
                        P_H,                   // height (half-inch top/bottom margins)
                        "P"
                    );
                    Pbox.move(group, ElementPlacement.PLACEATEND);
                    clipImageToBox(split.portrait[0], Pbox);

                    return idx;
                }

                // Use a single idx for serial order, pick model randomly
                var idx = 0;
                if (Math.random() < 0.5) {
                    idx = model1(idx);
                } else {
                    idx = model2(idx);
                }

                return;
            }

            // 8L
            if (split.landscape.length === 8) {
                var group = ensureLayoutGroup("8L (4L + 4L) Layout");
                var margin = dpi;
                // alert("📌 Running 8L Layout");
                var halfW = W / 2;
                var usableHalfW = halfW - (2 * margin);
                var usableH = H - (2 * margin);
                var gap = 50;
                var L_W_2x2 = (usableHalfW - gap) / 2;
                var L_H_2x2 = (usableH - gap) / 2;
                var leftX = margin;
                for (var r = 0; r < 2; r++) {
                    for (var c = 0; c < 2; c++) {
                        var index = r * 2 + c;
                        var LboxLeft = makeLayerBox(leftX + c * (L_W_2x2 + gap), margin + r * (L_H_2x2 + gap), L_W_2x2, L_H_2x2, "L" + (index + 1));
                        LboxLeft.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.landscape[index], LboxLeft);
                    }
                }
                var rightX = halfW + margin;
                for (var r = 0; r < 2; r++) {
                    for (var c = 0; c < 2; c++) {
                        var index = r * 2 + c;
                        var LboxRight = makeLayerBox(rightX + c * (L_W_2x2 + gap), margin + r * (L_H_2x2 + gap), L_W_2x2, L_H_2x2, "L" + (index + 5));
                        LboxRight.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.landscape[index + 4], LboxRight);
                    }
                }
                return;
            }

            // 6L+2P
            if (split.landscape.length === 6 && split.portrait.length === 2) {
                var group = ensureLayoutGroup("6L + 2P Layout");
                var margin = dpi;
                // alert("📌 Running 6L + 2P Layout");
                var halfW = W / 2;
                var usableHalfW = halfW - (2 * margin);
                var usableH = H - (2 * margin);
                var gap = 50;
                var model = Math.floor(Math.random() * 2) + 1;
                function create2L2P(startX, landscapeStartIndex) {
                    var L_W = 1574, L_H = 1035;
                    var P_W = 1203, P_H = 2206;
                    var modelType = Math.floor(Math.random() * 3) + 1;
                    if (modelType === 1) {
                        var totalLHeight = 2 * L_H + gap;
                        var startYL = (H / 2) - (totalLHeight / 2);
                        for (var i = 0; i < 2; i++) {
                            var Lbox = makeLayerBox(startX, startYL + i * (L_H + gap), L_W, L_H, "L" + (i + 1));
                            Lbox.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[landscapeStartIndex + i], Lbox);
                        }
                        var startX_P = startX + L_W + gap;
                        var startYP = (H / 2) - (P_H / 2);
                        for (var j = 0; j < 2; j++) {
                            var Pbox = makeLayerBox(startX_P + j * (P_W + gap), startYP, P_W, P_H, "P" + (j + 1));
                            Pbox.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.portrait[j], Pbox);
                        }
                    } else if (modelType === 2) {
                        var startYP_LeftP = (H / 2) - (P_H / 2);
                        var PboxLeft = makeLayerBox(startX, startYP_LeftP, P_W, P_H, "P1");
                        PboxLeft.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.portrait[0], PboxLeft);
                        var startX_Right = startX + P_W + gap;
                        var totalLHeight = 2 * L_H + gap;
                        var startYL = (H / 2) - (totalLHeight / 2);
                        for (var i = 0; i < 2; i++) {
                            var Lbox = makeLayerBox(startX_Right, startYL + i * (L_H + gap), L_W, L_H, "L" + (i + 1));
                            Lbox.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[landscapeStartIndex + i], Lbox);
                        }
                        var PboxRight = makeLayerBox(startX_Right + L_W + gap, startYP_LeftP, P_W, P_H, "P2");
                        PboxRight.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.portrait[1], PboxRight);
                    } else if (modelType === 3) {
                        var startYP_LeftP = (H / 2) - (P_H / 2);
                        for (var j = 0; j < 2; j++) {
                            var Pbox = makeLayerBox(startX + j * (P_W + gap), startYP_LeftP, P_W, P_H, "P" + (j + 1));
                            Pbox.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.portrait[j], Pbox);
                        }
                        var startX_Right = startX + (2 * P_W) + gap * 2;
                        var totalLHeight = 2 * L_H + gap;
                        var startYL = (H / 2) - (totalLHeight / 2);
                        for (var i = 0; i < 2; i++) {
                            var Lbox = makeLayerBox(startX_Right, startYL + i * (L_H + gap), L_W, L_H, "L" + (i + 1));
                            Lbox.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[landscapeStartIndex + i], Lbox);
                        }
                    }
                }
                if (model === 1) {
                    create2L2P(margin, 0);
                    var rightX = halfW + margin;
                    var L_W_2x2 = (usableHalfW - gap) / 2;
                    var L_H_2x2 = (usableH - gap) / 2;
                    for (var r = 0; r < 2; r++) {
                        for (var c = 0; c < 2; c++) {
                            var index = r * 2 + c;
                            var LboxGrid = makeLayerBox(rightX + c * (L_W_2x2 + gap), margin + r * (L_H_2x2 + gap), L_W_2x2, L_H_2x2, "L" + (index + 3));
                            LboxGrid.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[index + 2], LboxGrid);
                        }
                    }
                } else {
                    var leftX = margin;
                    var L_W_2x2 = (usableHalfW - gap) / 2;
                    var L_H_2x2 = (usableH - gap) / 2;
                    for (var r = 0; r < 2; r++) {
                        for (var c = 0; c < 2; c++) {
                            var index = r * 2 + c;
                            var LboxGrid = makeLayerBox(leftX + c * (L_W_2x2 + gap), margin + r * (L_H_2x2 + gap), L_W_2x2, L_H_2x2, "L" + (index + 1));
                            LboxGrid.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[index], LboxGrid);
                        }
                    }
                    create2L2P(halfW + margin, 4);
                }
                return;
            }

            // 5 Landscape + 3 Portrait
            if (split.landscape.length === 5 && split.portrait.length === 3) {
                var group = ensureLayoutGroup("5L + 3P Layout");
                var margin = dpi;
                var gap = 50;

                var halfW = W / 2;
                var usableHalfW = halfW - (2 * margin);
                var usableH = H - (2 * margin);

                // Randomize which side is "left" for the first half
                var firstHalfSide = Math.random() < 0.5 ? "left" : "right";
                var secondHalfSide = (firstHalfSide === "left") ? "right" : "left";

                // Helper to get X start for a side
                function getStartX(side) {
                    return (side === "left") ? margin : (W / 2) + margin;
                }

                // === Model 1 ===
                function model1(idx) {
                    // ---- First half: 5 landscapes ----  (your custom version)
                    var startX = getStartX(firstHalfSide);

                    var L_W_row1 = (usableHalfW - gap) / 2;
                    var L_H_row1 = 1420; // px — custom height for row 1

                    // Row 1: 2 images
                    for (var c = 0; c < 2; c++) {
                        var box = makeLayerBox(
                            startX + c * (L_W_row1 + gap),
                            margin,
                            L_W_row1,
                            L_H_row1,
                            "L" + (idx + 1)
                        );
                        box.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.landscape[idx++], box);
                    }

                    var L_W_row2 = 1360; // px — custom width for row 2
                    var L_H_row2 = 1049; // px — custom height for row 2
                    var halfInch = dpi / 2; // px value for half inch margin
                    var yRow2 = margin + L_H_row1 + gap; // offset from row 1

                    // Total width of the 3 images + gaps
                    var totalRow2Width = (3 * L_W_row2) + (2 * gap);
                    var halfCanvasWidth = W / 2;

                    // Start position with half-inch margin
                    var startX_row2 = (firstHalfSide === "left")
                        ? halfInch
                        : halfCanvasWidth + halfInch;

                    for (var c = 0; c < 3; c++) {
                        var box = makeLayerBox(
                            startX_row2 + c * (L_W_row2 + gap),
                            yRow2,
                            L_W_row2,
                            L_H_row2,
                            "L" + (idx + 1)
                        );
                        box.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.landscape[idx++], box);
                    }

                    // ---- Second half: 3 portraits full height (3 columns) ----
                    startX = getStartX(secondHalfSide);
                    var P_W = (usableHalfW - (2 * gap)) / 3; // 3 columns
                    var P_H = usableH;

                    for (var c = 0; c < 3; c++) {
                        var box = makeLayerBox(
                            startX + c * (P_W + gap),
                            margin,
                            P_W,
                            P_H,
                            "P" + (c + 1)
                        );
                        box.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.portrait[c], box);
                    }

                    return idx;
                }

                // Sequential order (no random)
                var idx = 0;
                idx = model1(idx);

                return;
            }

            // ======== 4 LANDSCAPES + 4 PORTRAIT CASE ========
            else if (split.landscape.length === 4 && split.portrait.length === 4) {
                var group = ensureLayoutGroup("4L + 4P Layout");
                var gap = 20;
                var lIndex = 0, pIndex = 0;

                var halfW = W / 2;
                var halfMarginOuter = dpi;
                var halfMarginInner = dpi;
                var usableHalfW = halfW - (halfMarginOuter + halfMarginInner);

                // === MODEL CHOICE ===
                var model = (Math.random() < 0.5) ? 1 : 2;

                // --- Helpers ---
                function makeBox(x, y, w, h, label, img, isPortrait) {
                    var box = makeLayerBox(x, y, w, h, label);
                    box.move(group, ElementPlacement.PLACEATEND);
                    if (isPortrait) {
                        clipImageToBox(split.portrait[img], box);
                    } else {
                        clipImageToBox(split.landscape[img], box);
                    }
                }

                // ---------------------- MODEL 1 ----------------------
                function buildModel1Half_L(x0, halfW) {
                    var Lw = 1386, Lh = 1020;
                    var Pw = 1320, Ph = 2500;

                    var cols = [];

                    // Column A: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Column B: 2 landscapes stacked
                    cols.push({
                        build: function (x) {
                            var totalH = (2 * Lh) + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                makeBox(x, startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: Lw
                    });

                    // Column C: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                function buildModel1Half_R(x0, halfW) {
                    var Lw = 1386, Lh = 1020;
                    var Pw = 1320, Ph = 2500;

                    var cols = [];

                    // Column A: 2 landscapes stacked
                    cols.push({
                        build: function (x) {
                            var totalH = (2 * Lh) + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                makeBox(x, startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: Lw
                    });

                    // Column B: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Column C: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                // ---------------------- MODEL 2 ----------------------
                function buildModel2Half_L(x0, halfW) {
                    // Same structure as Model1Left (2L + 2P)
                    buildModel1Half_L(x0, halfW);
                }

                function buildModel2Half_R(x0, halfW) {
                    // Same structure as Model1Right (2L + 2P)
                    buildModel1Half_R(x0, halfW);
                }

                // === Place halves randomly left/right ===
                var halves;
                if (model === 1) {
                    halves = [buildModel1Half_L, buildModel1Half_R];
                } else {
                    halves = [buildModel2Half_L, buildModel2Half_R];
                }

                // Shuffle halves (swap left/right randomly)
                if (Math.random() < 0.5) {
                    var tmp = halves[0]; halves[0] = halves[1]; halves[1] = tmp;
                }

                halves[0](halfMarginOuter, usableHalfW);
                halves[1](halfW + halfMarginInner, usableHalfW);

                return;
            }

            // ======== 3 LANDSCAPES + 5 PORTRAIT CASE ========
            else if (split.landscape.length === 3 && split.portrait.length === 5) {
                var group = ensureLayoutGroup("3L + 5P Layout");
                var gap = 20;
                var lIndex = 0, pIndex = 0;

                var halfW = W / 2;
                var halfMarginOuter = dpi;
                var halfMarginInner = dpi;
                var usableHalfW = halfW - (halfMarginOuter + halfMarginInner);

                // --- Helpers ---
                function makePortraitCol(x, Pw, Ph) {
                    var startY = (H - Ph) / 2;
                    var box = makeLayerBox(x, startY, Pw, Ph, "P" + (pIndex + 1));
                    box.move(group, ElementPlacement.PLACEATEND);
                    clipImageToBox(split.portrait[pIndex], box);
                    pIndex++;
                    return Pw;
                }

                function makeLandscapeColStack(x, Lw, Lh) {
                    var totalH = (3 * Lh) + (2 * gap);
                    var startY = (H - totalH) / 2;
                    for (var r = 0; r < 3; r++) {
                        var box = makeLayerBox(x, startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1));
                        box.move(group, ElementPlacement.PLACEATEND);
                        clipImageToBox(split.landscape[lIndex], box);
                        lIndex++;
                    }
                    return Lw;
                }

                // === Left Half Builder: 3 Portraits ===
                function buildLeftHalf(x0, halfW) {
                    var Pw = 1320, Ph = 2500;
                    var totalW = (Pw * 3) + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;

                    for (var i = 0; i < 3; i++) {
                        cursorX += makePortraitCol(cursorX, Pw, Ph) + gap;
                    }
                }

                // === Right Half Builder: 3L stack + 2P (shuffled columns) ===
                function buildRightHalf(x0, halfW) {
                    var Lw = 1386, Lh = 875;
                    var Pw = 1320, Ph = 2500;

                    // Define 3 possible columns
                    var cols = [];

                    // Column A: Landscapes stack
                    cols.push({
                        width: Lw,
                        build: function (x) {
                            makeLandscapeColStack(x, Lw, Lh);
                        }
                    });

                    // Column B: Portrait
                    cols.push({
                        width: Pw,
                        build: function (x) {
                            makePortraitCol(x, Pw, Ph);
                        }
                    });

                    // Column C: Portrait
                    cols.push({
                        width: Pw,
                        build: function (x) {
                            makePortraitCol(x, Pw, Ph);
                        }
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i];
                        cols[i] = cols[j];
                        cols[j] = tmp;
                    }

                    // Place centered
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;

                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                // === Random flip halves ===
                if (Math.random() < 0.5) {
                    // Left = Portraits, Right = Landscapes+Portraits
                    buildLeftHalf(halfMarginOuter, usableHalfW);
                    buildRightHalf(halfW + halfMarginInner, usableHalfW);
                } else {
                    // Left = Landscapes+Portraits, Right = Portraits
                    buildRightHalf(halfMarginOuter, usableHalfW);
                    buildLeftHalf(halfW + halfMarginInner, usableHalfW);
                }

                return;
            }




        }

        // === 9 IMAGES (9L FILL PAGE) ===
        if (images.length === 9) {
            // var split = splitByOrientation(images, orientations);
            var split = splitByOrientationCached(images);

            // 9 Landscape
            if (split.landscape.length === 9) {
                var group = ensureLayoutGroup("9L Layout (5L + 4L)");
                var margin = dpi;
                var gap = 20;
                var idx = 0;
                var halfW = W / 2;
                var usableHalfW = halfW - (2 * margin);
                var usableH = H - (2 * margin);

                // === Helper: 4L (2x2 grid) ===
                function create4L(startX, startIndex) {
                    var L_W = (usableHalfW - gap) / 2;
                    var L_H = (usableH - gap) / 2;
                    for (var r = 0; r < 2; r++) {
                        for (var c = 0; c < 2; c++) {
                            var index = startIndex + (r * 2 + c);
                            var Lbox = makeLayerBox(
                                startX + c * (L_W + gap),
                                margin + r * (L_H + gap),
                                L_W,
                                L_H,
                                "L" + (index + 1)
                            );
                            Lbox.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[index], Lbox);
                        }
                    }
                }

                // === Helper: 5L (4 models) ===
                function create5L(startX, startIndex) {
                    var model = Math.floor(Math.random() * 4) + 1;

                    if (model === 1) {
                        // Model 1: 2 top (1990×1450), 3 bottom (1320×1033)
                        var topY = margin;
                        var bottomY = topY + 1450 + gap;
                        for (var c = 0; c < 2; c++) {
                            var box = makeLayerBox(startX + c * (1990 + gap), topY, 1990, 1450, "L" + (startIndex + c + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + c], box);
                        }
                        for (var c = 0; c < 3; c++) {
                            var box = makeLayerBox(startX + c * (1320 + gap), bottomY, 1320, 1033, "L" + (startIndex + 3 + c));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 2 + c], box);
                        }
                    }

                    else if (model === 2) {
                        // Model 2: 3 top (1320×1033), 2 bottom (1990×1450)
                        var topY = margin;
                        var bottomY = topY + 1033 + gap;
                        for (var c = 0; c < 3; c++) {
                            var box = makeLayerBox(startX + c * (1320 + gap), topY, 1320, 1033, "L" + (startIndex + c + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + c], box);
                        }
                        for (var c = 0; c < 2; c++) {
                            var box = makeLayerBox(startX + c * (1990 + gap), bottomY, 1990, 1450, "L" + (startIndex + 4 + c));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 3 + c], box);
                        }
                    }

                    else if (model === 3) {
                        // Model 3: 3 rows (1629×912) + 2 rows (1990×1240)
                        var col1_W = 1629, col1_H = 912;
                        var col2_W = 1990, col2_H = 1240;

                        var startY_Col1 = (H / 2) - ((3 * col1_H + 2 * gap) / 2);
                        var startY_Col2 = (H / 2) - ((2 * col2_H + gap) / 2);

                        for (var r = 0; r < 3; r++) {
                            var box = makeLayerBox(startX, startY_Col1 + r * (col1_H + gap), col1_W, col1_H, "L" + (startIndex + r + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + r], box);
                        }
                        for (var r = 0; r < 2; r++) {
                            var box = makeLayerBox(startX + col1_W + gap, startY_Col2 + r * (col2_H + gap), col2_W, col2_H, "L" + (startIndex + 4 + r));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 3 + r], box);
                        }
                    }

                    else if (model === 4) {
                        // Model 4: 2 rows (1990×1240) + 3 rows (1629×912)
                        var col1_W = 1990, col1_H = 1240;
                        var col2_W = 1629, col2_H = 912;

                        var startY_Col1 = (H / 2) - ((2 * col1_H + gap) / 2);
                        var startY_Col2 = (H / 2) - ((3 * col2_H + 2 * gap) / 2);

                        for (var r = 0; r < 2; r++) {
                            var box = makeLayerBox(startX, startY_Col1 + r * (col1_H + gap), col1_W, col1_H, "L" + (startIndex + r + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + r], box);
                        }
                        for (var r = 0; r < 3; r++) {
                            var box = makeLayerBox(startX + col1_W + gap, startY_Col2 + r * (col2_H + gap), col2_W, col2_H, "L" + (startIndex + 3 + r));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 2 + r], box);
                        }
                    }
                }

                // === Randomize left or right 5L ===
                var fiveOnLeft = Math.random() < 0.5;

                if (fiveOnLeft) {
                    create5L(margin, 0);         // Left: 5L
                    create4L(halfW + margin, 5); // Right: 4L
                } else {
                    create4L(margin, 0);         // Left: 4L
                    create5L(halfW + margin, 4); // Right: 5L
                }

                return;
            }

            // ======== 8 LANDSCAPES + 1 PORTRAIT CASE ========
            else if (split.landscape.length === 8 && split.portrait.length === 1) {
                var group = ensureLayoutGroup("8L + 1P Layout");
                var gap = 20;
                var lIndex = 0, pIndex = 0;

                var halfW = W / 2;
                var halfMarginOuter = dpi;
                var halfMarginInner = dpi;
                var usableHalfW = halfW - (halfMarginOuter + halfMarginInner);

                // === MODEL CHOICE ===
                var model = (Math.random() < 0.5) ? 1 : 2;

                // --- Helpers ---
                function makeBox(x, y, w, h, label, img, isPortrait) {
                    var box = makeLayerBox(x, y, w, h, label);
                    box.move(group, ElementPlacement.PLACEATEND);
                    if (isPortrait) {
                        clipImageToBox(split.portrait[img], box);
                    } else {
                        clipImageToBox(split.landscape[img], box);
                    }
                }

                // ---------------------- MODEL 1 ----------------------
                function buildModel1Half_L(x0, halfW) {
                    var totalH = 1450 + gap + 1033;
                    var startY = (H - totalH) / 2;

                    // Row 1: 2 landscapes
                    var rowW = (1990 * 2) + gap;
                    var startX = x0 + (halfW - rowW) / 2;
                    for (var i = 0; i < 2; i++) {
                        makeBox(startX + i * (1990 + gap), startY, 1990, 1450, "L" + (lIndex + 1), lIndex, false);
                        lIndex++;
                    }

                    // Row 2: 3 landscapes
                    var rowW2 = (1380 * 3) + (2 * gap);
                    var startX2 = x0 + (halfW - rowW2) / 2;
                    for (var j = 0; j < 3; j++) {
                        makeBox(startX2 + j * (1380 + gap), startY + 1450 + gap, 1380, 1033, "L" + (lIndex + 1), lIndex, false);
                        lIndex++;
                    }
                }

                function buildModel1Half_R(x0, halfW) {
                    var colW_L = 1420, Lh = 872;
                    var colW_P = 2022, Ph = 2860;

                    var cols = [];

                    // Column A: 3 landscapes stacked
                    cols.push({
                        build: function (x) {
                            var totalH = (3 * Lh) + (2 * gap);
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 3; r++) {
                                makeBox(x, startY + r * (Lh + gap), colW_L, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: colW_L
                    });

                    // Column B: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, colW_P, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: colW_P
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + gap;
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                // ---------------------- MODEL 2 ----------------------
                function buildModel2Half_L(x0, halfW) {
                    var Lw = 1386, Lh = 1020;

                    var totalH = (2 * Lh) + gap;
                    var startY = (H - totalH) / 2;

                    for (var r = 0; r < 2; r++) {
                        var rowW = (3 * Lw) + (2 * gap);
                        var startX = x0 + (halfW - rowW) / 2;
                        for (var c = 0; c < 3; c++) {
                            makeBox(startX + c * (Lw + gap), startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                            lIndex++;
                        }
                    }
                }

                function buildModel2Half_R(x0, halfW) {
                    var colW_L = 1990, Lh = 1240;
                    var colW_P = 2022, Ph = 2860;

                    var cols = [];

                    // Column A: 2 landscapes stacked
                    cols.push({
                        build: function (x) {
                            var totalH = (2 * Lh) + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                makeBox(x, startY + r * (Lh + gap), colW_L, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: colW_L
                    });

                    // Column B: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, colW_P, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: colW_P
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + gap;
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                // === Place halves randomly left/right ===
                var halves;
                if (model === 1) {
                    halves = [buildModel1Half_L, buildModel1Half_R];
                } else {
                    halves = [buildModel2Half_L, buildModel2Half_R];
                }

                // Shuffle halves (swap left/right randomly)
                if (Math.random() < 0.5) {
                    var tmp = halves[0]; halves[0] = halves[1]; halves[1] = tmp;
                }

                halves[0](halfMarginOuter, usableHalfW);
                halves[1](halfW + halfMarginInner, usableHalfW);

                return;
            }

            // ======== 7 LANDSCAPES + 2 PORTRAIT CASE ========
            else if (split.landscape.length === 7 && split.portrait.length === 2) {
                var group = ensureLayoutGroup("7L + 2P Layout");
                var gap = 20;
                var lIndex = 0, pIndex = 0;

                var halfW = W / 2;
                var halfMarginOuter = dpi;
                var halfMarginInner = dpi;
                var usableHalfW = halfW - (halfMarginOuter + halfMarginInner);

                // === MODEL CHOICE ===
                var model = (Math.random() < 0.5) ? 1 : 2;

                // --- Helpers ---
                function makeBox(x, y, w, h, label, img, isPortrait) {
                    var box = makeLayerBox(x, y, w, h, label);
                    box.move(group, ElementPlacement.PLACEATEND);
                    if (isPortrait) {
                        clipImageToBox(split.portrait[img], box);
                    } else {
                        clipImageToBox(split.landscape[img], box);
                    }
                }

                // ---------------------- MODEL 1 ----------------------
                function buildModel1Half_L(x0, halfW) {
                    var Lw = 1386, Lh = 1020;
                    var Lh_m = 875;

                    var cols = [];

                    // Column A: 2 landscapes
                    cols.push({
                        build: function (x) {
                            var totalH = (2 * Lh) + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                makeBox(x, startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: Lw
                    });

                    // Column B: 3 landscapes
                    cols.push({
                        build: function (x) {
                            var totalH = (3 * Lh_m) + (2 * gap);
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 3; r++) {
                                makeBox(x, startY + r * (Lh_m + gap), Lw, Lh_m, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: Lw
                    });

                    // Column C: 2 landscapes
                    cols.push({
                        build: function (x) {
                            var totalH = (2 * Lh) + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                makeBox(x, startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: Lw
                    });

                    // Place columns centered
                    var totalW = (3 * Lw) + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var c = 0; c < cols.length; c++) {
                        cols[c].build(cursorX);
                        cursorX += cols[c].width + gap;
                    }
                }

                function buildModel1Half_R(x0, halfW) {
                    var colW_P = 1700, Ph = 2630;

                    var cols = [];

                    // Portrait 1
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, colW_P, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: colW_P
                    });

                    // Portrait 2
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, colW_P, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: colW_P
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + gap;
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                function buildModel2Half_L(x0, halfW) {
                    // Usable area for this half (only remove top/bottom 1 inch margin)
                    var usableH = H - (2 * dpi);

                    // Box size for a 2x2 grid
                    var Lw = (halfW - gap) / 2;
                    var Lh = (usableH - gap) / 2;

                    // Total width/height of the grid
                    var gridW = (2 * Lw) + gap;
                    var gridH = (2 * Lh) + gap;

                    // Start positions (center grid in half)
                    var startX = x0 + (halfW - gridW) / 2;
                    var startY = (H - gridH) / 2;

                    // Build 2x2 grid
                    for (var r = 0; r < 2; r++) {
                        for (var c = 0; c < 2; c++) {
                            var x = startX + c * (Lw + gap);
                            var y = startY + r * (Lh + gap);
                            makeBox(x, y, Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                            lIndex++;
                        }
                    }
                }

                function buildModel2Half_R(x0, halfW) {
                    var colW_P = 1386, Ph = 2630;
                    var colW_L = 1386, Lh = 875;

                    var cols = [];

                    // Column A: Portrait
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, colW_P, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: colW_P
                    });

                    // Column B: 3 landscapes stacked
                    cols.push({
                        build: function (x) {
                            var totalH = (3 * Lh) + (2 * gap);
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 3; r++) {
                                makeBox(x, startY + r * (Lh + gap), colW_L, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: colW_L
                    });

                    // Column C: Portrait
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, colW_P, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: colW_P
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                // === Place halves randomly left/right ===
                var halves;
                if (model === 1) {
                    halves = [buildModel1Half_L, buildModel1Half_R];
                } else {
                    halves = [buildModel2Half_L, buildModel2Half_R];
                }

                // Shuffle halves (swap left/right randomly)
                if (Math.random() < 0.5) {
                    var tmp = halves[0]; halves[0] = halves[1]; halves[1] = tmp;
                }

                halves[0](halfMarginOuter, usableHalfW);
                halves[1](halfW + halfMarginInner, usableHalfW);

                return;
            }

            // ======== 6 LANDSCAPES + 3 PORTRAIT CASE ========
            else if (split.landscape.length === 6 && split.portrait.length === 3) {
                var group = ensureLayoutGroup("6L + 3P Layout");
                var gap = 20;
                var lIndex = 0, pIndex = 0;

                var halfW = W / 2;
                var halfMarginOuter = dpi;
                var halfMarginInner = dpi;
                var usableHalfW = halfW - (halfMarginOuter + halfMarginInner);

                // === MODEL CHOICE ===
                var model = (Math.random() < 0.5) ? 1 : 2;

                // --- Helpers ---
                function makeBox(x, y, w, h, label, img, isPortrait) {
                    var box = makeLayerBox(x, y, w, h, label);
                    box.move(group, ElementPlacement.PLACEATEND);
                    if (isPortrait) {
                        clipImageToBox(split.portrait[img], box);
                    } else {
                        clipImageToBox(split.landscape[img], box);
                    }
                }

                // ---------------------- MODEL 1 ----------------------
                function buildModel1Half_L(x0, halfW) {
                    var Lw = 1386, Lh = 1020;
                    var Pw = 1320, Ph = 2500;

                    var cols = [];

                    // Column A: 2 landscapes
                    cols.push({
                        build: function (x) {
                            var totalH = (2 * Lh) + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                makeBox(x, startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: Lw
                    });

                    // Column B: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Column C: 2 landscapes
                    cols.push({
                        build: function (x) {
                            var totalH = (2 * Lh) + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                makeBox(x, startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: Lw
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                function buildModel1Half_R(x0, halfW) {
                    var Lw = 1386, Lh = 1020;
                    var Pw = 1320, Ph = 2500;

                    var cols = [];

                    // Column A: 2 landscapes
                    cols.push({
                        build: function (x) {
                            var totalH = (2 * Lh) + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                makeBox(x, startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: Lw
                    });

                    // Column B: Portrait
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Column C: Portrait
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                // ---------------------- MODEL 2 ----------------------
                function buildModel2Half_L(x0, halfW) {
                    var Lw = 1386, Lh = 1020;

                    var cols = [];

                    // 3 columns, 2 rows each
                    for (var c = 0; c < 3; c++) {
                        cols.push({
                            build: function (x) {
                                var totalH = (2 * Lh) + gap;
                                var startY = (H - totalH) / 2;
                                for (var r = 0; r < 2; r++) {
                                    makeBox(x, startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                                    lIndex++;
                                }
                            },
                            width: Lw
                        });
                    }

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                function buildModel2Half_R(x0, halfW) {
                    var Pw = 1386, Ph = 2630;

                    var cols = [];

                    // Portrait 1
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Portrait 2
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Portrait 3
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                // === Place halves randomly left/right ===
                var halves;
                if (model === 1) {
                    halves = [buildModel1Half_L, buildModel1Half_R];
                } else {
                    halves = [buildModel2Half_L, buildModel2Half_R];
                }

                // Shuffle halves (swap left/right randomly)
                if (Math.random() < 0.5) {
                    var tmp = halves[0]; halves[0] = halves[1]; halves[1] = tmp;
                }

                halves[0](halfMarginOuter, usableHalfW);
                halves[1](halfW + halfMarginInner, usableHalfW);

                return;
            }

            // ======== 5 LANDSCAPES + 4 PORTRAIT CASE ========
            else if (split.landscape.length === 5 && split.portrait.length === 4) {
                var group = ensureLayoutGroup("5L + 4P Layout");
                var gap = 20;
                var lIndex = 0, pIndex = 0;

                var halfW = W / 2;
                var halfMarginOuter = dpi;
                var halfMarginInner = dpi;
                var usableHalfW = halfW - (halfMarginOuter + halfMarginInner);

                // === MODEL CHOICE ===
                var model = (Math.random() < 0.5) ? 1 : 2;

                // --- Helpers ---
                function makeBox(x, y, w, h, label, img, isPortrait) {
                    var box = makeLayerBox(x, y, w, h, label);
                    box.move(group, ElementPlacement.PLACEATEND);
                    if (isPortrait) {
                        clipImageToBox(split.portrait[img], box);
                    } else {
                        clipImageToBox(split.landscape[img], box);
                    }
                }

                // ---------------------- MODEL 1 ----------------------
                function buildModel1Half_L(x0, halfW) {
                    var Lw = 1386, Lh = 1020;
                    var Pw = 1320, Ph = 2500;
                    var Lh_m = 875;

                    var cols = [];

                    // Column A: 3 landscapes stacked
                    cols.push({
                        build: function (x) {
                            var totalH = (3 * Lh_m) + (2 * gap);
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 3; r++) {
                                makeBox(x, startY + r * (Lh_m + gap), Lw, Lh_m, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: Lw
                    });

                    // Column B: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Column C: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                function buildModel1Half_R(x0, halfW) {
                    var Lw = 1386, Lh = 1020;
                    var Pw = 1320, Ph = 2500;

                    var cols = [];

                    // Column A: 2 landscapes stacked
                    cols.push({
                        build: function (x) {
                            var totalH = (2 * Lh) + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                makeBox(x, startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: Lw
                    });

                    // Column B: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Column C: Portrait full height
                    cols.push({
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, Pw, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: Pw
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns centered
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                // ---------------------- MODEL 2 ----------------------
                function buildModel2Half_L(x0, halfW) {
                    // Same as Model1Left (3L + 2P)
                    buildModel1Half_L(x0, halfW);
                }

                function buildModel2Half_R(x0, halfW) {
                    // Same as Model1Right (2L + 2P)
                    buildModel1Half_R(x0, halfW);
                }

                // === Place halves randomly left/right ===
                var halves;
                if (model === 1) {
                    halves = [buildModel1Half_L, buildModel1Half_R];
                } else {
                    halves = [buildModel2Half_L, buildModel2Half_R];
                }

                // Shuffle halves (swap left/right randomly)
                if (Math.random() < 0.5) {
                    var tmp = halves[0]; halves[0] = halves[1]; halves[1] = tmp;
                }

                halves[0](halfMarginOuter, usableHalfW);
                halves[1](halfW + halfMarginInner, usableHalfW);

                return;
            }

            // 9 images code end
        }

        // === 10 Images FILL PAGE ===
        if (images.length === 10) {
            // var split = splitByOrientation(images, orientations);
            var split = splitByOrientationCached(images);

            // 10L's
            if (split.landscape.length === 10) {
                var group = ensureLayoutGroup("10L Layout (5L + 5L)");
                var margin = dpi;
                var gap = 20;
                var halfW = W / 2;

                // === Helper: 5L (4 Models) ===
                function create5L(startX, startIndex) {
                    var model = Math.floor(Math.random() * 4) + 1;

                    if (model === 1) {
                        // Model 1: 2 top (1990×1450), 3 bottom (1320×1033)
                        var topY = margin;
                        var bottomY = topY + 1450 + gap;
                        for (var c = 0; c < 2; c++) {
                            var box = makeLayerBox(startX + c * (1990 + gap), topY, 1990, 1450, "L" + (startIndex + c + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + c], box);
                        }
                        for (var c = 0; c < 3; c++) {
                            var box = makeLayerBox(startX + c * (1320 + gap), bottomY, 1320, 1033, "L" + (startIndex + 3 + c));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 2 + c], box);
                        }
                    }

                    else if (model === 2) {
                        // Model 2: 3 top (1320×1033), 2 bottom (1990×1450)
                        var topY = margin;
                        var bottomY = topY + 1033 + gap;
                        for (var c = 0; c < 3; c++) {
                            var box = makeLayerBox(startX + c * (1320 + gap), topY, 1320, 1033, "L" + (startIndex + c + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + c], box);
                        }
                        for (var c = 0; c < 2; c++) {
                            var box = makeLayerBox(startX + c * (1990 + gap), bottomY, 1990, 1450, "L" + (startIndex + 4 + c));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 3 + c], box);
                        }
                    }

                    else if (model === 3) {
                        // Model 3: 3 rows (1629×912) + 2 rows (1990×1240)
                        var col1_W = 1629, col1_H = 912;
                        var col2_W = 1990, col2_H = 1240;
                        var startY_Col1 = (H / 2) - ((3 * col1_H + 2 * gap) / 2);
                        var startY_Col2 = (H / 2) - ((2 * col2_H + gap) / 2);

                        for (var r = 0; r < 3; r++) {
                            var box = makeLayerBox(startX, startY_Col1 + r * (col1_H + gap), col1_W, col1_H, "L" + (startIndex + r + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + r], box);
                        }
                        for (var r = 0; r < 2; r++) {
                            var box = makeLayerBox(startX + col1_W + gap, startY_Col2 + r * (col2_H + gap), col2_W, col2_H, "L" + (startIndex + 4 + r));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 3 + r], box);
                        }
                    }

                    else if (model === 4) {
                        // Model 4: 2 rows (1990×1240) + 3 rows (1629×912)
                        var col1_W = 1990, col1_H = 1240;
                        var col2_W = 1629, col2_H = 912;
                        var startY_Col1 = (H / 2) - ((2 * col1_H + gap) / 2);
                        var startY_Col2 = (H / 2) - ((3 * col2_H + 2 * gap) / 2);

                        for (var r = 0; r < 2; r++) {
                            var box = makeLayerBox(startX, startY_Col1 + r * (col1_H + gap), col1_W, col1_H, "L" + (startIndex + r + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + r], box);
                        }
                        for (var r = 0; r < 3; r++) {
                            var box = makeLayerBox(startX + col1_W + gap, startY_Col2 + r * (col2_H + gap), col2_W, col2_H, "L" + (startIndex + 3 + r));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 2 + r], box);
                        }
                    }
                }

                // Left: 5L (0–4)
                create5L(margin, 0);

                // Right: 5L (5–9)
                create5L(halfW + margin, 5);

                return;
            }

            // ======== 6 LANDSCAPES + 4 PORTRAITS CASE ========
            else if (split.landscape.length === 6 && split.portrait.length === 4) {
                var group = ensureLayoutGroup("6L + 4P Layout");
                var gap = 20;
                var halfW = W / 2;

                var lIndex = 0, pIndex = 0;

                // Randomly decide which half is LP vs PPP
                var sideOrder = Math.random() < 0.5 ? ["LP", "PPP"] : ["PPP", "LP"];

                // Shuffle helper
                function shuffle(arr) {
                    for (var i = arr.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
                    }
                    return arr;
                }

                for (var s = 0; s < 2; s++) {
                    var startX = (s === 0) ? 0 : halfW;
                    var side = sideOrder[s];

                    if (side === "LP") {
                        // --- Landscapes + Portrait half ---
                        var leftMargin = dpi;
                        var rightMargin = dpi;
                        var topMargin = dpi;
                        var bottomMargin = dpi;

                        var availW = halfW - leftMargin - rightMargin;
                        var availH = H - topMargin - bottomMargin;

                        // Two landscape columns + one portrait column
                        var colW_L = (availW - 2 * gap) / 3;
                        var colH_L = (availH - 2 * gap) / 3;

                        var cols = shuffle(["Lcol", "Lcol", "Pcol"]);

                        for (var c = 0; c < 3; c++) {
                            var colX = startX + leftMargin + c * (colW_L + gap);
                            if (cols[c] === "Lcol") {
                                for (var r = 0; r < 3; r++) {
                                    var box = makeLayerBox(
                                        colX,
                                        topMargin + r * (colH_L + gap),
                                        colW_L,
                                        colH_L,
                                        "L" + (lIndex + 1)
                                    );
                                    box.move(group, ElementPlacement.PLACEATEND);
                                    clipImageToBox(split.landscape[lIndex], box);
                                    lIndex++;
                                }
                            } else {
                                var box = makeLayerBox(
                                    colX,
                                    topMargin,
                                    colW_L,
                                    availH,
                                    "P" + (pIndex + 1)
                                );
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.portrait[pIndex], box);
                                pIndex++;
                            }
                        }

                    } else {
                        // --- Portrait half (3 side-by-side) ---
                        var leftMargin = dpi;
                        var rightMargin = dpi;
                        var topMargin = 1.5 * dpi;
                        var bottomMargin = 1.5 * dpi;

                        var availW = halfW - leftMargin - rightMargin;
                        var availH = H - topMargin - bottomMargin;

                        var colW_P = (availW - 2 * gap) / 3;

                        for (var c = 0; c < 3; c++) {
                            var colX = startX + leftMargin + c * (colW_P + gap);
                            var box = makeLayerBox(
                                colX,
                                topMargin,
                                colW_P,
                                availH,
                                "P" + (pIndex + 1)
                            );
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.portrait[pIndex], box);
                            pIndex++;
                        }
                    }
                }

                return;
            }

            // ======== 7 LANDSCAPES + 3 PORTRAITS CASE ========
            else if (split.landscape.length === 7 && split.portrait.length === 3) {
                var group = ensureLayoutGroup("7L + 3P Layout");
                var gap = 20;
                var lIndex = 0, pIndex = 0;

                var Lh = 872;   // Landscape height
                var Ph = 2271;  // Portrait height

                var halfMarginOuter = dpi; // 1"
                var halfMarginInner = dpi; // 1"

                var totalUsableW = W - (2 * halfMarginOuter) - (2 * halfMarginInner);
                var colW = (totalUsableW - (6 - 1) * gap) / 6; // 6 columns with gaps

                function make2LColumn(label) {
                    return {
                        build: function (x) {
                            var totalH = 2 * Lh + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                var box = makeLayerBox(x, startY + r * (Lh + gap), colW, Lh, label + (lIndex + 1));
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.landscape[lIndex], box);
                                lIndex++;
                            }
                        }
                    };
                }

                function make3LColumn(label) {
                    return {
                        build: function (x) {
                            var totalH = 3 * Lh + 2 * gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 3; r++) {
                                var box = makeLayerBox(x, startY + r * (Lh + gap), colW, Lh, label + (lIndex + 1));
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.landscape[lIndex], box);
                                lIndex++;
                            }
                        }
                    };
                }

                function makePColumn(label) {
                    return {
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            var box = makeLayerBox(x, startY, colW, Ph, label + (pIndex + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.portrait[pIndex], box);
                            pIndex++;
                        }
                    };
                }

                // Build all 6 columns
                var columns = [
                    make2LColumn("L"),
                    make3LColumn("L"),
                    make2LColumn("L"),
                    makePColumn("P"),
                    makePColumn("P"),
                    makePColumn("P")
                ];

                // Shuffle all 6
                for (var i = columns.length - 1; i > 0; i--) {
                    var j = Math.floor(Math.random() * (i + 1));
                    var tmp = columns[i]; columns[i] = columns[j]; columns[j] = tmp;
                }

                // Place columns with center margin
                var x = halfMarginOuter;
                for (var c = 0; c < columns.length; c++) {
                    if (c === 3) x += halfMarginInner * 2; // extra margin at canvas center
                    columns[c].build(x);
                    x += colW + gap;
                }

                return;
            }

            // ======== 8 LANDSCAPES + 2 PORTRAIT CASE ========
            else if (split.landscape.length === 8 && split.portrait.length === 2) {
                var group = ensureLayoutGroup("8L + 2P Layout");
                var gap = 20;
                var lIndex = 0, pIndex = 0;

                var halfW = W / 2;
                var halfMarginOuter = dpi;
                var halfMarginInner = dpi;
                var usableHalfW = halfW - (halfMarginOuter + halfMarginInner);

                // === MODEL CHOICE ===
                var model = (Math.random() < 0.5) ? 1 : 2;

                // --- Helpers ---
                function makeBox(x, y, w, h, label, img, isPortrait) {
                    var box = makeLayerBox(x, y, w, h, label);
                    box.move(group, ElementPlacement.PLACEATEND);
                    if (isPortrait) {
                        clipImageToBox(split.portrait[img], box);
                    } else {
                        clipImageToBox(split.landscape[img], box);
                    }
                }

                // --- Build Model 1 Half with 5 Landscapes ---
                function buildModel1Half_L(x0, halfW) {
                    var totalH = 1450 + gap + 1033; // first row height + gap + second row height
                    var startY = (H - totalH) / 2;

                    // Row 1: 2 landscapes
                    var rowW = (1990 * 2) + gap;
                    var startX = x0 + (halfW - rowW) / 2;
                    for (var i = 0; i < 2; i++) {
                        makeBox(startX + i * (1990 + gap), startY, 1990, 1450, "L" + (lIndex + 1), lIndex, false);
                        lIndex++;
                    }

                    // Row 2: 3 landscapes
                    var rowW2 = (1380 * 3) + (2 * gap);
                    var startX2 = x0 + (halfW - rowW2) / 2;
                    for (var j = 0; j < 3; j++) {
                        makeBox(startX2 + j * (1380 + gap), startY + 1450 + gap, 1380, 1033, "L" + (lIndex + 1), lIndex, false);
                        lIndex++;
                    }
                }

                // --- Build Model 1 Half with 3L + 2P ---
                function buildModel1Half_R(x0, halfW) {
                    var colW_L = 1420;
                    var Lh = 872;
                    var colW_P = 1230;
                    var Ph = 2250;

                    var cols = [];

                    // Column A: 3 landscapes stacked
                    cols.push({
                        type: "3L",
                        build: function (x) {
                            var totalH = (3 * Lh) + (2 * gap);
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 3; r++) {
                                makeBox(x, startY + r * (Lh + gap), colW_L, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: colW_L
                    });

                    // Column B: Portrait full height
                    cols.push({
                        type: "P",
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, colW_P, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: colW_P
                    });

                    // Column C: Portrait full height
                    cols.push({
                        type: "P",
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, colW_P, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: colW_P
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                // --- Build Model 2 Half with 6 Landscapes ---
                function buildModel2Half_L(x0, halfW) {
                    var Lw = 1386, Lh = 1020;

                    var totalH = (2 * Lh) + gap;
                    var startY = (H - totalH) / 2;

                    // Two rows of 3
                    for (var r = 0; r < 2; r++) {
                        var rowW = (3 * Lw) + (2 * gap);
                        var startX = x0 + (halfW - rowW) / 2;
                        for (var c = 0; c < 3; c++) {
                            makeBox(startX + c * (Lw + gap), startY + r * (Lh + gap), Lw, Lh, "L" + (lIndex + 1), lIndex, false);
                            lIndex++;
                        }
                    }
                }

                // --- Build Model 2 Half with 2L + 2P ---
                function buildModel2Half_R(x0, halfW) {
                    var colW_L = 1625, Lh = 1050;
                    var colW_P = 1225, Ph = 2235;

                    var cols = [];

                    // Column A: 2 landscapes stacked
                    cols.push({
                        type: "2L",
                        build: function (x) {
                            var totalH = (2 * Lh) + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                makeBox(x, startY + r * (Lh + gap), colW_L, Lh, "L" + (lIndex + 1), lIndex, false);
                                lIndex++;
                            }
                        },
                        width: colW_L
                    });

                    // Column B: Portrait full height
                    cols.push({
                        type: "P",
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, colW_P, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: colW_P
                    });

                    // Column C: Portrait full height
                    cols.push({
                        type: "P",
                        build: function (x) {
                            var startY = (H - Ph) / 2;
                            makeBox(x, startY, colW_P, Ph, "P" + (pIndex + 1), pIndex, true);
                            pIndex++;
                        },
                        width: colW_P
                    });

                    // Shuffle columns
                    for (var i = cols.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = cols[i]; cols[i] = cols[j]; cols[j] = tmp;
                    }

                    // Place columns
                    var totalW = cols[0].width + cols[1].width + cols[2].width + (2 * gap);
                    var startX = x0 + (halfW - totalW) / 2;
                    var cursorX = startX;
                    for (var k = 0; k < cols.length; k++) {
                        cols[k].build(cursorX);
                        cursorX += cols[k].width + gap;
                    }
                }

                // === Place halves randomly left/right ===
                var halves;
                if (model === 1) {
                    halves = [buildModel1Half_L, buildModel1Half_R];
                } else {
                    halves = [buildModel2Half_L, buildModel2Half_R];
                }

                // Shuffle halves (swap left/right randomly)
                if (Math.random() < 0.5) {
                    var tmp = halves[0]; halves[0] = halves[1]; halves[1] = tmp;
                }

                halves[0](halfMarginOuter, usableHalfW);
                halves[1](halfW + halfMarginInner, usableHalfW);

                return;
            }

            // ======== 9 LANDSCAPES + 1 PORTRAIT CASE (Special 2L+P Block) ========
            else if (split.landscape.length === 9 && split.portrait.length === 1) {
                var group = ensureLayoutGroup("9L + 1P Layout");
                var gap = 20;
                var lIndex = 0, pIndex = 0;

                var Lh = 872;   // Standard landscape height
                // var Ph = 2271;  // Portrait height
                var Ph = H - 2 * dpi;  // Portrait height

                var halfW = W / 2;
                var halfMarginOuter = dpi; // 1"
                var halfMarginInner = dpi; // 1"
                var usableHalfW = halfW - (halfMarginOuter + halfMarginInner);

                // --- Standard 2L column (centered vertically, fixed size) ---
                function make2LColumn(label) {
                    return {
                        build: function (x, colW) {
                            var totalH = 2 * Lh + gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 2; r++) {
                                var box = makeLayerBox(x, startY + r * (Lh + gap), colW, Lh, label + (lIndex + 1));
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.landscape[lIndex], box);
                                lIndex++;
                            }
                        }
                    };
                }

                // --- 3L column (centered vertically, fixed size) ---
                function make3LColumn(label) {
                    return {
                        build: function (x, colW) {
                            var totalH = 3 * Lh + 2 * gap;
                            var startY = (H - totalH) / 2;
                            for (var r = 0; r < 3; r++) {
                                var box = makeLayerBox(x, startY + r * (Lh + gap), colW, Lh, label + (lIndex + 1));
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.landscape[lIndex], box);
                                lIndex++;
                            }
                        }
                    };
                }

                // --- Portrait column (centered vertically) ---
                function makePColumn(label) {
                    return {
                        build: function (x, colW) {
                            var startY = (H - Ph) / 2;
                            var box = makeLayerBox(x, startY, colW, Ph, label + (pIndex + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.portrait[pIndex], box);
                            pIndex++;
                        }
                    };
                }

                // --- SPECIAL Full-height 2L column ---
                function makeTall2LColumn(label) {
                    return {
                        build: function (x, colW) {
                            var totalH = H - 2 * dpi; // canvas height minus top+bottom 1" margins
                            var LhDynamic = (totalH - gap) / 2; // split evenly with gap
                            var startY = dpi;
                            for (var r = 0; r < 2; r++) {
                                var box = makeLayerBox(x, startY + r * (LhDynamic + gap), colW, LhDynamic, label + (lIndex + 1));
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.landscape[lIndex], box);
                                lIndex++;
                            }
                        }
                    };
                }

                // --- Groups ---
                var groupL = [make2LColumn("L"), make3LColumn("L"), make2LColumn("L")];
                var groupSpecial = [makeTall2LColumn("L"), makePColumn("P")];

                // shuffle helper
                function shuffle(arr) {
                    for (var i = arr.length - 1; i > 0; i--) {
                        var j = Math.floor(Math.random() * (i + 1));
                        var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
                    }
                }

                shuffle(groupL);
                shuffle(groupSpecial);

                var halves = [groupL, groupSpecial];
                if (Math.random() < 0.5) halves.reverse();

                for (var h = 0; h < halves.length; h++) {
                    var cols = halves[h];
                    var colW = (usableHalfW - (cols.length - 1) * gap) / cols.length;
                    var startX = (h === 0)
                        ? halfMarginOuter
                        : halfW + halfMarginInner;
                    for (var c = 0; c < cols.length; c++) {
                        var x = startX + c * (colW + gap);
                        cols[c].build(x, colW);
                    }
                }

                return;
            }

            // 10 images code ends here..
        }

        // === 11 LANDSCAPE FILL PAGE ===
        if (images.length === 11) {
            // var split = splitByOrientation(images, orientations);
            var split = splitByOrientationCached(images);

            if (split.landscape.length === 11) {
                var group = ensureLayoutGroup("11L Layout (5L + 6L)");
                var margin = dpi;
                var gap = 20;
                var halfW = W / 2;

                // === Helper: 5L (4 Models) ===
                function create5L(startX, startIndex) {
                    var model = Math.floor(Math.random() * 4) + 1;

                    if (model === 1) {
                        // Model 1: 2 top, 3 bottom
                        var topY = margin;
                        var bottomY = topY + 1450 + gap;
                        for (var c = 0; c < 2; c++) {
                            var box = makeLayerBox(startX + c * (1990 + gap), topY, 1990, 1450, "L" + (startIndex + c + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + c], box);
                        }
                        for (var c = 0; c < 3; c++) {
                            var box = makeLayerBox(startX + c * (1320 + gap), bottomY, 1320, 1033, "L" + (startIndex + 3 + c));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 2 + c], box);
                        }
                    }
                    else if (model === 2) {
                        // Model 2: 3 top, 2 bottom
                        var topY = margin;
                        var bottomY = topY + 1033 + gap;
                        for (var c = 0; c < 3; c++) {
                            var box = makeLayerBox(startX + c * (1320 + gap), topY, 1320, 1033, "L" + (startIndex + c + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + c], box);
                        }
                        for (var c = 0; c < 2; c++) {
                            var box = makeLayerBox(startX + c * (1990 + gap), bottomY, 1990, 1450, "L" + (startIndex + 4 + c));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 3 + c], box);
                        }
                    }
                    else if (model === 3) {
                        // Model 3: 3 rows (1629×912) + 2 rows (1990×1240)
                        var col1_W = 1629, col1_H = 912;
                        var col2_W = 1990, col2_H = 1240;
                        var startY_Col1 = (H / 2) - ((3 * col1_H + 2 * gap) / 2);
                        var startY_Col2 = (H / 2) - ((2 * col2_H + gap) / 2);

                        for (var r = 0; r < 3; r++) {
                            var box = makeLayerBox(startX, startY_Col1 + r * (col1_H + gap), col1_W, col1_H, "L" + (startIndex + r + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + r], box);
                        }
                        for (var r = 0; r < 2; r++) {
                            var box = makeLayerBox(startX + col1_W + gap, startY_Col2 + r * (col2_H + gap), col2_W, col2_H, "L" + (startIndex + 4 + r));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 3 + r], box);
                        }
                    }
                    else if (model === 4) {
                        // Model 4: 2 rows (1990×1240) + 3 rows (1629×912)
                        var col1_W = 1990, col1_H = 1240;
                        var col2_W = 1629, col2_H = 912;
                        var startY_Col1 = (H / 2) - ((2 * col1_H + gap) / 2);
                        var startY_Col2 = (H / 2) - ((3 * col2_H + 2 * gap) / 2);

                        for (var r = 0; r < 2; r++) {
                            var box = makeLayerBox(startX, startY_Col1 + r * (col1_H + gap), col1_W, col1_H, "L" + (startIndex + r + 1));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + r], box);
                        }
                        for (var r = 0; r < 3; r++) {
                            var box = makeLayerBox(startX + col1_W + gap, startY_Col2 + r * (col2_H + gap), col2_W, col2_H, "L" + (startIndex + 3 + r));
                            box.move(group, ElementPlacement.PLACEATEND);
                            clipImageToBox(split.landscape[startIndex + 2 + r], box);
                        }
                    }
                }

                // === Helper: 6L (3x2 or 2x3) ===
                function create6L(startX, startIndex) {
                    var model = Math.floor(Math.random() * 2) + 1;
                    var L_W, L_H;

                    if (model === 1) {
                        // 3 columns × 2 rows
                        L_W = 1350;
                        L_H = 965;
                        var totalHeight = 2 * L_H + gap;
                        var startY = (H / 2) - (totalHeight / 2);

                        for (var r = 0; r < 2; r++) {
                            for (var c = 0; c < 3; c++) {
                                var box = makeLayerBox(startX + c * (L_W + gap), startY + r * (L_H + gap), L_W, L_H, "L" + (startIndex + r * 3 + c + 1));
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.landscape[startIndex + r * 3 + c], box);
                            }
                        }
                    }
                    else {
                        // 2 columns × 3 rows
                        L_W = 1260;
                        L_H = 820;
                        var totalHeight = 3 * L_H + 2 * gap;
                        var startY = (H / 2) - (totalHeight / 2);

                        for (var r = 0; r < 3; r++) {
                            for (var c = 0; c < 2; c++) {
                                var box = makeLayerBox(startX + c * (L_W + gap), startY + r * (L_H + gap), L_W, L_H, "L" + (startIndex + r * 2 + c + 1));
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.landscape[startIndex + r * 2 + c], box);
                            }
                        }
                    }
                }

                // Randomize left/right
                var fiveOnLeft = Math.random() < 0.5;

                if (fiveOnLeft) {
                    create5L(margin, 0);         // Left: 5L
                    create6L(halfW + margin, 5); // Right: 6L
                } else {
                    create6L(margin, 0);         // Left: 6L
                    create5L(halfW + margin, 6); // Right: 5L
                }

                return;
            }
        }

        // === 12 LANDSCAPE FILL PAGE ===
        if (images.length === 12) {
            // var split = splitByOrientation(images, orientations);
            var split = splitByOrientationCached(images);

            if (split.landscape.length === 12) {
                var group = ensureLayoutGroup("12L Layout (6L + 6L)");
                var margin = dpi;
                var gap = 20;
                var halfW = W / 2;

                // === Helper: 6L (3 Models) ===
                function create6L(startX, startIndex, model) {
                    if (model === 1) {
                        // Model 1: 3×2 grid
                        var L_W = 1350;
                        var L_H = 965;
                        var totalHeight = 2 * L_H + gap;
                        var startY = (H / 2) - (totalHeight / 2);

                        for (var r = 0; r < 2; r++) {
                            for (var c = 0; c < 3; c++) {
                                var idx = startIndex + r * 3 + c;
                                var box = makeLayerBox(startX + c * (L_W + gap), startY + r * (L_H + gap), L_W, L_H, "L" + (idx + 1));
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.landscape[idx], box);
                            }
                        }
                    }
                    else if (model === 2) {
                        // Model 2: 2×3 grid (right-aligned)
                        var L_W = 1260;
                        var L_H = 820;
                        var totalHeight = 3 * L_H + 2 * gap;
                        var startY = (H / 2) - (totalHeight / 2);
                        var totalWidth = 2 * L_W + gap;
                        var startX_Right = startX + ((halfW - totalWidth) - margin);

                        for (var r = 0; r < 3; r++) {
                            for (var c = 0; c < 2; c++) {
                                var idx = startIndex + r * 2 + c;
                                var box = makeLayerBox(startX_Right + c * (L_W + gap), startY + r * (L_H + gap), L_W, L_H, "L" + (idx + 1));
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.landscape[idx], box);
                            }
                        }
                    }
                    else if (model === 3) {
                        // Model 3: 2×3 grid (left-aligned)
                        var L_W = 1260;
                        var L_H = 820;
                        var totalHeight = 3 * L_H + 2 * gap;
                        var startY = (H / 2) - (totalHeight / 2);

                        for (var r = 0; r < 3; r++) {
                            for (var c = 0; c < 2; c++) {
                                var idx = startIndex + r * 2 + c;
                                var box = makeLayerBox(startX + c * (L_W + gap), startY + r * (L_H + gap), L_W, L_H, "L" + (idx + 1));
                                box.move(group, ElementPlacement.PLACEATEND);
                                clipImageToBox(split.landscape[idx], box);
                            }
                        }
                    }
                }

                // Random models for left & right (ensure different models)
                var leftModel = Math.floor(Math.random() * 3) + 1;
                var rightModel;
                do {
                    rightModel = Math.floor(Math.random() * 3) + 1;
                } while (rightModel === leftModel);

                // LEFT 6L (0–5)
                create6L(margin, 0, leftModel);

                // RIGHT 6L (6–11)
                create6L(halfW + margin, 6, rightModel);

                return;
            }
        }

        // === 18 LANDSCAPE (FILL PAGE) ===
        if (images.length === 18) {
            var allLandscape = true;
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] !== "landscape") {
                    allLandscape = false;
                    break;
                }
            }

            if (allLandscape) {
                var gap = 20;
                var cols = 3, rows = 3;

                var margin = dpi;
                var usableW = (W / 2) - (2 * margin);
                var usableH = H - (2 * margin);

                var L_W = (usableW - (gap * (cols - 1))) / cols;
                var L_H = (usableH - (gap * (rows - 1))) / rows;

                var totalHeight = rows * L_H + (rows - 1) * gap;
                var startY = (H / 2) - (totalHeight / 2);

                // LEFT HALF (first 9)
                var startX_Left = margin;
                var layoutLeft = ensureLayoutGroup("9L Left");
                for (var r = 0; r < rows; r++) {
                    for (var c = 0; c < cols; c++) {
                        var idx = r * cols + c;
                        var x = startX_Left + c * (L_W + gap);
                        var y = startY + r * (L_H + gap);

                        var Lbox = makeLayerBox(x, y, L_W, L_H, "Box L" + (idx + 1));
                        Lbox.move(layoutLeft, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[idx], Lbox);
                    }
                }

                // RIGHT HALF (next 9)
                var startX_Right = (W / 2) + margin;
                var layoutRight = ensureLayoutGroup("9L Right");
                for (var r = 0; r < rows; r++) {
                    for (var c = 0; c < cols; c++) {
                        var idx = 9 + r * cols + c;
                        var x = startX_Right + c * (L_W + gap);
                        var y = startY + r * (L_H + gap);

                        var Lbox = makeLayerBox(x, y, L_W, L_H, "Box R" + (idx - 8));
                        Lbox.move(layoutRight, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[idx], Lbox);
                    }
                }
                return;
            }
        }


        alert("⚠️ No matching Fill Page layout for selected images yet!");
    }



    ////////////////////////////////////////


    // ===== Cache orientations globally =====
    var imageCache = {};

    // Detect orientations once, store in cache
    function detectOrientationsOnce(imgs) {
        var result = [];
        for (var i = 0; i < imgs.length; i++) {
            var f = imgs[i];
            if (imageCache[f] && imageCache[f].orientation) {
                // Already cached
                result.push(imageCache[f].orientation);
            } else {
                // First time → open, check, cache
                var imgDoc = open(f);
                var iw = imgDoc.width.as("px");
                var ih = imgDoc.height.as("px");
                var orient = (ih > iw) ? "portrait" : "landscape";
                imageCache[f] = { orientation: orient };
                result.push(orient);
                imgDoc.close(SaveOptions.DONOTSAVECHANGES);
            }
        }
        return result;
    }

    // Split by orientation (using cache)
    function splitByOrientationCached(imgs) {
        var landscape = [], portrait = [];
        for (var i = 0; i < imgs.length; i++) {
            var f = imgs[i];
            var orient = imageCache[f].orientation;
            if (orient === "landscape") landscape.push(f);
            else portrait.push(f);
        }
        return { landscape: landscape, portrait: portrait };
    }

    // Show status of selected images
    function showImageStatus(images) {
        var orientations = detectOrientationsOnce(images); // cache-aware
        var split = splitByOrientationCached(images);

        var total = images.length;
        var nL = split.landscape.length;
        var nP = split.portrait.length;

        alert(
            "✅ Selected Images: " + total +
            "\nLandscapes: " + nL +
            "\nPortraits: " + nP
        );
    }




    //////////////////////////////////////////////







    // === Place external image as Smart Object ===
    function placeImageAsSmartObject(file, targetDoc) {
        app.activeDocument = targetDoc;
        var desc = new ActionDescriptor();
        desc.putPath(charIDToTypeID('null'), File(file));
        executeAction(stringIDToTypeID("placeEvent"), desc, DialogModes.NO);
        return app.activeDocument.activeLayer; // newly placed Smart Object
    }





    function clipImageToBox(imageFile, boxLayer) {
        var doc = app.activeDocument;

        // Place as Smart Object (fastest)
        function placeImageAsSmartObject(file, targetDoc) {
            app.activeDocument = targetDoc;
            var desc = new ActionDescriptor();
            desc.putPath(charIDToTypeID('null'), File(file));
            executeAction(stringIDToTypeID("placeEvent"), desc, DialogModes.NO);
            return app.activeDocument.activeLayer; // newly placed SO
        }

        var placedLayer = placeImageAsSmartObject(imageFile, doc);

        // Keep the same stacking as your original (image below the box)
        placedLayer.move(boxLayer, ElementPlacement.PLACEBEFORE);

        // Respect your "Convert to Smart Object" checkbox if it exists
        try {
            if (typeof smartObjectToggle !== 'undefined' && !smartObjectToggle.value) {
                placedLayer.rasterize(RasterizeType.ENTIRELAYER);
            }
        } catch (e) { }

        // Fit image to the box
        doc.activeLayer = placedLayer;
        var b = boxLayer.bounds;
        var boxW = b[2].as("px") - b[0].as("px");
        var boxH = b[3].as("px") - b[1].as("px");
        var boxCX = (b[0].as("px") + b[2].as("px")) / 2;
        var boxCY = (b[1].as("px") + b[3].as("px")) / 2;

        var layerW = placedLayer.bounds[2].as("px") - placedLayer.bounds[0].as("px");
        var layerH = placedLayer.bounds[3].as("px") - placedLayer.bounds[1].as("px");
        var scale = Math.max(boxW / layerW, boxH / layerH) * 100;
        placedLayer.resize(scale, scale, AnchorPosition.MIDDLECENTER);

        var dx = boxCX - (placedLayer.bounds[0].as("px") + placedLayer.bounds[2].as("px")) / 2;
        var dy = boxCY - (placedLayer.bounds[1].as("px") + placedLayer.bounds[3].as("px")) / 2;
        placedLayer.translate(dx, dy);

        // Clip to the box (no menu call needed)
        doc.activeLayer = placedLayer;
        placedLayer.grouped = true;

        // Progress (safe)
        try {
            if (progress) {
                progressStep++;
                var nm = (imageFile && imageFile.name) ? imageFile.name : "";
                progress.update(progressStep, nm);
                if (progressStep >= progressTotal) closeProgress();
            }
        } catch (e) { }

        return placedLayer;
    }











    function showProgress(totalSteps) {
        var win = new Window("palette", "Processing Images");
        win.preferredSize.width = 400;

        win.alignChildren = ["fill", "top"];
        win.margins = 15;

        var text = win.add("statictext", undefined, "Starting...", { multiline: true });
        text.alignment = "fill";

        var bar = win.add("progressbar", undefined, 0, totalSteps);
        bar.preferredSize.height = 20;

        win.show();

        return {
            update: function (step, msg) {
                bar.value = step;
                text.text = "Processing: " + msg + " (" + Math.round((step / totalSteps) * 100) + "%)";
                win.update();
            },
            close: function () {
                win.close();
            }
        };
    }





















    // moreTab.add("statictext", undefined, "16 x 24").graphics.font = ScriptUI.newFont("Arial", "BOLD", 12);
    // moreTab.add("statictext", undefined, "17 x 24").graphics.font = ScriptUI.newFont("Arial", "BOLD", 12);

    // 16 x 24 code...
    // var myPanel1624 = homeTab.add("panel", undefined, "16 x 24");
    // myPanel1624.graphics.font = ScriptUI.newFont("Arial", "BOLD", 12);
    myPanel1624.orientation = "column";
    myPanel1624.alignChildren = ["fill", "top"];
    myPanel1624.margins = 10;

    var autoArrangeGroup1624 = myPanel1624.add("group");
    autoArrangeGroup1624.orientation = "row";
    autoArrangeGroup1624.alignChildren = ["fill", "center"];
    autoArrangeGroup1624.spacing = 1;

    var btnAutoLeft1624 = autoArrangeGroup1624.add("button", undefined, "📥 Auto LEFT");
    var btnAutoRight1624 = autoArrangeGroup1624.add("button", undefined, "📥 Auto RIGHT");


    btnAutoLeft1624.onClick = function () {
        autoArrangeAndClip1624("left", selectedImages);
    };
    btnAutoRight1624.onClick = function () {
        autoArrangeAndClip1624("right", selectedImages);
    };

    function autoArrangeAndClip1624(side, images) {
        if (!app.documents.length) {
            alert("⚠️ No document open.");
            return;
        }
        if (!images || images.length === 0) {
            alert("⚠️ Please select or load images first.");
            return;
        }

        var doc = app.activeDocument;
        var dpi = doc.resolution;
        app.preferences.rulerUnits = Units.PIXELS;

        var W = doc.width.as("px");
        var H = doc.height.as("px");
        var halfW = W / 2;

        var layoutGroup = doc.layerSets.add();
        layoutGroup.name = "Auto " + (side === "left" ? "Left" : "Right") + " 16 x 24";

        var halfX = (side === "left") ? 0 : halfW;

        // ✅ Start progress
        beginProgressFor(images, "⏳ Auto Arrange 16x24 (" + side + ")");
        var orientations = getOrientationsFromCache(images);

        // ======== 1 LANDSCAPE ========
        if (images.length === 1) {
            var marginInPx = dpi * 0.7;
            var boxX = halfX + marginInPx;
            var boxY = marginInPx;
            var boxW = halfW - (2 * marginInPx);
            var boxH = H - (2 * marginInPx);

            var boxLayer = makeLayerBox(boxX, boxY, boxW, boxH, "Box 1");
            boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
            clipImageToBox(images[0], boxLayer);
            return;
        }

        // ======== 2 LANDSCAPES & 1 LANDSCAPE + 1 PORTRAIT ========
        if (images.length === 2) {
            var allLandscape = true;
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] !== "landscape") {
                    allLandscape = false;
                    break;
                }
            }
            var countPortrait = 0, countLandscape = 0;
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] === "portrait") countPortrait++;
                if (orientations[i] === "landscape") countLandscape++;
            }

            if (countPortrait === 1 && countLandscape === 1) {
                var LHeight = 1440;
                var PHeight = 2330;
                var topBottomMargin = dpi * 0.5;
                var LMargin = dpi * 1.0;
                var PMargin = dpi * 1.6;

                var landscapeIndex = orientations[0] === "landscape" ? 0 : 1;
                var portraitIndex = orientations[0] === "portrait" ? 0 : 1;

                var landscapeOnTop = Math.random() < 0.5;

                if (landscapeOnTop) {
                    // L top
                    var boxW_L = halfW - 2 * LMargin;
                    var boxX_L = halfX + LMargin;
                    var boxY_L = topBottomMargin;
                    var boxLayerL = makeLayerBox(boxX_L, boxY_L, boxW_L, LHeight, "Landscape");
                    boxLayerL.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[landscapeIndex], boxLayerL);

                    var boxW_P = halfW - 2 * PMargin;
                    var boxX_P = halfX + PMargin;
                    var boxY_P = boxY_L + LHeight + 20;
                    var boxLayerP = makeLayerBox(boxX_P, boxY_P, boxW_P, PHeight, "Portrait");
                    boxLayerP.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[portraitIndex], boxLayerP);
                } else {
                    // P top
                    var boxW_P = halfW - 2 * PMargin;
                    var boxX_P = halfX + PMargin;
                    var boxY_P = topBottomMargin;
                    var boxLayerP = makeLayerBox(boxX_P, boxY_P, boxW_P, PHeight, "Portrait");
                    boxLayerP.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[portraitIndex], boxLayerP);

                    var boxW_L = halfW - 2 * LMargin;
                    var boxX_L = halfX + LMargin;
                    var boxY_L = boxY_P + PHeight + 20;
                    var boxLayerL = makeLayerBox(boxX_L, boxY_L, boxW_L, LHeight, "Landscape");
                    boxLayerL.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[landscapeIndex], boxLayerL);
                }
                return;
            }
            else if (allLandscape) {
                var topBottomMargin = dpi * 1.5;
                var leftRightMargin = dpi * 0.7;
                var gapPx = 20;
                var boxH = (H - (2 * topBottomMargin) - gapPx) / 2;

                var model = Math.random() < 0.5 ? 1 : 2; // two models

                if (model === 1) {
                    // Equal widths
                    for (var i = 0; i < 2; i++) {
                        var boxX = halfX + leftRightMargin;
                        var boxY = topBottomMargin + i * (boxH + gapPx);
                        var boxW = halfW - (2 * leftRightMargin);
                        var boxLayer = makeLayerBox(boxX, boxY, boxW, boxH, "Box " + (i + 1));
                        boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[i], boxLayer);
                    }
                } else {
                    // One box narrower by 0.6 inch
                    var widthDiff = dpi * 0.6;
                    var narrowOnTop = Math.random() < 0.5;

                    if (narrowOnTop) {
                        // Top narrow
                        var boxW1 = halfW - (2 * leftRightMargin) - widthDiff;
                        var boxX1 = halfX + (halfW - boxW1) / 2;
                        var boxY1 = topBottomMargin;
                        var boxLayer1 = makeLayerBox(boxX1, boxY1, boxW1, boxH, "Top Narrow");
                        boxLayer1.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[0], boxLayer1);

                        var boxW2 = halfW - (2 * leftRightMargin);
                        var boxX2 = halfX + (halfW - boxW2) / 2;
                        var boxY2 = topBottomMargin + boxH + gapPx;
                        var boxLayer2 = makeLayerBox(boxX2, boxY2, boxW2, boxH, "Bottom Full");
                        boxLayer2.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[1], boxLayer2);
                    } else {
                        // Bottom narrow
                        var boxW1 = halfW - (2 * leftRightMargin);
                        var boxX1 = halfX + (halfW - boxW1) / 2;
                        var boxY1 = topBottomMargin;
                        var boxLayer1 = makeLayerBox(boxX1, boxY1, boxW1, boxH, "Top Full");
                        boxLayer1.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[0], boxLayer1);

                        var boxW2 = halfW - (2 * leftRightMargin) - widthDiff;
                        var boxX2 = halfX + (halfW - boxW2) / 2;
                        var boxY2 = topBottomMargin + boxH + gapPx;
                        var boxLayer2 = makeLayerBox(boxX2, boxY2, boxW2, boxH, "Bottom Narrow");
                        boxLayer2.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[1], boxLayer2);
                    }
                }
                return;
            }
        }

        // // ======== 3 LANDSCAPES & 2 LANDSCAPES + 1 PORTRAIT & 2 PORTRAITS + 1 LANDSCAPE ========
        if (images.length === 3) {
            var halfX = (side === "left") ? 0 : halfW;
            var topBottomMargin = dpi * 0.5;
            var gapPx = 20;
            var H = app.activeDocument.height.as("px");

            // Build orientations array
            var orientations = [];
            for (var i = 0; i < images.length; i++) {
                var imgDoc = open(images[i]);
                var iw = imgDoc.width.as("px");
                var ih = imgDoc.height.as("px");
                orientations.push(ih > iw ? "portrait" : "landscape");
                imgDoc.close(SaveOptions.DONOTSAVECHANGES);
            }

            // ======== 3 LANDSCAPES ========
            var allLandscape = true;
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] !== "landscape") {
                    allLandscape = false;
                    break;
                }
            }

            if (allLandscape) {
                var m1_5 = dpi * 1.5;
                var m1_9 = dpi * 1.9;
                var model = Math.floor(Math.random() * 5) + 1;

                function placeLandscape(imgIndex, row, leftMarginPx) {
                    var totalGapHeight = 2 * gapPx;
                    var boxH = (H - 2 * topBottomMargin - totalGapHeight) / 3;
                    var boxW = halfW - 2 * leftMarginPx;
                    var boxX = halfX + leftMarginPx;
                    var boxY = topBottomMargin + row * (boxH + gapPx);
                    var boxLayer = makeLayerBox(boxX, boxY, boxW, boxH, "Landscape " + (row + 1));
                    boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[imgIndex], boxLayer);
                }

                if (model === 1) {
                    for (var i = 0; i < 3; i++) placeLandscape(i, i, m1_5);
                } else if (model === 2) {
                    placeLandscape(0, 0, m1_5);
                    placeLandscape(1, 1, m1_9);
                    placeLandscape(2, 2, m1_5);
                } else if (model === 3) {
                    placeLandscape(0, 0, m1_9);
                    placeLandscape(1, 1, m1_5);
                    placeLandscape(2, 2, m1_9);
                } else if (model === 4) {
                    placeLandscape(0, 0, m1_9);
                    placeLandscape(1, 1, m1_9);
                    placeLandscape(2, 2, m1_5);
                } else if (model === 5) {
                    placeLandscape(0, 0, m1_5);
                    placeLandscape(1, 1, m1_9);
                    placeLandscape(2, 2, m1_9);
                }

                return;
            }

            // ======== 1 PORTRAIT + 2 LANDSCAPES ========
            var countPortrait = 0;
            var countLandscape = 0;
            for (var i = 0; i < orientations.length; i++) {
                if (orientations[i] === "portrait") countPortrait++;
                if (orientations[i] === "landscape") countLandscape++;
            }

            if (countPortrait === 1 && countLandscape === 2) {
                var portraitHeight = 2740;
                var landscapeHeight = 980;
                var portraitMargin = dpi * 1.0;
                var landscapeMargin = dpi * 0.8;

                var portraitIndex = -1;
                var landscapeIndexes = [];
                for (var i = 0; i < orientations.length; i++) {
                    if (orientations[i] === "portrait") portraitIndex = i;
                    else landscapeIndexes.push(i);
                }

                var portraitOnTop = Math.random() < 0.5;

                function placePortrait(imgIndex, topY) {
                    var boxW = halfW - 2 * portraitMargin;
                    var boxX = halfX + portraitMargin;
                    var boxLayer = makeLayerBox(boxX, topY, boxW, portraitHeight, "Portrait");
                    boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[imgIndex], boxLayer);
                }

                function placeLandscapes(imgIndex1, imgIndex2, topY) {
                    var boxW = (halfW - 2 * landscapeMargin - gapPx) / 2;
                    var boxX1 = halfX + landscapeMargin;
                    var boxX2 = boxX1 + boxW + gapPx;

                    var boxLayer1 = makeLayerBox(boxX1, topY, boxW, landscapeHeight, "Landscape 1");
                    var boxLayer2 = makeLayerBox(boxX2, topY, boxW, landscapeHeight, "Landscape 2");
                    boxLayer1.move(layoutGroup, ElementPlacement.PLACEATEND);
                    boxLayer2.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[imgIndex1], boxLayer1);
                    clipImageToBox(images[imgIndex2], boxLayer2);
                }

                if (portraitOnTop) {
                    var portraitTopY = topBottomMargin;
                    var landscapesTopY = portraitTopY + portraitHeight + gapPx;
                    placePortrait(portraitIndex, portraitTopY);
                    placeLandscapes(landscapeIndexes[0], landscapeIndexes[1], landscapesTopY);
                } else {
                    var landscapesTopY = topBottomMargin;
                    var portraitTopY = landscapesTopY + landscapeHeight + gapPx;
                    placeLandscapes(landscapeIndexes[0], landscapeIndexes[1], landscapesTopY);
                    placePortrait(portraitIndex, portraitTopY);
                }

                return;
            }

            // ======== 2 PORTRAITS + 1 LANDSCAPE ========
            if (countPortrait === 2 && countLandscape === 1) {
                var portraitHeight = 1866;
                var landscapeWidth = 2600;
                var landscapeHeight = 1607;
                var portraitMargin = dpi * 1.0;
                var landscapeMargin = dpi * 1.0;
                var gapPx = 20;
                var topBottomMargin = dpi * 1.0; // 1 inch top/bottom canvas margin

                var portraitIndexes = [];
                var landscapeIndex = -1;

                for (var i = 0; i < orientations.length; i++) {
                    if (orientations[i] === "portrait") portraitIndexes.push(i);
                    else landscapeIndex = i;
                }

                var model = Math.random() < 0.5 ? 1 : 2; // Randomly choose model 1 or 2

                function placePortraits(imgIndexes, topY) {
                    var boxW = (halfW - (2 * portraitMargin) - gapPx) / 2;
                    var boxX1 = halfX + portraitMargin;
                    var boxX2 = boxX1 + boxW + gapPx;

                    var boxLayer1 = makeLayerBox(boxX1, topY, boxW, portraitHeight, "Portrait 1");
                    var boxLayer2 = makeLayerBox(boxX2, topY, boxW, portraitHeight, "Portrait 2");
                    boxLayer1.move(layoutGroup, ElementPlacement.PLACEATEND);
                    boxLayer2.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[imgIndexes[0]], boxLayer1);
                    clipImageToBox(images[imgIndexes[1]], boxLayer2);
                }

                function placeLandscape(imgIndex, topY) {
                    var boxW = landscapeWidth;
                    var boxX = halfX + (halfW - boxW) / 2; // center horizontally
                    var boxLayer = makeLayerBox(boxX, topY, boxW, landscapeHeight, "Landscape");
                    boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[imgIndex], boxLayer);
                }

                if (model === 1) {
                    // Model 1: Top = Portraits, Bottom = Landscape
                    var portraitsTopY = topBottomMargin;
                    var landscapeTopY = H - topBottomMargin - landscapeHeight;
                    placePortraits(portraitIndexes, portraitsTopY);
                    placeLandscape(landscapeIndex, landscapeTopY);
                } else {
                    // Model 2: Top = Landscape, Bottom = Portraits
                    var landscapeTopY = topBottomMargin;
                    var portraitsTopY = H - topBottomMargin - portraitHeight;
                    placeLandscape(landscapeIndex, landscapeTopY);
                    placePortraits(portraitIndexes, portraitsTopY);
                }

                return;
            }





        }

        // ======== 4 IMAGES LAYOUTS ========
        if (images.length === 4) {

            // Build orientations array
            var orientations = [];
            for (var i = 0; i < images.length; i++) {
                var imgDoc = open(images[i]);
                var iw = imgDoc.width.as("px");
                var ih = imgDoc.height.as("px");
                orientations.push(ih > iw ? "portrait" : "landscape");
                imgDoc.close(SaveOptions.DONOTSAVECHANGES);
            }

            // Separate indexes
            var portraitIndexes = [];
            var landscapeIndexes = [];
            for (var i = 0; i < images.length; i++) {
                if (orientations[i] === "portrait") portraitIndexes.push(i);
                else landscapeIndexes.push(i);
            }

            // ===== 4 Portraits Layout =====
            if (portraitIndexes.length === 4) {

                var canvasMargin = dpi * 1.0; // 1 inch margin
                var gapPx = 20; // gap between boxes

                var boxW = (halfW - 2 * canvasMargin - gapPx) / 2;
                var boxH = (H - 2 * canvasMargin - gapPx) / 2;

                for (var row = 0; row < 2; row++) {
                    for (var col = 0; col < 2; col++) {
                        var imgIndex = row * 2 + col;
                        var boxX = halfX + canvasMargin + col * (boxW + gapPx);
                        var boxY = canvasMargin + row * (boxH + gapPx);

                        var boxLayer = makeLayerBox(boxX, boxY, boxW, boxH, "Portrait " + (imgIndex + 1));
                        boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[imgIndex], boxLayer);
                    }
                }
                return;
            }

            // ===== 4 Landscapes Layout =====
            if (landscapeIndexes.length === 4) {
                var topBottomMargin = dpi * 0.5; // 0.5 inch
                var gapPx = 20;

                // Randomly choose model 1 or model 2
                var landscapeModel = Math.floor(Math.random() * 2) + 1;

                if (landscapeModel === 1) {
                    // Model 1: 1 below 1 (already done above)
                    var boxW = 1820;
                    var availableHeight = H - 2 * topBottomMargin - 3 * gapPx;
                    var boxH = availableHeight / 4;

                    for (var i = 0; i < 4; i++) {
                        var boxX = halfX + (halfW - boxW) / 2;
                        var boxY = topBottomMargin + i * (boxH + gapPx);

                        var boxLayer = makeLayerBox(boxX, boxY, boxW, boxH, "Landscape " + (i + 1));
                        boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[landscapeIndexes[i]], boxLayer);
                    }
                    return;
                }

                else if (landscapeModel === 2) {
                    var canvasMargin = dpi * 1.0; // 1-inch margin all around
                    var fullW = 2150;
                    var fullH = 1240;

                    // Row 1: top full-width
                    var boxX1 = halfX + (halfW - fullW) / 2;
                    var boxY1 = canvasMargin;
                    var boxLayer1 = makeLayerBox(boxX1, boxY1, fullW, fullH, "Landscape 1");
                    boxLayer1.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[landscapeIndexes[0]], boxLayer1);

                    // Row 2: 2 columns
                    var box2W = 1245; // width for each column
                    var box2H = 962;  // height for each column
                    var gapPx = 20;
                    var boxY2 = boxY1 + fullH + gapPx;
                    var boxX2Left = halfX + canvasMargin; // left margin = 1 inch
                    var boxX2Right = boxX2Left + box2W + gapPx; // right box position

                    var boxLayer2L = makeLayerBox(boxX2Left, boxY2, box2W, box2H, "Landscape 2");
                    var boxLayer2R = makeLayerBox(boxX2Right, boxY2, box2W, box2H, "Landscape 3");
                    boxLayer2L.move(layoutGroup, ElementPlacement.PLACEATEND);
                    boxLayer2R.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[landscapeIndexes[1]], boxLayer2L);
                    clipImageToBox(images[landscapeIndexes[2]], boxLayer2R);

                    // Row 3: bottom full-width
                    var boxY3 = boxY2 + box2H + gapPx;
                    var boxX3 = halfX + (halfW - fullW) / 2;
                    var boxLayer3 = makeLayerBox(boxX3, boxY3, fullW, fullH, "Landscape 4");
                    boxLayer3.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[landscapeIndexes[3]], boxLayer3);

                    return;
                }

            }

            // ======== 3 Portraits + 1 Landscape ========
            if (portraitIndexes.length === 3 && landscapeIndexes.length === 1) {
                var portraitW = 848;
                var portraitH = 1536;
                var landscapeW = 2600;
                var landscapeH = 1607;
                var gapPx = 20;
                var topBottomMargin = dpi * 1.65; // 1-inch margin

                // Random model: 1 = Landscape on top, 2 = Landscape on bottom
                var model = Math.random() < 0.5 ? 1 : 2;

                function placePortraitsRow(imgIndexes, topY) {
                    var totalWidth = portraitW * 3 + gapPx * 2;
                    var startX = halfX + (halfW - totalWidth) / 2;
                    for (var i = 0; i < 3; i++) {
                        var boxX = startX + i * (portraitW + gapPx);
                        var boxLayer = makeLayerBox(boxX, topY, portraitW, portraitH, "Portrait " + (i + 1));
                        boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                        clipImageToBox(images[imgIndexes[i]], boxLayer);
                    }
                }

                function placeLandscape(imgIndex, topY) {
                    var boxX = halfX + (halfW - landscapeW) / 2;
                    var boxLayer = makeLayerBox(boxX, topY, landscapeW, landscapeH, "Landscape");
                    boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[imgIndex], boxLayer);
                }

                if (model === 1) {
                    // Landscape on top
                    var landscapeTopY = topBottomMargin;
                    var portraitsTopY = landscapeTopY + landscapeH + gapPx;
                    placeLandscape(landscapeIndexes[0], landscapeTopY);
                    placePortraitsRow(portraitIndexes, portraitsTopY);
                } else {
                    // Landscape on bottom
                    var portraitsTopY = topBottomMargin;
                    var landscapeTopY = portraitsTopY + portraitH + gapPx;
                    placePortraitsRow(portraitIndexes, portraitsTopY);
                    placeLandscape(landscapeIndexes[0], landscapeTopY);
                }

                return;
            }




            // ===== Existing 2 Portrait + 2 Landscape Layout =====
            var topBottomMargin = dpi * 0.5;
            var gapPx = 20;

            // Portrait sizes
            var portraitW = 1052;
            var portraitH = 1582;

            // Landscape sizes
            var landscapeW1 = 2030;
            var landscapeH1 = 1075;
            var landscapeW2 = 2030;
            var landscapeH2 = 1075;

            // Random model selection for 2P + 2L
            var model = Math.floor(Math.random() * 3) + 1;

            function placePortrait(imgIndex, topY, leftX) {
                var boxLayer = makeLayerBox(leftX, topY, portraitW, portraitH, "Portrait");
                boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                clipImageToBox(images[imgIndex], boxLayer);
            }

            function placeLandscape(imgIndex, topY, boxW, boxH) {
                var boxX = halfX + (halfW - boxW) / 2;
                var boxLayer = makeLayerBox(boxX, topY, boxW, boxH, "Landscape");
                boxLayer.move(layoutGroup, ElementPlacement.PLACEATEND);
                clipImageToBox(images[imgIndex], boxLayer);
            }

            var startX = halfX + (halfW - (2 * portraitW + gapPx)) / 2;

            if (model === 1) {
                placePortrait(portraitIndexes[0], topBottomMargin, startX);
                placePortrait(portraitIndexes[1], topBottomMargin, startX + portraitW + gapPx);
                placeLandscape(landscapeIndexes[0], topBottomMargin + portraitH + gapPx, landscapeW1, landscapeH1);
                placeLandscape(landscapeIndexes[1], topBottomMargin + portraitH + gapPx + landscapeH1 + gapPx, landscapeW2, landscapeH2);
            }
            else if (model === 2) {
                placeLandscape(landscapeIndexes[0], topBottomMargin, landscapeW1, landscapeH1);
                placePortrait(portraitIndexes[0], topBottomMargin + landscapeH1 + gapPx, startX);
                placePortrait(portraitIndexes[1], topBottomMargin + landscapeH1 + gapPx, startX + portraitW + gapPx);
                placeLandscape(landscapeIndexes[1], topBottomMargin + landscapeH1 + gapPx + portraitH + gapPx, landscapeW2, landscapeH2);
            }
            else if (model === 3) {
                placeLandscape(landscapeIndexes[0], topBottomMargin, landscapeW1, landscapeH1);
                placeLandscape(landscapeIndexes[1], topBottomMargin + landscapeH1 + gapPx, landscapeW2, landscapeH2);
                placePortrait(portraitIndexes[0], topBottomMargin + landscapeH1 + gapPx + landscapeH2 + gapPx, startX);
                placePortrait(portraitIndexes[1], topBottomMargin + landscapeH1 + gapPx + landscapeH2 + gapPx, startX + portraitW + gapPx);
            }

            return;
        }

        // ======== 5 IMAGES LAYOUT (4 Landscapes + 1 Portrait) ========
        if (images.length === 5) {

            // Detect orientations
            var orientations = [];
            for (var i = 0; i < images.length; i++) {
                var imgDoc = open(images[i]);
                var iw = imgDoc.width.as("px");
                var ih = imgDoc.height.as("px");
                orientations.push(ih > iw ? "portrait" : "landscape");
                imgDoc.close(SaveOptions.DONOTSAVECHANGES);
            }

            // Separate indexes
            var portraitIndexes = [];
            var landscapeIndexes = [];
            for (var i = 0; i < images.length; i++) {
                if (orientations[i] === "portrait") portraitIndexes.push(i);
                else landscapeIndexes.push(i);
            }

            // Only proceed if exactly 4 landscapes and 1 portrait
            if (landscapeIndexes.length === 4 && portraitIndexes.length === 1) {

                var topBottomMargin = dpi * 1.0; // 1 inch top/bottom
                var sideMargin = dpi * 0.5;      // 0.5 inch left/right
                var gapPx = 20;                  // gap between landscapes

                var halfX = (side === "left") ? 0 : halfW;

                // Randomly choose portrait column side (true = left, false = right)
                var portraitOnLeft = Math.random() < 0.5;

                // Column widths
                var colW = (halfW - 2 * sideMargin) / 2;
                var colH = H - 2 * topBottomMargin;
                var colY = topBottomMargin;

                // Determine positions
                var colPortraitX = portraitOnLeft ? (halfX + sideMargin) : (halfX + sideMargin + colW);
                var colLandscapeX = portraitOnLeft ? (halfX + sideMargin + colW) : (halfX + sideMargin);


                // --- Feathered portrait box ---
                var portraitIndex = portraitIndexes[0];
                var featherPx = 150;

                var featherLayer = layoutGroup.artLayers.add();
                featherLayer.name = "Portrait Feather Box";

                // Selection
                doc.selection.select([
                    [colPortraitX, colY],
                    [colPortraitX + colW, colY],
                    [colPortraitX + colW, colY + colH],
                    [colPortraitX, colY + colH]
                ]);
                doc.selection.feather(featherPx);

                // Fill with color (optional)
                var fillColor = new SolidColor();
                fillColor.rgb.red = 55;
                fillColor.rgb.green = 55;
                fillColor.rgb.blue = 55;
                doc.selection.fill(fillColor);
                doc.selection.deselect();

                // Clip portrait image
                clipImageToBox(images[portraitIndex], featherLayer);

                // --- Landscapes group ---
                var landscapesGroup = layoutGroup.layerSets.add();
                landscapesGroup.name = "Landscapes Group";
                applyStroke(landscapeGroup);

                var landscapeW = 1280; // custom width
                var landscapeH = 780;  // custom height
                var startY = colY + (colH - (4 * landscapeH + 3 * gapPx)) / 2; // vertically center

                for (var i = 0; i < 4; i++) {
                    var boxY = startY + i * (landscapeH + gapPx);
                    var boxLayer = makeLayerBox(colLandscapeX, boxY, landscapeW, landscapeH, "Landscape " + (i + 1));
                    boxLayer.move(landscapesGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[landscapeIndexes[i]], boxLayer);
                }

                return;
            }

            alert("⚠️ No matching layout found for 5 images (expected 4L + 1P).");
        }






        ///////////////////////////////////////////////////////////////////

        // ======== 6-10 IMAGES LAYOUTS (any N Portraits & N Landscapes) ========
        if (images.length >= 6 && images.length <= 10) {

            // Detect orientations
            var orientations = [];
            for (var i = 0; i < images.length; i++) {
                var imgDoc = open(images[i]);
                var iw = imgDoc.width.as("px");
                var ih = imgDoc.height.as("px");
                orientations.push(ih > iw ? "portrait" : "landscape");
                imgDoc.close(SaveOptions.DONOTSAVECHANGES);
            }

            // Separate indexes
            var portraitIndexes = [];
            var landscapeIndexes = [];
            for (var i = 0; i < images.length; i++) {
                if (orientations[i] === "portrait") portraitIndexes.push(i);
                else landscapeIndexes.push(i);
            }

            var topBottomMargin = dpi * 0.6; // 0.6 inch
            var sideMargin = dpi * 0.6;      // 0.6 inch left/right
            var gapPx = 20;
            var halfX = (side === "left") ? 0 : halfW;
            var colW = halfW - 2 * sideMargin;
            var colH = H - 2 * topBottomMargin;
            var colY = topBottomMargin;

            // Randomly decide portrait side
            var portraitOnLeft = Math.random() < 0.5;

            // ===== Portrait Column =====
            if (portraitIndexes.length > 0) {
                var pColX = halfX + (portraitOnLeft ? sideMargin : sideMargin + colW / 2);
                var pColW = colW / 2;
                var pColH = colH;
                var pStartY = colY;

                var portraitGroup = layoutGroup.layerSets.add();
                portraitGroup.name = "Portraits Group";

                // Adjust height per portrait
                var portraitH = (pColH - gapPx * (portraitIndexes.length - 1)) / portraitIndexes.length;

                for (var i = 0; i < portraitIndexes.length; i++) {
                    var boxY = pStartY + i * (portraitH + gapPx);

                    // Create feathered box for each portrait
                    var featherPx = 50; // adjust as needed
                    var boxLayer = makeFeatherBox(pColX, boxY, pColW, portraitH, featherPx, "Portrait " + (i + 1));
                    boxLayer.move(portraitGroup, ElementPlacement.PLACEATEND);

                    // Clip image to this box
                    clipImageToBox(images[portraitIndexes[i]], boxLayer);
                }
            }

            // ===== Landscape Column =====
            if (landscapeIndexes.length > 0) {
                var lColX = halfX + (portraitOnLeft ? sideMargin + colW / 2 : sideMargin);
                var lColW = colW / 2;
                var lColH = colH;
                var lStartY = colY;

                var landscapeGroup = layoutGroup.layerSets.add();
                landscapeGroup.name = "Landscapes Group";

                var landscapeH = (lColH - gapPx * (landscapeIndexes.length - 1)) / landscapeIndexes.length;

                for (var i = 0; i < landscapeIndexes.length; i++) {
                    var boxY = lStartY + i * (landscapeH + gapPx);
                    var boxLayer = makeLayerBox(lColX, boxY, lColW, landscapeH, "Landscape " + (i + 1));
                    boxLayer.move(landscapeGroup, ElementPlacement.PLACEATEND);
                    clipImageToBox(images[landscapeIndexes[i]], boxLayer);
                }
            }

            return;
        }
        // ===== Helper: Feathered Box =====
        function makeFeatherBox(x, y, w, h, featherPx, name) {
            var doc = app.activeDocument;
            var startX = x, startY = y, endX = x + w, endY = y + h;

            var boxLayer = doc.artLayers.add();
            boxLayer.name = name;

            doc.selection.select([
                [startX, startY],
                [endX, startY],
                [endX, endY],
                [startX, endY]
            ]);

            doc.selection.feather(featherPx);

            var fillColor = new SolidColor();
            fillColor.rgb.red = 55;
            fillColor.rgb.green = 55;
            fillColor.rgb.blue = 55;
            doc.selection.fill(fillColor);
            doc.selection.deselect();

            return boxLayer;
        }

        ///////////////////////////////////////////////////////////////////










        // ✅ Close progress
        closeProgress();

        // Function ends here


    }







    // ==== LAYER CREATOR ====
    // function makeLayerBox(x, y, w, h, name) {
    //     var doc = app.activeDocument;

    //     doc.selection.select([
    //         [x, y],
    //         [x + w, y],
    //         [x + w, y + h],
    //         [x, y + h]
    //     ]);

    //     var layer = doc.artLayers.add();
    //     layer.name = name;

    //     doc.selection.fill(getRGB(220, 0, 220));
    //     doc.selection.stroke(getRGB(30, 30, 30), 2, StrokeLocation.INSIDE);
    //     doc.selection.deselect();

    //     return layer;
    // }
    // ==== COLOR CREATOR ====
    // function getRGB(r, g, b) {
    //     var c = new SolidColor();
    //     c.rgb.red = r;
    //     c.rgb.green = g;
    //     c.rgb.blue = b;
    //     return c;
    // }


    // ==== LAYER CREATOR - Rectangles version ====
    function makeLayerBox(x, y, w, h, name) {
        var desc = new ActionDescriptor();
        var ref = new ActionReference();
        ref.putClass(s2t("contentLayer"));
        desc.putReference(s2t("null"), ref);

        var using = new ActionDescriptor();

        // --- Fill: Solid Black ---
        var solid = new ActionDescriptor();
        var fillColor = new ActionDescriptor();
        fillColor.putDouble(s2t("red"), 0);
        fillColor.putDouble(s2t("green"), 0);
        fillColor.putDouble(s2t("blue"), 0);
        solid.putObject(s2t("color"), s2t("RGBColor"), fillColor);
        using.putObject(s2t("type"), s2t("solidColorLayer"), solid);

        // --- Shape: Rectangle geometry ---
        var rect = new ActionDescriptor();
        rect.putUnitDouble(s2t("top"), s2t("pixelsUnit"), y);
        rect.putUnitDouble(s2t("left"), s2t("pixelsUnit"), x);
        rect.putUnitDouble(s2t("bottom"), s2t("pixelsUnit"), y + h);
        rect.putUnitDouble(s2t("right"), s2t("pixelsUnit"), x + w);

        // Rounded corners (uniform 100 px) if enabled
        if (cornerCheck.value) {
            rect.putUnitDouble(s2t("radius"), s2t("pixelsUnit"), 100);
        }

        using.putObject(s2t("shape"), s2t("rectangle"), rect);

        // --- Stroke (optional) ---
        if (strokeCheck.value) {
            var strokeStyle = new ActionDescriptor();

            // exact 10 px
            strokeStyle.putUnitDouble(s2t("strokeStyleLineWidth"), s2t("pixelsUnit"), 10.0);

            // inside alignment
            strokeStyle.putEnumerated(
                s2t("strokeStyleLineAlignment"),
                s2t("strokeStyleLineAlignment"),
                s2t("strokeStyleAlignInside")
            );

            // solid stroke
            strokeStyle.putEnumerated(
                s2t("strokeStyle"),
                s2t("strokeStyle"),
                s2t("strokeStyleSolid")
            );

            // stroke color = white
            var strokeRGB = new ActionDescriptor();
            strokeRGB.putDouble(s2t("red"), 255);
            strokeRGB.putDouble(s2t("green"), 255);
            strokeRGB.putDouble(s2t("blue"), 255);

            var strokeContent = new ActionDescriptor();
            strokeContent.putObject(s2t("color"), s2t("RGBColor"), strokeRGB);

            strokeStyle.putObject(s2t("strokeStyleContent"), s2t("solidColorLayer"), strokeContent);

            using.putObject(s2t("strokeStyle"), s2t("strokeStyle"), strokeStyle);
        }

        desc.putObject(s2t("using"), s2t("contentLayer"), using);
        executeAction(s2t("make"), desc, DialogModes.NO);

        var lyr = app.activeDocument.activeLayer;
        if (name) lyr.name = name;
        return lyr;
    }









    // === Apply text color to all buttons in the palette ===
    function setButtonTextColor(container, color) {
        for (var i = 0; i < container.children.length; i++) {
            var child = container.children[i];

            if (child.type === "button") {
                child.graphics.foregroundColor = child.graphics.newPen(
                    child.graphics.PenType.SOLID_COLOR,
                    color, // [R,G,B] in 0–1
                    1
                );
            }
            else if (child.type === "group" || child.type === "panel") {
                // Recursively check nested groups/panels
                setButtonTextColor(child, color);
            }
        }
    }

    // Example: Apply yellow text to all buttons
    // setButtonTextColor(win, [0.5, 0.7, 0.8]); // Yellow














    /////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////





    // =====================================================
    // CANVAS GENERATOR TAB
    // =====================================================

    var tab_15x26 = tabPanel.add("tab", undefined, "15x26");
    tab_15x26.orientation = "column";
    tab_15x26.alignChildren = ["left", "top"];


    // ---------------- DPI ----------------

    var dpiGroup = tab_15x26.add("group");
    dpiGroup.add("statictext", undefined, "DPI:");

    var dpiDropdown = dpiGroup.add("dropdownlist", undefined, ["200", "250", "300"]);
    dpiDropdown.selection = 0;


    // ---------------- Background ----------------

    var bgPanel = tab_15x26.add("panel", undefined, "Background");
    bgPanel.orientation = "column";

    var randomBG = bgPanel.add("radiobutton", undefined, "Random Color");
    var whiteBG = bgPanel.add("radiobutton", undefined, "White");

    randomBG.value = true;


    // ---------------- Model ----------------

    var modelPanel = tab_15x26.add("panel", undefined, "Design Model");
    modelPanel.orientation = "column";

    var model1 = modelPanel.add("radiobutton", undefined, "Model 1 (Split Color)");
    var model2 = modelPanel.add("radiobutton", undefined, "Model 2 (Rectangle Layout)");
    var model3 = modelPanel.add("radiobutton", undefined, "Model 3 (Dual Feather Split)");

    model1.value = true;


    // ---------------- Button ----------------

    var createBtn = tab_15x26.add("button", undefined, "Create Canvas");


    // =====================================================
    // CREATE CANVAS
    // =====================================================

    function createAlbumCanvas(dpi, modelType, randomColor) {

        var width = 26 * dpi;
        var height = 15 * dpi;

        var doc = app.documents.add(
            width,
            height,
            dpi,
            "Rapid Album Canvas",
            NewDocumentMode.RGB,
            DocumentFill.WHITE
        );


        // ---------------- BACKGROUND ----------------

        if (randomColor) {
            var c = new SolidColor();
            c.rgb.red = Math.random() * 255;
            c.rgb.green = Math.random() * 255;
            c.rgb.blue = Math.random() * 255;

            app.foregroundColor = c;

            doc.selection.selectAll();
            doc.selection.fill(app.foregroundColor);
            doc.selection.deselect();
        }


        var leftSide = Math.random() > 0.5;


        // =====================================================
        // MODEL 1
        // =====================================================
        // =====================================================
        // MODEL 1 (FIXED)
        // =====================================================

        if (modelType == 1) {

            var region1, region2;

            if (leftSide) {
                region1 = [[0, 0], [width * 0.6, 0], [width * 0.6, height], [0, height]];
                region2 = [[width * 0.6, 0], [width, 0], [width, height], [width * 0.6, height]];
            }
            else {
                region1 = [[width * 0.4, 0], [width, 0], [width, height], [width * 0.4, height]];
                region2 = [[0, 0], [width * 0.4, 0], [width * 0.4, height], [0, height]];
            }


            // -------- BLACK LAYER --------

            var blackLayer = doc.artLayers.add();
            blackLayer.name = "Rapid15x26Box";

            doc.selection.select(region1);

            var black = new SolidColor();
            black.rgb.red = 0;
            black.rgb.green = 0;
            black.rgb.blue = 0;

            app.foregroundColor = black;

            doc.selection.fill(app.foregroundColor);

            doc.selection.deselect();



            // -------- COLOR LAYER --------

            var colorLayer = doc.artLayers.add();
            colorLayer.name = "Rapid15x26Box";

            doc.selection.select(region2);

            var color2 = new SolidColor();
            color2.rgb.red = Math.random() * 255;
            color2.rgb.green = Math.random() * 255;
            color2.rgb.blue = Math.random() * 255;

            app.foregroundColor = color2;

            doc.selection.fill(app.foregroundColor);

            doc.selection.deselect();

        }



        // =====================================================
        // MODEL 2
        // =====================================================

        if (modelType == 2) {


            var region;

            if (leftSide)
                region = [[0, 0], [width * 0.5, 0], [width * 0.5, height], [0, height]];
            else
                region = [[width * 0.4, 0], [width, 0], [width, height], [width * 0.4, height]];


            // -------- BLACK LAYER --------

            var blackLayer = doc.artLayers.add();
            blackLayer.name = "Rapid15x26Box";

            doc.selection.select(region);
            doc.selection.feather(500);

            var black = new SolidColor();
            black.rgb.red = 0;
            black.rgb.green = 0;
            black.rgb.blue = 0;

            app.foregroundColor = black;

            doc.selection.fill(app.foregroundColor);

            doc.selection.feather(500);

            doc.selection.deselect();



            // -------- RANDOM BOX TYPE --------

            var type = Math.floor(Math.random() * 5) + 1;

            var boxW, boxH;
            var rotation = 0;

            if (type == 1) {
                boxW = 1400;
                boxH = 2000;
                cornerCheck.value = false;
            }

            if (type == 2) {
                boxW = 1200;
                boxH = 1200;
                cornerCheck.value = true;
            }

            if (type == 3) {
                boxW = 1400;
                boxH = 2000;
                cornerCheck.value = true;
            }

            if (type == 4) {
                boxW = 1200;
                boxH = 1200;
                cornerCheck.value = true;
                rotation = 45;
            }

            if (type == 5) {
                boxW = 1200;
                boxH = 1200;
                cornerCheck.value = false;
                rotation = 45;
            }


            var y = (height - boxH) / 2;

            var x;

            if (leftSide) {
                var freeWidth = width * 0.4;
                x = width * 0.6 + (freeWidth - boxW) / 2;
            }
            else {
                var freeWidth = width * 0.4;
                x = (freeWidth - boxW) / 2;
            }


            var layer = makeLayerBox(x, y, boxW, boxH, "Rapid15x26Box");


            if (rotation != 0)
                layer.rotate(rotation, AnchorPosition.MIDDLECENTER);

        }



        // =====================================================
        // MODEL 3 (Feather Mandatory)
        // =====================================================

        if (modelType == 3) {

            var region1, region2;

            if (leftSide) {
                region1 = [[0, 0], [width * 0.6, 0], [width * 0.5, height], [0, height]];
                region2 = [[width * 0.6, 0], [width, 0], [width, height], [width * 0.6, height]];
            }
            else {
                region1 = [[width * 0.4, 0], [width, 0], [width, height], [width * 0.4, height]];
                region2 = [[0, 0], [width * 0.4, 0], [width * 0.4, height], [0, height]];
            }


            // BLACK SIDE
            var blackLayer = doc.artLayers.add();
            blackLayer.name = "Rapid15x26Box";

            doc.selection.select(region1);
            doc.selection.feather(500);

            var black = new SolidColor();
            black.rgb.red = 0;
            black.rgb.green = 0;
            black.rgb.blue = 0;

            app.foregroundColor = black;

            doc.selection.fill(app.foregroundColor);
            doc.selection.deselect();


            // COLOR SIDE
            var colorLayer = doc.artLayers.add();
            colorLayer.name = "Rapid15x26Box";

            doc.selection.select(region2);
            doc.selection.feather(1000);

            var color2 = new SolidColor();
            color2.rgb.red = Math.random() * 255;
            color2.rgb.green = Math.random() * 255;
            color2.rgb.blue = Math.random() * 255;

            app.foregroundColor = color2;

            doc.selection.fill(app.foregroundColor);
            doc.selection.deselect();

        }

    }



    // =====================================================
    // BUTTON ACTION
    // =====================================================

    createBtn.onClick = function () {

        var dpi = parseInt(dpiDropdown.selection.text);

        var model;

        if (model1.value) model = 1;
        if (model2.value) model = 2;
        if (model3.value) model = 3;

        var randomColor = randomBG.value;

        createAlbumCanvas(dpi, model, randomColor);

    };


    // =====================================================
    // 15x26 IMAGE STORAGE
    // =====================================================

    var pickedImages_15x26 = [];


    // =====================================================
    // BUTTON ROW
    // =====================================================

    var btnRow_15x26 = tab_15x26.add("group");
    btnRow_15x26.orientation = "row";

    var btnPickImages_15x26 = btnRow_15x26.add("button", undefined, "Pick Images");
    var btnAutoSheet_15x26 = btnRow_15x26.add("button", undefined, "Auto 15x26");
    var btnMoveImages_15x26 = btnRow_15x26.add("button", undefined, "Move Images");


    // =====================================================
    // PICK IMAGES
    // =====================================================

    btnPickImages_15x26.onClick = function () {
        var files_15x26 = File.openDialog(
            "Pick exactly 2 images",
            "Images:*.jpg;*.jpeg;*.png;*.tif",
            true
        );

        if (!files_15x26 || files_15x26.length !== 2) {
            alert("Please pick exactly 2 images.");
            return;
        }

        pickedImages_15x26 = files_15x26;

        alert("✅ 2 images loaded.");
    };



    // =====================================================
    // AUTO 15x26
    // =====================================================

    btnAutoSheet_15x26.onClick = function () {
        if (pickedImages_15x26.length !== 2) {
            alert("Pick images first.");
            return;
        }

        // close previous sheet
        if (app.documents.length > 0) {
            try {
                app.activeDocument.close(SaveOptions.DONOTSAVECHANGES);
            } catch (e) { }
        }

        var dpi_15x26 = parseInt(dpiDropdown.selection.text);
        var model_15x26 = model1.value ? 1 : model2.value ? 2 : 3;
        var randomColor_15x26 = randomBG.value;

        createAlbumCanvas(dpi_15x26, model_15x26, randomColor_15x26);

        var doc_15x26 = app.activeDocument;

        // find boxes
        var boxes_15x26 = [];

        for (var i_15x26 = 0; i_15x26 < doc_15x26.layers.length; i_15x26++) {
            if (doc_15x26.layers[i_15x26].name === "Rapid15x26Box") {
                boxes_15x26.push(doc_15x26.layers[i_15x26]);
            }
        }

        if (boxes_15x26.length === 0) {
            alert("No Rapid15x26Box layers found.");
            return;
        }

        for (var j_15x26 = 0; j_15x26 < pickedImages_15x26.length && j_15x26 < boxes_15x26.length; j_15x26++) {
            clipImageToLayer_15x26(pickedImages_15x26[j_15x26], boxes_15x26[j_15x26]);
        }
    };



    // =====================================================
    // PLACE IMAGE AS SMART OBJECT + CLIP
    // =====================================================

    function clipImageToLayer_15x26(imageFile_15x26, boxLayer_15x26) {
        var doc_15x26 = app.activeDocument;

        // place image as smart object
        var desc_15x26 = new ActionDescriptor();
        desc_15x26.putPath(charIDToTypeID("null"), new File(imageFile_15x26));
        executeAction(stringIDToTypeID("placeEvent"), desc_15x26, DialogModes.NO);

        var placed_15x26 = doc_15x26.activeLayer;

        // move below box
        placed_15x26.move(boxLayer_15x26, ElementPlacement.PLACEBEFORE);

        // clip
        placed_15x26.grouped = true;

        // fit to bounds
        var b_15x26 = boxLayer_15x26.bounds;

        var boxW_15x26 = b_15x26[2].as("px") - b_15x26[0].as("px");
        var boxH_15x26 = b_15x26[3].as("px") - b_15x26[1].as("px");

        var boxCX_15x26 = (b_15x26[0].as("px") + b_15x26[2].as("px")) / 2;
        var boxCY_15x26 = (b_15x26[1].as("px") + b_15x26[3].as("px")) / 2;

        var layerW_15x26 = placed_15x26.bounds[2].as("px") - placed_15x26.bounds[0].as("px");
        var layerH_15x26 = placed_15x26.bounds[3].as("px") - placed_15x26.bounds[1].as("px");

        var scale_15x26 = Math.max(boxW_15x26 / layerW_15x26, boxH_15x26 / layerH_15x26) * 100;

        placed_15x26.resize(scale_15x26, scale_15x26, AnchorPosition.MIDDLECENTER);

        var cx_15x26 = (placed_15x26.bounds[0].as("px") + placed_15x26.bounds[2].as("px")) / 2;
        var cy_15x26 = (placed_15x26.bounds[1].as("px") + placed_15x26.bounds[3].as("px")) / 2;

        placed_15x26.translate(boxCX_15x26 - cx_15x26, boxCY_15x26 - cy_15x26);
    }



    // =====================================================
    // MOVE IMAGES TO USED FOLDER
    // =====================================================

    btnMoveImages_15x26.onClick = function () {
        if (pickedImages_15x26.length === 0) {
            alert("No picked images.");
            return;
        }

        var folder_15x26 = pickedImages_15x26[0].parent;
        var usedFolder_15x26 = new Folder(folder_15x26 + "/used");

        if (!usedFolder_15x26.exists)
            usedFolder_15x26.create();

        for (var i_15x26 = 0; i_15x26 < pickedImages_15x26.length; i_15x26++) {
            var file_15x26 = pickedImages_15x26[i_15x26];
            var newFile_15x26 = new File(usedFolder_15x26 + "/" + file_15x26.name);

            file_15x26.copy(newFile_15x26);
            file_15x26.remove();
        }

        pickedImages_15x26 = [];

        alert("✅ Images moved to 'used' folder.");
    };


    tabPanel.selection = homeTab;



    /////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////
    /////////////////////////////////////////////////////////////////////////////////

    // === FOOTER ===
    var footer = win.add("statictext", undefined, "Designed by Shaikzz");
    footer.alignment = "center";
    footer.graphics.font = ScriptUI.newFont("Arial", "Italic", 9);
    footer.graphics.foregroundColor = footer.graphics.newPen(footer.graphics.PenType.SOLID_COLOR, [0.7, 0.7, 0.7], 1);

    win.center();
    win.show();

    (function keepAlive() {
        while (true) {
            $.sleep(100);
            if (!win.visible) break; // Stop before refresh if closed
            try {
                app.refresh();
            } catch (e) {
                break; // Exit if refresh fails
            }
        }
    })();

}

rapidAlbumFizalMain();


// Last : Fixed "Move to Used"  