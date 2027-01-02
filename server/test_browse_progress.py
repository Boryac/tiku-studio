import unittest

from tiku_sync_server import merge_subject_progress, merge_user_state


def sample_bank():
    return [
        {"uid": f"q{i}", "section": "one" if i <= 4 else "two"}
        for i in range(1, 9)
    ]


def progress(seen, targets, reset=0):
    return {"hardResetAt": reset, "browse": {"seen": seen, "targets": targets}}


class BrowseMergeTests(unittest.TestCase):
    def test_gap_is_preserved_then_connected(self):
        bank = sample_bank()
        first = progress(["q1", "q2"], {"all": "q2", "section:one": "q2"})
        second = progress(["q5", "q6"], {"section:two": "q6"})
        merged = merge_subject_progress(first, second, bank)
        self.assertEqual(merged["browse"], {
            "seen": ["q1", "q2", "q5", "q6"],
            "targets": {"all": "q2", "section:one": "q2", "section:two": "q6"},
        })
        filled = merge_subject_progress(merged, progress(["q3", "q4"], {"all": "q4"}), bank)
        self.assertEqual(filled["browse"]["targets"]["all"], "q6")
        self.assertEqual(filled["browse"]["targets"]["section:one"], "q4")

    def test_direct_jump_and_idempotent_merge(self):
        bank = sample_bank()
        a = progress(["q1", "q2"], {"all": "q2"})
        b = progress(["q5", "q6", "q7", "q8"], {"all": "q8"})
        merged = merge_subject_progress(a, b, bank)
        self.assertEqual(merged["browse"], merge_subject_progress(b, a, bank)["browse"])
        self.assertEqual(merged["browse"], merge_subject_progress(merged, merged, bank)["browse"])
        self.assertEqual(merged["browse"]["targets"]["all"], "q8")
        self.assertNotIn("q3", merged["browse"]["seen"])

    def test_old_client_and_reset(self):
        bank = sample_bank()
        a = progress(["q1"], {"all": "q1"})
        self.assertEqual(a["browse"]["seen"], merge_subject_progress(a, {}, bank)["browse"]["seen"])
        self.assertNotIn("browse", merge_subject_progress({"hardResetAt": 100}, a, bank))
        fresh = progress(["q2"], {"all": "q2"}, 100)
        self.assertEqual(merge_subject_progress(fresh, a, bank)["browse"]["seen"], ["q2"])

    def test_account_reset_rejects_offline_unknown_subject(self):
        incoming = {"custom": progress(["x"], {"all": "x"})}
        merged, _, _ = merge_user_state({}, None, [], incoming, None, [], [], 100)
        self.assertEqual(merged["custom"]["hardResetAt"], 100)
        self.assertNotIn("browse", merged["custom"])

    def test_alias_deleted_targets_and_invalid_entries(self):
        bank = sample_bank()
        bank[0]["legacyUid"] = "old1"
        incoming = progress(["old1", "q2", "removed", None, {}], {"all": "removed", "section:two": "q6"})
        merged = merge_subject_progress({}, incoming, bank)
        self.assertEqual(merged["browse"]["seen"], ["q1", "q2"])
        self.assertEqual(merged["browse"]["targets"], {"all": "q2", "section:one": "q2"})


if __name__ == "__main__":
    unittest.main()
