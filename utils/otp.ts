import type { Locator } from '@playwright/test';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

export function assertOtpFormat(code: string): void {
  if (!/^\d{4}$/.test(code)) {
    throw new Error('OTP must contain exactly four digits.');
  }
}

export async function fillOtpInputs(inputs: Locator, code: string): Promise<void> {
  assertOtpFormat(code);
  if (await inputs.count() !== 4) {
    throw new Error('Expected exactly four OTP input fields.');
  }

  for (const [index, digit] of [...code].entries()) {
    await inputs.nth(index).fill(digit);
  }
}

export async function promptForOtp(email: string): Promise<string> {
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error('OTP entry requires an interactive terminal.');
  }

  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    while (true) {
      const code = (await prompt.question(`Enter the 4-digit OTP sent to ${email}: `)).trim();
      if (/^\d{4}$/.test(code)) return code;
      stdout.write('OTP must contain exactly four digits. Please try again.\n');
    }
  } finally {
    prompt.close();
  }
}

export async function waitForUserConfirmation(message: string): Promise<void> {
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error('This live checkpoint requires an interactive terminal.');
  }

  const prompt = createInterface({ input: stdin, output: stdout });
  try {
    await prompt.question(`${message}\nPress Enter when complete: `);
  } finally {
    prompt.close();
  }
}
