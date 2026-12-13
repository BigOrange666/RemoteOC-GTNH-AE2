import test from "node:test";
import assert from "node:assert/strict";

import {
    fallbackLabel,
    getItemEntry,
    resolveItemKey,
} from "../src/utils/itemLookup.mjs";

const items = {
    "minecraft:planks": {
        "0": { zh: "橡木木板", img_path: "minecraft/planks~0.png" },
        "1": { zh: "云杉木板", img_path: "minecraft/planks~1.png" },
    },
    "mod:item_subtype": {
        "0": { zh: "子类型", img_path: "mod/item_subtype~0.png" },
    },
    "mod:nozero": {
        "5": { zh: "五号", img_path: "mod/nozero~5.png" },
    },
    "mod:tool": {
        "0": { zh: "工具", img_path: "mod/tool~0.png" },
        "4000": { zh: "工具", img_path: "mod/tool~4000.png" },
        "8000": { zh: "工具", img_path: "mod/tool~8000.png" },
    },
    "mod:container": {
        "0": { zh: "容器", img_path: "mod/container~0.png" },
        "64": { zh: "容器", img_path: "mod/container~64.png" },
    },
    "__fallback__": {
        "mod:tool": "nearest",
        "mod:container": "0",
    },
};

test("命中的 metadata 返回对应条目", () => {
    assert.equal(getItemEntry(items, "minecraft:planks", 1).zh, "云杉木板");
});

test("字符串形式的 damage 与数字等价", () => {
    assert.equal(getItemEntry(items, "minecraft:planks", "1").zh, "云杉木板");
});

test("未知 metadata 不回退到 metadata 0", () => {
    // GTNH 2.9 新增的 metadata：不能显示成 0 号的橡木木板
    assert.equal(getItemEntry(items, "minecraft:planks", 42), null);
    assert.equal(getItemEntry(items, "mod:nozero", 0), null);
    assert.notEqual(getItemEntry(items, "minecraft:planks", 42), items["minecraft:planks"]["0"]);
});

test("耐久物品缺失 damage 时使用最近变体", () => {
    const entry = getItemEntry(items, "mod:tool", 3230);
    assert.equal(entry.img_path, "mod/tool~4000.png");
    assert.deepEqual(entry.tooltip, []);
    assert.equal(getItemEntry(items, "mod:tool", 7000).img_path, "mod/tool~8000.png");
});

test("流体容器缺失 damage 时使用基础变体", () => {
    const entry = getItemEntry(items, "mod:container", 200);
    assert.equal(entry.img_path, "mod/container~0.png");
    assert.equal(entry.zh, "");
    assert.deepEqual(entry.tooltip, []);
});

test("未标记为状态的物品仍保持精确匹配", () => {
    assert.equal(getItemEntry(items, "mod:nozero", 99), null);
});

test("未收录的物品名返回 null", () => {
    assert.equal(getItemEntry(items, "mod:unknown", 0), null);
});

test("物品库未加载时返回 null 而不是抛错", () => {
    assert.equal(getItemEntry(null, "minecraft:planks", 0), null);
    assert.equal(getItemEntry(undefined, "minecraft:planks", 0), null);
});

test("缺省 damage 按 metadata 0 处理，保持旧行为", () => {
    assert.equal(getItemEntry(items, "minecraft:planks").zh, "橡木木板");
    assert.equal(getItemEntry(items, "minecraft:planks", null).zh, "橡木木板");
});

test('名称中的 "|" 会归一化为 "_"', () => {
    assert.equal(resolveItemKey(items, "mod:item|subtype"), "mod:item_subtype");
    assert.equal(getItemEntry(items, "mod:item|subtype", 0).zh, "子类型");
});

test("fallbackLabel 优先真实 label，缺失时给出可读标识", () => {
    assert.equal(fallbackLabel({ name: "a:b", damage: 3, label: "真实名称" }), "真实名称");
    assert.equal(fallbackLabel({ name: "a:b", damage: 3 }), "a:b:3");
    assert.equal(fallbackLabel({ name: "a:b" }), "a:b");
    assert.equal(fallbackLabel(null), "");
});
