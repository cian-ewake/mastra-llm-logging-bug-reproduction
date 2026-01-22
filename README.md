# LLM Error Logging Bug Reproduction

This is a minimal reproduction demonstrating that LLM errors (from `streamText`, `streamObject`, `generateText`, and `generateObject`) bypass the Mastra logger and go directly to `console.error`.

## Problem

When LLM operations fail (e.g., 400 "input too long" from the provider), errors are logged via the AI SDK's default `onError` callback, which only calls `console.error(error)`. Mastra never passes a custom `onError`, so:

- The Mastra logger (and any custom `IMastraLogger`) is never used for these errors
- Logs go to raw `process.stderr` with no structured fields like `company`, `traceId`, `runId`, etc.
- Many log pipelines treat each line as a separate event and default level to `info`, so one error becomes several "info" logs

## Expected Behavior

When LLM operations fail, errors should be logged through the Mastra logger with structured context including:
- Error details
- `runId` (if available)
- `modelId`
- `provider`
- Other relevant context

## Actual Behavior

Errors bypass the Mastra logger and go directly to `console.error`, losing all structured logging capabilities.

## Steps to Reproduce

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Set up environment variables:**
   ```bash
   # Create .env file and add your OPENAI_API_KEY
   echo "OPENAI_API_KEY=your-key-here" > .env
   # Or manually create .env with: OPENAI_API_KEY=your-key-here
   ```

3. **Run the reproduction script:**
   ```bash
   npm run dev
   ```

4. **Observe the output:**
   - The script will test `streamText`, `streamObject`, `generateText`, and `generateObject`
   - For each test, it will show:
     - ✅ Expected: logger.error() should be called
     - ❌ Actual: Whether logger.error() was called (will be `false`, confirming the bug)
     - 📊 Console.error() calls detected (may be 0 if errors are silently caught)
     - 🐛 BUG CONFIRMED: Whether the error bypassed the Mastra logger (will be `true`)

## Interpreting the Output

When the bug is present (which it is), you'll see:
- `logger.error() called: false` for all tests
- `BUG CONFIRMED: Error bypassed Mastra logger: true` for all tests
- Error details showing the actual error type and message
- A final summary with code locations and root cause explanation

## What the Script Does

The script:
1. Creates a custom `TestLogger` that tracks when `error()` is called
2. Sets up a Mastra instance with the test logger
3. Creates an agent with a model
4. Triggers errors by sending very long input (200k characters) that exceeds context limits
5. Verifies that errors bypass the Mastra logger

## Environment

- **Node.js**: v22.13.0 or later
- **npm**: v10.0.0 or later (or yarn/pnpm)
- **OS**: Any (tested on macOS, Linux, Windows)

## Root Cause

In `packages/core/src/llm/model/model.ts`:
- `__stream` method (line 607): `streamText(argsForExecute)` called without `onError`
- `__streamObject` method (line 750): `streamObject(argsForExecute)` called without `onError`
- `__text` method (line 277): `generateText` catch block doesn't call `this.logger?.error()` before rethrowing
- `__textObject` method (line 379): `generateObject` catch block doesn't call `this.logger?.error()` before rethrowing

## Code Evidence

The bug is in `packages/core/src/llm/model/model.ts`:

**Streaming errors (missing onError):**
- Line 490-607: `argsForExecute` object passed to `streamText()` does not include `onError`
- Line 687-750: `argsForExecute` object passed to `streamObject()` does not include `onError`
- AI SDK then uses default: `onError = ({ error }) => { console.error(error); }`

**Non-streaming errors (missing logger call):**
- Line 277: `generateText` catch block wraps error but never calls `this.logger?.error()`
- Line 379: `generateObject` catch block wraps error but never calls `this.logger?.error()`

## Related Issue

See GitHub issue: [Link to issue will be added]
