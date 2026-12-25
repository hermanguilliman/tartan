var fiberAngleWarpLUT = new Float32Array(40);
var fiberAngleWeftLUT = new Float32Array(40);
for (var i = 0; i < 40; i++) {
    fiberAngleWarpLUT[i] = Math.sin(i * (Math.PI / 20));
    fiberAngleWeftLUT[i] = Math.sin(i * (Math.PI / 20));
}

var sinNoiseLUT = new Float32Array(1000);
for (var i = 0; i < 1000; i++) {
    sinNoiseLUT[i] = Math.sin(i * 1.5) * 1.5;
}

function drawTartan(canvas, warpPattern, weftPattern, useTexture, options) {
    var w = canvas.width;
    var h = canvas.height;
    var ctx = canvas.getContext("2d");
    var warpLen = warpPattern.length;
    var weftLen = weftPattern.length;
    var img = ctx.createImageData(w, h);
    var data = img.data;

    var density = options && options.pixelScale ? options.pixelScale : 1;
    var style = options && options.style ? options.style : "fill";
    var threadStyle =
        options && options.threadStyle ? options.threadStyle : "classic";

    var scale;
    if (style === "tile") {
        scale = Math.max(1, Math.round(5 / density)) || 1;
    } else {
        var baseScale =
            Math.max(
                1,
                Math.floor(Math.min(w, h) / Math.max(warpLen, weftLen) / 2) * 2,
            ) || 1;
        scale = baseScale;
    }

    var mixTop = 0.88;
    var mixBot = 0.12;

    var effectivePxPerThread = scale / density;
    var useBump = useTexture && effectivePxPerThread > 2.5;

    for (var py = 0; py < h; py++) {
        for (var px = 0; px < w; px++) {
            var absX = Math.floor((px * density) / scale);
            var absY = Math.floor((py * density) / scale);

            var xi = absX % warpLen;
            var yi = absY % weftLen;
            if (xi < 0) xi += warpLen;
            if (yi < 0) yi += weftLen;

            var warpOnTop = (absX + absY) % 4 < 2;

            var warpColor = warpPattern[xi];
            var weftColor = weftPattern[yi];

            var r, g, b;
            if (warpOnTop) {
                r = warpColor[0] * mixTop + weftColor[0] * mixBot;
                g = warpColor[1] * mixTop + weftColor[1] * mixBot;
                b = warpColor[2] * mixTop + weftColor[2] * mixBot;
            } else {
                r = weftColor[0] * mixTop + warpColor[0] * mixBot;
                g = weftColor[1] * mixTop + warpColor[1] * mixBot;
                b = weftColor[2] * mixTop + warpColor[2] * mixBot;
            }

            if (useBump) {
                var threadX = ((px * density) / scale) % 1;
                var threadY = ((py * density) / scale) % 1;
                if (threadX < 0) threadX += 1;
                if (threadY < 0) threadY += 1;

                var edgeDist = warpOnTop
                    ? Math.min(threadX, 1.0 - threadX)
                    : Math.min(threadY, 1.0 - threadY);

                if (threadStyle === "flat") {
                    var edgeShadow = 1.0;
                    if (edgeDist < 0.12) {
                        edgeShadow = 0.78 + (edgeDist / 0.12) * 0.22;
                    }
                    r = clamp(r * edgeShadow);
                    g = clamp(g * edgeShadow);
                    b = clamp(b * edgeShadow);
                } else if (threadStyle === "wool") {
                    var fuzzIdx = (px * 17 + py * 23) % 1000;
                    if (fuzzIdx < 0) fuzzIdx += 1000;
                    var fuzz = sinNoiseLUT[fuzzIdx] * 0.035;

                    var edgeDistFuzzy = edgeDist + fuzz;
                    var edgeShadow = 1.0;
                    if (edgeDistFuzzy < 0.22) {
                        edgeShadow =
                            0.72 + (Math.max(0, edgeDistFuzzy) / 0.22) * 0.28;
                    }

                    var bump = warpOnTop
                        ? 40 * threadX * (1.0 - threadX) - 6
                        : 40 * threadY * (1.0 - threadY) - 6;

                    var fIdx;
                    if (warpOnTop) {
                        fIdx = (px * 8 + py * 4) % 40;
                        if (fIdx < 0) fIdx += 40;
                        var fiberAngle = fiberAngleWarpLUT[fIdx];
                    } else {
                        fIdx = (px * 4 - py * 8) % 40;
                        if (fIdx < 0) fIdx += 40;
                        var fiberAngle = fiberAngleWeftLUT[fIdx];
                    }

                    var woolNoiseIdx = (px * 9 - py * 13) % 1000;
                    if (woolNoiseIdx < 0) woolNoiseIdx += 1000;
                    var organicNoise = sinNoiseLUT[woolNoiseIdx] * 2.5;

                    var fiber = fiberAngle * 1.8 + organicNoise;

                    r = clamp(r * edgeShadow + bump + fiber);
                    g = clamp(g * edgeShadow + bump + fiber);
                    b = clamp(b * edgeShadow + bump + fiber);
                } else if (threadStyle === "silk") {
                    var edgeShadow = 1.0;
                    if (edgeDist < 0.08) {
                        edgeShadow = 0.7 + (edgeDist / 0.08) * 0.3;
                    }

                    var centerDist = warpOnTop
                        ? 1.0 - Math.abs(threadX - 0.5) * 2.0
                        : 1.0 - Math.abs(threadY - 0.5) * 2.0;

                    var specular =
                        Math.pow(Math.max(0, centerDist), 5.0) * 28.0;

                    var bump = warpOnTop
                        ? 30 * threadX * (1.0 - threadX) - 3
                        : 30 * threadY * (1.0 - threadY) - 3;

                    var fIdx;
                    if (warpOnTop) {
                        fIdx = (px * 8 + py * 4) % 40;
                        if (fIdx < 0) fIdx += 40;
                        var fiberAngle = fiberAngleWarpLUT[fIdx];
                    } else {
                        fIdx = (px * 4 - py * 8) % 40;
                        if (fIdx < 0) fIdx += 40;
                        var fiberAngle = fiberAngleWeftLUT[fIdx];
                    }

                    var fiber = fiberAngle * 1.2;

                    r = clamp(r * edgeShadow + bump + specular + fiber);
                    g = clamp(g * edgeShadow + bump + specular + fiber);
                    b = clamp(b * edgeShadow + bump + specular + fiber);
                } else {
                    var edgeShadow = 1.0;
                    if (edgeDist < 0.15) {
                        edgeShadow = 0.8 + (edgeDist / 0.15) * 0.2;
                    }

                    var bump = warpOnTop
                        ? 60 * threadX * (1.0 - threadX) - 4
                        : 60 * threadY * (1.0 - threadY) - 4;

                    var fIdx;
                    if (warpOnTop) {
                        fIdx = (px * 8 + py * 4) % 40;
                        if (fIdx < 0) fIdx += 40;
                        var fiberAngle = fiberAngleWarpLUT[fIdx];
                    } else {
                        fIdx = (px * 4 - py * 8) % 40;
                        if (fIdx < 0) fIdx += 40;
                        var fiberAngle = fiberAngleWeftLUT[fIdx];
                    }

                    var noiseIdx = (px - py) % 1000;
                    if (noiseIdx < 0) noiseIdx += 1000;
                    var fiber = fiberAngle * 3.5 + sinNoiseLUT[noiseIdx];

                    r = clamp(r * edgeShadow + bump + fiber);
                    g = clamp(g * edgeShadow + bump + fiber);
                    b = clamp(b * edgeShadow + bump + fiber);
                }
            }

            var i = (py * w + px) * 4;
            data[i] = r | 0;
            data[i + 1] = g | 0;
            data[i + 2] = b | 0;
            data[i + 3] = 255;
        }
    }

    ctx.putImageData(img, 0, 0);
}

