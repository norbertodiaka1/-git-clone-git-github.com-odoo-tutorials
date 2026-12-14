import { patch } from "@web/core/utils/patch";
import { ControlButtons } from "@point_of_sale/app/screens/product_screen/control_buttons/control_buttons";
import { SelectCreateDialog } from "@web/views/view_dialogs/select_create_dialog";
import { _t } from "@web/core/l10n/translation";

patch(ControlButtons.prototype, {
    onClickQuotation() {
        const context = {};
        if (this.partner) {
            context["search_default_partner_id"] = this.partner.id;
        }

<<<<<<< d373d0f9143fb07baf7585ff65daada9ba3193f3
        let domain = [...this.pos.config._sale_order_payable_domain];
||||||| 41bdfcb97a1ed14d6475b6c171b7acf308a41771
        let domain = [
            ["state", "!=", "cancel"],
            ["invoice_status", "!=", "invoiced"],
            ["currency_id", "=", this.pos.currency.id],
            // A down payment still has to be deducted when settling the order, and
            // amount_unpaid is floored at 0 so zero/negative orders must be kept too
            "|",
            "|",
            ["amount_unpaid", ">", 0],
            ["amount_total", "<=", 0],
            ["order_line.is_downpayment", "=", true],
        ];
=======
        let domain = [
            ["state", "!=", "cancel"],
            ["invoice_status", "!=", "invoiced"],
            ["currency_id", "=", this.pos.currency.id],
            // A down payment still has to be deducted when settling the order, and
            // amount_unpaid is floored at 0 so zero/negative orders must be kept too
            "|",
            "|",
            ["amount_unpaid", ">", 0],
            ["amount_total", "<=", 0],
            "&",
            ["order_line.is_downpayment", "=", true],
            ["order_line.qty_to_invoice", "<", 0],
        ];
>>>>>>> 9d08c7241c0153eedc7bea827636595fff6f06b4

        const saleOrderIds = this.pos
            .getOrder()
            ?.lines?.map((l) => l.sale_order_origin_id?.id)
            .filter(Boolean);
        if (saleOrderIds?.length) {
            domain = [...domain, ["id", "not in", saleOrderIds]];
        }

        this.dialog.add(SelectCreateDialog, {
            title: _t("Quotation / Order"),
            resModel: "sale.order",
            noCreate: true,
            multiSelect: false,
            domain,
            context: context,
            onSelected: async (resIds) => {
                await this.pos.onClickSaleOrder(resIds[0]);
            },
        });
    },
});
