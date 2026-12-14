from odoo import models


class AccountEdiUBLPintMY(models.AbstractModel):
    """ Malaysian implementation of Peppol International (PINT) Billing, built on the PINT layer.

    Replaces the export of account.edi.xml.pint_my, which is built on Peppol BIS Billing 3.0:
    account.edi.xml.pint_my delegates its export to this model, unless the system parameter
    'l10n_my_ubl_pint.use_pint' is set to False.

    * PINT: https://docs.peppol.eu/poac/pint/pint/
    * PINT MY: https://docs.peppol.eu/poac/my/pint-my/
    """
    _name = 'account.edi.ubl_pint_my'
    _inherit = ['account.edi.ubl_pint']
    _description = "Malaysian implementation of Peppol International (PINT) model for Billing"

    def _export_invoice_filename(self, invoice):
        # OVERRIDE account_edi_ubl_cii
        return f"{invoice.name.replace('/', '_')}_pint_my.xml"

    def _get_customization_id(self, process_type='billing'):
        """ Specification identifier (IBT-024).

        https://docs.peppol.eu/poac/my/pint-my/bis/#profiles
        """
        if process_type == 'billing':
            return 'urn:peppol:pint:billing-1@my-1'
        return None

    # -------------------------------------------------------------------------
    # EXPORT: Templates
    # -------------------------------------------------------------------------

    def _fill_document_values_credit_note(self, vals):
        # EXTENDS account.edi.ubl
        super()._fill_document_values_credit_note(vals)
        # The base does not call this hook for credit notes on 18.0.
        self._ubl_add_billing_reference_nodes(vals)

    def _ubl_add_customization_id_node(self, vals):
        # EXTENDS account.edi.ubl
        super()._ubl_add_customization_id_node(vals)
        vals['document_node']['cbc:CustomizationID']['_text'] = self._get_customization_id()

    def _ubl_default_tax_category_grouping_key(self, base_line, tax_data, vals, currency):
        """ Malaysian tax category codes (aligned-ibrp-cl-01-my): SA, SE, E and O.

        https://docs.peppol.eu/poac/my/pint-my/bis/#_tax_category_code
        """
        # EXTENDS account.edi.ubl_pint

        # Untaxed lines are common in Malaysia (see '_export_document_node_constraints'): no tax category for them.
        if not tax_data:
            return

        grouping_key = super()._ubl_default_tax_category_grouping_key(base_line, tax_data, vals, currency)
        if not grouping_key:
            return

        # If a business is not registered for SST and/or TTx, the business is not allowed to charge sales tax,
        # service tax or tourism tax in the e-Invoice.
        # In this case, the tax category code should be 'O' (Outside scope of tax).
        # For now, we do not properly support Tourism tax (TTx) due to a lack of clarity on the subject.
        supplier = vals['supplier']
        if not supplier.sst_registration_number:
            grouping_key['tax_category_code'] = 'O'
        elif tax_data['tax'].amount != 0:
            grouping_key['tax_category_code'] = 'SE' if tax_data['tax'].tax_scope == 'service' else 'SA'
        else:
            grouping_key['tax_category_code'] = 'E'

        # [aligned-ibrp-047] Malaysian tax categories belong to the VAT scheme.
        grouping_key['scheme_id'] = 'VAT'
        return grouping_key

    def _ubl_add_tax_totals_nodes(self, vals):
        """ [ibr-053] The invoice total tax amount (ibt-110) is mandatory, even without any tax. """
        # EXTENDS account.edi.ubl_pint
        super()._ubl_add_tax_totals_nodes(vals)
        nodes = vals['document_node']['cac:TaxTotal']
        if not nodes:
            nodes.append(self._ubl_get_tax_total_node(vals, {
                'currency': vals['currency_id'],
                'amount': 0.0,
                'subtotals': {},
            }))

    def _ubl_add_line_allowance_charge_nodes(self, vals):
        """ Add the discount of the line as its allowance: cac:InvoiceLine/cac:AllowanceCharge (IBG-27). """
        # EXTENDS account.edi.ubl
        super()._ubl_add_line_allowance_charge_nodes(vals)
        self._ubl_add_line_allowance_charge_nodes_for_discount(vals)

    def _ubl_add_party_tax_scheme_nodes(self, vals):
        """ Seller/Buyer tax identifier (IBT-031/IBT-048): the SST registration number, 'NA' when not registered.

        - PINT MY BIS 4.6: the 'VAT' tax scheme stands for Malaysia's SST and TTx.

        https://docs.peppol.eu/poac/my/pint-my/bis/
        """
        # EXTENDS account.edi.ubl_pint
        super()._ubl_add_party_tax_scheme_nodes(vals)
        commercial_partner = vals['party_vals']['partner'].commercial_partner_id
        if commercial_partner.country_code == 'MY':
            vals['party_node']['cac:PartyTaxScheme'] = [{
                'cbc:CompanyID': {'_text': commercial_partner.sst_registration_number or 'NA'},
                'cac:TaxScheme': {
                    'cbc:ID': {'_text': 'VAT'},
                },
            }]

    def _ubl_add_accounting_supplier_party_tax_scheme_nodes(self, vals):
        """ Seller tax registration identifier (IBT-032): the TIN, only when set.

        - ibr-04-my: the supplier's TIN is in a PartyTaxScheme whose scheme is not 'VAT' (or in a
          PartyIdentification without schemeID). PINT MY BIS 4.6.2 uses 'GST' as that scheme.
        - PINT MY BIS 4.6.3: 'NA' is only allowed for the SST registration number, never for the TIN,
          so a missing TIN is reported by '_export_document_node_constraints' instead.

        https://docs.peppol.eu/poac/my/pint-my/bis/
        """
        # EXTENDS account.edi.ubl_pint
        super()._ubl_add_accounting_supplier_party_tax_scheme_nodes(vals)
        commercial_partner = vals['party_vals']['partner'].commercial_partner_id
        if commercial_partner.country_code == 'MY' and commercial_partner.vat:
            vals['party_node']['cac:PartyTaxScheme'].append({
                'cbc:CompanyID': {'_text': commercial_partner.vat},
                'cac:TaxScheme': {
                    'cbc:ID': {'_text': 'GST'},
                },
            })

    # -------------------------------------------------------------------------
    # EXPORT: Constraints
    # -------------------------------------------------------------------------

    def _export_document_node_constraints(self, vals):
        # EXTENDS account.edi.ubl_pint
        constraints = super()._export_document_node_constraints(vals)

        # A tax category "Outside of tax scope" can only have an amount of 0.
        for tax_total_node in vals['document_node']['cac:TaxTotal']:
            for tax_subtotal_node in tax_total_node['cac:TaxSubtotal']:
                if any(
                    tax_category_node['cbc:ID']['_text'] == 'O'
                    and not tax_subtotal_node['_currency'].is_zero(tax_subtotal_node['cbc:TaxAmount']['_text'])
                    for tax_category_node in tax_subtotal_node['cac:TaxCategory']
                ):
                    constraints['peppol_my_sst_registration'] = self.env._(
                        "If your business is registered for SST, please provide your registration number in your company details.\n"
                        "Otherwise, you are not allowed to charge sales or services taxes in the e-Invoice."
                    )

        # [IBR-04-MY] An Invoice shall have the Supplier's TIN (ibt-032).
        supplier_party = vals['document_node']['cac:AccountingSupplierParty']['cac:Party']
        if not (
            any(
                node['cac:TaxScheme']['cbc:ID']['_text'] != 'VAT' and node['cbc:CompanyID']['_text']
                for node in supplier_party.get('cac:PartyTaxScheme') or []
            )
            or any(
                (node.get('cbc:ID') or {}).get('_text') and not node['cbc:ID'].get('schemeID')
                for node in supplier_party.get('cac:PartyIdentification') or []
            )
        ):
            constraints['ibr_04_my_seller_tin_required'] = self.env._(
                "The TIN of %(partner)s is missing: set it in its Tax ID [IBR-04-MY].",
                partner=vals['supplier'].display_name,
            )

        # Untaxed lines are common in Malaysia: sales tax is only charged by registered manufacturers, and
        # service tax only on taxable services by registered providers. An untaxed service is thus valid too.
        constraints.pop('tax_on_line', None)

        return constraints
