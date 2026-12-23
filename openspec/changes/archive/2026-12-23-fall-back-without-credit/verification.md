# Verification

- `workflow/tests/claude-api-adapter.test.ts` covers the error the API sends for an empty balance: the job may fall back, and may not once it changed files. The error for a spend limit the account owner set falls back too. An unknown model still does not fall back.
- A small real job ran through the fallback: the API side was a stand-in that gave the empty balance error, the Claude Code CLI side was real and answered correctly under the subscription.
- Before the spend limit was added, all 1,005 workflow tests passed; after it, the tests of the adapter and the typecheck.
