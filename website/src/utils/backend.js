import Setting from '@/utils/setting';

/**
 * 解析后端地址。
 *
 * - 设置留空时返回空字符串，axios 会按“当前页面的源”发请求（同源，经站点反代转发）。
 * - 填了地址时去掉末尾多余的斜杠，避免拼出 `//api/...`。
 */
export function getBackendUrl() {
    const configured = Setting.get('backendUrl');
    if (configured === undefined || configured === null) return '';
    return String(configured).trim().replace(/\/+$/, '');
}

/**
 * 后端访问基地址，用于需要绝对地址的场景（如展示接口文档链接）。
 * 留空时退化为当前页面的 origin。
 */
export function getBackendBase() {
    const configured = getBackendUrl();
    if (configured) return configured;
    if (typeof window !== 'undefined' && window.location) {
        return window.location.origin;
    }
    return '';
}

/**
 * 接口文档地址。后端文档挂在 /api/docs，因此同源与自定义地址都走同一路径。
 */
export function getDocsUrl() {
    const base = getBackendBase();
    return base ? `${base}/api/docs` : '';
}

export default { getBackendUrl, getBackendBase, getDocsUrl };
