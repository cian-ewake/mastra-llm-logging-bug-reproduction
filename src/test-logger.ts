import { ConsoleLogger, LogLevel } from '@mastra/core/logger';
import type { IMastraLogger } from '@mastra/core/logger';

/**
 * Test logger that tracks when error() is called to verify
 * that LLM errors are being logged through the Mastra logger.
 */
export class TestLogger extends ConsoleLogger implements IMastraLogger {
  public errorCalled = false;
  public errorCalls: Array<{ message: string; args: any[] }> = [];
  public consoleErrorCalls: any[] = [];

  constructor() {
    super({ name: 'TestLogger', level: LogLevel.ERROR });

    // Intercept console.error to track when errors bypass the logger
    const originalConsoleError = console.error;
    console.error = (...args: any[]) => {
      this.consoleErrorCalls.push(args);
      originalConsoleError(...args);
    };
  }

  error(message: string, ...args: any[]): void {
    this.errorCalled = true;
    this.errorCalls.push({ message, args });
    console.log('\n[TEST LOGGER] ✅ error() was called through Mastra logger:');
    console.log('  Message:', message);
    console.log('  Args:', JSON.stringify(args, null, 2));
    super.error(message, ...args);
  }

  reset() {
    this.errorCalled = false;
    this.errorCalls = [];
    this.consoleErrorCalls = [];
  }

  getSummary() {
    return {
      loggerErrorCalled: this.errorCalled,
      loggerErrorCallCount: this.errorCalls.length,
      consoleErrorCallCount: this.consoleErrorCalls.length,
      loggerErrors: this.errorCalls,
      consoleErrors: this.consoleErrorCalls,
    };
  }
}
