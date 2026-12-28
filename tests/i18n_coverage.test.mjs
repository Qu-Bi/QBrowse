import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const BUNDLES_DIR = path.join(ROOT, 'src', 'i18n', 'bundles');
const LANGS = ['en', 'pl', 'fr', 'de', 'es', 'pt', 'zh', 'ja', 'ru', 'it', 'uk', 'ko'];

function walkSourceFiles(dir) {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            out.push(...walkSourceFiles(full));
        } else if (/\.(jsx?|tsx?)$/.test(entry.name)) {
            out.push(full);
        }
    }
    return out;
}

function getNested(obj, dotPath) {
    let cur = obj;
    for (const part of dotPath.split('.')) {
        if (cur == null || typeof cur !== 'object' || !(part in cur)) return undefined;
        cur = cur[part];
    }
    return cur;
}

function flattenLeaves(obj, prefix = '', out = {}) {
    for (const [k, v] of Object.entries(obj)) {
        const full = prefix ? `${prefix}.${k}` : k;
        if (v !== null && typeof v === 'object' && !Array.isArray(v)) {
            flattenLeaves(v, full, out);
        } else {
            out[full] = v;
        }
    }
    return out;
}

function extractPlaceholders(str) {
    if (typeof str !== 'string') return [];
    const set = new Set();
    const re = /\{([a-zA-Z0-9_]+)\}/g;
    let m;
    while ((m = re.exec(str)) !== null) {
        set.add(m[1]);
    }
    return [...set].sort();
}

const bundles = {};
for (const lang of LANGS) {
    const filePath = path.join(BUNDLES_DIR, `${lang}.json`);
    assert.equal(fs.existsSync(filePath), true, `Missing bundle file: ${filePath}`);
    bundles[lang] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

const enLeaves = flattenLeaves(bundles.en);
const enKeys = Object.keys(enLeaves).sort();

console.log('Running i18n coverage & 12-locale parity tests...');

// 1. Every static t('key.path', ...) call in src/ resolves to a non-empty string in en.json
{
    const missing = [];
    const reWithArg = /(?<![a-zA-Z0-9_$.])t\(\s*(['"])([a-zA-Z0-9_.-]+)\1\s*([,+])/g;
    const reSolo = /(?<![a-zA-Z0-9_$.])t\(\s*(['"])([a-zA-Z0-9_.-]+)\1\s*\)/g;
    for (const f of walkSourceFiles(path.join(ROOT, 'src'))) {
        if (f.includes(`${path.sep}i18n${path.sep}`)) continue;
        const txt = fs.readFileSync(f, 'utf8');
        let m;
        while ((m = reWithArg.exec(txt)) !== null) {
            if (m[3] === '+') continue; // skip dynamic prefix concatenation
            const val = getNested(bundles.en, m[2]);
            if (typeof val !== 'string' || val.length === 0) {
                missing.push(`${m[2]} (${path.relative(ROOT, f)})`);
            }
        }
        while ((m = reSolo.exec(txt)) !== null) {
            const val = getNested(bundles.en, m[2]);
            if (typeof val !== 'string' || val.length === 0) {
                missing.push(`${m[2]} (${path.relative(ROOT, f)})`);
            }
        }
    }
    assert.deepEqual([...new Set(missing)], [], `Missing static t() keys in en.json:\n${[...new Set(missing)].join('\n')}`);
    console.log('  PASS: all static t() calls across src/ resolve to non-empty strings in en.json');
}

// 2. All 12 locale bundles share 100% identical leaf keys with non-empty values
{
    for (const lang of LANGS) {
        if (lang === 'en') continue;
        const leaves = flattenLeaves(bundles[lang]);
        const keys = Object.keys(leaves).sort();
        const missing = enKeys.filter((k) => !(k in leaves));
        const extra = keys.filter((k) => !(k in enLeaves));
        assert.deepEqual(missing, [], `${lang}.json is missing keys: ${missing.slice(0, 10).join(', ')}`);
        assert.deepEqual(extra, [], `${lang}.json has extra keys: ${extra.slice(0, 10).join(', ')}`);
        const empty = keys.filter((k) => typeof leaves[k] === 'string' && leaves[k].length === 0);
        assert.deepEqual(empty, [], `${lang}.json has empty string values: ${empty.slice(0, 10).join(', ')}`);
    }
    console.log(`  PASS: all 12 locale bundles match 100% (${enKeys.length} keys each, 0 missing, 0 extra)`);
}

// 3. Every {placeholder} in en.json is preserved across all 11 other locales
{
    const mismatches = [];
    for (const key of enKeys) {
        const expected = extractPlaceholders(enLeaves[key]);
        if (expected.length === 0) continue;
        for (const lang of LANGS) {
            if (lang === 'en') continue;
            const actual = extractPlaceholders(getNested(bundles[lang], key));
            if (JSON.stringify(expected) !== JSON.stringify(actual)) {
                mismatches.push(`${lang}.${key}: expected {${expected.join(',')}}, got {${actual.join(',')}}`);
            }
        }
    }
    assert.deepEqual(mismatches, [], `Placeholder mismatches:\n${mismatches.slice(0, 20).join('\n')}`);
    console.log('  PASS: all {placeholder} tokens match across all 12 locales');
}

console.log('3 i18n coverage tests passed.');
