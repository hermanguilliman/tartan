(function () {
    "use strict";

    (function () {
        try {
            var savedTheme = localStorage.getItem("tartan_theme");
            if (savedTheme === "light" || savedTheme === "dark") {
                document.documentElement.setAttribute("data-theme", savedTheme);
            }
        } catch (e) {}
    })();

    var canvasEl = document.getElementById("canvas");
    var loaderEl = document.getElementById("loader");
    var containerEl = document.getElementById("canvasContainer");
    var histStrip = document.getElementById("histStrip");
    var dominantEl = document.getElementById("dominant");
    var toneEl = document.getElementById("tone");
    var textureEl = document.getElementById("texture");
    var warpweftEl = document.getElementById("warpweft");
    var threadStyleEl = document.getElementById("threadStyle");
    var densityEl = document.getElementById("density");
    var densityLabel = document.getElementById("densityLabel");

    var vignetteEl = document.getElementById("vignette");
    var vignetteLabel = document.getElementById("vignetteLabel");

    var sizeEl = document.getElementById("size");
    var sizeLabel = document.getElementById("sizeLabel");
    var tcInput = document.getElementById("tcInput");
    var tcError = document.getElementById("tcError");
    var tcDisplay = document.getElementById("tcDisplay");
    var paletteRow = document.getElementById("paletteRow");
    var colorDot = document.getElementById("colorDot");
    var clanName = document.getElementById("clanName");
    var dlBtn = document.getElementById("downloadBtn");

    var stripBuilderList = document.getElementById("stripBuilderList");
    var addStripBtn = document.getElementById("addStripBtn");
    var toggleFormulaBtn = document.getElementById("toggleFormulaBtn");
    var formulaContainer = document.getElementById("formulaContainer");
    var applyTCBtn = document.getElementById("applyTC");

    var backdropEl = document.getElementById("popoverBackdrop");

    var currentMode = "pattern";
    var wpPresetW = 1920;
    var wpPresetH = 1080;
    var wpStyle = "fill";

    var currentTokens = null;
    var currentHistorical = false;
    var currentSize = 768;
    var HIST_MAX = 12;

    var cachedWarp = null;
    var cachedWeft = null;
    var currentPaletteMap = null;
    var currentSeedText = "";

    var offscreenCanvas = null;
    var renderTimer = null;
    var historyDebounceTimer = null;

    var history = [];
    try {
        var saved = localStorage.getItem("tartan_history");
        if (saved) history = JSON.parse(saved);
    } catch (e) {
        history = [];
    }

    function rgbToHex(r, g, b) {
        return "#" + [r, g, b].map(function (x) {
            var hex = x.toString(16);
            return hex.length === 1 ? "0" + hex : hex;
        }).join("").toUpperCase();
    }

    function copyToClipboard(text, onSuccess, onFallback) {
        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(onSuccess).catch(function () {
                fallbackCopy(text, onSuccess, onFallback);
            });
        } else {
            fallbackCopy(text, onSuccess, onFallback);
        }
    }

    function fallbackCopy(text, onSuccess, onFallback) {
        var textArea = document.createElement("textarea");
        textArea.value = text;
        textArea.style.position = "fixed";
        textArea.style.top = "0";
        textArea.style.left = "0";
        textArea.style.opacity = "0";
        document.body.appendChild(textArea);
        textArea.focus();
        textArea.select();
        try {
            var successful = document.execCommand("copy");
            document.body.removeChild(textArea);
            if (successful && onSuccess) onSuccess();
            else if (onFallback) onFallback();
        } catch (err) {
            document.body.removeChild(textArea);
            if (onFallback) onFallback();
        }
    }

    function deepCopyTokens(tokens) {
        if (!tokens) return [];
        return tokens.map(function (t) {
            return {
                code: t.code,
                count: parseInt(t.count) || 2,
                pivot: !!t.pivot,
            };
        });
    }

    function saveHistoryToStore() {
        try {
            localStorage.setItem("tartan_history", JSON.stringify(history));
        } catch (e) {}
    }

    function setLoading(on) {
        if (loaderEl) loaderEl.classList.toggle("on", on);
        var genBtn = document.getElementById("generateBtn");
        var randBtn = document.getElementById("randomBtn");
        if (genBtn) genBtn.disabled = on;
        if (randBtn) randBtn.disabled = on;
    }

    function updateUI(tokens) {
        if (tcDisplay) tcDisplay.textContent = settToTCString(tokens);

        if (paletteRow) {
            paletteRow.innerHTML = "";
            var seen = {};
            tokens.forEach(function (t) {
                if (seen[t.code]) return;
                seen[t.code] = true;

                var col =
                    (currentPaletteMap && currentPaletteMap[t.code]) ||
                    getColor(t.code, 0);
                var hex = rgbToHex(col[0], col[1], col[2]);
                var sw = document.createElement("div");
                sw.className = "swatch";
                sw.style.background = hex;
                sw.title = t.code + " (" + hex + ") — клик для копирования";
                sw.dataset.hex = hex;
                paletteRow.appendChild(sw);
            });
        }

        if (colorDot && tokens.length > 0) {
            var firstCode = tokens[0].code;
            var firstCol =
                (currentPaletteMap && currentPaletteMap[firstCode]) ||
                getColor(firstCode, 0);
            colorDot.style.background =
                "rgb(" +
                firstCol[0] +
                "," +
                firstCol[1] +
                "," +
                firstCol[2] +
                ")";
        }

        if (clanName) {
            var matchedName = findClanByTokens(tokens);
            clanName.textContent = matchedName || "Индивидуальный узор";
        }

        syncBuilderFromTokens(tokens);
    }

    function syncBuilderFromTokens(tokens) {
        if (!stripBuilderList) return;
        stripBuilderList.innerHTML = "";

        tokens.forEach(function (token, idx) {
            var item = createStripItem(token, idx);
            stripBuilderList.appendChild(item);
        });
    }

    function createStripItem(token, idx) {
        var div = document.createElement("div");
        div.className = "strip-item";
        div.dataset.index = idx;

        var col = getColor(token.code, 0);
        var colorBtn = document.createElement("button");
        colorBtn.className = "color-picker-trigger";
        colorBtn.style.background =
            "rgb(" + col[0] + "," + col[1] + "," + col[2] + ")";
        colorBtn.title = "Изменить цвет (" + token.code + ")";

        colorBtn.addEventListener("click", function (e) {
            e.stopPropagation();
            closeAllPopovers();
            openColorPopover(colorBtn, token.code, function (newCode) {
                token.code = newCode;
                rebuildFromBuilder();
                updateUI(currentTokens);
                triggerHistorySaveDebounced();
            });
        });

        var sizeCtrl = document.createElement("div");
        sizeCtrl.className = "strip-size-ctrl";

        var btnMinus = document.createElement("button");
        btnMinus.className = "strip-size-btn";
        btnMinus.textContent = "−";
        btnMinus.type = "button";
        btnMinus.addEventListener("click", function () {
            token.count = Math.max(1, token.count - (token.count > 10 ? 4 : 2));
            sizeInput.value = token.count;
            rebuildFromBuilder();
            triggerHistorySaveDebounced();
        });

        var sizeInput = document.createElement("input");
        sizeInput.className = "strip-size-input";
        sizeInput.type = "text";
        sizeInput.value = token.count;
        sizeInput.addEventListener("change", function () {
            var val = parseInt(this.value) || 2;
            token.count = Math.max(1, val);
            this.value = token.count;
            rebuildFromBuilder();
            triggerHistorySaveDebounced();
        });

        var btnPlus = document.createElement("button");
        btnPlus.className = "strip-size-btn";
        btnPlus.textContent = "+";
        btnPlus.type = "button";
        btnPlus.addEventListener("click", function () {
            token.count = token.count + (token.count >= 10 ? 4 : 2);
            sizeInput.value = token.count;
            rebuildFromBuilder();
            triggerHistorySaveDebounced();
        });

        sizeCtrl.appendChild(btnMinus);
        sizeCtrl.appendChild(sizeInput);
        sizeCtrl.appendChild(btnPlus);

        var pivotBtn = document.createElement("div");
        pivotBtn.className = "pivot-toggle" + (token.pivot ? " active" : "");
        pivotBtn.textContent = "/ Якорь";
        pivotBtn.title = "Определяет точку зеркального отражения";
        pivotBtn.addEventListener("click", function () {
            token.pivot = !token.pivot;
            pivotBtn.classList.toggle("active", token.pivot);
            rebuildFromBuilder();
            triggerHistorySaveDebounced();
        });

        var removeBtn = document.createElement("button");
        removeBtn.className = "strip-remove-btn";
        removeBtn.innerHTML =
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>';
        removeBtn.title = "Удалить нить";
        removeBtn.addEventListener("click", function () {
            currentTokens.splice(idx, 1);
            if (currentTokens.length === 0) {
                currentTokens = [{ code: "B", count: 24, pivot: true }];
            }
            rebuildFromBuilder();
            updateUI(currentTokens);
            triggerHistorySaveDebounced();
        });

        div.appendChild(colorBtn);
        div.appendChild(sizeCtrl);
        div.appendChild(pivotBtn);
        div.appendChild(removeBtn);

        return div;
    }

    function closeAllPopovers() {
        var popovers = document.querySelectorAll(".color-popover");
        popovers.forEach(function (el) {
            el.classList.remove("active");
            setTimeout(function () {
                el.remove();
            }, 280);
        });
        if (backdropEl) {
            backdropEl.classList.remove("active");
        }
    }

    document.addEventListener("click", function () {
        closeAllPopovers();
    });

    function openColorPopover(triggerEl, activeCode, onSelect) {
        closeAllPopovers();

        var popover = document.createElement("div");
        popover.className = "color-popover";

        popover.addEventListener("click", function (e) {
            e.stopPropagation();
        });

        Object.keys(PALETTE).forEach(function (key) {
            var colorValues = PALETTE[key];
            var col = colorValues[0];

            var swatch = document.createElement("div");
            swatch.className = "color-popover-swatch";
            swatch.style.background =
                "rgb(" + col[0] + "," + col[1] + "," + col[2] + ")";
            swatch.title = key + " (" + getFriendlyColorName(key) + ")";

            if (key === activeCode) {
                swatch.style.borderColor = "var(--accent)";
                swatch.style.boxShadow = "0 0 5px var(--accent)";
            }

            swatch.addEventListener("click", function (e) {
                e.stopPropagation();
                onSelect(key);
                closeAllPopovers();
            });

            popover.appendChild(swatch);
        });

        document.body.appendChild(popover);

        if (window.innerWidth > 500) {
            var rect = triggerEl.getBoundingClientRect();
            var popoverWidth = 220;
            var popoverHeight = 180;

            var top = rect.bottom + 6;
            var left = rect.left;

            if (top + popoverHeight > window.innerHeight) {
                top = rect.top - popoverHeight - 6;
            }

            if (left + popoverWidth > window.innerWidth) {
                left = window.innerWidth - popoverWidth - 16;
            }

            if (left < 16) {
                left = 16;
            }

            popover.style.top = top + "px";
            popover.style.left = left + "px";
        } else {
            if (backdropEl) {
                backdropEl.classList.add("active");
                backdropEl.onclick = function (e) {
                    e.stopPropagation();
                    closeAllPopovers();
                };
            }
        }

        setTimeout(function () {
            popover.classList.add("active");
        }, 15);
    }

    function getFriendlyColorName(code) {
        var names = {
            B: "Синий",
            LB: "Светло-синий",
            DB: "Темно-синий",
            G: "Зеленый",
            LG: "Светло-зеленый",
            DG: "Темно-зеленый",
            K: "Черный",
            N: "Серый",
            LN: "Светло-серый",
            R: "Красный",
            DR: "Темно-красный",
            LR: "Светло-красный",
            T: "Коричневый",
            DT: "Темно-коричневый",
            LT: "Светло-коричневый",
            P: "Фиолетовый",
            LP: "Светло-фиолетовый",
            Y: "Желтый",
            LY: "Светло-желтый",
            W: "Белый",
            O: "Оранжевый",
            LO: "Светло-оранжевый",
            C: "Малиновый",
            DC: "Темно-малиновый",
            LC: "Светло-малиновый",
            M: "Пурпурный",
            DM: "Темно-пурпурный",
            LM: "Светло-пурпурный",
            E: "Бирюзовый",
            DE: "Темно-бирюзовый",
            LE: "Светло-бирюзовый",
            I: "Индиго",
            DI: "Темно-индиго",
            LI: "Светло-индиго",
            S: "Сланцевый",
            DS: "Темно-сланцевый",
            LS: "Светло-сланцевый",
        };
        return names[code] || code;
    }

    function rebuildFromBuilder() {
        if (tcInput) tcInput.value = settToTCString(currentTokens);
        currentSeedText = "";
        if (seedInput) seedInput.value = "";
        var seedBadge = document.getElementById("seedWordBadge");
        if (seedBadge) seedBadge.style.display = "none";

        rebuildPatterns();
        renderNow();

        if (tcDisplay) tcDisplay.textContent = settToTCString(currentTokens);
        if (clanName) {
            var matchedName = findClanByTokens(currentTokens);
            clanName.textContent = matchedName || "Индивидуальный узор";
        }
        updateURLState();
    }

    function triggerHistorySaveDebounced() {
        clearTimeout(historyDebounceTimer);
        historyDebounceTimer = setTimeout(function () {
            addToHistory(currentTokens, currentHistorical);
        }, 1000);
    }

    if (addStripBtn) {
        addStripBtn.addEventListener("click", function () {
            var lastToken = (currentTokens &&
                currentTokens[currentTokens.length - 1]) || {
                code: "B",
                count: 24,
                pivot: false,
            };
            currentTokens.push({
                code: lastToken.code,
                count: lastToken.count,
                pivot: false,
            });
            rebuildFromBuilder();
            updateUI(currentTokens);
            triggerHistorySaveDebounced();
        });
    }

    if (toggleFormulaBtn && formulaContainer) {
        toggleFormulaBtn.addEventListener("click", function () {
            if (formulaContainer.style.display === "none") {
                formulaContainer.style.display = "block";
                toggleFormulaBtn.textContent = "Скрыть формулу (Thread Count)";
            } else {
                formulaContainer.style.display = "none";
                toggleFormulaBtn.textContent =
                    "Показать формулу (Thread Count)";
            }
        });
    }

    function rebuildPatterns() {
        if (!currentTokens) return;

        var rng = currentSeedText ? createSeededRNG(currentSeedText) : undefined;
        currentPaletteMap = generateTartanPalette(
            currentTokens,
            currentHistorical,
            rng,
        );

        var pattern = buildPatternFromTokens(currentTokens, currentPaletteMap);
        var weftPattern = pattern;
        if (warpweftEl && warpweftEl.checked) {
            var offset = Math.floor(
                rand(pattern.length * 0.2, pattern.length * 0.5, rng),
            );
            weftPattern = pattern
                .slice(offset)
                .concat(pattern.slice(0, offset));
        }
        cachedWarp = pattern;
        cachedWeft = weftPattern;
    }

    function getFullResolution() {
        if (currentMode === "pattern") {
            return { w: currentSize, h: currentSize };
        }
        return { w: wpPresetW, h: wpPresetH };
    }

    function calcPreviewSize() {
        var inner = document.querySelector(".preview-inner");
        if (!inner) return { w: 512, h: 512 };
        var availW = inner.clientWidth - 24;
        var availH = inner.clientHeight - 24;
        availW = Math.max(100, availW);
        availH = Math.max(100, availH);

        var full = getFullResolution();
        var ratio = full.w / full.h;
        var pw, ph;

        if (ratio >= 1) {
            pw = Math.min(availW, 800);
            ph = Math.round(pw / ratio);
            if (ph > availH) {
                ph = availH;
                pw = Math.round(ph * ratio);
            }
        } else {
            ph = Math.min(availH, 720);
            pw = Math.round(ph * ratio);
            if (pw > availW) {
                pw = availW;
                ph = Math.round(pw / ratio);
            }
        }

        return { w: Math.max(80, pw), h: Math.max(80, ph) };
    }

    function drawSmooth(src, dstCanvas) {
        if (!dstCanvas) return;
        var dstCtx = dstCanvas.getContext("2d");
        dstCtx.imageSmoothingEnabled = true;
        dstCtx.imageSmoothingQuality = "high";
        dstCtx.clearRect(0, 0, dstCanvas.width, dstCanvas.height);
        dstCtx.drawImage(
            src,
            0,
            0,
            src.width,
            src.height,
            0,
            0,
            dstCanvas.width,
            dstCanvas.height,
        );
    }

    function doRender() {
        if (!currentTokens || !cachedWarp || !canvasEl) return;

        var density = densityEl ? parseFloat(densityEl.value) : 1;
        var thStyle = threadStyleEl ? threadStyleEl.value : "classic";
        var full = getFullResolution();

        offscreenCanvas = document.createElement("canvas");
        offscreenCanvas.width = full.w;
        offscreenCanvas.height = full.h;

        var useTex = textureEl ? textureEl.checked : true;

        if (currentMode === "pattern") {
            drawTartan(offscreenCanvas, cachedWarp, cachedWeft, useTex, {
                pixelScale: density,
                threadStyle: thStyle,
            });
        } else {
            drawWallpaper(offscreenCanvas, cachedWarp, cachedWeft, useTex, {
                mode: wpStyle,
                pixelScale: density,
                vignette: vignetteEl ? parseFloat(vignetteEl.value) : 0.4,
                threadStyle: thStyle,
            });
        }

        var sz = calcPreviewSize();
        var dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvasEl.width = Math.round(sz.w * dpr);
        canvasEl.height = Math.round(sz.h * dpr);
        canvasEl.style.width = sz.w + "px";
        canvasEl.style.height = sz.h + "px";

        if (containerEl) {
            containerEl.classList.remove("device-phone", "device-desktop");
            if (currentMode === "wallpaper") {
                var ratio = full.w / full.h;
                containerEl.classList.add(
                    ratio < 1 ? "device-phone" : "device-desktop",
                );
            }
        }

        drawSmooth(offscreenCanvas, canvasEl);
    }

    function renderNow() {
        setLoading(true);
        setTimeout(function () {
            doRender();
            setLoading(false);
        }, 10);
    }

    function renderDebounced() {
        clearTimeout(renderTimer);
        renderTimer = setTimeout(function () {
            setTimeout(function () {
                doRender();
            }, 10);
        }, 100);
    }

    function generate() {
        if (sizeEl && sizeLabel) {
            currentSize = parseInt(sizeEl.value);
            sizeLabel.textContent = currentSize;
        }

        var domKey = "any";
        if (dominantEl) {
            domKey =
                dominantEl.value === "any"
                    ? pick(Object.keys(DOM_GROUPS))
                    : dominantEl.value;
        }
        var toneKey = toneEl ? toneEl.value : "any";
        currentHistorical = toneKey === "historical";

        var result = generateSett(domKey, toneKey);
        currentTokens = result.tokens;
        currentHistorical = result.historical;
        currentSeedText = "";
        if (seedInput) seedInput.value = "";
        var seedBadge = document.getElementById("seedWordBadge");
        if (seedBadge) seedBadge.style.display = "none";

        if (tcInput) tcInput.value = settToTCString(result.tokens);
        if (tcError) tcError.classList.remove("show");

        rebuildPatterns();

        setLoading(true);
        setTimeout(function () {
            doRender();
            updateUI(currentTokens);
            addToHistory(currentTokens, currentHistorical);
            setLoading(false);
            updateURLState();
        }, 10);
    }

    function applyThreadCount() {
        if (!tcInput) return;
        var str = tcInput.value.trim();
        if (!str) return;
        var tokens = parseThreadCount(str);
        if (!tokens) {
            if (tcError) tcError.classList.add("show");
            return;
        }
        if (tcError) tcError.classList.remove("show");

        currentTokens = tokens;
        currentHistorical = toneEl ? toneEl.value === "historical" : false;
        currentSeedText = "";
        if (seedInput) seedInput.value = "";
        var seedBadge = document.getElementById("seedWordBadge");
        if (seedBadge) seedBadge.style.display = "none";

        rebuildPatterns();

        setLoading(true);
        setTimeout(function () {
            doRender();
            updateUI(currentTokens);
            addToHistory(currentTokens, currentHistorical);
            setLoading(false);
            updateURLState();
        }, 10);
    }

    function makeThumbnail(tokens, historical) {
        var S = 80;
        var mini = document.createElement("canvas");
        mini.width = mini.height = S;

        var miniPalette = generateTartanPalette(tokens, historical);
        var pattern = buildPatternFromTokens(tokens, miniPalette);
        drawTartan(mini, pattern, pattern, false, { pixelScale: 1 });
        return mini.toDataURL();
    }

    function addToHistory(tokens, historical) {
        var deepTokens = deepCopyTokens(tokens);
        var thumb = makeThumbnail(deepTokens, historical);

        if (
            history.length > 0 &&
            settToTCString(history[0].tokens) === settToTCString(deepTokens)
        )
            return;

        history.unshift({
            tokens: deepTokens,
            historical: historical,
            thumb: thumb,
            size: currentSize,
        });
        if (history.length > HIST_MAX) history.pop();
        saveHistoryToStore();
        renderHistory(0);
    }

    function renderHistory(activeIdx) {
        if (!histStrip) return;
        histStrip.innerHTML = "";
        if (!history.length) {
            histStrip.innerHTML =
                '<span class="hist-empty">История пуста</span>';
            return;
        }
        history.forEach(function (entry, idx) {
            var wrap = document.createElement("div");
            wrap.className =
                "hist-thumb" + (idx === activeIdx ? " active" : "");
            wrap.title = settToTCString(entry.tokens);

            var img = document.createElement("img");
            img.src = entry.thumb;
            wrap.appendChild(img);

            wrap.addEventListener("click", function () {
                currentTokens = deepCopyTokens(entry.tokens);
                currentHistorical = entry.historical;
                currentSize = entry.size;
                currentSeedText = "";
                if (seedInput) seedInput.value = "";
                var seedBadge = document.getElementById("seedWordBadge");
                if (seedBadge) seedBadge.style.display = "none";

                if (sizeEl && sizeLabel) {
                    sizeEl.value = entry.size;
                    sizeLabel.textContent = entry.size;
                }
                if (toneEl) {
                    toneEl.value = entry.historical ? "historical" : "any";
                }
                if (tcInput) tcInput.value = settToTCString(currentTokens);

                rebuildPatterns();

                setLoading(true);
                setTimeout(function () {
                    doRender();
                    updateUI(currentTokens);
                    setLoading(false);
                    renderHistory(idx);
                    updateURLState();
                }, 10);
            });

            histStrip.appendChild(wrap);
        });
    }

    document.querySelectorAll(".mode-tab").forEach(function (tab) {
        tab.addEventListener("click", function () {
            switchMode(this.dataset.mode);
            updateURLState();
        });
    });

    function switchMode(mode) {
        currentMode = mode;
        document.querySelectorAll(".mode-tab").forEach(function (t) {
            t.classList.toggle("active", t.dataset.mode === mode);
        });

        var pControls = document.getElementById("patternControls");
        var wControls = document.getElementById("wallpaperControls");
        var pExport = document.getElementById("patternExport");
        var wExport = document.getElementById("wallpaperExport");

        if (pControls)
            pControls.style.display = mode === "pattern" ? "block" : "none";
        if (wControls)
            wControls.style.display = mode === "wallpaper" ? "block" : "none";
        if (pExport)
            pExport.style.display = mode === "pattern" ? "block" : "none";
        if (wExport)
            wExport.style.display = mode === "wallpaper" ? "block" : "none";

        if (dlBtn) {
            dlBtn.querySelector(".btn-dl-text").textContent =
                mode === "pattern" ? "Скачать PNG" : "Скачать обои";
        }

        renderNow();
    }

    document.querySelectorAll(".preset-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
            document.querySelectorAll(".preset-btn").forEach(function (b) {
                b.classList.remove("active");
            });
            this.classList.add("active");
            wpPresetW = parseInt(this.dataset.w);
            wpPresetH = parseInt(this.dataset.h);
            var szInfo = document.getElementById("wpSizeInfo");
            if (szInfo) szInfo.textContent = wpPresetW + " × " + wpPresetH;
            renderNow();
            updateURLState();
        });
    });

    document.querySelectorAll(".style-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
            document.querySelectorAll(".style-btn").forEach(function (b) {
                b.classList.remove("active");
            });
            this.classList.add("active");
            wpStyle = this.dataset.style;
            renderNow();
            updateURLState();
        });
    });

    if (textureEl) {
        textureEl.addEventListener("change", function () {
            renderNow();
            updateURLState();
        });
    }

    if (warpweftEl) {
        warpweftEl.addEventListener("change", function () {
            rebuildPatterns();
            renderNow();
            updateURLState();
        });
    }

    if (threadStyleEl) {
        threadStyleEl.addEventListener("change", function () {
            renderNow();
            updateURLState();
        });
    }

    if (densityEl) {
        densityEl.addEventListener("input", function () {
            if (densityLabel) densityLabel.textContent = this.value + "x";
            renderDebounced();
            updateURLState();
        });
    }

    if (vignetteEl) {
        vignetteEl.addEventListener("input", function () {
            if (vignetteLabel)
                vignetteLabel.textContent = Math.round(this.value * 100) + "%";
            renderDebounced();
            updateURLState();
        });
    }

    if (sizeEl) {
        sizeEl.addEventListener("input", function () {
            currentSize = parseInt(sizeEl.value);
            if (sizeLabel) sizeLabel.textContent = currentSize;
            renderDebounced();
            updateURLState();
        });
    }

    if (dominantEl) dominantEl.addEventListener("change", generate);
    if (toneEl) toneEl.addEventListener("change", generate);

    var mainGenBtn = document.getElementById("generateBtn");
    if (mainGenBtn) mainGenBtn.addEventListener("click", generate);

    if (applyTCBtn) applyTCBtn.addEventListener("click", applyThreadCount);

    if (tcInput) {
        tcInput.addEventListener("keydown", function (e) {
            if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                applyThreadCount();
            }
        });
    }

    var mainRandBtn = document.getElementById("randomBtn");
    if (mainRandBtn) {
        mainRandBtn.addEventListener("click", function () {
            currentSeedText = "";
            if (seedInput) seedInput.value = "";
            var seedBadge = document.getElementById("seedWordBadge");
            if (seedBadge) seedBadge.style.display = "none";

            if (dominantEl) {
                dominantEl.selectedIndex = Math.floor(
                    Math.random() * dominantEl.options.length,
                );
            }
            if (toneEl) {
                toneEl.selectedIndex = Math.floor(
                    Math.random() * toneEl.options.length,
                );
            }
            if (textureEl) textureEl.checked = Math.random() > 0.25;
            if (warpweftEl) warpweftEl.checked = Math.random() > 0.85;
            if (threadStyleEl) {
                threadStyleEl.selectedIndex = Math.floor(
                    Math.random() * threadStyleEl.options.length,
                );
            }
            if (vignetteEl) {
                vignetteEl.value = rand(0.1, 0.7, null).toFixed(1);
                if (vignetteLabel) {
                    vignetteLabel.textContent =
                        Math.round(vignetteEl.value * 100) + "%";
                }
            }
            generate();
        });
    }

    if (dlBtn) {
        dlBtn.addEventListener("click", function () {
            if (!currentTokens) return;

            if (!offscreenCanvas) {
                doRender();
            }

            var filename;
            if (currentMode === "pattern") {
                filename = "tartan_" + Date.now() + ".png";
            } else {
                filename =
                    "tartan_wp_" +
                    wpPresetW +
                    "x" +
                    wpPresetH +
                    "_" +
                    Date.now() +
                    ".png";
            }

            if (offscreenCanvas.toBlob) {
                offscreenCanvas.toBlob(function (blob) {
                    if (!blob) return;
                    var blobUrl = URL.createObjectURL(blob);
                    var a = document.createElement("a");
                    a.download = filename;
                    a.href = blobUrl;
                    document.body.appendChild(a);
                    a.click();
                    setTimeout(function () {
                        document.body.removeChild(a);
                        URL.revokeObjectURL(blobUrl);
                    }, 1000);
                }, "image/png");
            } else {
                var a = document.createElement("a");
                a.download = filename;
                a.href = offscreenCanvas.toDataURL("image/png");
                a.click();
            }
        });
    }

    var resizeTimer;
    window.addEventListener("resize", function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            if (!currentTokens || !offscreenCanvas || !canvasEl) return;
            var sz = calcPreviewSize();
            var dpr = Math.min(window.devicePixelRatio || 1, 2);
            canvasEl.width = Math.round(sz.w * dpr);
            canvasEl.height = Math.round(sz.h * dpr);
            canvasEl.style.width = sz.w + "px";
            canvasEl.style.height = sz.h + "px";
            drawSmooth(offscreenCanvas, canvasEl);
        }, 150);
    });

    // URL state sync & deep linking helpers
    function updateURLState() {
        if (!currentTokens) return;
        var params = new URLSearchParams();
        params.set("tc", settToTCString(currentTokens));
        if (toneEl && toneEl.value) params.set("tone", toneEl.value);
        if (textureEl) params.set("tex", textureEl.checked ? "1" : "0");
        if (warpweftEl) params.set("ww", warpweftEl.checked ? "1" : "0");
        if (threadStyleEl) params.set("style", threadStyleEl.value);
        if (densityEl) params.set("dens", densityEl.value);
        if (currentSeedText) params.set("seed", currentSeedText);
        if (currentSize) params.set("size", currentSize);
        if (currentMode) params.set("mode", currentMode);
        if (currentMode === "wallpaper") {
            params.set("w", wpPresetW);
            params.set("h", wpPresetH);
            params.set("wstyle", wpStyle);
            if (vignetteEl) params.set("vig", vignetteEl.value);
        }

        var newUrl = window.location.pathname + "?" + params.toString();
        window.history.replaceState(null, "", newUrl);
    }

    function generateBySeed(seedStr) {
        currentSeedText = seedStr.trim();
        var rng = createSeededRNG(currentSeedText);
        var domKeys = Object.keys(DOM_GROUPS);
        var domKey = pick(domKeys, rng);
        var toneKeys = ["any", "dark", "light", "historical", "modern"];
        var toneKey = pick(toneKeys, rng);

        if (toneEl) toneEl.value = toneKey;
        if (dominantEl) dominantEl.value = domKey;

        var result = generateSett(domKey, toneKey, rng);
        currentTokens = result.tokens;
        currentHistorical = result.historical;

        if (tcInput) tcInput.value = settToTCString(currentTokens);
        if (tcError) tcError.classList.remove("show");

        currentPaletteMap = generateTartanPalette(currentTokens, currentHistorical, rng);
        var pattern = buildPatternFromTokens(currentTokens, currentPaletteMap);
        var weftPattern = pattern;
        if (warpweftEl && warpweftEl.checked) {
            var offset = Math.floor(rand(pattern.length * 0.2, pattern.length * 0.5, rng));
            weftPattern = pattern.slice(offset).concat(pattern.slice(0, offset));
        }
        cachedWarp = pattern;
        cachedWeft = weftPattern;

        var seedBadge = document.getElementById("seedWordBadge");
        if (seedBadge) {
            var matchedName = findClanByTokens(currentTokens);
            if (!matchedName) {
                seedBadge.textContent = "По слову: «" + currentSeedText + "»";
                seedBadge.style.display = "block";
            } else {
                seedBadge.style.display = "none";
            }
        }

        setLoading(true);
        setTimeout(function () {
            doRender();
            updateUI(currentTokens);
            addToHistory(currentTokens, currentHistorical);
            setLoading(false);
            updateURLState();
        }, 10);
    }

    var seedBtn = document.getElementById("seedBtn");
    var seedInput = document.getElementById("seedInput");
    if (seedBtn && seedInput) {
        var triggerSeedGen = function () {
            var val = seedInput.value.trim();
            if (val) generateBySeed(val);
        };
        seedBtn.addEventListener("click", triggerSeedGen);
        seedInput.addEventListener("keydown", function (e) {
            if (e.key === "Enter") {
                e.preventDefault();
                triggerSeedGen();
            }
        });
    }

    var shareLinkBtn = document.getElementById("shareLinkBtn");
    if (shareLinkBtn) {
        if (!shareLinkBtn.dataset.label) {
            shareLinkBtn.dataset.label = shareLinkBtn.textContent;
        }
        shareLinkBtn.addEventListener("click", function () {
            updateURLState();
            var url = window.location.href;
            var originalText = shareLinkBtn.dataset.label;
            copyToClipboard(url, function () {
                shareLinkBtn.textContent = "✓ Скопировано";
                setTimeout(function () {
                    shareLinkBtn.textContent = originalText;
                }, 2000);
            }, function () {
                prompt("Скопируйте ссылку:", url);
            });
        });
    }

    // Palette swatch hex copy & CSS generator
    if (paletteRow) {
        paletteRow.addEventListener("click", function (e) {
            var swatch = e.target.closest(".swatch");
            if (!swatch) return;
            var hex = swatch.dataset.hex;
            if (!hex) return;
            copyToClipboard(hex, function () {
                var origTitle = swatch.title;
                swatch.title = "Скопировано: " + hex + "!";
                setTimeout(function () { swatch.title = origTitle; }, 1500);
            });
        });
    }

    var copyHexBtn = document.getElementById("copyHexBtn");
    if (copyHexBtn) {
        copyHexBtn.addEventListener("click", function () {
            if (!currentTokens) return;
            var seen = {};
            var hexes = [];
            currentTokens.forEach(function (t) {
                if (seen[t.code]) return;
                seen[t.code] = true;
                var col = (currentPaletteMap && currentPaletteMap[t.code]) || getColor(t.code, 0);
                hexes.push(rgbToHex(col[0], col[1], col[2]));
            });
            var resStr = hexes.join(", ");
            copyToClipboard(resStr, function () {
                var orig = copyHexBtn.textContent;
                copyHexBtn.textContent = "✓ Скопировано";
                setTimeout(function () { copyHexBtn.textContent = orig; }, 1500);
            });
        });
    }

    var copyCssBtn = document.getElementById("copyCssBtn");
    if (copyCssBtn) {
        copyCssBtn.addEventListener("click", function () {
            if (!currentTokens || !currentPaletteMap) return;
            var useTex = textureEl ? textureEl.checked : true;
            var svgCode = generateTartanSVG(currentTokens, currentPaletteMap, useTex, cachedWeft);
            var encoded = "data:image/svg+xml;utf8," + encodeURIComponent(svgCode);
            var cssSnippet = 'background-image: url("' + encoded + '");\nbackground-repeat: repeat;';
            copyToClipboard(cssSnippet, function () {
                var orig = copyCssBtn.textContent;
                copyCssBtn.textContent = "✓ Скопировано";
                setTimeout(function () { copyCssBtn.textContent = orig; }, 1500);
            });
        });
    }

    // Catalog modal implementation
    var catalogModalBtn = document.getElementById("catalogModalBtn");
    if (catalogModalBtn) {
        catalogModalBtn.addEventListener("click", function () {
            openCatalogModal();
        });
    }

    function openCatalogModal() {
        var oldDlg = document.getElementById("catalogDialog");
        if (oldDlg) oldDlg.remove();

        var dlg = document.createElement("dialog");
        dlg.className = "hub-dialog";
        dlg.id = "catalogDialog";
        dlg.setAttribute("aria-labelledby", "catalogTitle");

        var head = document.createElement("div");
        head.className = "hub-dialog__head";
        head.innerHTML = '<span class="hub-dialog__title" id="catalogTitle">Каталог клановых тартанов</span><button type="button" class="hub-dialog__close" aria-label="Закрыть">✕</button>';
        
        var body = document.createElement("div");
        body.className = "hub-dialog__body";

        var searchInput = document.createElement("input");
        searchInput.type = "text";
        searchInput.placeholder = "Поиск по названию или описанию...";
        searchInput.style.cssText = "font-family: var(--font-body); font-size: 0.9375rem; font-weight: 500; color: var(--text-primary); background: var(--surface-raised); border: 1px solid var(--border-visible); border-radius: var(--radius-xs); padding: 8px 12px; width: 100%; outline: none; margin-bottom: 12px;";

        var grid = document.createElement("div");
        grid.style.cssText = "display: grid; grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); gap: 10px; max-height: 55vh; overflow-y: auto; padding-right: 4px;";

        function renderCards(filterText) {
            grid.innerHTML = "";
            var query = (filterText || "").toLowerCase();
            CLANS.forEach(function (clan) {
                if (query && clan.name.toLowerCase().indexOf(query) === -1 && (!clan.desc || clan.desc.toLowerCase().indexOf(query) === -1)) {
                    return;
                }
                var card = document.createElement("div");
                card.className = "hub-link-card";
                card.style.cursor = "pointer";

                var parsed = parseThreadCount(clan.tc);
                var thumbUrl = "";
                if (parsed) {
                    try {
                        var pal = generateTartanPalette(parsed, true);
                        var pat = buildPatternFromTokens(parsed, pal);
                        var mCanv = document.createElement("canvas");
                        mCanv.width = mCanv.height = 54;
                        drawTartan(mCanv, pat, pat, false, { pixelScale: 1 });
                        thumbUrl = mCanv.toDataURL();
                    } catch (err) {}
                }

                card.innerHTML = '<div style="display:flex; gap:8px; align-items:center;">' +
                    (thumbUrl ? '<img src="' + thumbUrl + '" style="width:40px; height:40px; border-radius:4px; object-fit:cover; flex-shrink:0;" />' : '') +
                    '<div><b>' + clan.name + '</b><span style="font-size:10px; opacity:0.6;">' + (clan.category || "Клановый") + '</span></div></div>' +
                    '<span style="margin-top:4px;">' + (clan.desc || clan.tc) + '</span>';

                card.addEventListener("click", function () {
                    currentTokens = parseThreadCount(clan.tc);
                    currentHistorical = true;
                    if (toneEl) toneEl.value = "historical";
                    if (tcInput) tcInput.value = clan.tc;
                    currentSeedText = "";
                    if (seedInput) seedInput.value = "";
                    var seedBadge = document.getElementById("seedWordBadge");
                    if (seedBadge) seedBadge.style.display = "none";

                    rebuildPatterns();
                    renderNow();
                    updateUI(currentTokens);
                    addToHistory(currentTokens, currentHistorical);
                    updateURLState();
                    dlg.close();
                });

                grid.appendChild(card);
            });
        }

        renderCards("");
        searchInput.addEventListener("input", function () {
            renderCards(searchInput.value);
        });

        body.appendChild(searchInput);
        body.appendChild(grid);
        dlg.appendChild(head);
        dlg.appendChild(body);
        document.body.appendChild(dlg);

        head.querySelector("button").addEventListener("click", function () { dlg.close(); });
        dlg.addEventListener("click", function (e) { if (e.target === dlg) dlg.close(); });
        dlg.showModal();
    }

    // Export seamless tile & SVG & PBR buttons
    var exportSeamlessBtn = document.getElementById("exportSeamlessBtn");
    if (exportSeamlessBtn) {
        exportSeamlessBtn.addEventListener("click", function () {
            if (!currentTokens) return;
            var useTex = textureEl ? textureEl.checked : true;
            var thStyle = threadStyleEl ? threadStyleEl.value : "classic";
            var tileCanvas = drawSeamlessTile(cachedWarp, cachedWeft, useTex, thStyle);
            var dims = calcSeamlessDimensions(cachedWarp, cachedWeft, useTex);
            var filename = "tartan_tile_" + dims.w + "x" + dims.h + ".png";
            tileCanvas.toBlob(function (blob) {
                if (!blob) return;
                var url = URL.createObjectURL(blob);
                var a = document.createElement("a");
                a.download = filename;
                a.href = url;
                a.click();
                setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
            }, "image/png");
        });
    }

    var exportSvgBtn = document.getElementById("exportSvgBtn");
    if (exportSvgBtn) {
        exportSvgBtn.addEventListener("click", function () {
            if (!currentTokens || !currentPaletteMap) return;
            var useTex = textureEl ? textureEl.checked : true;
            var svgCode = generateTartanSVG(currentTokens, currentPaletteMap, useTex, cachedWeft);
            var blob = new Blob([svgCode], { type: "image/svg+xml;charset=utf-8" });
            var url = URL.createObjectURL(blob);
            var a = document.createElement("a");
            a.download = "tartan_" + Date.now() + ".svg";
            a.href = url;
            a.click();
            setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
        });
    }

    var exportNormalBtn = document.getElementById("exportNormalBtn");
    if (exportNormalBtn) {
        exportNormalBtn.addEventListener("click", function () {
            if (!currentTokens) return;
            var useTex = textureEl ? textureEl.checked : true;
            var thStyle = threadStyleEl ? threadStyleEl.value : "classic";
            var nCanvas = generatePBRMap(cachedWarp, cachedWeft, useTex, "normal", thStyle);
            nCanvas.toBlob(function (blob) {
                if (!blob) return;
                var url = URL.createObjectURL(blob);
                var a = document.createElement("a");
                a.download = "tartan_normal_map.png";
                a.href = url;
                a.click();
                setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
            }, "image/png");
        });
    }

    var exportRoughBtn = document.getElementById("exportRoughBtn");
    if (exportRoughBtn) {
        exportRoughBtn.addEventListener("click", function () {
            if (!currentTokens) return;
            var useTex = textureEl ? textureEl.checked : true;
            var thStyle = threadStyleEl ? threadStyleEl.value : "classic";
            var rCanvas = generatePBRMap(cachedWarp, cachedWeft, useTex, "roughness", thStyle);
            rCanvas.toBlob(function (blob) {
                if (!blob) return;
                var url = URL.createObjectURL(blob);
                var a = document.createElement("a");
                a.download = "tartan_roughness_map.png";
                a.href = url;
                a.click();
                setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
            }, "image/png");
        });
    }

    // Startup initialization with priority order
    var urlParams = new URLSearchParams(window.location.search);
    var urlSeed = urlParams.get("seed");
    var urlTc = urlParams.get("tc");
    var urlTone = urlParams.get("tone");
    var urlTex = urlParams.get("tex");
    var urlWw = urlParams.get("ww");
    var urlStyle = urlParams.get("style");
    var urlDens = urlParams.get("dens");
    var urlSize = urlParams.get("size");
    var urlMode = urlParams.get("mode");

    function applyUrlCommonParams() {
        if (urlTone && toneEl) toneEl.value = urlTone;
        currentHistorical = !!(toneEl && toneEl.value === "historical");
        if (urlTex !== null && textureEl) textureEl.checked = (urlTex === "1");
        if (urlWw !== null && warpweftEl) warpweftEl.checked = (urlWw === "1");
        if (urlStyle && threadStyleEl) threadStyleEl.value = urlStyle;
        if (urlDens && densityEl) {
            densityEl.value = urlDens;
            if (densityLabel) densityLabel.textContent = urlDens + "x";
        }
        if (urlSize && sizeEl) {
            currentSize = parseInt(urlSize, 10) || 768;
            sizeEl.value = currentSize;
            if (sizeLabel) sizeLabel.textContent = currentSize;
        }
        if (urlMode === "pattern" || urlMode === "wallpaper") {
            currentMode = urlMode;
            document.querySelectorAll(".mode-tab").forEach(function (t) {
                t.classList.toggle("active", t.dataset.mode === urlMode);
            });
            var pControls = document.getElementById("patternControls");
            var wControls = document.getElementById("wallpaperControls");
            var pExport = document.getElementById("patternExport");
            var wExport = document.getElementById("wallpaperExport");
            if (pControls) pControls.style.display = urlMode === "pattern" ? "block" : "none";
            if (wControls) wControls.style.display = urlMode === "wallpaper" ? "block" : "none";
            if (pExport) pExport.style.display = urlMode === "pattern" ? "block" : "none";
            if (wExport) wExport.style.display = urlMode === "wallpaper" ? "block" : "none";
            if (dlBtn) {
                dlBtn.querySelector(".btn-dl-text").textContent =
                    urlMode === "pattern" ? "Скачать PNG" : "Скачать обои";
            }
            if (urlMode === "wallpaper") {
                if (urlParams.get("w")) wpPresetW = parseInt(urlParams.get("w"), 10) || 1920;
                if (urlParams.get("h")) wpPresetH = parseInt(urlParams.get("h"), 10) || 1080;
                if (urlParams.get("wstyle")) wpStyle = urlParams.get("wstyle");
                if (urlParams.get("vig") && vignetteEl) {
                    vignetteEl.value = urlParams.get("vig");
                    if (vignetteLabel) vignetteLabel.textContent = Math.round(vignetteEl.value * 100) + "%";
                }
                document.querySelectorAll(".preset-btn").forEach(function (b) {
                    b.classList.toggle("active", parseInt(b.dataset.w, 10) === wpPresetW && parseInt(b.dataset.h, 10) === wpPresetH);
                });
                document.querySelectorAll(".style-btn").forEach(function (b) {
                    b.classList.toggle("active", b.dataset.style === wpStyle);
                });
                var szInfo = document.getElementById("wpSizeInfo");
                if (szInfo) szInfo.textContent = wpPresetW + " × " + wpPresetH;
            }
        }
    }

    var parsedUrlTc = urlTc ? parseThreadCount(urlTc) : null;
    if (parsedUrlTc) {
        applyUrlCommonParams();
        currentTokens = parsedUrlTc;
        if (urlSeed) {
            currentSeedText = urlSeed.trim();
            if (seedInput) seedInput.value = currentSeedText;
        }
        if (tcInput) tcInput.value = settToTCString(currentTokens);
        rebuildPatterns();
        var seedBadge = document.getElementById("seedWordBadge");
        if (seedBadge) {
            var matchedName = findClanByTokens(currentTokens);
            if (currentSeedText && !matchedName) {
                seedBadge.textContent = "По слову: «" + currentSeedText + "»";
                seedBadge.style.display = "block";
            } else {
                seedBadge.style.display = "none";
            }
        }
        setLoading(true);
        setTimeout(function () {
            doRender();
            updateUI(currentTokens);
            addToHistory(currentTokens, currentHistorical);
            setLoading(false);
        }, 10);
    } else if (urlSeed) {
        applyUrlCommonParams();
        if (seedInput) seedInput.value = urlSeed;
        generateBySeed(urlSeed);
    } else if (history.length > 0) {
        var last = history[0];
        currentTokens = deepCopyTokens(last.tokens);
        currentHistorical = last.historical;
        currentSize = last.size || 768;
        if (tcInput) tcInput.value = settToTCString(currentTokens);
        if (sizeEl) sizeEl.value = currentSize;
        if (sizeLabel) sizeLabel.textContent = currentSize;
        if (toneEl) toneEl.value = last.historical ? "historical" : "any";
        rebuildPatterns();
        setLoading(true);
        setTimeout(function () {
            doRender();
            updateUI(currentTokens);
            renderHistory(0);
            setLoading(false);
        }, 10);
    } else {
        generate();
    }

    var themeToggle = document.getElementById("themeToggle");
    if (themeToggle) {
        themeToggle.addEventListener("click", function () {
            var html = document.documentElement;
            var current =
                html.getAttribute("data-theme") ||
                (window.matchMedia("(prefers-color-scheme: light)").matches
                    ? "light"
                    : "dark");
            var next = current === "dark" ? "light" : "dark";
            html.setAttribute("data-theme", next);
            try {
                localStorage.setItem("tartan_theme", next);
            } catch (e) {}
        });
    }
})();
