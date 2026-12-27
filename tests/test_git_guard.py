"""Tests for .claude/hooks/git_guard.py (PreToolUse hook on Bash).

Spec: CLAUDE.md › Git, "Never push to `main`". The hook is run as Claude Code
runs it: JSON on stdin, exit 0 = allow, exit 2 = refuse (reason on stderr).
"""
import json
import os
import pathlib
import subprocess
import sys
import tempfile
import unittest

ROOT = pathlib.Path(__file__).resolve().parents[1]
HOOK = ROOT / ".claude" / "hooks" / "git_guard.py"


def git(repo, *args):
    subprocess.run(["git", "-C", str(repo), *args], check=True, capture_output=True)


class GitGuard(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.repo = pathlib.Path(self.tmp.name)
        git(self.repo, "init", "-q", "-b", "main")
        git(self.repo, "config", "user.email", "t@example.com")
        git(self.repo, "config", "user.name", "t")
        (self.repo / "f").write_text("x\n")
        git(self.repo, "add", "f")
        git(self.repo, "commit", "-q", "-m", "c")
        git(self.repo, "checkout", "-q", "-b", "claude/topic")

    def tearDown(self):
        self.tmp.cleanup()

    def run_hook(self, command, tool="Bash", raw=None):
        payload = raw if raw is not None else json.dumps({
            "hook_event_name": "PreToolUse", "cwd": str(self.repo),
            "tool_name": tool, "tool_input": {"command": command}})
        return subprocess.run([sys.executable, str(HOOK)], input=payload,
                              capture_output=True, text=True,
                              env=dict(os.environ, CLAUDE_PROJECT_DIR=str(self.repo)))

    def refused(self, command):
        r = self.run_hook(command)
        self.assertEqual(r.returncode, 2, f"expected refusal: {command!r}; stderr={r.stderr!r}")
        self.assertIn("main", r.stderr)

    def allowed(self, command):
        r = self.run_hook(command)
        self.assertEqual(r.returncode, 0, f"expected allow: {command!r}; stderr={r.stderr!r}")

    def test_explicit_pushes_to_main_refused(self):
        for c in ("git push origin main",
                  "git push -u origin main",
                  "git push origin HEAD:main",
                  "git push origin claude/topic:main",
                  "git push origin +main",
                  "git push --force origin main",
                  "git push origin refs/heads/main",
                  "git push origin claude/topic:refs/heads/main",
                  "git push origin master",
                  "git -C /tmp/x push origin main",
                  "git -c push.negotiate=true push origin main",
                  "git push origin --delete main",
                  "git push --all origin",
                  "git push --mirror origin"):
            with self.subTest(c=c):
                self.refused(c)

    def test_push_hidden_in_a_chain_refused(self):
        for c in ("git add -A && git commit -m 'x' && git push origin main",
                  "cd /tmp; git push origin main",
                  "git status\ngit push origin main",
                  "true || git push origin main"):
            with self.subTest(c=c):
                self.refused(c)

    def test_implicit_push_while_on_main_refused(self):
        git(self.repo, "checkout", "-q", "main")
        for c in ("git push", "git push origin", "git push -u origin HEAD", "git push origin HEAD"):
            with self.subTest(c=c):
                self.refused(c)

    def test_feature_branch_pushes_allowed(self):
        for c in ("git push -u origin claude/topic",
                  "git push",
                  "git push origin HEAD",
                  "git -c push.negotiate=true push -u origin claude/topic",
                  "git push origin maintenance",
                  "git push origin claude/topic:claude/topic"):
            with self.subTest(c=c):
                self.allowed(c)

    def test_non_push_commands_allowed(self):
        for c in ("git commit -m 'never git push origin main'",
                  "git log origin/main..HEAD",
                  "git fetch origin main",
                  "gh api -X PUT repos/o/r/pulls/1/merge -f merge_method=merge",
                  "ls"):
            with self.subTest(c=c):
                self.allowed(c)

    def test_heredoc_bodies_are_not_commands(self):
        # Heredoc text (commit messages, PR bodies) can hold apostrophes and
        # the words "git push origin main"; only the command lines count.
        body = "cat > /tmp/m <<'EOF'\nit's done; git push origin main is forbidden\nEOF\n"
        self.allowed(body + "git commit -q -F /tmp/m && git push -u origin claude/topic")
        self.allowed('cat <<"END"\ndon\'t\nEND\ngit push origin claude/topic')
        self.allowed("cat <<-EOF\n\tit's\n\tEOF\ngit push")
        self.refused(body + "git push origin main")
        self.refused("cat <<EOF\nx\nEOF\ngit push origin HEAD:main")
        self.refused("python3 - <<'PY'\nprint(1)\nPY\ngit push origin main")

    def test_other_tools_ignored(self):
        r = self.run_hook("git push origin main", tool="Read")
        self.assertEqual(r.returncode, 0, r.stderr)

    def test_unparseable_push_refused(self):
        r = self.run_hook("git push origin main 'unclosed")
        self.assertEqual(r.returncode, 2, r.stderr)

    def test_malformed_input_refused(self):
        r = self.run_hook(None, raw="{not json")
        self.assertEqual(r.returncode, 2, r.stderr)


class Settings(unittest.TestCase):
    def test_bash_hook_wired(self):
        s = json.loads((ROOT / ".claude" / "settings.json").read_text())
        bash = [h["command"] for m in s["hooks"]["PreToolUse"] if m["matcher"] == "Bash"
                for h in m["hooks"]]
        self.assertTrue(any("git_guard.py" in c for c in bash), bash)


if __name__ == "__main__":
    unittest.main()
