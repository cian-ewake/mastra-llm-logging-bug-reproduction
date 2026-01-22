import 'dotenv/config';
import { Mastra } from '@mastra/core/mastra';
import { Agent } from '@mastra/core/agent';
import { openai } from '@ai-sdk/openai';
import { TestLogger } from './test-logger';

/**
 * Minimal reproduction demonstrating that LLM errors bypass the Mastra logger.
 * 
 * PROBLEM:
 * When streamText, streamObject, generateText, or generateObject fail (e.g., 400 "input too long"),
 * errors are NOT logged through the Mastra logger. Instead:
 * - For streaming: AI SDK's default onError (console.error) is used
 * - For non-streaming: Errors are caught but logger.error() is never called
 * 
 * ROOT CAUSE (packages/core/src/llm/model/model.ts):
 * - streamText (line 607): No onError callback passed to AI SDK
 * - streamObject (line 750): No onError callback passed to AI SDK  
 * - generateText (line 277): Catch block wraps error but doesn't call logger.error()
 * - generateObject (line 379): Catch block wraps error but doesn't call logger.error()
 * 
 * EXPECTED BEHAVIOR:
 * All errors should be logged via this.logger?.error() with structured context
 * (runId, modelId, provider, error details) before being rethrown.
 * 
 * This script tests all four scenarios and verifies the bug exists.
 */

async function testStreamText(mastra: Mastra, testLogger: TestLogger) {
  console.log('\n=== Testing streamText ===');
  testLogger.reset();

  const agents = mastra.listAgents();
  const agent = agents.testAgent;
  const llm = await agent.getLLM();
  
  // Create a very long input that will exceed context limits
  // Using a small model with a huge input to trigger "input too long" error
  const longInput = 'A'.repeat(200000); // 200k characters should trigger an error

  try {
    const stream = await llm.stream({
      messages: [{ role: 'user', content: longInput }],
    });

    // Consume the stream to trigger the error
    for await (const chunk of stream) {
      // This will likely fail before we get here
    }
  } catch (error) {
    console.log('\n[ERROR CAUGHT] streamText failed (expected)');
    console.log('  Error type:', error?.constructor?.name || typeof error);
    console.log('  Error message:', error instanceof Error ? error.message : String(error));
    // Note: This error should have been logged via Mastra logger.error() before being rethrown
    // But it wasn't - that's the bug!
  }

  const summary = testLogger.getSummary();
  console.log('\n[RESULTS] streamText:');
  console.log('  ✅ Expected: logger.error() should be called');
  console.log('  ❌ Actual: logger.error() called:', summary.loggerErrorCalled);
  console.log('  📊 Console.error() calls detected:', summary.consoleErrorCallCount);
  if (summary.consoleErrorCallCount > 0) {
    console.log('  ⚠️  Console.error() output (first 3):');
    summary.consoleErrors.slice(0, 3).forEach((err, i) => {
      console.log(`     [${i + 1}]`, err);
    });
  }
  const bugConfirmed = !summary.loggerErrorCalled;
  console.log('  🐛 BUG CONFIRMED: Error bypassed Mastra logger:', bugConfirmed);
  if (bugConfirmed) {
    console.log('     → Error was NOT logged through Mastra logger as expected');
  }
}

async function testStreamObject(mastra: Mastra, testLogger: TestLogger) {
  console.log('\n=== Testing streamObject ===');
  testLogger.reset();

  const agents = mastra.listAgents();
  const agent = agents.testAgent;
  const llm = await agent.getLLM();
  const longInput = 'A'.repeat(200000);

  try {
    const stream = await llm.streamObject({
      messages: [{ role: 'user', content: longInput }],
      schema: {
        type: 'object',
        properties: {
          result: { type: 'string' },
        },
        required: ['result'],
      },
    });

    for await (const chunk of stream) {
      // This will likely fail before we get here
    }
  } catch (error) {
    console.log('\n[ERROR CAUGHT] streamObject failed (expected)');
    console.log('  Error type:', error?.constructor?.name || typeof error);
    console.log('  Error message:', error instanceof Error ? error.message : String(error));
  }

  const summary = testLogger.getSummary();
  console.log('\n[RESULTS] streamObject:');
  console.log('  ✅ Expected: logger.error() should be called');
  console.log('  ❌ Actual: logger.error() called:', summary.loggerErrorCalled);
  console.log('  📊 Console.error() calls detected:', summary.consoleErrorCallCount);
  const bugConfirmed = !summary.loggerErrorCalled;
  console.log('  🐛 BUG CONFIRMED: Error bypassed Mastra logger:', bugConfirmed);
}

