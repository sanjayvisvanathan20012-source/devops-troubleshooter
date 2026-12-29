import type { ExamplePrompt, TroubleshootResult } from '../types/troubleshoot'

export const MAX_INPUT_LENGTH = 3000

export const EXAMPLE_PROMPTS: readonly ExamplePrompt[] = [
  {
    id: 'linux-permission',
    category: 'Linux',
    label: 'Permission denied executing script',
    prompt: 'bash: ./deploy.sh: Permission denied when trying to run my deployment script on Ubuntu.',
  },
  {
    id: 'docker-restart',
    category: 'Docker',
    label: 'Container keeps restarting',
    prompt: 'Docker container "api-server" keeps restarting in a loop. docker ps shows Restarting (1).',
  },
  {
    id: 'git-merge',
    category: 'Git',
    label: 'Local changes overwritten by merge',
    prompt: 'error: Your local changes to the following files would be overwritten by merge: src/config.ts. Please commit your changes or stash them before you merge.',
  },
  {
    id: 'networking-port',
    category: 'Networking',
    label: 'Identify process using port 3000',
    prompt: 'Error: listen EADDRINUSE: address already in use :::3000. How do I find which process is using port 3000?',
  },
] as const

export const DEMO_RESPONSES: Readonly<Record<ExamplePrompt['id'], TroubleshootResult>> = {
  'linux-permission': {
    summary: 'A missing execute permission is a common possible cause — inspect the file first.',
    command: 'ls -l ./deploy.sh',
    commandKind: 'diagnostic',
    explanation:
      'Permission denied can happen if the script lacks the execute (x) bit, is owned by another user, or sits on a filesystem mounted with noexec. Checking file metadata with ls -l is a safe, read-only first step before changing permissions.',
    flags: [
      {
        flag: '-l',
        description: 'Displays long-format metadata including permissions, owner, group, size, and timestamp.',
      },
      {
        flag: './deploy.sh',
        description: 'Explicit relative path to the script in the current directory.',
      },
    ],
    riskLevel: 'low',
    warnings: [
      'This diagnostic command is read-only and does not confirm the root cause on its own.',
      'Only run chmod u+x ./deploy.sh if the file lacks owner execute permission (x), is owned by you, and you have inspected and trust the script contents.',
      'Avoid chmod 777, which grants write and execute access to all local users.',
    ],
    rollback:
      'No rollback is needed for ls -l. If you later grant execute permission with chmod u+x ./deploy.sh on a file that originally lacked it, you can revert that change with chmod u-x ./deploy.sh.',
    verificationSteps: [
      'Inspect the permission string (for example -rw-r--r-- means the owner execute bit x is missing).',
      'If owned by you and trusted, apply chmod u+x ./deploy.sh, then re-run ls -l ./deploy.sh to confirm the owner field shows x.',
      'If x is already present, check mount options (findmnt -T ./deploy.sh) for noexec and verify the shebang line (e.g., #!/usr/bin/env bash).',
    ],
    isDemo: true,
  },
  'docker-restart': {
    summary: 'Repeated restarts suggest a startup exit or crash loop — inspect recent logs first.',
    command: 'docker logs --tail 100 --timestamps api-server',
    commandKind: 'diagnostic',
    explanation:
      'Restarting (1) indicates the container process exited with status code 1, which is commonly caused by missing environment variables, invalid configuration, port conflicts, or unreachable dependencies. Inspecting recent logs with timestamps is a safe diagnostic step before changing container state.',
    flags: [
      {
        flag: '--tail 100',
        description: 'Limits output to the last 100 log lines so recent error details stay readable.',
      },
      {
        flag: '--timestamps',
        description: 'Prefixes each log line with its UTC timestamp to match restart timing.',
      },
      {
        flag: 'api-server',
        description: 'Name of the target container (replace with your container name or ID).',
      },
    ],
    riskLevel: 'low',
    warnings: [
      'Logs alone may not show every cause; combine them with container inspection when needed.',
      'Do not paste raw secrets, tokens, or database passwords from logs into public chats or issue trackers.',
      'This command is read-only and does not stop or modify the container.',
    ],
    rollback: 'Not applicable — this diagnostic command only reads container logs.',
    verificationSteps: [
      'Review the final stack trace or error message emitted immediately before the container exits.',
      'Run docker inspect api-server --format "{{.State.ExitCode}} {{.State.Error}}" to check the exact exit code and daemon error.',
      'After addressing the underlying issue, check docker ps to confirm the container remains Up.',
    ],
    isDemo: true,
  },
  'git-merge': {
    summary: 'Uncommitted local edits appear to conflict with files incoming from the merge target.',
    command: 'git stash push -u -m "pre-merge backup"',
    commandKind: 'state-changing',
    explanation:
      'Git stops the merge to help prevent overwriting uncommitted work. Stashing moves tracked and untracked changes onto a temporary stack so your working tree is clean for the merge; prefer git stash apply later so the backup stays intact until you confirm everything is restored.',
    flags: [
      {
        flag: 'push',
        description: 'Saves current working tree and index changes onto the stash stack.',
      },
      {
        flag: '-u',
        description: 'Includes untracked files in addition to modified tracked files.',
      },
      {
        flag: '-m "pre-merge backup"',
        description: 'Attaches a readable label so the stash is easy to identify later.',
      },
    ],
    riskLevel: 'medium',
    warnings: [
      'This command modifies your working tree by clearing local edits into the stash stack.',
      'Re-applying a stash after merging may still produce merge conflicts that you must resolve manually.',
      'Confirm you are on the intended branch before stashing and merging, and avoid git reset --hard unless you intend to discard changes.',
    ],
    rollback:
      'Restore your saved changes without deleting the stash using: git stash apply stash@{0}. Only run git stash drop stash@{0} after verifying your files.',
    verificationSteps: [
      'Run git status to confirm the working tree is clean before merging.',
      'Run git stash list to verify "pre-merge backup" appears at stash@{0}.',
      'Complete the merge, restore changes with git stash apply stash@{0}, verify everything works, and only then optionally drop the stash.',
    ],
    isDemo: true,
  },
  'networking-port': {
    summary: 'Another local process may already be listening on TCP port 3000 — inspect it first.',
    command: 'lsof -nP -iTCP:3000 -sTCP:LISTEN',
    commandKind: 'diagnostic',
    explanation:
      'On macOS and Linux, lsof helps identify any process ID (PID), command name, and owning user currently listening on port 3000. Numeric flags keep the output fast and unambiguous without DNS or service-name lookups.',
    flags: [
      {
        flag: '-n',
        description: 'Disables DNS resolution for hostnames so output appears immediately.',
      },
      {
        flag: '-P',
        description: 'Displays raw port numbers instead of looking up service names.',
      },
      {
        flag: '-iTCP:3000',
        description: 'Filters results to TCP sockets using port 3000.',
      },
      {
        flag: '-sTCP:LISTEN',
        description: 'Shows only processes actively listening on the port.',
      },
    ],
    riskLevel: 'low',
    warnings: [
      'This diagnostic command is read-only and does not stop any process.',
      'If a process is found, verify what it is before stopping it (it may be another dev server or system service).',
      'Processes owned by another user or root may require elevated privileges (sudo lsof) to appear.',
    ],
    rollback: 'Not applicable — this diagnostic command only inspects active listening sockets.',
    verificationSteps: [
      'Note the PID and COMMAND columns in the output (if any) to confirm what is bound to port 3000.',
      'On Linux systems without lsof, run ss -tlnp "sport = :3000" instead.',
      'If you stop the conflicting process or change your app port, re-run this command to confirm port 3000 is no longer listening.',
    ],
    isDemo: true,
  },
}
