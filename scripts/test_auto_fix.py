import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import yaml


workflow = Path(__file__).resolve().parents[1] / ".github/workflows/auto-fix.yml"
generate = yaml.safe_load(workflow.read_text())["jobs"]["generate"]
issue_step = next(step for step in generate["steps"] if step.get("id") == "issue")
personal = "Keita-0025/pinzoro-lab"
organization = "Keta-Factory/pinzoro-lab"
keita = {"login": "Keita-0025", "id": 151115867}
bot = {"login": "github-actions[bot]", "id": 41898282}


def eligible(repository, **overrides):
    context = dict(
        repository=repository, repository_id="1493055571", repository_owner=repository.split("/")[0],
        actor="Keita-0025", actor_id="151115867", triggering_actor="Keita-0025",
        ref="refs/heads/main", run_attempt=1, event_name="workflow_dispatch",
        event={"action": "labeled", "label": {"name": "auto-fix"}},
    )
    context.update(overrides)
    condition = generate["if"].replace("github.", ".").replace("'", '"')
    condition = condition.replace("&&", "and").replace("||", "or")
    result = subprocess.run(["jq", condition], input=json.dumps(context),
                            text=True, capture_output=True, check=True)
    return json.loads(result.stdout)


def check_issue(repository, event="workflow_dispatch", number="42", action="labeled",
                label="auto-fix", **overrides):
    issue = dict(number=42, state="open", labels=[{"name": "auto-fix"}], user=keita,
                 title="test", body="body")
    issue.update(overrides)
    with tempfile.TemporaryDirectory() as tmp:
        payload = Path(tmp) / "event.json"
        payload.write_text(json.dumps({"action": action, "label": {"name": label}}))
        output = Path(tmp) / "output"
        env = dict(
            PATH=os.environ["PATH"], RUNNER_TEMP=tmp, GITHUB_OUTPUT=str(output),
            GITHUB_EVENT_NAME=event, GITHUB_EVENT_PATH=str(payload), GITHUB_REF="refs/heads/main",
            GITHUB_REPOSITORY=repository, GITHUB_REPOSITORY_OWNER=repository.split("/")[0],
            NUMBER=number, PROVIDER="provider", ACCOUNT="account", ISSUE=json.dumps(issue),
        )
        mock = 'gh() { touch "$RUNNER_TEMP/api"; [[ "$*" == "api repos/$GITHUB_REPOSITORY/issues/42" ]] && echo "$ISSUE"; }\n'
        result = subprocess.run(["bash", "-c", mock + issue_step["run"]], env=env,
                                capture_output=True, text=True)
        if number != "42" and (Path(tmp) / "api").exists():
            raise AssertionError("Invalid input reached the GitHub API")
        if result.returncode:
            return False
        return output.read_text() == "number=42\n" and json.loads(
            (Path(tmp) / "issue.json").read_text()
        ) == {"number": 42, "title": "test", "body": "body"}


class AutoFix(unittest.TestCase):
    def test_allowed(self):
        for repo in (personal, organization):
            for event in ("workflow_dispatch", "issues"):
                with self.subTest(repo=repo, event=event):
                    self.assertTrue(eligible(repo, event_name=event))
                    for user in (keita, bot):
                        self.assertTrue(check_issue(repo, event, user=user))

    def test_repository(self):
        for repo in ("other/pinzoro-lab", "Keta-Factory/other", "Keita-0025/other"):
            self.assertFalse(eligible(repo))
        for repo in (personal, organization):
            with self.subTest(repo=repo):
                self.assertFalse(eligible(repo, repository_id="1493055572"))

    def test_actor_and_event(self):
        for repo in (personal, organization):
            for change in (
                dict(actor="member"), dict(actor_id="123"), dict(triggering_actor="member"),
                dict(actor="Keta-Factory", triggering_actor="Keta-Factory"),
                dict(run_attempt=2), dict(ref="refs/heads/other"), dict(event_name="push"),
                dict(event_name="issues", event={"label": {"name": "other"}}),
            ):
                with self.subTest(repo=repo, change=change):
                    self.assertFalse(eligible(repo, **change))

    def test_issue_author(self):
        for repo in (personal, organization):
            for user in (dict(keita, id=123), dict(keita, login="member"),
                         {"login": "Keta-Factory", "id": 123}, {}, None):
                with self.subTest(repo=repo, user=user):
                    self.assertFalse(check_issue(repo, user=user))

    def test_issue_input(self):
        self.assertTrue(check_issue(organization, labels=[]))
        for change in (dict(labels=[]), dict(label="other"), dict(action="unlabeled"),
                       dict(state="closed"), dict(pull_request={})):
            with self.subTest(change=change):
                self.assertFalse(check_issue(organization, "issues", **change))

    def test_manual_number(self):
        for number in ("", "0", "042", "42; exit 0", "42\n", "12345678901"):
            with self.subTest(number=number):
                self.assertFalse(check_issue(organization, number=number))
