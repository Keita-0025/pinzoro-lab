import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import yaml


workflow = Path(__file__).resolve().parents[1] / ".github/workflows/ios-simulator-verify.yml"
jobs = yaml.safe_load(workflow.read_text())["jobs"]
verify = jobs["verify-ios"]
steps = {step["id"]: step for step in verify["steps"] if "id" in step}
comment = jobs["comment"]


def report(outcome="success", artifact_id="123", run="10", attempt="1"):
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        (folder / "screenshots").mkdir()
        output = folder / "outputs"
        summary = folder / "summary"
        env = dict.fromkeys(steps["report"]["env"], "")
        env.update(
            PATH=os.environ["PATH"], GITHUB_OUTPUT=str(output), GITHUB_STEP_SUMMARY=str(summary),
            GITHUB_RUN_NUMBER=run, GITHUB_RUN_ATTEMPT=attempt, ARTIFACTS_DIR=tmp,
            CHECKED_OUT_SHA="merge", PR_HEAD="head", FORCE_REBUILD="true",
            RUN_OUTCOME="success", BUILD_OUTCOME="success", ARTIFACT_NAME="evidence",
            UPLOAD_OUTCOME=outcome, ARTIFACT_ID=artifact_id, REPO="owner/repo", RUN_ID="42",
        )
        subprocess.run(["bash", "-ec", steps["report"]["run"]], check=True, env=env)
        body = json.loads(output.read_text().removeprefix("summary="))
        if summary.read_text() != body + "\n":
            raise AssertionError("Job summary differs from PR report")
        return body


def post(body, previous=None, head="head"):
    mock = """
    const context = {repo: {owner: "owner", repo: "repo"}};
    const core = {info() {}};
    const github = {
      paginate: async () => JSON.parse(process.env.COMMENTS),
      rest: {
        pulls: {get: async () => ({data: {head: {sha: process.env.HEAD_SHA}}})},
        issues: {
          createComment: data => console.log(JSON.stringify(data)),
          updateComment: data => console.log(JSON.stringify(data)),
        },
      },
    };
    """
    script = comment["steps"][0]["with"]["script"]
    comments = [{"id": 1, "user": {"login": "human"}, "body": body}]
    if previous:
        comments.append({"id": 2, "user": {"login": "github-actions[bot]"}, "body": previous})
    result = subprocess.run(
        ["node", "-e", mock + "(async () => {\n" + script + "\n})();"],
        env=dict(PATH=os.environ["PATH"], SUMMARY=json.dumps(body), PR_NUMBER="82",
                 COMMENTS=json.dumps(comments), HEAD_SHA=head, TARGET_HEAD="head"),
        check=True, capture_output=True, text=True,
    )
    return json.loads(result.stdout) if result.stdout else None


class IOSReport(unittest.TestCase):
    def test_revisions_and_cache(self):
        body = report()
        self.assertIn("Checked-out commit | `merge", body)
        self.assertIn("PR head (event) | `head", body)
        self.assertIn("FORCED_REBUILD (built new .app)", body)
        self.assertNotIn("saved", body)

    def test_download_requires_success_and_id(self):
        self.assertIn("gh run download 42 -R owner/repo -n evidence", report())
        for body in [report("failure"), report(artifact_id="")]:
            self.assertIn("成果物なし", body)
            self.assertNotIn("gh run download", body)

    def test_bundle_timeout(self):
        warmup = steps["run_verify"]["run"].split('xcrun simctl launch "$UDID" "$BUNDLE_ID" >/dev/null', 1)[1].split("sleep 2", 1)[0]
        script = "sleep() { :; }\nMETRO_PID=$$\n" + warmup
        with tempfile.NamedTemporaryFile() as log:
            log.write(b"still loading\n")
            log.flush()
            env = dict(PATH=os.environ["PATH"], METRO_LOG=log.name)
            result = subprocess.run(["bash", "-ec", script], env=env, text=True, capture_output=True)
            self.assertEqual(result.returncode, 1)
            self.assertIn("Timed out", result.stderr)
            self.assertIn("still loading", result.stderr)
            final_poll = script.replace("sleep() { :; }", """
            ticks=0
            sleep() {
                ticks=$((ticks + 1))
                if [ "$ticks" = 90 ]; then echo 'iOS Bundled 90000ms' >> "$METRO_LOG"; fi
            }""")
            subprocess.run(["bash", "-ec", final_poll], env=env, check=True)

    def test_comment_only_lock_and_upsert(self):
        self.assertIn("needs.verify-ios.outputs.pr_number", comment["concurrency"]["group"])
        self.assertEqual(comment["concurrency"]["queue"], "max")
        self.assertFalse(comment["concurrency"].get("cancel-in-progress"))
        self.assertNotIn("queue", verify["concurrency"])
        self.assertIn("dispatch-", verify["concurrency"]["group"])
        body = report()
        self.assertEqual(post(body)["issue_number"], 82)
        self.assertEqual(post(body, report(run="9"))["comment_id"], 2)
        self.assertEqual(post(body, body.splitlines()[0])["body"], body)

    def test_stale_head_and_out_of_order_runs(self):
        body = report()
        self.assertIsNone(post(body, head="new"))
        self.assertIsNone(post(body, body, head="new"))
        self.assertIsNone(post(report(run="9", attempt="3"), body))
        self.assertIsNone(post(body, report(attempt="2")))
        self.assertEqual(post(report(attempt="2"), body)["comment_id"], 2)


if __name__ == "__main__":
    unittest.main()
