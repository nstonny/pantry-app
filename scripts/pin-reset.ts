/**
 * Resets a business's PIN on the server: `npm run pin:reset -- <business id>`. Normally the admin
 * panel does this; the script is the fallback. Prompts for the new 6-digit PIN twice (hidden on a
 * terminal); every device of that business is locked afterwards.
 */
import { createInterface } from 'node:readline';
import { isValidPin } from '../src/server/access/policy';
import { resetPin } from '../src/server/access/service';
import { closeDb } from '../src/server/db/client';

function ask(question: string): Promise<string> {
  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    terminal: process.stdin.isTTY,
  });
  if (process.stdin.isTTY) {
    // Hide typed digits.
    (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => {
      if (s.includes(question)) process.stdout.write(question);
    };
  }
  return new Promise((resolve) =>
    rl.question(question, (answer) => {
      rl.close();
      if (process.stdin.isTTY) process.stdout.write('\n');
      resolve(answer.trim());
    }),
  );
}

const businessId = process.argv[2];
if (!businessId) {
  console.error('Usage: npm run pin:reset -- <business id>');
  process.exit(1);
}
const pin = await ask('New PIN (6 digits): ');
if (!isValidPin(pin)) {
  console.error('The PIN must be 6 digits. Nothing changed.');
  process.exit(1);
}
const again = await ask('Repeat the new PIN: ');
if (again !== pin) {
  console.error('The PINs do not match. Nothing changed.');
  process.exit(1);
}
const result = await resetPin(businessId, pin);
await closeDb();
if (result === 'taken') {
  console.error('Choose a different PIN. Nothing changed.');
  process.exit(1);
}
console.log('PIN changed. Every device of that business needs the new PIN.');