function drawWallpaper(canvas, warpPattern, weftPattern, useTexture, options) {
    var w = canvas.width;
    var h = canvas.height;
    var ctx = canvas.getContext("2d");
    var mode = options.mode || "fill";
    var density = options.pixelScale || 1;
    var vignetteVal =
        options.vignette !== undefined ? parseFloat(options.vignette) : 0.4;
    var avg = getAverageColor(warpPattern);

    ctx.clearRect(0, 0, w, h);

    drawTartan(canvas, warpPattern, weftPattern, useTexture, {
        pixelScale: density,
        style: mode,
        threadStyle: options.threadStyle || "classic",
    });

    if (mode === "gradient") {
        var darkC = [
            Math.round(avg[0] * 0.04),
            Math.round(avg[1] * 0.04),
            Math.round(avg[2] * 0.04),
        ];

        var topG = ctx.createLinearGradient(0, 0, 0, h * 0.38);
        topG.addColorStop(
            0,
            "rgba(" + darkC[0] + "," + darkC[1] + "," + darkC[2] + ",0.6)",
        );
        topG.addColorStop(
            1,
            "rgba(" + darkC[0] + "," + darkC[1] + "," + darkC[2] + ",0)",
        );
        ctx.fillStyle = topG;
        ctx.fillRect(0, 0, w, h * 0.38);

        var botG = ctx.createLinearGradient(0, h * 0.62, 0, h);
        botG.addColorStop(
            0,
            "rgba(" + darkC[0] + "," + darkC[1] + "," + darkC[2] + ",0)",
        );
        botG.addColorStop(
            1,
            "rgba(" + darkC[0] + "," + darkC[1] + "," + darkC[2] + ",0.6)",
        );
        ctx.fillStyle = botG;
        ctx.fillRect(0, h * 0.62, w, h * 0.38);
    }

    if (vignetteVal > 0) {
        var radG = ctx.createRadialGradient(
            w / 2,
            h / 2,
            Math.min(w, h) * 0.25,
            w / 2,
            h / 2,
            Math.max(w, h) * 0.8,
        );
        radG.addColorStop(0, "rgba(0, 0, 0, 0)");
        radG.addColorStop(1, "rgba(0, 0, 0, " + vignetteVal * 0.75 + ")");
        ctx.fillStyle = radG;
        ctx.fillRect(0, 0, w, h);
    }
}

