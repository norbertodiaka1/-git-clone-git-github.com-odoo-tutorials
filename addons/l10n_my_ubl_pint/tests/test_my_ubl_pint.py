# Part of Odoo. See LICENSE file for full copyright and licensing details.
from datetime import datetime

from freezegun import freeze_time

from odoo import Command
from odoo.addons.account.tests.common import AccountTestInvoicingCommon
from odoo.tools import file_open
from odoo.tests import tagged


@tagged('post_install_l10n', 'post_install', '-at_install')
class TestMyUBLPint(AccountTestInvoicingCommon):

    @classmethod
    @AccountTestInvoicingCommon.setup_country('my')
    def setUpClass(cls):
        super().setUpClass()
        cls.env['ir.config_parameter'].set_param('account_edi_ubl_cii.use_new_dict_to_xml_helpers', 'False')

        cls.other_currency = cls.setup_other_currency('EUR')

        # TIN number is required
        cls.company_data['company'].partner_id.write({
            'vat': 'C2584563200',
            'state_id': cls.env.ref('base.state_my_jhr').id,
            'street': 'that one street, 5',
            'city': 'Main city',
            'phone': '+60123456789',
            'peppol_eas': '0230',
            'peppol_endpoint': 'C2584563200',
        })
        cls.partner_a.write({
            'vat': 'C2584563201',
            'country_id': cls.env.ref('base.my').id,
            'state_id': cls.env.ref('base.state_my_jhr').id,
            'street': 'that other street, 3',
            'city': 'Main city',
            'phone': '+60123456786',
            'peppol_eas': '0230',
            'peppol_endpoint': 'C2584563201',
        })

        cls.fakenow = datetime(2024, 7, 15, 10, 00, 00)
        cls.startClassPatcher(freeze_time(cls.fakenow))

    def test_invoice_no_taxes(self):
        self.env['ir.config_parameter'].set_param('l10n_my_ubl_pint.use_pint', 'False')
        invoice = self.init_invoice('out_invoice', products=self.product_a, taxes=[])
        invoice.action_post()

        actual_xml, errors = self.env['account.edi.xml.pint_my']._export_invoice(invoice)
        self.assertFalse(errors)

        with file_open('l10n_my_ubl_pint/tests/expected_xmls/invoice_no_taxes.xml', 'rb') as f:
            expected_xml = f.read()

        self.assertXmlTreeEqual(
            self.get_xml_tree_from_string(actual_xml),
            self.get_xml_tree_from_string(expected_xml),
        )

    def test_invoice_no_taxes_new(self):
        self.env['ir.config_parameter'].set_param('l10n_my_ubl_pint.use_pint', 'False')
        self.env['ir.config_parameter'].set_param('account_edi_ubl_cii.use_new_dict_to_xml_helpers', 'True')

        invoice = self.init_invoice('out_invoice', products=self.product_a, taxes=[])
        invoice.action_post()

        actual_xml, errors = self.env['account.edi.xml.pint_my']._export_invoice(invoice)
        self.assertFalse(errors)

        with file_open('l10n_my_ubl_pint/tests/expected_xmls/invoice_no_taxes_new.xml', 'rb') as f:
            expected_xml = f.read()

        self.assertXmlTreeEqual(
            self.get_xml_tree_from_string(actual_xml),
            self.get_xml_tree_from_string(expected_xml),
        )

    def test_invoice_with_sst(self):
        self.env['ir.config_parameter'].set_param('l10n_my_ubl_pint.use_pint', 'False')
        self.env['ir.config_parameter'].set_param('account_edi_ubl_cii.use_new_dict_to_xml_helpers', 'True')
        invoice = self.init_invoice('out_invoice', currency=self.other_currency, products=self.product_a)
        service_tax = self.env['account.chart.template'].ref('l10n_my_tax_sale_8')

        invoice.write({
            'invoice_incoterm_id': self.env.ref('account.incoterm_CFR').id,
            'invoice_line_ids': [Command.create({'product_id': self.product_b.id, 'tax_ids': [Command.set(service_tax.ids)]})],
        })

        self.company_data['company'].write({
            'sst_registration_number': 'A01-2345-67891012',
            'ttx_registration_number': '123-4567-89012345',
        })
        self.partner_a.commercial_partner_id.sst_registration_number = 'A01-2345-67891013'

        invoice.action_post()

        actual_xml, errors = self.env['account.edi.xml.pint_my']._export_invoice(invoice)
        self.assertFalse(errors)

        with file_open('l10n_my_ubl_pint/tests/expected_xmls/invoice_with_sst.xml', 'rb') as f:
            expected_xml = f.read()

        self.assertXmlTreeEqual(
            self.get_xml_tree_from_string(actual_xml),
            self.get_xml_tree_from_string(expected_xml),
        )

    # -------------------------------------------------------------------------
    # Export built on the PINT layer (account.edi.ubl_pint_my)
    # -------------------------------------------------------------------------

    def _export_invoice_pint(self, invoice):
        # The PINT based export is the default one: no system parameter needed.
        return self.env['account.edi.xml.pint_my']._export_invoice(invoice)

    def _assert_pint_export(self, invoice, expected_file_name):
        actual_xml, errors = self._export_invoice_pint(invoice)
        self.assertFalse(errors)

        with file_open(f'l10n_my_ubl_pint/tests/expected_xmls/{expected_file_name}.xml', 'rb') as f:
            expected_xml = f.read()

        self.assertXmlTreeEqual(
            self.get_xml_tree_from_string(actual_xml),
            self.get_xml_tree_from_string(expected_xml),
        )

    def test_invoice_no_taxes_pint(self):
        invoice = self.init_invoice('out_invoice', products=self.product_a, taxes=[])
        invoice.action_post()
        self._assert_pint_export(invoice, 'invoice_no_taxes_pint')

    def test_invoice_with_sst_pint(self):
        invoice = self.init_invoice('out_invoice', currency=self.other_currency, products=self.product_a)
        service_tax = self.env['account.chart.template'].ref('l10n_my_tax_sale_8')

        invoice.write({
            'invoice_incoterm_id': self.env.ref('account.incoterm_CFR').id,
            'invoice_line_ids': [Command.create({'product_id': self.product_b.id, 'tax_ids': [Command.set(service_tax.ids)]})],
        })

        self.company_data['company'].write({
            'sst_registration_number': 'A01-2345-67891012',
            'ttx_registration_number': '123-4567-89012345',
        })
        self.partner_a.commercial_partner_id.sst_registration_number = 'A01-2345-67891013'

        invoice.action_post()
        self._assert_pint_export(invoice, 'invoice_with_sst_pint')

    def test_credit_note_with_discount_pint(self):
        self.company_data['company'].sst_registration_number = 'A01-2345-67891012'
        invoice = self.init_invoice('out_invoice', products=self.product_a)
        invoice.invoice_line_ids.discount = 10
        invoice.action_post()

        reversal = self.env['account.move.reversal'].with_context(active_model='account.move', active_ids=invoice.ids).create({
            'journal_id': invoice.journal_id.id,
        })
        credit_note = self.env['account.move'].browse(reversal.refund_moves()['res_id'])
        credit_note.action_post()
        self._assert_pint_export(credit_note, 'credit_note_with_discount_pint')

    def test_service_without_tax_pint(self):
        """ Service tax only applies to taxable services of registered providers: an untaxed service is valid. """
        service = self.env['product.product'].create({'name': 'Consulting', 'type': 'service', 'lst_price': 100.0})
        invoice = self.init_invoice('out_invoice', products=service, taxes=[])
        invoice.action_post()

        _xml, errors = self._export_invoice_pint(invoice)
        self.assertFalse(errors)

    def test_supplier_without_tin_pint(self):
        """ The supplier's TIN is mandatory (ibr-04-my), and 'NA' is only allowed for the SST number. """
        self.company_data['company'].partner_id.vat = False
        invoice = self.init_invoice('out_invoice', products=self.product_a, taxes=[])
        invoice.action_post()

        xml, errors = self._export_invoice_pint(invoice)
        self.assertEqual(errors, {"The TIN of company_1_data is missing: set it in its Tax ID [IBR-04-MY]."})
        supplier_tax_schemes = self.get_xml_tree_from_string(xml).findall(
            './/{*}AccountingSupplierParty/{*}Party/{*}PartyTaxScheme/{*}TaxScheme/{*}ID'
        )
        self.assertEqual([node.text for node in supplier_tax_schemes], ['VAT'])

    def test_tax_without_sst_registration_pint(self):
        """ Without SST registration, taxes are 'O' (outside of tax scope), which can't have a tax amount. """
        invoice = self.init_invoice('out_invoice', products=self.product_a)
        invoice.action_post()

        _xml, errors = self._export_invoice_pint(invoice)
        self.assertEqual(len(errors), 1)
        self.assertIn("registered for SST", next(iter(errors)))
