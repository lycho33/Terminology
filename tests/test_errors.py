import unittest

from api.errors import validation_issue


class ValidationIssueTests(unittest.TestCase):
    def test_nested_location_keeps_indices_but_omits_the_input_source(self):
        self.assertEqual(
            validation_issue("missing", ("body", "items", 0, "name")),
            {
                "code": "FIELD_REQUIRED",
                "field": "items.0.name",
                "message": "This field is required.",
            },
        )

    def test_json_offset_does_not_become_a_field_name(self):
        self.assertIsNone(validation_issue("json_invalid", ("body", 17))["field"])

    def test_unknown_body_error_has_a_stable_fallback(self):
        self.assertEqual(
            validation_issue("new_rule", ("body",)),
            {"code": "INVALID_VALUE", "field": None, "message": "Check this value."},
        )
