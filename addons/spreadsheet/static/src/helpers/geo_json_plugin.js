import { Plugin, usePlugin } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { ORM } from "@web/core/orm_plugin";
import { services } from "@web/core/services";

const diacriticalMarksRegex = /[\u0300-\u036f]/g;
const stateNameRegex = /(.*?)(\(.*\))?$/;

/** Put the feature name in lowercase and remove the accents */
function normalizeFeatureName(name) {
    return name.normalize("NFD").replace(diacriticalMarksRegex, "").toLowerCase();
}

export class GeoJsonPlugin extends Plugin {
    #orm = usePlugin(ORM);

    #geoJsonPromises = new Map();
    #geoJsonCache = new Map();
    #usaStatesMapping;
    #countriesMapping;
    #countriesMappingPromise;
    #usStatesMappingPromise;

    getAvailableRegions() {
        return [
            { id: "world", label: _t("World"), defaultProjection: "mercator" },
            { id: "africa", label: _t("Africa"), defaultProjection: "mercator" },
            { id: "asia", label: _t("Asia"), defaultProjection: "mercator" },
            { id: "europe", label: _t("Europe"), defaultProjection: "mercator" },
            {
                id: "north_america",
                label: _t("North America"),
                defaultProjection: "conicConformal",
            },
            { id: "usa", label: _t("United States"), defaultProjection: "albersUsa" },
            { id: "south_america", label: _t("South America"), defaultProjection: "mercator" },
            { id: "oceania", label: _t("Oceania"), defaultProjection: "mercator" },
        ];
    }

    getAlternativeRegions(initialRegion) {
        switch (initialRegion) {
            case "world":
            case undefined:
                return this.getAvailableRegions().filter(({ id }) => id !== "usa");
            default:
                return [];
        }
    }

    async getTopoJson(region) {
        const [topoJson] = await this.#getRegionAndFetchMapping(region);
        return topoJson;
    }

    geoFeatureNameToId(region, name) {
        if (region === "usa") {
            // State display names are appended with the country in odoo (e.g. "California (US)").
            const match = name.match(stateNameRegex);
            if (match) {
                name = match[1].trim();
            }
        }
        name = normalizeFeatureName(name);
        const mapping = region === "usa" ? this.#usaStatesMapping : this.#countriesMapping;
        return mapping?.[name];
    }

    isRegionAvailable(region) {
        const mapping = region === "usa" ? this.#usaStatesMapping : this.#countriesMapping;
        return mapping ? Object.keys(mapping).length > 0 : true;
    }

    async #getRegionAndFetchMapping(region) {
        const featurePromise = this.#fetchJsonFromServer(`/spreadsheet/static/topojson/${region}.topo.json`);
        const mappingPromise = region === "usa" ? this.#getUsaStatesMapping() : this.#getCountriesMapping();
        return Promise.all([featurePromise, mappingPromise]);
    }

    async #fetchJsonFromServer(url) {
        if (this.#geoJsonCache.has(url)) {
            return this.#geoJsonCache.get(url);
        }
        if (this.#geoJsonPromises.has(url)) {
            return this.#geoJsonPromises.get(url);
        }

        const promise = fetch(url, { method: "GET" })
            .then((res) => res.json())
            .then((geoJson) => {
                this.#geoJsonCache.set(url, geoJson);
                this.#geoJsonPromises.delete(url);
                return geoJson;
            })
            .catch((e) => {
                console.error(e);
                this.#geoJsonCache.set(url, { type: "FeatureCollection", features: [] });
                this.#geoJsonPromises.delete(url);
                return this.#geoJsonCache.get(url);
            });

        this.#geoJsonPromises.set(url, promise);
        return promise;
    }

    async #getUsaStatesMapping() {
        if (this.#usaStatesMapping) {
            return this.#usaStatesMapping;
        }
        if (this.#usStatesMappingPromise) {
            return this.#usStatesMappingPromise;
        }
        this.#usStatesMappingPromise = this.#orm
            .searchRead("res.country.state", [["country_id.code", "=", "US"]], ["name", "code"])
            .then((usStates) => {
                const mapping = {};
                for (const state of usStates) {
                    mapping[normalizeFeatureName(state.name)] = state.code;
                    mapping[normalizeFeatureName(state.code)] = state.code;
                }
                this.#usaStatesMapping = mapping;
                this.#usStatesMappingPromise = undefined;
                return mapping;
            })
            .catch((e) => {
                console.error(e);
                this.#usaStatesMapping = {};
                this.#usStatesMappingPromise = undefined;
                return {};
            });
        return this.#usStatesMappingPromise;
    }

    async #getCountriesMapping() {
        if (this.#countriesMapping) {
            return this.#countriesMapping;
        }
        if (this.#countriesMappingPromise) {
            return this.#countriesMappingPromise;
        }
        this.#countriesMappingPromise = this.#orm
            .searchRead("res.country", [], ["name", "code"])
            .then((resCountries) => {
                const mapping = {};
                for (const country of resCountries) {
                    mapping[normalizeFeatureName(country.name)] = country.code;
                    mapping[normalizeFeatureName(country.code)] = country.code;
                }
                this.#countriesMapping = mapping;
                this.#countriesMappingPromise = undefined;
                return mapping;
            })
            .catch((e) => {
                console.error(e);
                this.#countriesMapping = {};
                this.#countriesMappingPromise = undefined;
                return {};
            });

        return this.#countriesMappingPromise;
    }
}

services.add(GeoJsonPlugin);
