function rand(a, b, rng) {
    var r = rng ? rng() : Math.random();
    return r * (b - a) + a;
}

function pick(arr, rng) {
    var r = rng ? rng() : Math.random();
    return arr[Math.floor(r * arr.length)];
}

function clamp(v) {
    return Math.max(0, Math.min(255, v));
}

function getColor(code, jitter, rng) {
    if (jitter === undefined) jitter = 8;
    var v = PALETTE[code];
    if (!v) return [128, 128, 128];
    var c = pick(v, rng);
    return c.map(function (ch) {
        return clamp(ch + Math.round(rand(-jitter, jitter, rng)));
    });
}

function historicize(rgb) {
    var avg = (rgb[0] + rgb[1] + rgb[2]) / 3;
    return [
        clamp(Math.round(rgb[0] * 0.68 + avg * 0.32)),
        clamp(Math.round(rgb[1] * 0.68 + avg * 0.32)),
        clamp(Math.round(rgb[2] * 0.68 + avg * 0.32)),
    ];
}

function getAverageColor(pattern) {
    var r = 0,
        g = 0,
        b = 0;
    var len = pattern.length;
    for (var i = 0; i < len; i++) {
        r += pattern[i][0];
        g += pattern[i][1];
        b += pattern[i][2];
    }
    return [Math.round(r / len), Math.round(g / len), Math.round(b / len)];
}

function generateTartanPalette(tokens, historical, rng) {
    var map = {};
    tokens.forEach(function (t) {
        if (map[t.code]) return;
        var baseColor = getColor(t.code, 5, rng);
        if (historical) {
            baseColor = historicize(baseColor);
        }
        map[t.code] = baseColor;
    });
    return map;
}
