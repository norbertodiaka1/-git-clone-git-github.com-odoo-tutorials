import { expect, test } from "@odoo/hoot";
import { queryOne, waitFor, waitForNone } from "@odoo/hoot-dom";
import { contains, defineModels, models, onRpc } from "@web/../tests/web_test_helpers";
import {
    defineWebsiteModels,
    setupWebsiteBuilder,
} from "@website/../tests/builder/website_helpers";

defineWebsiteModels();

test("Focus shadow checkbox toggles the input-focus-shadow variable", async () => {
    class WebsiteAssets extends models.Model {
        _name = "website.assets";
        make_scss_customization(location, { "input-focus-shadow": value }) {
            queryOne(":iframe").documentElement.style.setProperty("--input-focus-shadow", value);
            expect.step(value);
        }
    }
    defineModels([WebsiteAssets]);
    onRpc("/website/theme_customize_bundle_reload", () => ({}));
    const { waitSidebarUpdated } = await setupWebsiteBuilder("", {
        styleContent: ":root { --input-focus-shadow: true; }",
    });
    const checkbox = "[data-label='Focus Shadow'] input";
    const openThemeTab = async () => {
        await contains("#theme-tab").click();
        await waitSidebarUpdated();
    };
    await openThemeTab();
    await waitFor(`${checkbox}:checked`);

    await contains(checkbox).click();
    await expect.waitForSteps(["false"]);
    await waitForNone(".o_builder_disabled");
    await openThemeTab();
    await waitFor(`${checkbox}:not(:checked)`);

    await contains(checkbox).click();
    await expect.waitForSteps(["true"]);
    await waitForNone(".o_builder_disabled");
    await openThemeTab();
    await waitFor(`${checkbox}:checked`);
});
