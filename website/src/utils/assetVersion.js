/**
 * GTNH 物品 / 流体数据文件版本解析。
 *
 * 数据文件命名规则固定为：
 *   items_GTNH<key>.json
 *   fluids_GTNH<key>.json
 *
 * 设置项 `assetVersion` 支持两种写法：
 *   - 真实版本号：2.8.0 -> key 280（即 GTNH280），2.9.0-beta-3 -> key 290
 *   - 直接给文件名中的 key：GTNH280、280、GTNH280-hotfix 等
 *
 * 默认值保持为 2.8.0（GTNH280），与仓库内置的数据文件一致。
 * 选择更高的版本不会自动获得对应数据，需要用户自行提供对应文件。
 */

export const DEFAULT_ASSET_VERSION = "2.8.0";
export const DEFAULT_ASSET_KEY = "280";

const VERSION_PATTERN = /^[vV]?(\d+)\.(\d+)\.(\d+)(?:[-+][0-9A-Za-z.-]+)?$/;
const DIRECT_KEY_PATTERN = /^(?:GTNH)?([0-9A-Za-z][0-9A-Za-z._+-]*)$/i;
const DOTTED_VERSION_PATTERN = /^[vV]?\d+(?:\.\d+)+$/;
const FORBIDDEN_CHARACTERS = /[\\/\s?#%&=]/;

function invalid(input, error) {
    return {
        input,
        valid: false,
        mode: "invalid",
        key: "",
        normalized: "",
        error,
    };
}

/**
 * 解析设置中填写的数据文件版本。
 *
 * @param {string|undefined|null} raw 用户填写的内容
 * @returns {{input: string, valid: boolean, mode: "default"|"version"|"key"|"invalid",
 *            key: string, normalized: string, error: string}}
 */
export function resolveAssetVersion(raw) {
    const input = raw === undefined || raw === null ? "" : String(raw).trim();
    if (input === "") {
        return {
            input,
            valid: true,
            mode: "default",
            key: DEFAULT_ASSET_KEY,
            normalized: `GTNH${DEFAULT_ASSET_KEY}`,
            error: "",
        };
    }

    if (FORBIDDEN_CHARACTERS.test(input)) {
        return invalid(input, "数据文件版本不能包含空格、斜杠、问号等特殊字符");
    }
    if (input.includes("..")) {
        return invalid(input, "数据文件版本不能包含 \"..\"");
    }
    if (/^gtnh$/i.test(input)) {
        return invalid(input, "请填写 GTNH 后面的部分，例如 GTNH280 或 2.8.0");
    }

    const versionMatch = input.match(VERSION_PATTERN);
    if (versionMatch) {
        const key = `${versionMatch[1]}${versionMatch[2]}${versionMatch[3]}`;
        return {
            input,
            valid: true,
            mode: "version",
            key,
            normalized: `GTNH${key}`,
            error: "",
        };
    }
    if (DOTTED_VERSION_PATTERN.test(input)) {
        return invalid(input, "版本号格式应为 x.y.z，例如 2.8.0；也可以直接填写 GTNH280");
    }

    const keyMatch = input.match(DIRECT_KEY_PATTERN);
    if (!keyMatch) {
        return invalid(input, "无法识别的版本格式，请填写 2.8.0 这样的版本号或 GTNH280 这样的文件名 key");
    }
    return {
        input,
        valid: true,
        mode: "key",
        key: keyMatch[1],
        normalized: `GTNH${keyMatch[1]}`,
        error: "",
    };
}

/**
 * 拼出实际请求的数据文件地址。
 *
 * @param {{resourceUrl?: string, version?: string, useGzip?: boolean, file: "items"|"fluids"}} options
 * @returns {{valid: boolean, url: string, resolved: object, error: string}}
 */
export function buildAssetUrl({ resourceUrl, version, useGzip, file }) {
    const resolved = resolveAssetVersion(version);
    if (!resolved.valid) {
        return { valid: false, url: "", resolved, error: resolved.error };
    }
    const prefix = file === "fluids" ? "fluids" : "items";
    const rawResourceUrl = resourceUrl === undefined || resourceUrl === null ? "" : String(resourceUrl).trim();
    // 与旧版本保持一致：为空时退化为站点根目录/相对路径；同时容忍用户多写的末尾斜杠。
    const directory = rawResourceUrl.replace(/\/+$/, "");
    const url = `${directory}/${prefix}_GTNH${resolved.key}.json${useGzip ? ".gz" : ""}`;
    return { valid: true, url, resolved, error: "" };
}
