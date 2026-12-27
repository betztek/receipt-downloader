#!/usr/bin/env python3
"""PreToolUse guard for Bash: refuse `git push` to main (CLAUDE.md › Git).

Refuses a push whose destination is main or master: an explicit refspec
(`main`, `HEAD:main`, `x:refs/heads/main`, `+main`, `--delete main`), `--all`
or `--mirror`, or an implicit push (`git push`, `git push origin`, `HEAD`)
while the checked-out branch is main. Every `git … push` in a chained command
is checked. Merging goes through the PR on GitHub, never a push.
Exit 0 = allow; exit 2 = refuse (reason on stderr). Fails closed: input it
can't parse that mentions git push is refused.
Tests: python3 -m unittest tests.test_git_guard
"""
import json
import os
import re
import shlex
import subprocess
import sys

PROTECTED = {"main", "master"}
SEPARATORS = {";", "&&", "||", "|", "&", "(", ")", "\n"}
GIT_OPTS_WITH_VALUE = {"-C", "-c", "--git-dir", "--work-tree", "--namespace"}
PUSH_OPTS_WITH_VALUE = {"--repo", "-o", "--push-option", "--receive-pack", "--exec"}


class Refuse(Exception):
    pass


HEREDOC = re.compile(r"<<(-?)\s*(['\"]?)([A-Za-z_][A-Za-z0-9_]*)\2")


def strip_heredocs(command):
    """Drop heredoc bodies (data, not commands): from the line after `<<EOF`
    through the line holding only the delimiter. Unterminated = to the end."""
    lines, out, pending = command.split("\n"), [], []
    for line in lines:
        if pending:
            strip_tabs, word = pending[0]
            if (line.lstrip("\t") if strip_tabs else line) == word:
                pending.pop(0)
            continue
        out.append(HEREDOC.sub(" ", line))
        pending = [(m.group(1) == "-", m.group(3)) for m in HEREDOC.finditer(line)]
    return "\n".join(out)


def tokens(command):
    command = strip_heredocs(command)
    lex = shlex.shlex(command.replace("\n", " ; "), posix=True, punctuation_chars=";&|()")
    lex.whitespace_split = True
    return list(lex)


def current_branch(cwd):
    try:
        out = subprocess.run(["git", "-C", cwd, "rev-parse", "--abbrev-ref", "HEAD"],
                             capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return None
    return out


def branch_name(ref):
    ref = ref.lstrip("+")
    return ref[len("refs/heads/"):] if ref.startswith("refs/heads/") else ref


def check_push(args, cwd):
    """args = tokens after `push`, up to the next separator."""
    positionals = []
    i = 0
    while i < len(args):
        a = args[i]
        if a in ("--all", "--mirror", "--branches"):
            raise Refuse(f"`git push {a}` would push main")
        if a in PUSH_OPTS_WITH_VALUE:
            i += 2
            continue
        if not a.startswith("-"):
            positionals.append(a)
        i += 1
    refspecs = positionals[1:]
    here = None
    if not refspecs:
        here = current_branch(cwd)
        if here in PROTECTED:
            raise Refuse(f"bare `git push` while on {here}")
        return
    for spec in refspecs:
        src, _, dst = spec.partition(":")
        target = dst if dst else src
        if branch_name(target) == "HEAD":
            here = here or current_branch(cwd)
            target = here or "HEAD"
        if branch_name(target) in PROTECTED:
            raise Refuse(f"`{spec}` pushes to {branch_name(target)}")


def check_command(command, cwd):
    try:
        toks = tokens(command)
    except ValueError:
        if re.search(r"\bgit\b.*\bpush\b", command, re.S):
            raise Refuse("cannot parse a command that contains `git … push`")
        return
    for start, t in enumerate(toks):
        if os.path.basename(t) != "git":
            continue
        i, git_cwd = start + 1, cwd
        while i < len(toks) and toks[i].startswith("-"):
            opt = toks[i]
            if opt in GIT_OPTS_WITH_VALUE and i + 1 < len(toks):
                if opt == "-C":
                    git_cwd = os.path.join(git_cwd, toks[i + 1])
                i += 2
            else:
                i += 1
        if i < len(toks) and toks[i] == "push":
            j = i + 1
            while j < len(toks) and toks[j] not in SEPARATORS:
                j += 1
            check_push(toks[i + 1:j], git_cwd)


def main():
    try:
        payload = json.load(sys.stdin)
        if payload.get("tool_name") != "Bash":
            return 0
        cwd = payload.get("cwd") or os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
        check_command((payload.get("tool_input") or {}).get("command", ""), cwd)
        return 0
    except Refuse as e:
        print(f"git_guard refused: {e}. Never push to main (CLAUDE.md › Git): push the "
              "session branch and merge through the PR.", file=sys.stderr)
        return 2
    except Exception as e:  # fail closed
        print(f"git_guard refused: hook error ({type(e).__name__}: {e}); fails closed "
              "(main protected)", file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
