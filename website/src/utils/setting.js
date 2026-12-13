import { DEFAULT_ASSET_VERSION, resolveAssetVersion } from './assetVersion.js';

function Setting() {
    this.defaultConfigItems = [
        { type: 'title', title: '后端设置'},
        { name: '服务端地址', field: 'backendUrl', type: 'input', placeholder: '留空则与当前网页同源', defaultValue: '', trim: true, describe: (value) => value && String(value).trim() ? '' : '留空时请求当前网页所在的站点，由站点反向代理转发到后端' },
        { name: '服务端令牌', field: 'token', type: 'password', placeholder: 'Token', defaultValue: '' },
        { type: 'title', title: '基础设置'},
        { name: '页面标题', field: 'pageTitle', type: 'input', placeholder: 'Title', defaultValue: 'GTNH赛博监工' },
        { name: '数字格式化', field: 'numberFormatting', type: 'segmented', options: ['原始', '千分', '简化'], defaultValue: '简化' },
        { name: '启用监控页面', field: 'showMoniter', type: 'checkbox', tooltip: '选择此选项后，可以显示监控信息<br/>必须在OC客户端中启用并配置moniter插件！', defaultValue: false },
        { name: '液滴显示流体图片', field: 'showFluid', type: 'checkbox', defaultValue: true },
        { name: '下单后刷新CPU', field: 'refreshCPU', type: 'checkbox', tooltip: '选择此选项后，在下单结束会同时返回CPU信息（临时，刷新后清除）<br/>当需要频繁下单或CPU信息量较大时谨慎选择！', defaultValue: false },
        { type: 'title', title: '其他设置'},
        { name: '启用任务数据压缩', field: 'useTaskGzip', type: 'checkbox', tooltip: '选择此选项后，返回压缩后的任务结果数据<br/>可能会增加计算负担<br/>当任务结果数据量较大时，建议开启此选项', defaultValue: false },
        { name: '启用物品数据压缩', field: 'useGzip', type: 'checkbox', tooltip: '选择此选项后，会请求压缩后的物品数据文件（包含物品中文名等）<br/>可以大幅度减少请求时间，但可能会增加计算负担<br/>当你的代理服务器(例如nginx)启用了gzip压缩，请关闭此选项', defaultValue: false },
        { name: '自定义数据源', field: 'resourceUrl', type: 'input', placeholder: '数据文件的URL地址目录，用于加载物品数据', defaultValue: '' },
        {
            name: '数据文件版本',
            field: 'assetVersion',
            type: 'input',
            placeholder: `默认 ${DEFAULT_ASSET_VERSION}；也可填写 GTNH292`,
            defaultValue: DEFAULT_ASSET_VERSION,
            // 数据文件命名规则固定为 items_GTNH<key>.json / fluids_GTNH<key>.json
            validate: (value) => resolveAssetVersion(value).error,
            trim: true,
            describe: (value) => {
                const resolved = resolveAssetVersion(value);
                if (!resolved.valid) return '';
                const suffix = resolved.mode === 'default' ? '（默认值）' : '';
                return `将请求 items_GTNH${resolved.key}.json / fluids_GTNH${resolved.key}.json${suffix}；开启压缩后为 .json.gz`;
            },
            tooltip: "按 GTNH 版本号（如 2.9.2 -> GTNH292）或直接填写文件名中的 key（如 GTNH292）定位数据文件<br/>仓库内置 2.9.2 与 2.8.0 数据；填写其他版本时需自行提供对应文件，否则会加载失败",
        },
    ];
}

Setting.prototype.getAll = function() {
    const initialConfigValues = {};
    this.defaultConfigItems.forEach(config => {
        const savedValue = localStorage.getItem(config.field);
        initialConfigValues[config.field] = savedValue === null
            ? config.defaultValue
            : (config.type === 'checkbox' ? savedValue === 'true' : savedValue);
    });
    return initialConfigValues;
};

Setting.prototype.get = function(key) {
    for (const config of this.defaultConfigItems) {
        if (config.field === key) {
            const savedValue = localStorage.getItem(key);
            return savedValue === null
                ? config.defaultValue
                : (config.type === 'checkbox' ? savedValue === 'true' : savedValue);
        }
    }
    return undefined;
};

Setting.prototype.set = function(key, value) {
    localStorage.setItem(key, value);
};

export default new Setting();
