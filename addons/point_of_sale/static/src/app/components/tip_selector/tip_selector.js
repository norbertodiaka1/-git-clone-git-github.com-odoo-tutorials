import { Component, onWillUnmount, t, untrack, useEffect, useProps } from "@odoo/owl";
import { _t } from "@web/core/l10n/translation";
import { localization } from "@web/core/l10n/localization";
import { useService } from "@web/core/utils/hooks";
import { PriceFormatter } from "@point_of_sale/app/components/price_formatter/price_formatter";
import { NumberPopup } from "@point_of_sale/app/components/popups/number_popup/number_popup";

export class TipSelector extends Component {
    static template = "point_of_sale.TipSelector";
    static components = { PriceFormatter };

    props = useProps({
        title: t.string(),
        class: t.string().optional(),
        onBack: t.function().optional(),
        overallAmount: t.string(),
        tipSubText: t.string(),
        percentageTips: t.array(t.object({ percentage: t.string(), amount: t.string() })),
        selectedPercentage: t.string().optional(),
        inputValue: t.or([t.string(), t.number()]),
        currencySymbol: t.string(),
        disabled: t.boolean().optional(),
        onSelect: t.function(),
        onInput: t.function(),
        onNoTip: t.function(),
        onSettle: t.function(),
    });

    setup() {
        this.dialog = useService("dialog");
        // Disabled once either side settles: the amount can no longer change.
        useEffect(() => {
            if (this.props.disabled) {
                untrack(() => this.closeTipNumpad?.());
            }
        });
        onWillUnmount(() => this.closeTipNumpad?.());
    }

    openTipNumpad() {
        const { decimalPoint } = localization;
        this.closeTipNumpad = this.dialog.add(
            NumberPopup,
            {
                title: _t("Tip Amount"),
                startingValue: String(this.props.inputValue).replace(".", decimalPoint),
                formatDisplayedValue: (value) => `${value} ${this.props.currencySymbol}`,
                // The numpad uses the localized decimal point, the tip amount a dot.
                getPayload: (value) => this.props.onInput(value.replace(decimalPoint, ".")),
            },
            { onClose: () => (this.closeTipNumpad = null) }
        );
    }

    get canSettle() {
        return Boolean(this.props.selectedPercentage || this.props.inputValue);
    }
}
