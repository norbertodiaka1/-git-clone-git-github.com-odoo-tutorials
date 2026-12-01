import { signal } from "@odoo/owl";
import { Model } from "@web/model/model";

export class BannerModel extends Model {
    setup({ archInfo }) {
        this.archInfo = archInfo;
        this._data = signal({});
        this._config = signal({});
        this._loadId = 0;
    }

    get data() {
        return this._data();
    }

    get config() {
        return this._config();
    }

    setData(data) {
        this._data.set({ ...this._data(), ...data });
    }

    /**
     * @param {Object} [params] keyword arguments of the data method, added to
     *   the ones given by the previous calls
     */
    async load(params) {
        this._config.set({ ...this._config(), ...params });
        const { context, domain, resModel } = this.env.searchModel;
        const loadId = ++this._loadId;
        const cache = {
            type: "disk",
            update: "always",
            callback: (result, hasChanged) => {
                if (hasChanged && loadId === this._loadId) {
                    this._data.set(result);
                }
            },
        };
        const args = [this.env.model?.domain ?? domain];
        this._data.set(
            await this.orm
                .cache(cache)
                .call(resModel, this.archInfo.dataMethod, args, { context, ...this.config })
        );
    }
}
