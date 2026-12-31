"""Synthetic ZIP/PCK marker fixtures only; no APK signing or runtime credentials."""
import io
import unittest
import zipfile

from verify_strategy_pack import DIRECT_REQUIRED, PCK_REQUIRED, verify_package


RESIDENT_MODULES = ("resident_request_contract.gd", "resident_request_panel.gd")


def fixture(packed=False, missing=(), extra=(), compiled=False):
    names = list(PCK_REQUIRED if packed else DIRECT_REQUIRED)
    names = [name for name in names if name not in missing]
    if compiled:
        names = [name + "c" if name.endswith(".gd") else name for name in names]
    names.extend(extra)
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        if packed:
            # Only synthetic directory markers are needed by this verifier;
            # this is not a real Godot PCK or Android package.
            archive.writestr("assets/project.pck", b"\0".join(name.encode("utf-8") for name in names))
        else:
            archive.writestr("assets/scenes/strategy/live_village.tscn", b"marker")
            for name in names:
                archive.writestr("assets/" + name, b"marker")
    buffer.seek(0)
    return buffer


class StrategyPackMarkers(unittest.TestCase):
    def test_both_export_styles_accept_complete_resources(self):
        for packed in (False, True):
            for compiled in (False, True):
                with self.subTest(packed=packed, compiled=compiled):
                    verify_package(fixture(packed=packed, compiled=compiled))

    def test_both_resident_modules_are_independently_required(self):
        for packed in (False, True):
            for name in RESIDENT_MODULES:
                with self.subTest(packed=packed, missing=name):
                    with self.assertRaisesRegex(RuntimeError, "Missing strategic resource: " + name):
                        verify_package(fixture(packed=packed, missing=(name,)))

    def test_weekly_intro_stage_required_in_both_exports(self):
        for packed in (False, True):
            with self.subTest(packed=packed):
                with self.assertRaisesRegex(RuntimeError, "Missing strategic resource: weekly_intro_stage.gd"):
                    verify_package(fixture(packed=packed, missing=("weekly_intro_stage.gd",)))

    def test_source_and_compiled_review_harnesses_are_forbidden(self):
        for packed in (False, True):
            for name in ("resident_request_smoke.gd", "resident_request_smoke.gdc",
                         "daily_life_smoke.gd", "repeated_mesh_index_review.gdc",
                         "weekly_intro_scene_review.gd", "weekly_intro_scene_review.gdc",
                         "tests/new_review.gd", "tests/new_review.gdc"):
                with self.subTest(packed=packed, review=name):
                    with self.assertRaisesRegex(RuntimeError, "Forbidden review test directory|Forbidden preview resource"):
                        verify_package(fixture(packed=packed, extra=(name,)))

    def test_old_avatar_remains_forbidden(self):
        for packed in (False, True):
            with self.subTest(packed=packed):
                with self.assertRaisesRegex(RuntimeError, "Forbidden preview resource: historical_traveler.glb"):
                    verify_package(fixture(packed=packed, extra=("art/character/historical_traveler.glb",)))

    def test_no_entry_or_pack_is_rejected(self):
        buffer = io.BytesIO()
        with zipfile.ZipFile(buffer, "w") as archive:
            archive.writestr("assets/other.txt", b"marker")
        buffer.seek(0)
        with self.assertRaisesRegex(RuntimeError, "Strategic entry scene absent"):
            verify_package(buffer)


if __name__ == "__main__":
    unittest.main()
