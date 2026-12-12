// 纯函数形式的物品数据库查询逻辑，方便在不依赖 axios / 浏览器环境的情况下测试。

/**
 * 将堆栈名称解析为物品数据库中的键。
 * 部分 Mod 的名称使用 "mod:item|subtype"，生成数据库时会被写成 "mod:item_subtype"。
 * 找不到对应条目时返回 null。
 */
export function resolveItemKey(items, name) {
    if (!items || name === null || name === undefined) return null;
    const rawName = String(name);
    if (Object.prototype.hasOwnProperty.call(items, rawName)) return rawName;
    const normalizedName = rawName.replaceAll("|", "_");
    if (Object.prototype.hasOwnProperty.call(items, normalizedName)) {
        return normalizedName;
    }
    return null;
}

/**
 * 按真实 metadata 精确查找物品条目。
 *
 * 未收录的 metadata 默认返回 null，不回退到 metadata 0：GTNH 升级后新增的
 * metadata 若沿用 0 号条目，会显示成完全不同的物品（错误图标和错误译名）。
 *
 * 例外是数据里标记为“状态型”的物品（工具/护甲耐久、充能物品、流体容器）：
 * 这些物品的 damage 只表示状态，不改变物品种类，因此会使用最近/基础变体的
 * 图标和名称，避免显示占位图。调用方仍可用客户端 label 覆盖名称。
 */
export function getItemEntry(items, name, damage) {
    const key = resolveItemKey(items, name);
    if (!key) return null;
    const variants = items[key];
    if (!variants || typeof variants !== "object") return null;
    // 与旧逻辑保持一致：缺省 metadata 视为 0（OpenComputers 对物品始终会上报 damage）。
    const damageKey = String(damage === null || damage === undefined ? 0 : damage);
    const direct = variants[damageKey];
    if (direct) return direct;

    const fallback = items.__fallback__ && items.__fallback__[key];
    if (fallback === "nearest") {
        const target = Number(damageKey);
        let best = null;
        let bestDiff = Infinity;
        for (const candidate of Object.keys(variants)) {
            if (!/^\d+$/.test(candidate)) continue;
            const diff = Math.abs(Number(candidate) - target);
            if (diff < bestDiff || (diff === bestDiff && (best === null || Number(candidate) < Number(best)))) {
                best = candidate;
                bestDiff = diff;
            }
        }
        if (best === null) return null;
        // 耐久/充能值只是状态，保留同物品名称和图标，但不显示基础变体的数值 tooltip。
        return { ...variants[best], tooltip: [] };
    }
    if (fallback !== undefined) {
        const base = variants[String(fallback)] || variants["0"];
        if (!base) return null;
        // 流体容器：图标可复用基础变体，名称交给客户端实时 label，避免显示错误流体名。
        return { ...base, zh: "", tooltip: [] };
    }
    return null;
}

/**
 * 生成可读的兜底名称：优先使用客户端上报的 label，
 * label 缺失时退回 "name" 或 "name:damage"，避免界面出现空白标题。
 */
export function fallbackLabel(stack) {
    if (!stack) return "";
    if (stack.label) return stack.label;
    if (!stack.name) return "";
    return stack.damage === null || stack.damage === undefined
        ? String(stack.name)
        : `${stack.name}:${stack.damage}`;
}