async function testGenerateText(mastra: Mastra, testLogger: TestLogger) {
  console.log('\n=== Testing generateText ===');
  testLogger.reset();

  const agents = mastra.listAgents();
  const agent = agents.testAgent;
  const llm = await agent.getLLM();
  const longInput = 'A'.repeat(200000);

  try {
    await llm.generate({
      messages: [{ role: 'user', content: longInput }],
    });
  } catch (error) {
    console.log('\n[ERROR CAUGHT] generateText failed (expected)');
    console.log('  Error type:', error?.constructor?.name || typeof error);
    console.log('  Error message:', error instanceof Error ? error.message : String(error));
    // Note: In packages/core/src/llm/model/model.ts line 277, the catch block
    // wraps the error in MastraError but does NOT call this.logger?.error() first
  }

  const summary = testLogger.getSummary();
  console.log('\n[RESULTS] generateText:');
  console.log('  ✅ Expected: logger.error() should be called in catch block');
  console.log('  ❌ Actual: logger.error() called:', summary.loggerErrorCalled);
  console.log('  📊 Console.error() calls detected:', summary.consoleErrorCallCount);
  const bugConfirmed = !summary.loggerErrorCalled;
  console.log('  🐛 BUG CONFIRMED: Error bypassed Mastra logger:', bugConfirmed);
}

async function testGenerateObject(mastra: Mastra, testLogger: TestLogger) {
  console.log('\n=== Testing generateObject ===');
  testLogger.reset();

  const agents = mastra.listAgents();
  const agent = agents.testAgent;
  const llm = await agent.getLLM();
  const longInput = 'A'.repeat(200000);

  try {
    await llm.generateObject({
      messages: [{ role: 'user', content: longInput }],
      schema: {
        type: 'object',
        properties: {
          result: { type: 'string' },
        },
        required: ['result'],
      },
    });
  } catch (error) {
    console.log('\n[ERROR CAUGHT] generateObject failed (expected)');
    console.log('  Error type:', error?.constructor?.name || typeof error);
    console.log('  Error message:', error instanceof Error ? error.message : String(error));
    // Note: In packages/core/src/llm/model/model.ts line 379, the catch block
    // wraps the error in MastraError but does NOT call this.logger?.error() first
  }

  const summary = testLogger.getSummary();
  console.log('\n[RESULTS] generateObject:');
  console.log('  ✅ Expected: logger.error() should be called in catch block');
  console.log('  ❌ Actual: logger.error() called:', summary.loggerErrorCalled);
  console.log('  📊 Console.error() calls detected:', summary.consoleErrorCallCount);
  const bugConfirmed = !summary.loggerErrorCalled;
  console.log('  🐛 BUG CONFIRMED: Error bypassed Mastra logger:', bugConfirmed);
}

async function main() {
  console.log('='.repeat(60));
  console.log('LLM Error Logging Bug Reproduction');
  console.log('='.repeat(60));
  console.log('\nThis script demonstrates that LLM errors bypass the Mastra logger.');
  console.log('Errors should be logged through the Mastra logger but instead');
  console.log('go directly to console.error (or are silently caught).\n');
  console.log('Test Setup:');
  console.log('  - Using TestLogger that tracks when error() is called');
  console.log('  - Intercepting console.error to detect when errors bypass logger');
  console.log('  - Triggering errors with input that exceeds context limits');
  console.log('  - Testing: streamText, streamObject, generateText, generateObject\n');

  if (!process.env.OPENAI_API_KEY) {
    console.error('ERROR: OPENAI_API_KEY environment variable is required');
    console.error('Please set it in a .env file or export it:');
    console.error('  export OPENAI_API_KEY=your-key-here');
    process.exit(1);
  }

  const testLogger = new TestLogger();
  const mastra = new Mastra({
    logger: testLogger,
    agents: {
      testAgent: new Agent({
        id: 'test-agent',
        name: 'Test Agent',
        instructions: 'A test agent for reproducing the logging bug',
        model: openai('gpt-4o-mini', {
          apiKey: process.env.OPENAI_API_KEY,
        }),
      }),
    },
  });

  try {
    await testStreamText(mastra, testLogger);
    await testStreamObject(mastra, testLogger);
    await testGenerateText(mastra, testLogger);
    await testGenerateObject(mastra, testLogger);

    console.log('\n' + '='.repeat(60));
    console.log('FINAL SUMMARY');
    console.log('='.repeat(60));
    console.log('\n📋 Root Cause:');
    console.log('  In packages/core/src/llm/model/model.ts:');
    console.log('  - streamText (line 607): No onError callback passed to AI SDK');
    console.log('  - streamObject (line 750): No onError callback passed to AI SDK');
    console.log('  - generateText (line 277): Catch block does not call logger.error()');
    console.log('  - generateObject (line 379): Catch block does not call logger.error()');
    console.log('\n💡 Expected Behavior:');
    console.log('  All LLM errors should be logged through Mastra logger with structured context');
    console.log('  (runId, modelId, provider, error details)');
    console.log('\n❌ Actual Behavior:');
    console.log('  Errors bypass the Mastra logger and go directly to console.error');
    console.log('  (or are silently caught without logging)');
    console.log('\n🔗 Related Code Locations:');
    console.log('  - packages/core/src/llm/model/model.ts (lines 277, 379, 607, 750)');
    console.log('  - AI SDK default onError: console.error(error)');
    console.log('');
  } catch (error) {
    console.error('Unexpected error running tests:', error);
    process.exit(1);
  }
}

main().catch(console.error);
