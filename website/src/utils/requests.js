import axios from 'axios';
import Setting from '@/utils/setting';
import { getBackendUrl } from '@/utils/backend';


class Requests {
    constructor() {
        this.axiosInstance = axios.create({
            // 留空表示同源：请求直接发往当前站点，由站点反向代理转发到后端。
            baseURL: getBackendUrl(),
            headers: {
                'x-server-token': Setting.get('token'),
            },
        });
    }

    get(url, params = {}) {
        return this.axiosInstance.get(url, { params });
    }

    post(url, data = {}) {
        return this.axiosInstance.post(url, data);
    }

}

export default new Requests();
