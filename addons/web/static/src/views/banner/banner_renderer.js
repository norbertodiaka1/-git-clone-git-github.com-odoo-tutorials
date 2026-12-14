import { Component, proxy, signal, t, usePlugin, useProps } from "@odoo/owl";
import { Domain } from "@web/core/domain";
import { evaluateBooleanExpr } from "@web/core/py_js/py";
import { useBus } from "@web/core/utils/hooks";
import { UIPlugin } from "@web/core/ui/ui_plugin";
import { getBasicEvalContext } from "@web/model/relational_model/utils";
import { BannerCompiler } from "@web/views/banner/banner_compiler";
import { BannerWidget } from "@web/views/banner/banner_widget";
import { ViewButton } from "@web/views/view_button/view_button";
import { useViewButtons } from "@web/views/view_button/view_button_hook";
import { useViewCompiler } from "@web/views/view_compiler";

export class BannerRenderer extends Component {
    static template = "web.BannerRenderer";
    static components = { BannerWidget, ViewButton };
    props = useProps({
        archInfo: t.object(),
        banner: t.object(),
    });

    rootRef = signal.ref();

    setup() {
        this.bannerArchInfo = this.props.archInfo;
        this.ui = usePlugin(UIPlugin);
        const templates = useViewCompiler(
            BannerCompiler,
            { banner: this.bannerArchInfo.xmlDoc },
            { recordExpr: "__comp__.bannerRecord" }
        );
        this.bannerTemplate = templates.banner;
        this.evaluateBooleanExpr = evaluateBooleanExpr;

        this.state = proxy({ activeFilters: this.getActiveFilters() });
        useBus(this.env.searchModel, "update", () => {
            this.state.activeFilters = this.getActiveFilters();
        });

        useViewButtons(this.rootRef, { reload: () => this.reload() });
    }

    /**
     * Fake "record" given to the ViewButtons of the banner, and used to
     * evaluate `invisible` attributes: there is no record, only the action
     * context and the data of the banner.
     */
    get bannerRecord() {
        const context = this.env.searchModel.context;
        const evalContext = { ...getBasicEvalContext({ context }), data: this.props.banner.data };
        return {
            context,
            evalContext,
            evalContextWithVirtualIds: evalContext,
            resIds: [],
            resModel: this.env.searchModel.resModel,
        };
    }

    get renderingContext() {
        return {
            data: this.props.banner.data,
            __comp__: Object.assign(Object.create(this), { this: this }),
        };
    }

    getActiveFilters() {
        const { query, searchItems } = this.env.searchModel;
        return query
            .map((queryElem) => searchItems[queryElem.searchItemId])
            .filter((item) => item.type === "filter")
            .map((item) => item.name);
    }

    hasFilters(filters) {
        const searchItems = Object.values(this.env.searchModel.searchItems);
        return filters.split(",").every((name) => searchItems.some((item) => item.name === name));
    }

    isActive(filters) {
        return filters.split(",").every((name) => this.state.activeFilters.includes(name));
    }

    reload() {
        return this.env.searchModel.search();
    }

    /**
     * @param {Object} options
     * @param {string} options.filters comma-separated names of search filters
     * @param {boolean} [options.clear]
     * @param {string} [options.exclusive]
     */
    onFilterClick({ filters, clear, exclusive }) {
        const names = filters.split(",");
        if (!this.isActive(filters)) {
            this.toggleFilters(names, { clear, exclusive });
        } else if (clear) {
            this.restoreDefaultFilters();
        } else {
            this.toggleFilters(names);
        }
    }

    restoreDefaultFilters() {
        const searchModel = this.env.searchModel;
        searchModel.blockNotification = true;
        searchModel.clearQuery();
        searchModel._activateDefaultSearchItems();
        searchModel.blockNotification = false;
        searchModel._notify();
    }

    /**
     * Toggle the search items named `names` (invisible filters included).
     *
     * @param {string[]} names
     * @param {Object} [options]
     * @param {boolean} [options.clear=false] clear the whole query first
     * @param {string} [options.exclusive] deactivate first the active filters
     *   whose domain has a condition on this field
     */
    toggleFilters(names, { clear = false, exclusive } = {}) {
        const searchModel = this.env.searchModel;
        const searchItems = Object.values(searchModel.searchItems).filter((item) =>
            names.includes(item.name)
        );
        searchModel.blockNotification = true;
        if (clear) {
            searchModel.clearQuery();
        } else if (exclusive) {
            const exclusiveIds = searchModel.query
                .map((queryElem) => queryElem.searchItemId)
                .filter((id) => {
                    const { domain } = searchModel.searchItems[id];
                    if (!domain) {
                        return false;
                    }
                    try {
                        return new Domain(domain).toList().some((cond) => cond[0] === exclusive);
                    } catch {
                        return false;
                    }
                });
            for (const id of exclusiveIds) {
                searchModel.toggleSearchItem(id);
            }
        }
        for (const item of searchItems) {
            searchModel.toggleSearchItem(item.id);
        }
        searchModel.blockNotification = false;
        searchModel._notify();
    }
}