function calcSeamlessDimensions(warpPattern, weftPattern, useTexture) {
    var warpLen = warpPattern.length;
    var weftLen = weftPattern.length;
    var tileX = useTexture ? getLCM(warpLen, 4) : warpLen;
    var tileY = useTexture ? getLCM(weftLen, 4) : weftLen;
    
    // Target reasonable tile size, e.g. around 256px or 512px
    var targetPx = 256;
    var baseScaleX = Math.max(1, Math.round(targetPx / tileX));
    var baseScaleY = Math.max(1, Math.round(targetPx / tileY));
    var scale = Math.max(baseScaleX, baseScaleY);
    if (scale < 1) scale = 1;

    return {
        tileThreadsX: tileX,
        tileThreadsY: tileY,
        w: tileX * scale,
        h: tileY * scale
    };
}

function drawSeamlessTile(warpPattern, weftPattern, useTexture, threadStyle) {
    var dims = calcSeamlessDimensions(warpPattern, weftPattern, useTexture);
    var canvas = document.createElement("canvas");
    canvas.width = dims.w;
    canvas.height = dims.h;
    var ctx = canvas.getContext("2d");
    var warpLen = warpPattern.length;
    var weftLen = weftPattern.length;
    var img = ctx.createImageData(dims.w, dims.h);
    var data = img.data;

    var scale = dims.w / dims.tileThreadsX;
    var mixTop = 0.88;
    var mixBot = 0.12;
    var useBump = useTexture && scale > 2.5;

    for (var py = 0; py < dims.h; py++) {
        for (var px = 0; px < dims.w; px++) {
            var absX = Math.floor(px / scale);
            var absY = Math.floor(py / scale);

            var xi = absX % warpLen;
            var yi = absY % weftLen;
            if (xi < 0) xi += warpLen;
            if (yi < 0) yi += weftLen;

            var warpOnTop = (absX + absY) % 4 < 2;

            var warpColor = warpPattern[xi];
            var weftColor = weftPattern[yi];

            var r, g, b;
            if (warpOnTop) {
                r = warpColor[0] * mixTop + weftColor[0] * mixBot;
                g = warpColor[1] * mixTop + weftColor[1] * mixBot;
                b = warpColor[2] * mixTop + weftColor[2] * mixBot;
            } else {
                r = weftColor[0] * mixTop + warpColor[0] * mixBot;
                g = weftColor[1] * mixTop + warpColor[1] * mixBot;
                b = weftColor[2] * mixTop + warpColor[2] * mixBot;
            }

            if (useBump) {
                var threadX = (px / scale) % 1;
                var threadY = (py / scale) % 1;
                if (threadX < 0) threadX += 1;
                if (threadY < 0) threadY += 1;

                var edgeDist = warpOnTop
                    ? Math.min(threadX, 1.0 - threadX)
                    : Math.min(threadY, 1.0 - threadY);

                if (threadStyle === "flat") {
                    var edgeShadow = 1.0;
                    if (edgeDist < 0.12) {
                        edgeShadow = 0.78 + (edgeDist / 0.12) * 0.22;
                    }
                    r = clamp(r * edgeShadow);
                    g = clamp(g * edgeShadow);
                    b = clamp(b * edgeShadow);
                } else if (threadStyle === "wool") {
                    var fuzzIdx = (px * 17 + py * 23) % 1000;
                    if (fuzzIdx < 0) fuzzIdx += 1000;
                    var fuzz = sinNoiseLUT[fuzzIdx] * 0.035;

                    var edgeDistFuzzy = edgeDist + fuzz;
                    var edgeShadow = 1.0;
                    if (edgeDistFuzzy < 0.22) {
                        edgeShadow =
                            0.72 + (Math.max(0, edgeDistFuzzy) / 0.22) * 0.28;
                    }

                    var bump = warpOnTop
                        ? 40 * threadX * (1.0 - threadX) - 6
                        : 40 * threadY * (1.0 - threadY) - 6;

                    var fIdx;
                    if (warpOnTop) {
                        fIdx = (px * 8 + py * 4) % 40;
                        if (fIdx < 0) fIdx += 40;
                        var fiberAngle = fiberAngleWarpLUT[fIdx];
                    } else {
                        fIdx = (px * 4 - py * 8) % 40;
                        if (fIdx < 0) fIdx += 40;
                        var fiberAngle = fiberAngleWeftLUT[fIdx];
                    }

                    var woolNoiseIdx = (px * 9 - py * 13) % 1000;
                    if (woolNoiseIdx < 0) woolNoiseIdx += 1000;
                    var organicNoise = sinNoiseLUT[woolNoiseIdx] * 2.5;
                    var fiber = fiberAngle * 1.8 + organicNoise;

                    r = clamp(r * edgeShadow + bump + fiber);
                    g = clamp(g * edgeShadow + bump + fiber);
                    b = clamp(b * edgeShadow + bump + fiber);
                } else if (threadStyle === "silk") {
                    var edgeShadow = 1.0;
                    if (edgeDist < 0.08) {
                        edgeShadow = 0.7 + (edgeDist / 0.08) * 0.3;
                    }
                    var centerDist = warpOnTop
                        ? 1.0 - Math.abs(threadX - 0.5) * 2.0
                        : 1.0 - Math.abs(threadY - 0.5) * 2.0;
                    var specular = Math.pow(Math.max(0, centerDist), 5.0) * 28.0;
                    var bump = warpOnTop
                        ? 30 * threadX * (1.0 - threadX) - 3
                        : 30 * threadY * (1.0 - threadY) - 3;
                    var fIdx = warpOnTop ? (px * 8 + py * 4) % 40 : (px * 4 - py * 8) % 40;
                    if (fIdx < 0) fIdx += 40;
                    var fiberAngle = warpOnTop ? fiberAngleWarpLUT[fIdx] : fiberAngleWeftLUT[fIdx];
                    var fiber = fiberAngle * 1.2;

                    r = clamp(r * edgeShadow + bump + specular + fiber);
                    g = clamp(g * edgeShadow + bump + specular + fiber);
                    b = clamp(b * edgeShadow + bump + specular + fiber);
                } else {
                    var edgeShadow = 1.0;
                    if (edgeDist < 0.15) {
                        edgeShadow = 0.8 + (edgeDist / 0.15) * 0.2;
                    }
                    var bump = warpOnTop
                        ? 60 * threadX * (1.0 - threadX) - 4
                        : 60 * threadY * (1.0 - threadY) - 4;
                    var fIdx = warpOnTop ? (px * 8 + py * 4) % 40 : (px * 4 - py * 8) % 40;
                    if (fIdx < 0) fIdx += 40;
                    var fiberAngle = warpOnTop ? fiberAngleWarpLUT[fIdx] : fiberAngleWeftLUT[fIdx];
                    var noiseIdx = (px - py) % 1000;
                    if (noiseIdx < 0) noiseIdx += 1000;
                    var fiber = fiberAngle * 3.5 + sinNoiseLUT[noiseIdx];

                    r = clamp(r * edgeShadow + bump + fiber);
                    g = clamp(g * edgeShadow + bump + fiber);
                    b = clamp(b * edgeShadow + bump + fiber);
                }
            }

            var i = (py * dims.w + px) * 4;
            data[i] = r | 0;
            data[i + 1] = g | 0;
            data[i + 2] = b | 0;
            data[i + 3] = 255;
        }
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
}

function generateTartanSVG(tokens, paletteMap, useTexture) {
    var warpLen = tokens.reduce(function(acc, t) { return acc + t.count; }, 0);
    // Expand to full symmetric sett if needed
    var fullWarp = buildPatternFromTokens(tokens, paletteMap);
    var fullWeft = fullWarp;
    var len = fullWarp.length;
    var tileX = useTexture ? getLCM(len, 4) : len;
    var tileY = tileX;

    var svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + tileX + ' ' + tileY + '" width="512" height="512">';
    if (useTexture) {
        svg += '<defs>';
        svg += '<pattern id="twill" width="4" height="4" patternUnits="userSpaceOnUse">';
        svg += '<rect width="4" height="4" fill="#000" fill-opacity="0.12"/>';
        svg += '<rect x="0" y="0" width="2" height="2" fill="#fff" fill-opacity="0.12"/>';
        svg += '<rect x="2" y="2" width="2" height="2" fill="#fff" fill-opacity="0.12"/>';
        svg += '</pattern>';
        svg += '</defs>';
    }

    // Draw individual colored warp runs
    var curX = 0;
    for (var i = 0; i < tokens.length; i++) {
        var t = tokens[i];
        var col = paletteMap[t.code] || [128, 128, 128];
        var hex = "rgb(" + col[0] + "," + col[1] + "," + col[2] + ")";
        svg += '<rect x="' + curX + '" y="0" width="' + t.count + '" height="' + tileY + '" fill="' + hex + '"/>';
        curX += t.count;
    }

    // Weft overlay with opacity or blending
    svg += '<g style="mix-blend-mode: multiply;">';
    var curY = 0;
    for (var j = 0; j < tokens.length; j++) {
        var tj = tokens[j];
        var colW = paletteMap[tj.code] || [128, 128, 128];
        var hexW = "rgb(" + colW[0] + "," + colW[1] + "," + colW[2] + ")";
        svg += '<rect x="0" y="' + curY + '" width="' + tileX + '" height="' + tj.count + '" fill="' + hexW + '" fill-opacity="0.5"/>';
        curY += tj.count;
    }
    svg += '</g>';

    if (useTexture) {
        svg += '<rect width="' + tileX + '" height="' + tileY + '" fill="url(#twill)"/>';
    }

    svg += '</svg>';
    return svg;
}

function generatePBRMap(warpPattern, weftPattern, useTexture, mapType) {
    var dims = calcSeamlessDimensions(warpPattern, weftPattern, useTexture);
    var canvas = document.createElement("canvas");
    canvas.width = dims.w;
    canvas.height = dims.h;
    var ctx = canvas.getContext("2d");
    var img = ctx.createImageData(dims.w, dims.h);
    var data = img.data;
    var scale = dims.w / dims.tileThreadsX;
    var warpLen = warpPattern.length;
    var weftLen = weftPattern.length;

    // Helper height function
    function getHeight(px, py) {
        var absX = Math.floor(px / scale);
        var absY = Math.floor(py / scale);
        var warpOnTop = (absX + absY) % 4 < 2;
        var threadX = (px / scale) % 1;
        var threadY = (py / scale) % 1;
        if (threadX < 0) threadX += 1;
        if (threadY < 0) threadY += 1;
        var baseH = warpOnTop ? (40 * threadX * (1.0 - threadX)) : (40 * threadY * (1.0 - threadY));
        return baseH + (warpOnTop ? 15 : 0);
    }

    for (var py = 0; py < dims.h; py++) {
        for (var px = 0; px < dims.w; px++) {
            var i = (py * dims.w + px) * 4;
            if (mapType === "normal") {
                // Central differences for normal map with wrap-around
                var pL = (px - 1 + dims.w) % dims.w;
                var pR = (px + 1) % dims.w;
                var pU = (py - 1 + dims.h) % dims.h;
                var pD = (py + 1) % dims.h;

                var hL = getHeight(pL, py);
                var hR = getHeight(pR, py);
                var hU = getHeight(px, pU);
                var hD = getHeight(px, pD);

                var nx = (hL - hR) * 0.15;
                var ny = (hU - hD) * 0.15;
                var nz = 1.0;
                var len = Math.sqrt(nx*nx + ny*ny + nz*nz);
                nx /= len; ny /= len; nz /= len;

                data[i] = Math.round((nx * 0.5 + 0.5) * 255);
                data[i+1] = Math.round((ny * 0.5 + 0.5) * 255);
                data[i+2] = Math.round((nz * 0.5 + 0.5) * 255);
                data[i+3] = 255;
            } else if (mapType === "roughness") {
                var absX = Math.floor(px / scale);
                var absY = Math.floor(py / scale);
                var warpOnTop = (absX + absY) % 4 < 2;
                var threadX = (px / scale) % 1;
                var threadY = (py / scale) % 1;
                var edgeDist = warpOnTop ? Math.min(threadX, 1.0 - threadX) : Math.min(threadY, 1.0 - threadY);
                var roughness = 180 - Math.round(edgeDist * 100);
                roughness = clamp(roughness);
                data[i] = roughness;
                data[i+1] = roughness;
                data[i+2] = roughness;
                data[i+3] = 255;
            }
        }
    }

    ctx.putImageData(img, 0, 0);
    return canvas;
}
