import axios from "axios";
import Setting from '@/utils/setting';
import { DEFAULT_ASSET_VERSION, buildAssetUrl } from '@/utils/assetVersion';
import { fallbackLabel, getItemEntry } from '@/utils/itemLookup.mjs';


// 兜底图标：仓库内已存在的 BetterQuesting 占位贴图，
// 用于代替并不存在的默认图标资源。
const DEFAULT_ICON = "img/items/betterquesting/placeholder~0.png";

const itemUtil = {
    items: null,
    fluids: null,
    version: "2.9.2",
    // The bundled lookup database is only used for translated names and icons.
    // Unknown 2.9 entries fall back to the live label returned by OpenComputers.
    itemsUrl: "",
    fluidsUrl: "",

    getAssetVersionInput() {
        const configured = Setting.get("assetVersion");
        if (configured === undefined || configured === null || configured === "") {
            return DEFAULT_ASSET_VERSION;
        }
        return configured;
    },

    loadAsset(file, progressCallback) {
        const dataKey = file === "fluids" ? "fluids" : "items";
        const urlKey = file === "fluids" ? "fluidsUrl" : "itemsUrl";
        if (this[dataKey]) {
            if (progressCallback) progressCallback(100);
            return;
        }

        const target = buildAssetUrl({
            resourceUrl: Setting.get("resourceUrl"),
            version: this.getAssetVersionInput(),
            useGzip: Setting.get("useGzip"),
            file: dataKey,
        });
        this[urlKey] = target.url;

        if (!target.valid) {
            // 配置非法，不发起请求，错误信息由调用方展示。
            console.error(`Invalid assetVersion setting when loading ${file}: ${target.error}`);
            if (progressCallback) progressCallback(-1, { url: "", error: target.error, configError: true });
            return;
        }

        axios.get(target.url, {
            onDownloadProgress: (event) => {
                if (event.lengthComputable) {
                    const percentCompleted = Math.min(99, Math.round((event.loaded / event.total) * 100));
                    if (progressCallback) progressCallback(percentCompleted);  // 更新进度
                }
            },
        }).then((res) => {
            // 响应码判断
            if (res.status !== 200) {
                console.error(`Error loading ${file}: ${res.status}`);
                if (progressCallback) progressCallback(-1, { url: target.url, error: `HTTP ${res.status}` });
                return;
            }
            if (!res.data || typeof res.data !== "object" || Array.isArray(res.data)) {
                console.error(`Error loading ${file}: unexpected response body`);
                if (progressCallback) progressCallback(-1, { url: target.url, error: "响应不是有效的 JSON 对象" });
                return;
            }
            this[dataKey] = res.data;
            if (progressCallback) progressCallback(100);
        }).catch((error) => {
            const status = error && error.response && error.response.status;
            const reason = status ? `HTTP ${status}` : ((error && error.message) || "网络错误");
            console.error(`Error loading ${file}:`, error);
            if (progressCallback) progressCallback(-1, { url: target.url, error: reason });
        });
    },

    loadItems(progressCallback) {
        this.loadAsset("items", progressCallback);
    },

    loadFluids(progressCallback) {
        this.loadAsset("fluids", progressCallback);
    },

    isItem: (obj) => {
        return obj && obj["name"] && obj.stackType !== "fluid" && obj.stackType !== "essentia" && obj["damage"] !== null;
    },

    isFluid: (obj) => {
        return obj && (obj.stackType === "fluid" || obj.name === "ae2fc:fluid_drop");
    },

    // GTNH 2.9 源质是独立的 stack type，name 为要素标签（如 aer），不能当作流体处理。
    isEssentia: (obj) => {
        return obj && obj.stackType === "essentia";
    },

    getItem(obj) {
        if (!this.isItem(obj)) return null;
        // 只按真实 metadata 精确匹配数据库。未收录的 metadata 返回 null，
        // 不再回退到 metadata 0，避免 GTNH 升级后新 metadata 显示成错误物品；
        // 调用方会使用客户端上报的真实 label 与默认图标兜底。
        return getItemEntry(this.items, obj["name"], obj["damage"]);
    },

    getName(item, originItem, data) {
        if (!originItem) return "";
        // 数据库未收录时使用客户端上报的真实 label，label 缺失时退回 name:damage。
        const label = fallbackLabel(originItem);
        if (originItem.stackType === "fluid") {
            const fluid = this.fluids && this.fluids[originItem.name];
            return fluid && fluid.zh ? fluid.zh : label;
        }
        if (item) {
            let name = item && item.zh ? item.zh : label;
            if (originItem.name === "ae2fc:fluid_drop") {
                if (data && data.tag) {
                    try {
                        let tag = JSON.parse(data.tag);
                        let fluidId = tag.value.Fluid.value;
                        let fluids = this.fluids;
                        name = fluids[fluidId].zh;
                    } catch (err) {
                        name = label.replace("drop of ", "");
                    }
                } else {
                    name = label.replace("drop of ", "");
                }
            }
            if (originItem.name === 'minecraft:paper' && originItem.label !== 'Paper' && name === '纸') {
                name = `${name} (${originItem.label})`;
            }
            return name;
        }
        return label;
    },

    getItemIcon: (item) => {
        if (item && item.img_path) {
            return "img/items/" + item.img_path;
        }
        return DEFAULT_ICON;
    },

    // 源质贴图本身是灰度遮罩，游戏运行时用 aspect 颜色染色；这里使用预着色的静态图标。
    // 图标内容变更时递增 v，绕过浏览器对 png 的长期缓存。
    getEssentiaIcon: (data) => {
        const tag = data && data.name ? String(data.name).toLowerCase() : "";
        const file = tag ? tag.replace(/[^a-z0-9_.-]/g, "_") : "_unknown";
        return "img/essentia/" + file + ".png?v=3";
    },

    getFluidIcon: (data) => {
        // ':' is illegal in Windows file names; the bundled fluid icons use '_'.
        const fluidFileName = (name) => String(name).replace(/[<>:"/\\|?*]/g, "_");
        if (data) {
            if (data.stackType === "fluid" && data.name) {
                return "img/fluids/" + fluidFileName(data.name) + ".png";
            }
            // Legacy AE2FC fluid drop.
            if (data.tag) {
                try {
                    let tag = JSON.parse(data.tag);
                    let fluidId = tag.value.Fluid.value;
                    return "img/fluids/" + fluidFileName(fluidId) + ".png";
                } catch (err) {
                    return DEFAULT_ICON;
                }
            }
        }
        return DEFAULT_ICON;
    },
};

export default itemUtil;
