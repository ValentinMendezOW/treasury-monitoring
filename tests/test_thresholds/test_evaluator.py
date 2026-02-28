from src.thresholds.evaluator import ThresholdEvaluator


def test_threshold_evaluator_selects_highest_severity_match() -> None:
    evaluator = ThresholdEvaluator()
    thresholds = {
        "green": {"abs_change_lte": 2.0, "action": "none"},
        "yellow": {"abs_change_gt": 2.0, "abs_change_lte": 5.0, "action": "log"},
        "orange": {"abs_change_gt": 5.0, "abs_change_lte": 7.0, "action": "alert"},
        "red": {"abs_change_gt": 7.0, "action": "escalate"},
    }

    level, action = evaluator.evaluate({"abs_change": 6.2}, thresholds)
    assert level == "orange"
    assert action == "alert"
