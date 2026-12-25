function fnv1a32(str) {
    var hash = 2166136261;
    for (var i = 0; i < str.length; i++) {
        hash ^= str.charCodeAt(i);
        hash += (hash << 1) + (hash << 4) + (hash << 7) + (hash << 8) + (hash << 24);
    }
    return hash >>> 0;
}

function createSeededRNG(seedInput) {
    var seed = 0;
    if (typeof seedInput === "number") {
        seed = seedInput >>> 0;
    } else if (typeof seedInput === "string") {
        seed = fnv1a32(seedInput);
    } else {
        seed = Math.floor(Math.random() * 2147483647);
    }

    // Mulberry32 PRNG
    return function () {
        seed += 0x6d2b79f5;
        var t = seed;
        Math.imul = Math.imul || function (a, b) {
            var ah = (a >>> 16) & 0xffff;
            var al = a & 0xffff;
            var bh = (b >>> 16) & 0xffff;
            var bl = b & 0xffff;
            return (al * bl) + (((ah * bl + al * bh) << 16) >>> 0) | 0;
        };
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function getGCD(a, b) {
    while (b) {
        var t = b;
        b = a % b;
        a = t;
    }
    return Math.abs(a);
}

function getLCM(a, b) {
    if (a === 0 || b === 0) return 0;
    return Math.abs(a * b) / getGCD(a, b);
}
