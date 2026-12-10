import axios from "axios";
import Setting from '@/utils/setting';
import { DEFAULT_ASSET_VERSION, buildAssetUrl } from '@/utils/assetVersion';


const itemUtil = {
    items: null,
    fluids: null,
    version: "2.9.0-beta-3",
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
        return obj && obj["name"] && obj.stackType !== "fluid" && obj["damage"] !== null;
    },

    isFluid: (obj) => {
        return obj && (obj.stackType === "fluid" || obj.name === "ae2fc:fluid_drop");
    },

    getItem(obj) {
        if (this.isItem(obj)) {
            const items = this.items;
            let name = obj["name"];
            if (!items[name]) {
                name = name.replaceAll("|", "_");
                if (!items[name]) return null;
            }
            let damage = (obj["damage"] ? obj["damage"] : 0) + "";
            let item = items[name][damage];
            return item ? item : items[name]["0"];
        }
        return null;
    },

    getName(item, originItem, data) {
        if (originItem.stackType === "fluid") {
            const fluid = this.fluids && this.fluids[originItem.name];
            return fluid && fluid.zh ? fluid.zh : originItem.label;
        }
        if (item) {
            let name = item && item.zh ? item.zh : originItem.label;
            if (originItem.name === "ae2fc:fluid_drop") {
                if (data && data.tag) {
                    try {
                        let tag = JSON.parse(data.tag);
                        let fluidId = tag.value.Fluid.value;
                        let fluids = this.fluids;
                        name = fluids[fluidId].zh;
                    } catch (err) {
                        name = originItem.label.replace("drop of ", "");
                    }
                } else {
                    name = originItem.label.replace("drop of ", "");
                }
            }
            if (originItem.name === 'minecraft:paper' && originItem.label !== 'Paper' && name === '纸') {
                name = `${name} (${originItem.label})`;
            }
            return name;
        }
        return originItem.label;
    },

    getItemIcon: (item) => {
        if (item && item.img_path) {
            return "img/items/" + item.img_path;
        }
        return "img/default.png";
    },

    getFluidIcon: (data) => {
        if (data) {
            if (data.stackType === "fluid" && data.name) {
                return "img/fluids/" + data.name + ".png";
            }
            // Legacy AE2FC fluid drop.
            if (data.tag) {
                try {
                    let tag = JSON.parse(data.tag);
                    let fluidId = tag.value.Fluid.value;
                    return "img/fluids/" + fluidId + ".png";
                } catch (err) {
                    return "img/default.png";
                }
            }
        }
        return "img/default.png";
    },
};

export default itemUtil;
