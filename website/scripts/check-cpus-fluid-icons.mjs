// Deterministic checks for fluid icons in the CPU page.
// Runs with plain Node (no test framework configured in this repo).
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const websiteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(websiteRoot, rel), 'utf8');
const exists = (rel) => existsSync(path.join(websiteRoot, rel));

const failures = [];
const check = (name, ok, detail = '') => {
    if (ok) {
        console.log(`PASS ${name}`);
    } else {
        failures.push(`${name}${detail ? `: ${detail}` : ''}`);
        console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
    }
};

const itemsSource = read('src/utils/items.js');
const cpusSource = read('src/pages/Cpus.vue');

// 1. The fallback icon must point at a file that actually ships in public/.
const defaultIcon = itemsSource.match(/const DEFAULT_ICON\s*=\s*"([^"]+)"/)?.[1];
check('items.js declares DEFAULT_ICON', Boolean(defaultIcon));
if (defaultIcon) {
    check(`default icon asset exists (${defaultIcon})`, exists(path.join('public', defaultIcon)));
}
check('getItemIcon falls back to DEFAULT_ICON', /getItemIcon[\s\S]*?return DEFAULT_ICON;/.test(itemsSource));
check('getFluidIcon does not reference the old img/default.png', !/img\/default\.png/.test(itemsSource));

// 2. The CPU page must route icons through isFluid + getFluidIcon.
const helper = cpusSource.match(/getItemImage\(item, resolvedItem\)\s*\{[\s\S]*?\n\s{8}\}/)?.[0] || '';
check('Cpus.vue defines getItemImage', Boolean(helper));
check('getItemImage uses itemUtil.isFluid', helper.includes('itemUtil.isFluid(item)'));
check('getItemImage uses itemUtil.getFluidIcon', helper.includes('itemUtil.getFluidIcon(item)'));
check(
    'parseItemStack/parseOutputItem use getItemImage',
    (cpusSource.match(/this\.getItemImage\(/g) || []).length >= 4
);
check(
    'Cpus.vue no longer resolves stack images with getItemIcon(item_)',
    !/getItemIcon\(item_\)/.test(cpusSource)
);

// 3. Fluid icon convention: img/fluids/<fluid id>.png, id comes from the fluids db.
const fluids = JSON.parse(read('public/fluids_GTNH280.json'));
const sampleFluidId = 'water';
check(`fluids db contains "${sampleFluidId}"`, Boolean(fluids[sampleFluidId]));
check(
    `fluid icon exists for "${sampleFluidId}"`,
    exists(path.join('public', 'img', 'fluids', `${sampleFluidId}.png`))
);

if (failures.length) {
    console.error(`\n${failures.length} check(s) failed`);
    process.exit(1);
}
console.log('\nAll fluid icon checks passed');
